import { describe, expect, it } from 'vitest';
import { extractMediaPaths as x } from '../../src/renderer/media-paths';

describe('extractMediaPaths', () => {
  it.each([
    ['relative path with a trailing dot', 'Đã lưu ảnh vào out/demo.png.', ['out/demo.png']],
    ['absolute Windows path and backticked relative path', 'File: E:\\proj\\render\\clip.mp4 và `assets/logo.webp`', ['E:\\proj\\render\\clip.mp4', 'assets/logo.webp']],
    ['forward-slash absolute path, upper-case extension', 'C:/Users/q/a.GIF xong', ['C:/Users/q/a.GIF']],
    ['URLs are not files', 'xem https://example.com/a.png hoặc http://x.io/v.mp4', []],
    ['markdown image, duplicates removed', '![ảnh](./img/a.jpg) và ./img/a.jpg', ['./img/a.jpg']],
    ['bare file names', 'render.mov, frame_01.jpeg', ['render.mov', 'frame_01.jpeg']],
    ['non-media files ignored', 'notes.txt, main.ts, archive.zip', []],
    ['JSON-escaped paths are unescaped', '{"path":"out\\\\shot.webp","to":"E:\\\\p\\\\a.mov"}', ['E:\\p\\a.mov', 'out\\shot.webp']],
  ])('%s', (_label, text, want) => {
    expect(x(text)).toEqual(want);
  });

  it('returns at most 6 candidates', () => {
    expect(x('a.png b.png c.png d.png e.png f.png g.png')).toHaveLength(6);
  });
});
