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
    expect(x('a.png b.png c.png d.png e.png f.png g.png', 12)).toHaveLength(7);
  });
});

describe('extractMediaPaths: CLI artifacts (CHAT-05)', () => {
  it.each([
    ['double-quoted path with spaces', 'Đã lưu "out/my clip.mp4" xong', ['out/my clip.mp4']],
    ['single-quoted path with spaces, apostrophe before it', "Muse's file 'renders/Cảnh 01.png' is ready", ['renders/Cảnh 01.png']],
    ['backticked path with spaces', 'Video: `generated_videos/Muse clip 01.mp4`.', ['generated_videos/Muse clip 01.mp4']],
    ['quoted absolute path with spaces', 'Saved to "E:\\My Projects\\demo\\Kết quả.png"', ['E:\\My Projects\\demo\\Kết quả.png']],
    ['unquoted absolute path with spaces in folders and file name', 'Đã lưu ảnh vào E:\\My Projects\\out\\Kết quả 1.png.', ['E:\\My Projects\\out\\Kết quả 1.png']],
    ['Markdown link with an angle-bracket target', 'Mô hình [tàu](<models/tàu thủy.glb>) đã xong', ['models/tàu thủy.glb']],
    ['Markdown image with a %20 target and a title', '![ảnh](out/a%20b.png "Kết quả")', ['out/a b.png']],
    ['Markdown link without spaces keeps the plain pass', '[video](generated_videos/clip.mp4)', ['generated_videos/clip.mp4']],
    ['file:/// URL is a local path, other URLs are not', 'Mở file:///E:/proj/out/a%20b.webm hoặc https://x.io/a.png', ['E:/proj/out/a b.webm']],
    ['generated_videos with a backslash', 'Saved generated_videos\\clip_123.mp4', ['generated_videos\\clip_123.mp4']],
    ['3D files', 'Xuất ship.glb, rig/char.FBX và scene.usdz', ['ship.glb', 'rig/char.FBX', 'scene.usdz']],
    ['two drive paths on one line stay apart', 'Từ C:\\x\\a.txt hoặc D:\\y.png', ['D:\\y.png']],
    ['quoted text without a media file is ignored', 'Gõ "xin chào bạn" rồi "lưu file"', []],
  ])('%s', (_label, text, want) => {
    expect(x(text)).toEqual(want);
  });

  it('a spaced span does not also yield its last word as a file', () => {
    expect(x('`out/my clip.mp4`')).toEqual(['out/my clip.mp4']);
    expect(x('[a](out/a%20b.png)')).toEqual(['out/a b.png']);
  });

  it('candidates from JSON tool arguments with spaces', () => {
    expect(x('{"path":"generated_videos\\\\Bãi biển 01.mp4","prompt":"sóng"}')).toEqual(['generated_videos\\Bãi biển 01.mp4']);
  });
});
