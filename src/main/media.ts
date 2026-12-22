import { randomUUID } from 'node:crypto';
import { copyFileSync, createReadStream, existsSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, isAbsolute, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import type { LibraryItem, LibraryPart, LibraryPayload, MediaFile, RpcOutcome, VideoRef, VideoUpload } from '../shared/ipc';
import { planParts } from '../shared/attachments';
import { toHost } from '../shared/path-map';
import { uuidv7, UUID_RE } from '../shared/uuid';

/**
 * Media for the chat:
 *  - user-attached videos: registered here (the path never leaves main) and
 *    sent with `media/upload` in 1 MiB chunks when the user presses Send;
 *  - media files produced in a session: served through the `muse-media:`
 *    scheme, only when the file is inside that session's workspace.
 */

interface HostLike {
  call(method: string, params: unknown, opts?: { userGesture?: boolean; timeoutMs?: number }): Promise<RpcOutcome>;
  /** Workspace the CLI reported for a session this host started or loaded. */
  sessionRoot(sessionId: string): string | undefined;
}

export const SCHEME = 'muse-media';
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const CHUNK = 1024 * 1024;

/** `MediaUploadParams.mediaType` allows exactly these. */
const VIDEO_TYPES: Record<string, string> = { '.mp4': 'video/mp4', '.mov': 'video/quicktime' };

/** `model`: 3D files (CHAT-05) shown as a card with Mở/Tải về, never served through the scheme. */
export type MediaKind = 'image' | 'video' | 'model';

const SERVE_TYPES: Record<string, { mime: string; kind: MediaKind }> = {
  '.png': { mime: 'image/png', kind: 'image' },
  '.jpg': { mime: 'image/jpeg', kind: 'image' },
  '.jpeg': { mime: 'image/jpeg', kind: 'image' },
  '.gif': { mime: 'image/gif', kind: 'image' },
  '.webp': { mime: 'image/webp', kind: 'image' },
  '.mp4': { mime: 'video/mp4', kind: 'video' },
  '.webm': { mime: 'video/webm', kind: 'video' },
  '.mov': { mime: 'video/quicktime', kind: 'video' },
  '.glb': { mime: 'model/gltf-binary', kind: 'model' },
  '.fbx': { mime: 'application/octet-stream', kind: 'model' },
  '.usdz': { mime: 'model/vnd.usdz+zip', kind: 'model' },
};

/** Where Muse Video 2 saves videos (Muse CLI 1.5.0 changelog): a bare video name is also looked up there. */
export const VIDEO_DIR = 'generated_videos';

// ---------------------------------------------------------------------------
// Attached videos
// ---------------------------------------------------------------------------

const videos = new Map<string, { path: string; name: string; mediaType: string; size: number }>();

export function registerVideo(p: unknown): VideoRef | { error: string } {
  if (typeof p !== 'string' || !p || !isAbsolute(p)) return { error: 'Đường dẫn video không hợp lệ.' };
  const mediaType = VIDEO_TYPES[extname(p).toLowerCase()];
  if (!mediaType) return { error: 'Chỉ đính kèm được video .mp4 hoặc .mov.' };
  let size: number;
  try {
    const st = statSync(p);
    if (!st.isFile()) return { error: 'Không phải file.' };
    size = st.size;
  } catch {
    return { error: 'Không đọc được file video.' };
  }
  if (size <= 0) return { error: 'File video rỗng.' };
  if (size > MAX_VIDEO_BYTES) return { error: 'Video lớn hơn 50 MB.' };
  const token = randomUUID();
  const name = basename(p);
  videos.set(token, { path: p, name, mediaType, size });
  return { token, name, mediaType, size };
}

/** Sends one registered video to the session's video store (user pressed Send). */
export async function uploadVideo(host: HostLike, token: unknown, sessionId: unknown): Promise<VideoUpload> {
  const v = typeof token === 'string' ? videos.get(token) : undefined;
  if (!v) return { ok: false, error: 'Video đính kèm không còn hợp lệ, hãy chọn lại.' };
  return uploadFile(host, v.path, v.mediaType, sessionId, v.size);
}

/**
 * Sends a local video file (a registered drop/pick, or a Library blob) to the
 * session's video store with `media/upload`, in 1 MiB chunks. `expectSize`:
 * the file must still have that size (it changed otherwise).
 */
export async function uploadFile(host: HostLike, path: string, mediaType: string, sessionId: unknown, expectSize?: number): Promise<VideoUpload> {
  if (typeof sessionId !== 'string' || !UUID_RE.test(sessionId)) return { ok: false, error: 'Session không hợp lệ.' };
  if (!Object.values(VIDEO_TYPES).includes(mediaType)) return { ok: false, error: 'Chỉ gửi được video .mp4 hoặc .mov.' };
  let bytes: Buffer;
  try {
    bytes = readFileSync(path);
  } catch {
    return { ok: false, error: 'Không đọc được file video.' };
  }
  if ((expectSize !== undefined && bytes.length !== expectSize) || !bytes.length || bytes.length > MAX_VIDEO_BYTES) return { ok: false, error: 'File video đã thay đổi, hãy chọn lại.' };
  const v = { path, mediaType };
  const uploadId = uuidv7();
  const chunkCount = Math.max(1, Math.ceil(bytes.length / CHUNK));
  for (let i = 0; i < chunkCount; i++) {
    const r = await host.call(
      'media/upload',
      {
        commandId: uuidv7(),
        uploadId,
        sessionId,
        mediaType: v.mediaType,
        totalBytes: bytes.length,
        chunkCount,
        chunkIndex: i,
        chunkBase64: bytes.subarray(i * CHUNK, (i + 1) * CHUNK).toString('base64'),
      },
      { userGesture: true, timeoutMs: 120_000 },
    );
    if (!r.ok) return { ok: false, error: r.error.message };
  }
  return { ok: true, uploadId, sourcePath: v.path };
}

// ---------------------------------------------------------------------------
// Library attachments (LIB-02)
// ---------------------------------------------------------------------------

/** The parts of LibraryStore the payload needs. */
export interface LibraryReader {
  get(id: unknown): LibraryItem | null;
  verify(id: unknown): Promise<{ ok: true; blob: { path: string; mime: string; size: number } } | { ok: false; error: string }>;
}

/**
 * Turn parts for Library items, built when the user presses Send (after the
 * session exists): every item must be sendable (`planParts`), still present
 * and unchanged (re-hashed); images go inline, videos through `media/upload`.
 * All or nothing: one refused or changed file stops the send with its reason.
 */
export async function buildLibraryPayload(host: HostLike, lib: LibraryReader, ids: unknown, sessionId: unknown): Promise<LibraryPayload> {
  if (typeof sessionId !== 'string' || !UUID_RE.test(sessionId)) return { ok: false, parts: [], error: 'Session không hợp lệ.' };
  if (!Array.isArray(ids) || !ids.every((x) => typeof x === 'string')) return { ok: false, parts: [], error: 'Danh sách file đính kèm không hợp lệ.' };
  const items: LibraryItem[] = [];
  for (const id of ids) {
    const it = lib.get(id);
    if (!it) return { ok: false, parts: [], error: 'Một file đính kèm không còn trong Thư viện.' };
    items.push(it);
  }
  const plan = planParts(items);
  if (plan.refused.length) {
    const r = plan.refused[0];
    return { ok: false, parts: [], error: `${items.find((i) => i.id === r.id)?.name ?? 'File'}: ${r.reason}` };
  }
  const parts: LibraryPart[] = [];
  for (const p of plan.parts) {
    const v = await lib.verify(p.id);
    if (!v.ok) return { ok: false, parts: [], error: v.error };
    if (p.kind === 'image') {
      parts.push({ type: 'image', mediaType: v.blob.mime, base64Data: readFileSync(v.blob.path).toString('base64') });
      continue;
    }
    const up = await uploadFile(host, v.blob.path, v.blob.mime, sessionId, v.blob.size);
    if (!up.ok || !up.uploadId) return { ok: false, parts: [], error: `Không tải được video lên Muse CLI: ${up.error || 'lỗi'}` };
    parts.push({ type: 'video', uploadId: up.uploadId });
  }
  return { ok: true, parts };
}

// ---------------------------------------------------------------------------
// Session media files
// ---------------------------------------------------------------------------

const roots = new Map<string, string>();

async function workspaceOf(host: HostLike, sessionId: string): Promise<string | null> {
  const hit = roots.get(sessionId) || host.sessionRoot(sessionId);
  if (hit && isAbsolute(hit)) return hit;
  const r = await host.call('session/read', { sessionId, excludeItems: true });
  if (!r.ok) return null;
  const root = (r.result as { session?: { workspaceRoot?: string } }).session?.workspaceRoot;
  if (typeof root !== 'string' || !root || !isAbsolute(root)) return null;
  roots.set(sessionId, root);
  return root;
}

function inside(realRoot: string, real: string): boolean {
  const r = realRoot.toLowerCase();
  const p = real.toLowerCase();
  return p === r || p.startsWith(r.endsWith(sep) ? r : r + sep);
}

/** A media file inside the session's workspace, or null. `candidate` may be relative to the workspace. `root`: the workspace's real path. */
export async function checkMedia(host: HostLike, sessionId: unknown, candidate: unknown): Promise<{ path: string; mime: string; kind: MediaKind; size: number; root: string } | null> {
  if (typeof sessionId !== 'string' || !UUID_RE.test(sessionId) || typeof candidate !== 'string' || !candidate || candidate.length > 4096 || candidate.includes('\0')) return null;
  const type = SERVE_TYPES[extname(candidate).toLowerCase()];
  if (!type) return null;
  // Docker runtime: a container path of a mounted project (/host/e/x/…) is the Windows file E:\x\….
  const file = candidate.startsWith('/host/') ? toHost(candidate) : candidate;
  if (!file) return null;
  const root = await workspaceOf(host, sessionId);
  if (!root) return null;
  const abs = isAbsolute(file) ? file : resolve(root, file);
  if (!existsSync(abs)) return null;
  try {
    const real = realpathSync(abs);
    const realRoot = realpathSync(root);
    if (!inside(realRoot, real) || !SERVE_TYPES[extname(real).toLowerCase()]) return null;
    const st = statSync(real);
    if (!st.isFile()) return null;
    return { path: real, mime: type.mime, kind: type.kind, size: st.size, root: realRoot };
  } catch {
    return null;
  }
}

export function mediaUrl(sessionId: string, path: string): string {
  return `${SCHEME}://file/${sessionId}/${Buffer.from(path, 'utf8').toString('base64url')}`;
}

export const MAX_CANDIDATES = 12;

/**
 * Media files among `candidates` (absolute or workspace-relative), checked by
 * `checkMedia`. A bare video name that is not in the workspace root is looked
 * up in `generated_videos/`. 3D files come back without a URL (not served).
 */
export async function resolveMedia(host: HostLike, sessionId: unknown, candidates: unknown): Promise<MediaFile[]> {
  if (!Array.isArray(candidates)) return [];
  const out: MediaFile[] = [];
  const seen = new Set<string>();
  for (const c of candidates.slice(0, MAX_CANDIDATES)) {
    let f = await checkMedia(host, sessionId, c);
    if (!f && typeof c === 'string' && !/[\\/]/.test(c) && SERVE_TYPES[extname(c).toLowerCase()]?.kind === 'video') f = await checkMedia(host, sessionId, `${VIDEO_DIR}/${c}`);
    if (!f || seen.has(f.path.toLowerCase())) continue;
    seen.add(f.path.toLowerCase());
    out.push({ path: f.path, url: f.kind === 'model' ? '' : mediaUrl(sessionId as string, f.path), kind: f.kind, size: f.size });
  }
  return out;
}

/**
 * "Mở" on a 3D file card (CHAT-05): only 3D files inside the session's
 * workspace (checked like the media URL), handed to `open` (`shell.openPath`,
 * the app the user associated with the type). Returns the error text, if any.
 */
export async function openArtifact(host: HostLike, sessionId: unknown, path: unknown, open: (file: string) => Promise<string>): Promise<{ ok: boolean; error?: string }> {
  const f = await checkMedia(host, sessionId, path);
  if (!f) return { ok: false, error: 'File không nằm trong dự án của session.' };
  if (f.kind !== 'model') return { ok: false, error: 'Chỉ mở bằng ứng dụng khác được file 3D (GLB, FBX, USDZ).' };
  try {
    const err = await open(f.path);
    return err ? { ok: false, error: err } : { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

// ---------------------------------------------------------------------------
// Images a tool returned (cli-compat §8)
// ---------------------------------------------------------------------------

/** Image types a tool image may be served as (no SVG). */
const TOOL_IMAGE_TYPES: Record<string, string> = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp' };
export const MAX_TOOL_IMAGE_BYTES = 32 * 1024 * 1024;
const PAGE = 6 * 1024 * 1024;
/** `outputRef.id` is opaque; it never holds a path separator or a control character. */
const REF_RE = /^[A-Za-z0-9._:@+=-]{1,256}$/;

/** `muse-media://toolimg/<sessionId>/<itemId>/<outputRef.id>` (the renderer builds it from `modelVisibleContent`). */
export function toolImageUrl(sessionId: string, itemId: string, ref: string): string {
  return `${SCHEME}://toolimg/${sessionId}/${itemId}/${encodeURIComponent(ref)}`;
}

/**
 * The bytes of an image a tool returned to the model: `item/readOutput`
 * (read class, no model) page by page until `eof`. Only PNG/JPEG/GIF/WebP,
 * at most 32 MiB; null for anything else.
 */
export async function readToolImage(host: HostLike, sessionId: unknown, itemId: unknown, ref: unknown): Promise<{ bytes: Buffer; mime: string } | null> {
  if (typeof sessionId !== 'string' || !UUID_RE.test(sessionId) || typeof itemId !== 'string' || !UUID_RE.test(itemId) || typeof ref !== 'string' || !REF_RE.test(ref)) return null;
  const chunks: Buffer[] = [];
  let total = 0;
  let mime = '';
  for (let page = 0; page < Math.ceil(MAX_TOOL_IMAGE_BYTES / PAGE) + 1; page++) {
    const r = await host.call('item/readOutput', { sessionId, itemId, outputRef: ref, offsetBytes: total, lengthBytes: PAGE });
    if (!r.ok) return null;
    const res = r.result as { content?: unknown; encoding?: unknown; eof?: unknown; mediaType?: unknown; byteLen?: unknown };
    if (res.encoding !== 'base64' || typeof res.content !== 'string' || typeof res.mediaType !== 'string') return null;
    const type = res.mediaType.split(';')[0].trim().toLowerCase();
    if (!TOOL_IMAGE_TYPES[type] || (mime && mime !== type)) return null;
    mime = type;
    const b = Buffer.from(res.content, 'base64');
    total += b.length;
    if (total > MAX_TOOL_IMAGE_BYTES) return null;
    chunks.push(b);
    if (res.eof === true) return total ? { bytes: Buffer.concat(chunks), mime } : null;
    if (!b.length) return null;
  }
  return null;
}

/** "Tải về" of a tool image: the name is the tool's file name (or `anh-tu-cong-cu`), with the extension of the real type. */
export async function saveToolImage(
  host: HostLike,
  sessionId: unknown,
  itemId: unknown,
  ref: unknown,
  name: unknown,
  pick: (defaultName: string) => Promise<string | null>,
): Promise<{ ok: boolean; path?: string; error?: string; canceled?: boolean }> {
  const img = await readToolImage(host, sessionId, itemId, ref);
  if (!img) return { ok: false, error: 'Không đọc được ảnh do công cụ trả về.' };
  const ext = TOOL_IMAGE_TYPES[img.mime];
  const stem = (typeof name === 'string' ? basename(name.replace(/\\/g, '/')) : '').replace(/\.[^.]*$/, '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').slice(0, 120) || 'anh-tu-cong-cu';
  const target = await pick(stem + ext);
  if (!target) return { ok: false, canceled: true };
  try {
    writeFileSync(target, img.bytes);
    return { ok: true, path: target };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

const notFound = () => new Response('not found', { status: 404 });

/** Library files the scheme serves (src/main/library-store.ts); the ids come from the URL, the paths never do. */
export interface LibraryServe {
  blob(id: string): { path: string; mime: string; size: number } | null;
  thumb(id: string): string | null;
}

/** Library blobs served for preview: images and videos only (no SVG, no documents). */
const LIBRARY_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/bmp', 'video/mp4', 'video/webm', 'video/quicktime']);
const LIBRARY_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whole file or one byte range of it (video seeking). */
function fileResponse(req: Request, path: string, mime: string, size: number): Response {
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    let end = m[1] && m[2] ? Number(m[2]) : size - 1;
    end = Math.min(end, size - 1);
    if (!(start >= 0) || start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    const body = Readable.toWeb(createReadStream(path, { start, end })) as unknown as ReadableStream;
    return new Response(body, {
      status: 206,
      headers: { 'Content-Type': mime, 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' },
    });
  }
  const body = Readable.toWeb(createReadStream(path)) as unknown as ReadableStream;
  return new Response(body, { status: 200, headers: { 'Content-Type': mime, 'Content-Length': String(size), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' } });
}

/** Desktop's copy of an image taken when it was edited (src/main/image-versions.ts, CHAT-03); the id comes from the URL. */
export interface ImageCopyServe {
  copy(versionId: string): { path: string; mime: string; size: number } | null;
}

function serveLibrary(req: Request, kind: string, parts: string[], library: LibraryServe | undefined): Response {
  if (!library || parts.length !== 1 || !LIBRARY_ID.test(parts[0])) return notFound();
  if (kind === 'thumb') {
    const p = library.thumb(parts[0]);
    if (!p) return notFound();
    try {
      return fileResponse(req, p, 'image/png', statSync(p).size);
    } catch {
      return notFound();
    }
  }
  const b = library.blob(parts[0]);
  if (!b || !LIBRARY_TYPES.has(b.mime)) return notFound();
  return fileResponse(req, b.path, b.mime, b.size);
}

/**
 * `protocol.handle('muse-media', …)`:
 *  - muse-media://file/<sessionId>/<base64url(absolute path)>: a media file inside the session's workspace;
 *  - muse-media://library/<itemId>: the blob of a Library image/video; muse-media://thumb/<itemId>: its PNG thumbnail;
 *  - muse-media://imgsrc/<versionId>: Desktop's copy of an image as it was when that edit started (CHAT-03);
 *  - muse-media://toolimg/<sessionId>/<itemId>/<outputRef.id>: an image a tool returned, read with `item/readOutput` (CHAT-05).
 * Range is supported for video seeking. 3D files are never served (Mở/Tải về only).
 */
export async function serveMedia(host: HostLike, req: Request, library?: LibraryServe, images?: ImageCopyServe): Promise<Response> {
  let u: URL;
  try {
    u = new URL(req.url);
  } catch {
    return notFound();
  }
  const parts = u.pathname.split('/').filter(Boolean);
  if (u.hostname === 'library' || u.hostname === 'thumb') return serveLibrary(req, u.hostname, parts, library);
  if (u.hostname === 'imgsrc') {
    const c = images && parts.length === 1 && LIBRARY_ID.test(parts[0]) ? images.copy(parts[0]) : null;
    return c ? fileResponse(req, c.path, c.mime, c.size) : notFound();
  }
  if (u.hostname === 'toolimg') {
    if (parts.length !== 3) return notFound();
    let ref: string;
    try {
      ref = decodeURIComponent(parts[2]);
    } catch {
      return notFound();
    }
    const img = await readToolImage(host, parts[0], parts[1], ref);
    if (!img) return notFound();
    return new Response(new Uint8Array(img.bytes), { status: 200, headers: { 'Content-Type': img.mime, 'Content-Length': String(img.bytes.length), 'Cache-Control': 'no-store' } });
  }
  if (u.hostname !== 'file' || parts.length !== 2) return notFound();
  let p: string;
  try {
    p = Buffer.from(parts[1], 'base64url').toString('utf8');
  } catch {
    return notFound();
  }
  if (!isAbsolute(p)) return notFound();
  const f = await checkMedia(host, parts[0], p);
  if (!f || f.kind === 'model') return notFound();
  return fileResponse(req, f.path, f.mime, f.size);
}

/** Image types Electron's `nativeImage` decodes on every platform (GIF and WebP it does not). */
const CLIPBOARD_IMAGE_TYPES = new Set(['image/png', 'image/jpeg']);

/**
 * "Sao chép ảnh" (CHAT-01): a session image, checked like the media URL (inside
 * the session's workspace, realpath, image MIME), handed to `write` (main puts
 * it on the clipboard with `clipboard.writeImage`). `write` returns false when
 * the file does not decode.
 */
export async function copyMediaImage(host: HostLike, sessionId: unknown, path: unknown, write: (file: string) => boolean | Promise<boolean>): Promise<{ ok: boolean; error?: string }> {
  const f = await checkMedia(host, sessionId, path);
  if (!f) return { ok: false, error: 'File không nằm trong dự án của session.' };
  if (f.kind !== 'image') return { ok: false, error: 'Chỉ sao chép được ảnh.' };
  if (!CLIPBOARD_IMAGE_TYPES.has(f.mime)) return { ok: false, error: `Chưa chép được ảnh ${extname(f.path).toLowerCase()} vào clipboard (chỉ PNG, JPEG); dùng "Lưu ảnh…".` };
  try {
    return (await write(f.path)) ? { ok: true } : { ok: false, error: 'Không đọc được nội dung ảnh.' };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Copies a validated session media file to where the user picks. */
export async function saveMediaAs(
  host: HostLike,
  sessionId: unknown,
  path: unknown,
  pick: (defaultName: string) => Promise<string | null>,
): Promise<{ ok: boolean; path?: string; error?: string; canceled?: boolean }> {
  const f = await checkMedia(host, sessionId, path);
  if (!f) return { ok: false, error: 'File không nằm trong dự án của session.' };
  const target = await pick(basename(f.path));
  if (!target) return { ok: false, canceled: true };
  try {
    copyFileSync(f.path, target);
    return { ok: true, path: target };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
