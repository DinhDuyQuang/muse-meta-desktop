/**
 * Which Library files can go into one chat turn, and how (LIB-02). Muse CLI
 * 1.5.1 takes images inline (`{ type: 'image', mediaType, base64Data }`) and
 * videos as an upload receipt (`media/upload` → `{ type: 'video', uploadId }`);
 * `TurnInputPart.type` is closed to `text | image | skill | video`
 * (docs/cli-compat.md §2). Any other file is refused with that reason and is
 * never copied into a workspace. Pure, shared by main (payload) and renderer
 * (picker, composer).
 */

export const IMAGE_LIMIT_BYTES = 8 * 1024 * 1024;
export const VIDEO_LIMIT_BYTES = 50 * 1024 * 1024;
/** At most this many attachments in one turn. */
export const MAX_ATTACHMENTS = 10;

/** Image media types the CLI accepts on an `image` part. */
export const CHAT_IMAGE_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
/** `MediaUploadParams.mediaType` allows exactly these. */
export const CHAT_VIDEO_TYPES: readonly string[] = ['video/mp4', 'video/quicktime'];

export const CLI_PARTS_REASON = 'Muse CLI 1.5.1 chỉ nhận ảnh và video trong một lượt chat (TurnInputPart: text | image | skill | video)';

export interface PartLimits {
  imageBytes: number;
  videoBytes: number;
}

export const DEFAULT_LIMITS: PartLimits = { imageBytes: IMAGE_LIMIT_BYTES, videoBytes: VIDEO_LIMIT_BYTES };

export interface PlanInput {
  id: string;
  mime: string;
  size: number;
}

export type PartKind = 'image' | 'video';

export interface PartPlan {
  parts: Array<{ kind: PartKind; id: string }>;
  refused: Array<{ id: string; reason: string }>;
}

const mb = (n: number) => `${Math.round(n / (1024 * 1024))} MB`;

/** How one file would be sent, or why it cannot be. */
export function partFor(item: PlanInput, limits: PartLimits = DEFAULT_LIMITS): { ok: true; kind: PartKind } | { ok: false; reason: string } {
  const mime = String(item?.mime ?? '').toLowerCase();
  const size = Number(item?.size);
  if (!Number.isFinite(size) || size <= 0) return { ok: false, reason: 'File rỗng.' };
  if (mime.startsWith('image/')) {
    if (!CHAT_IMAGE_TYPES.includes(mime)) return { ok: false, reason: 'Muse CLI chỉ nhận ảnh PNG, JPEG, GIF hoặc WebP.' };
    if (size > limits.imageBytes) return { ok: false, reason: `Ảnh lớn hơn ${mb(limits.imageBytes)}, không gửi được trong chat.` };
    return { ok: true, kind: 'image' };
  }
  if (mime.startsWith('video/')) {
    if (!CHAT_VIDEO_TYPES.includes(mime)) return { ok: false, reason: 'Muse CLI chỉ nhận video MP4 hoặc MOV.' };
    if (size > limits.videoBytes) return { ok: false, reason: `Video lớn hơn ${mb(limits.videoBytes)}, không gửi được trong chat.` };
    return { ok: true, kind: 'video' };
  }
  return { ok: false, reason: CLI_PARTS_REASON };
}

/** Parts for the turn in the given order (duplicates dropped) and the files that cannot be sent, with the reason. */
export function planParts(items: readonly PlanInput[], limits: PartLimits = DEFAULT_LIMITS): PartPlan {
  const out: PartPlan = { parts: [], refused: [] };
  const seen = new Set<string>();
  for (const item of items) {
    if (!item || typeof item.id !== 'string' || seen.has(item.id)) continue;
    seen.add(item.id);
    if (out.parts.length >= MAX_ATTACHMENTS) {
      out.refused.push({ id: item.id, reason: `Mỗi lượt chat đính kèm tối đa ${MAX_ATTACHMENTS} file.` });
      continue;
    }
    const p = partFor(item, limits);
    if (p.ok) out.parts.push({ kind: p.kind, id: item.id });
    else out.refused.push({ id: item.id, reason: p.reason });
  }
  return out;
}
