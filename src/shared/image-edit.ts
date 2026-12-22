import { compareVersions, methodSupport, type CapabilitySnapshot } from './capabilities';
import type { ImageVersion } from './ipc';

/**
 * Image edits (CHAT-03), pure: whether the connected CLI can edit images, the
 * turn text Desktop sends with the image part, the name of the new file, and
 * the version chain of an image. MSP has no image-edit method: an edit is one
 * chat turn with the image attached (TurnInputPart `image`, docs/cli-compat.md
 * §2) and Muse Image 2 (CLI 1.5.0+) writes a new file into the workspace.
 */

/** Muse Image 2 (create and edit images, saved in the project) arrived in Muse CLI 1.5.0. */
export const IMAGE_EDIT_MIN_CLI = '1.5.0';

/** Image types a turn can carry (src/shared/attachments.ts CHAT_IMAGE_TYPES), by extension. */
export const EDIT_IMAGE_TYPES: Readonly<Record<string, string>> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

export const MAX_EDIT_PROMPT = 2000;

export type EditSupport = { ok: true } | { ok: false; reason: string };

/** "Chỉnh sửa" is offered only when the CLI takes a new turn and has Muse Image 2; otherwise the viewer says why ("chưa hỗ trợ"). */
export function imageEditSupport(caps: CapabilitySnapshot | null | undefined): EditSupport {
  if (!caps) return { ok: false, reason: 'Muse CLI chưa sẵn sàng.' };
  const turn = methodSupport(caps, 'turn/start');
  if (!turn.available) return { ok: false, reason: `Muse CLI không nhận lượt chat mới: ${turn.reason}` };
  const c = compareVersions(caps.cliVersion, IMAGE_EDIT_MIN_CLI);
  if (c === null) return { ok: false, reason: 'Không rõ phiên bản Muse CLI nên chưa biết có Muse Image 2 hay không.' };
  if (c < 0) return { ok: false, reason: `Muse CLI ${caps.cliVersion} chưa có Muse Image 2 (sửa ảnh cần Muse CLI ${IMAGE_EDIT_MIN_CLI} trở lên).` };
  return { ok: true };
}

const extOf = (p: string): string => {
  const m = /\.[^./\\]+$/.exec(p);
  return m ? m[0].toLowerCase() : '';
};

/** MIME of an image a turn can carry, or null. */
export const editableImageType = (path: string): string | null => EDIT_IMAGE_TYPES[extOf(path)] ?? null;

/** `<folder>/<stem>-v<n><ext>`: the new file the edit asks for, next to the source. */
export function versionName(sourcePath: string, n: number): string {
  const ext = /\.[^./\\]+$/.exec(sourcePath)?.[0] ?? '';
  return `${sourcePath.slice(0, sourcePath.length - ext.length)}-v${n}${ext}`;
}

/** The first `versionName` that does not exist yet (n = 1, 2, …; at most 999). */
export function nextVersionName(sourcePath: string, exists: (p: string) => boolean): string {
  for (let n = 1; n < 1000; n++) {
    const p = versionName(sourcePath, n);
    if (!exists(p)) return p;
  }
  return versionName(sourcePath, Date.now());
}

/** The turn text sent with the image part: Desktop's fixed instructions around the user's request. */
export function editTurnText(sourceRel: string, targetRel: string, request: string): string {
  const src = sourceRel.replace(/\\/g, '/');
  const dst = targetRel.replace(/\\/g, '/');
  return (
    `Sửa ảnh đính kèm (file \`${src}\` trong thư mục làm việc) bằng công cụ tạo và sửa ảnh của Muse (Muse Image 2) theo yêu cầu bên dưới. ` +
    `Lưu kết quả thành một file ảnh MỚI tại \`${dst}\`; không ghi đè, không đổi tên, không xoá file gốc. ` +
    'Khi xong, trả lời ngắn gọn kèm đường dẫn file mới. Nếu không sửa được ảnh, nói rõ lý do và không tạo file nào.\n\n' +
    `Yêu cầu: ${request.trim()}`
  );
}

const key = (p: string): string => p.replace(/\\/g, '/').toLowerCase();

/**
 * The chain around `path`: walk up through finished edits whose result is the
 * image (to its original), then collect every edit of the original or of any
 * result below it, oldest first. Null when `path` was never edited nor made by
 * an edit. Cycles (an edit that wrote back over an earlier image) stop the walk.
 */
export function versionChain(rows: readonly ImageVersion[], path: string): { original: string; versions: ImageVersion[] } | null {
  const done = rows.filter((r) => r.status === 'done' && r.resultPath);
  let original = path;
  const seen = new Set([key(original)]);
  for (;;) {
    const parent = done.find((r) => key(r.resultPath!) === key(original));
    if (!parent || seen.has(key(parent.sourcePath))) break;
    original = parent.sourcePath;
    seen.add(key(original));
  }
  const nodes = new Set([key(original)]);
  const queue = [original];
  const out: ImageVersion[] = [];
  while (queue.length) {
    const n = key(queue.shift()!);
    for (const r of rows) {
      if (key(r.sourcePath) !== n || out.includes(r)) continue;
      out.push(r);
      if (r.status === 'done' && r.resultPath && !nodes.has(key(r.resultPath))) {
        nodes.add(key(r.resultPath));
        queue.push(r.resultPath);
      }
    }
  }
  if (!out.length) return null;
  out.sort((a, b) => (a.createdAt === b.createdAt ? a.id.localeCompare(b.id) : a.createdAt < b.createdAt ? -1 : 1));
  return { original, versions: out };
}

/** The earliest edit of `path`: Desktop kept a copy of the image as it was then (the content to go back to). */
export function sourceCopyOf(versions: readonly ImageVersion[], path: string): string | null {
  return versions.find((v) => key(v.sourcePath) === key(path))?.id ?? null;
}
