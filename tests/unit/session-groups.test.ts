import { describe, expect, it } from 'vitest';
import type { Session } from '../../src/shared/msp/msp';
import { groupSessions, hasOwnPreview, previewText, wsKey } from '../../src/renderer/session-groups';

const GENERAL = 'C:\\Users\\me\\AppData\\Local\\Muse Desktop\\data\\general';
const PROJ = 'D:\\code\\muse-app';

let n = 0;
function row(workspaceRoot: string | undefined, at: string, extra: Partial<Session> = {}): Session {
  n++;
  return { sessionId: `019b0000-0000-7000-8000-${String(n).padStart(12, '0')}`, workspaceRoot, lastActivityAt: at, updatedAt: at, ...extra } as unknown as Session;
}

describe('groupSessions', () => {
  it('splits general chats, pinned projects and unpinned folders', () => {
    const g = row(GENERAL, '2026-12-20T10:00:00Z');
    const p = row(PROJ, '2026-12-21T10:00:00Z');
    const f = row('E:\\other\\tool', '2026-12-22T10:00:00Z');
    const out = groupSessions([g, p, f], { pinned: [PROJ], generalDir: GENERAL });
    expect(out.projects[wsKey(PROJ)]).toEqual([p]);
    expect(out.recent).toEqual([
      { session: f, kind: 'folder', folder: 'tool' },
      { session: g, kind: 'general' },
    ]);
    // A project chat is never in recent.
    expect(out.recent.some((r) => r.session === p)).toBe(false);
  });

  it('matches paths case- and slash-insensitively, trailing separators ignored', () => {
    const p = row('d:/CODE/muse-app/', '2026-12-21T10:00:00Z');
    const g = row(GENERAL.toUpperCase().replace(/\\/g, '/'), '2026-12-20T10:00:00Z');
    const out = groupSessions([p, g], { pinned: [PROJ + '\\'], generalDir: GENERAL });
    expect(out.projects[wsKey(PROJ)]).toEqual([p]);
    expect(out.recent).toEqual([{ session: g, kind: 'general' }]);
  });

  it('treats the \\\\?\\ long-path form as the same folder', () => {
    expect(wsKey('\\\\?\\D:\\code\\muse-app')).toBe(wsKey(PROJ));
    const g = row('\\\\?\\' + GENERAL, '2026-12-20T10:00:00Z');
    expect(groupSessions([g], { pinned: [], generalDir: GENERAL }).recent[0].kind).toBe('general');
  });

  it('a session without workspaceRoot is general-like (no badge)', () => {
    const e = row(undefined, '2026-12-20T10:00:00Z');
    const empty = row('', '2026-12-19T10:00:00Z');
    expect(groupSessions([e, empty], { pinned: [], generalDir: GENERAL }).recent.map((r) => r.kind)).toEqual(['general', 'general']);
  });

  it('drops deleted sessions, child sessions and sessions under hidden roots', () => {
    const del = row(GENERAL, '2026-12-20T10:00:00Z');
    const child = row(GENERAL, '2026-12-20T10:00:00Z', { kind: 'subagent' } as Partial<Session>);
    const hidden = row('C:\\data\\analysis\\job-1', '2026-12-20T10:00:00Z');
    const hiddenRoot = row('C:\\data\\analysis', '2026-12-20T10:00:00Z');
    const near = row('C:\\data\\analysis-old', '2026-12-20T10:00:00Z');
    const out = groupSessions([del, child, hidden, hiddenRoot, near], { pinned: [], generalDir: GENERAL, deleted: [del.sessionId], hiddenRoots: ['C:\\data\\analysis'] });
    expect(out.recent.map((r) => r.session)).toEqual([near]);
  });

  it('orders recent newest first (lastActivityAt, else updatedAt) and keeps project order', () => {
    const a = row(GENERAL, '2026-12-01T00:00:00Z');
    const b = { ...row(GENERAL, ''), lastActivityAt: undefined, updatedAt: '2026-12-10T00:00:00Z' } as unknown as Session;
    const c = row('E:\\x', '2026-12-05T00:00:00Z');
    const p1 = row(PROJ, '2026-12-01T00:00:00Z');
    const p2 = row(PROJ, '2026-12-09T00:00:00Z');
    const out = groupSessions([a, p1, b, c, p2], { pinned: [PROJ], generalDir: GENERAL });
    expect(out.recent.map((r) => r.session)).toEqual([b, c, a]);
    expect(out.projects[wsKey(PROJ)]).toEqual([p1, p2]);
  });

  it('lists every pinned project, even without sessions, and ignores duplicate rows', () => {
    const g = row(GENERAL, '2026-12-20T10:00:00Z');
    const out = groupSessions([g, g], { pinned: [PROJ, 'E:\\empty'], generalDir: GENERAL });
    expect(out.projects).toEqual({ [wsKey(PROJ)]: [], [wsKey('E:\\empty')]: [] });
    expect(out.recent).toHaveLength(1);
  });

  it('with the general folder still unknown, its chats show as a folder named "general"', () => {
    const g = row(GENERAL, '2026-12-20T10:00:00Z');
    expect(groupSessions([g], { pinned: [], generalDir: '' }).recent[0]).toEqual({ session: g, kind: 'folder', folder: 'general' });
  });
});

describe('previewText', () => {
  it('prefers name, generatedName, title, first prompt, then the cache', () => {
    expect(previewText({ name: 'Tên', title: 't', firstUserPrompt: 'p' })).toBe('Tên');
    expect(previewText({ generatedName: 'Gen', title: 't' })).toBe('Gen');
    expect(previewText({ title: 't', firstUserPrompt: 'p' })).toBe('t');
    expect(previewText({ firstUserPrompt: 'p' })).toBe('p');
    expect(previewText({}, { title: 'ct', firstPrompt: 'cp' })).toBe('ct');
    expect(previewText({ name: '  ' }, { title: null, firstPrompt: 'cp' })).toBe('cp');
    expect(previewText({}, null)).toBeNull();
  });

  it('hasOwnPreview only looks at the row', () => {
    expect(hasOwnPreview({ title: 'x' })).toBe(true);
    expect(hasOwnPreview({})).toBe(false);
  });
});
