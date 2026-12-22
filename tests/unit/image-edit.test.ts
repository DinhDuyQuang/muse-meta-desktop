import { describe, expect, it } from 'vitest';
import { buildCapabilities } from '../../src/shared/capabilities';
import { editableImageType, editTurnText, imageEditSupport, nextVersionName, sourceCopyOf, versionChain, versionName } from '../../src/shared/image-edit';
import type { ImageVersion } from '../../src/shared/ipc';
import { clampPan, fitScale, stepScale, zoomAt, MAX_ZOOM, MIN_ZOOM } from '../../src/renderer/image-zoom';

let seq = 0;
function v(source: string, status: ImageVersion['status'], result: string | null = null, at?: string): ImageVersion {
  seq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    sessionId: '0190f5a2-1111-7000-8000-000000000001',
    sourcePath: source,
    sourceSha256: 'a'.repeat(64),
    prompt: `sửa ${seq}`,
    status,
    resultPath: result,
    turnId: null,
    modelId: null,
    cliVersion: null,
    createdAt: at ?? `2026-12-24T08:00:${String(seq).padStart(2, '0')}Z`,
    completedAt: null,
    error: null,
    sourceChanged: false,
  };
}

describe('imageEditSupport', () => {
  const caps = (cliVersion: string | null, forceDisabled: string[] = []) => buildCapabilities({ cliVersion, granted: [], forceDisabled });
  it('is supported on 1.5.0+ when turn/start is served', () => {
    expect(imageEditSupport(caps('1.5.1'))).toEqual({ ok: true });
    expect(imageEditSupport(caps('1.5.0-R1'))).toEqual({ ok: true });
  });
  it('says why not otherwise ("chưa hỗ trợ")', () => {
    expect(imageEditSupport(null)).toEqual({ ok: false, reason: 'Muse CLI chưa sẵn sàng.' });
    const old = imageEditSupport(caps('1.4.28'));
    expect(old.ok).toBe(false);
    expect(!old.ok && old.reason).toContain('Muse Image 2');
    expect(!old.ok && old.reason).toContain('1.5.0');
    const unknown = imageEditSupport(caps('dev'));
    expect(!unknown.ok && unknown.reason).toContain('Không rõ phiên bản');
    const off = imageEditSupport(caps('1.5.1', ['turn/start']));
    expect(off.ok).toBe(false);
    expect(!off.ok && off.reason).toMatch(/^Muse CLI không nhận lượt chat mới: /);
  });
});

describe('file names and turn text', () => {
  it('types a turn can carry', () => {
    expect(['a.PNG', 'b.jpg', 'c.jpeg', 'd.gif', 'e.webp'].map(editableImageType)).toEqual(['image/png', 'image/jpeg', 'image/jpeg', 'image/gif', 'image/webp']);
    expect(editableImageType('x.svg')).toBeNull();
    expect(editableImageType('x.mp4')).toBeNull();
    expect(editableImageType('noext')).toBeNull();
  });
  it('the new file sits next to the source with -v<n>, skipping names that exist', () => {
    expect(versionName('E:\\p\\img\\cat.png', 1)).toBe('E:\\p\\img\\cat-v1.png');
    expect(versionName('/x/a.b/cat', 2)).toBe('/x/a.b/cat-v2');
    const taken = new Set(['E:\\p\\cat-v1.png', 'E:\\p\\cat-v2.png']);
    expect(nextVersionName('E:\\p\\cat.png', (p) => taken.has(p))).toBe('E:\\p\\cat-v3.png');
    expect(nextVersionName('E:\\p\\cat.png', () => false)).toBe('E:\\p\\cat-v1.png');
  });
  it('the turn text names source and target with forward slashes, forbids overwriting, ends with the request', () => {
    const t = editTurnText('img\\cat.png', 'img\\cat-v1.png', '  đổi nền thành trắng ');
    expect(t).toContain('`img/cat.png`');
    expect(t).toContain('MỚI tại `img/cat-v1.png`');
    expect(t).toContain('không ghi đè');
    expect(t).toContain('Muse Image 2');
    expect(t.endsWith('\n\nYêu cầu: đổi nền thành trắng')).toBe(true);
  });
});

describe('versionChain', () => {
  it('null for an image never edited nor produced by an edit', () => {
    expect(versionChain([], 'E:\\p\\a.png')).toBeNull();
    expect(versionChain([v('E:\\p\\b.png', 'done', 'E:\\p\\b-v1.png')], 'E:\\p\\a.png')).toBeNull();
  });
  it('original → v1 → v2: the same chain from any image of it, oldest first, with every status', () => {
    const a = v('E:\\p\\a.png', 'done', 'E:\\p\\a-v1.png');
    const fail = v('E:\\p\\a.png', 'failed');
    const b = v('E:\\p\\a-v1.png', 'done', 'E:\\p\\a-v1-v1.png');
    const none = v('E:\\p\\a-v1-v1.png', 'noResult');
    const run = v('E:\\p\\a.png', 'running');
    const other = v('E:\\p\\z.png', 'done', 'E:\\p\\z-v1.png');
    const rows = [other, run, none, b, fail, a];
    const want = { original: 'E:\\p\\a.png', versions: [a, fail, b, none, run] };
    expect(versionChain(rows, 'E:\\p\\a.png')).toEqual(want);
    expect(versionChain(rows, 'E:\\p\\a-v1.png')).toEqual(want);
    // Paths compare without case and slash direction.
    expect(versionChain(rows, 'e:/p/A-V1-V1.png')).toEqual({ ...want, original: 'E:\\p\\a.png' });
  });
  it('a result that is not done is not a node (its edits are not part of the chain)', () => {
    const a = v('E:\\p\\a.png', 'noResult', 'E:\\p\\a-v1.png');
    const b = v('E:\\p\\a-v1.png', 'done', 'E:\\p\\a-v2.png');
    expect(versionChain([a, b], 'E:\\p\\a.png')).toEqual({ original: 'E:\\p\\a.png', versions: [a] });
  });
  it('an edit that wrote back over an earlier image does not loop', () => {
    const a = v('E:\\p\\a.png', 'done', 'E:\\p\\b.png');
    const b = v('E:\\p\\b.png', 'done', 'E:\\p\\a.png');
    const c = versionChain([a, b], 'E:\\p\\b.png');
    expect(c?.versions).toHaveLength(2);
    expect(['E:\\p\\a.png', 'E:\\p\\b.png']).toContain(c?.original);
  });
  it('the copy to go back to is the earliest edit of that image', () => {
    const a1 = v('E:\\p\\a.png', 'failed');
    const a2 = v('E:\\p\\a.png', 'done', 'E:\\p\\a-v1.png');
    expect(sourceCopyOf([a1, a2], 'e:/p/a.png')).toBe(a1.id);
    expect(sourceCopyOf([a1, a2], 'E:\\p\\a-v1.png')).toBeNull();
  });
});

describe('image zoom', () => {
  it('fit shows the whole image and never enlarges past the actual size', () => {
    expect(fitScale(2000, 1000, 1000, 800)).toBe(0.5);
    expect(fitScale(1000, 2000, 1000, 800)).toBe(0.4);
    expect(fitScale(64, 48, 1000, 800)).toBe(1);
    expect(fitScale(0, 0, 1000, 800)).toBe(1);
  });
  it('zooming keeps the point under the pointer in place', () => {
    const from = { scale: 1, x: 30, y: -10 };
    const to = zoomAt(from, 2, 100, 50);
    // Image point under (100, 50): (100 - 30) / 1 = 70 → at scale 2 it is 140 from the centre: 100 = x + 140.
    expect(to).toEqual({ scale: 2, x: -40, y: -70 });
    expect((100 - to.x) / to.scale).toBeCloseTo((100 - from.x) / from.scale);
    expect(zoomAt(from, 1000).scale).toBe(MAX_ZOOM);
    expect(zoomAt(from, 0).scale).toBe(1);
    expect(stepScale(MIN_ZOOM, -1)).toBe(MIN_ZOOM);
    expect(stepScale(1, 1)).toBe(1.25);
    expect(stepScale(1.25, -1)).toBe(1);
  });
  it('pan keeps a larger image over the stage and a smaller one centred', () => {
    expect(clampPan({ scale: 2, x: 5000, y: -5000 }, 1000, 500, 800, 600)).toEqual({ scale: 2, x: 600, y: -200 });
    expect(clampPan({ scale: 0.5, x: 40, y: 40 }, 1000, 500, 800, 600)).toEqual({ scale: 0.5, x: 0, y: 0 });
  });
});
