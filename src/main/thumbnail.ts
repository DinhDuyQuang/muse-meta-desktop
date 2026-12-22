import { nativeImage } from 'electron';
import { readFileSync } from 'node:fs';

export const THUMB_WIDTH = 256;

/**
 * PNG thumbnail (at most 256 px wide) of an image blob of the Library, made
 * with Electron's nativeImage. The blob has no extension, so it is decoded
 * from its bytes (PNG and JPEG; other formats return null and the Library
 * shows the image itself or a kind icon).
 */
export function makeThumbnail(blobPath: string): Buffer | null {
  try {
    const img = nativeImage.createFromBuffer(readFileSync(blobPath));
    if (img.isEmpty()) return null;
    const { width } = img.getSize();
    const out = width > THUMB_WIDTH ? img.resize({ width: THUMB_WIDTH, quality: 'good' }) : img;
    const png = out.toPNG();
    return png.length ? png : null;
  } catch {
    return null;
  }
}
