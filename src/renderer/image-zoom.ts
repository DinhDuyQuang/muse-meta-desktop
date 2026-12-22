/**
 * Zoom and pan of the image viewer (CHAT-03), pure. The image is centred in
 * the stage; `x`/`y` move its centre away from the stage's centre (px),
 * `scale` 1 is the actual size.
 */

export interface ZoomView {
  scale: number;
  x: number;
  y: number;
}

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 16;
/** One +/− step or one wheel notch. */
export const ZOOM_STEP = 1.25;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const clampScale = (s: number): number => (Number.isFinite(s) && s > 0 ? clamp(s, MIN_ZOOM, MAX_ZOOM) : 1);

/** "Vừa khung": the whole image inside the stage, never enlarged past its actual size. */
export function fitScale(nw: number, nh: number, cw: number, ch: number): number {
  if (!(nw > 0 && nh > 0 && cw > 0 && ch > 0)) return 1;
  return clampScale(Math.min(1, cw / nw, ch / nh));
}

/** Keeps the image over the stage: a side larger than the stage cannot leave a gap, a smaller one stays centred. */
export function clampPan(v: ZoomView, nw: number, nh: number, cw: number, ch: number): ZoomView {
  const mx = Math.max(0, (nw * v.scale - cw) / 2);
  const my = Math.max(0, (nh * v.scale - ch) / 2);
  return { scale: v.scale, x: clamp(v.x, -mx, mx), y: clamp(v.y, -my, my) };
}

/** Zoom to `next` keeping the image point under (px, py) (relative to the stage's centre) where it is. */
export function zoomAt(v: ZoomView, next: number, px = 0, py = 0): ZoomView {
  const s = clampScale(next);
  const k = s / v.scale;
  return { scale: s, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
}

/** The next step in or out from `scale`. */
export const stepScale = (scale: number, dir: 1 | -1): number => clampScale(dir > 0 ? scale * ZOOM_STEP : scale / ZOOM_STEP);
