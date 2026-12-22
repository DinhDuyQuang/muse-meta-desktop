import type { Session } from '../shared/msp/msp';
import type { SessionPreview } from '../shared/ipc';
import { baseName } from './format';

/**
 * Sidebar grouping (NAV-03), pure. Pinned projects each get their own list;
 * everything else is "Gần đây": chats of the general folder (no badge) and
 * chats of folders that are not pinned (badge = folder name). There is no
 * "Khác" group any more.
 */

/** Stable key for a workspace path (case/slash-insensitive, as on Windows). */
export function wsKey(p: string | null | undefined): string {
  // `\\?\C:\…` (long-path form some CLI records use) is the same folder as `C:\…`.
  return (p || '').replace(/^[\\/]{2}\?[\\/]/, '').replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase();
}

/** `key` is `root` or inside it (both from wsKey). */
function under(key: string, root: string): boolean {
  return !!root && (key === root || key.startsWith(root + '\\'));
}

/** A session in `workspaceRoot` never shows: it is one of `hiddenRoots` or inside one (the analysis folder, LIB-03). */
export function isHiddenRoot(workspaceRoot: string | null | undefined, hiddenRoots: readonly string[]): boolean {
  const key = wsKey(workspaceRoot);
  return !!key && hiddenRoots.some((h) => under(key, wsKey(h)));
}

export interface RecentRow {
  session: Session;
  /** `general`: a chat without a project (no badge); `folder`: a folder that is not pinned. */
  kind: 'general' | 'folder';
  /** Badge text (folder name) for `folder` rows. */
  folder?: string;
}

export interface GroupOptions {
  pinned: readonly string[];
  /** `<data>/general`; empty while unknown. */
  generalDir: string;
  /** Folders whose sessions never show (e.g. the analysis folder of Task 17). */
  hiddenRoots?: readonly string[];
  /** Sessions moved to the Trash in this run. */
  deleted?: readonly string[];
}

export interface Groups {
  /** Keyed by wsKey(project), rows in input order. */
  projects: Record<string, Session[]>;
  /** Newest first (`lastActivityAt ?? updatedAt`). */
  recent: RecentRow[];
}

const when = (s: Session): number => {
  const t = Date.parse(String(s.lastActivityAt ?? s.updatedAt ?? ''));
  return Number.isFinite(t) ? t : 0;
};

/** Where one root session belongs: a pinned project key, `recent`, or nowhere (hidden/deleted/child). */
export function placeOf(s: Session, opts: GroupOptions): { project: string } | { recent: RecentRow } | null {
  if (s.kind && s.kind !== 'root') return null;
  if (opts.deleted?.includes(s.sessionId)) return null;
  const key = wsKey(s.workspaceRoot);
  if (isHiddenRoot(s.workspaceRoot, opts.hiddenRoots || [])) return null;
  const pinned = key ? opts.pinned.find((p) => wsKey(p) === key) : undefined;
  if (pinned) return { project: wsKey(pinned) };
  if (!key || key === wsKey(opts.generalDir)) return { recent: { session: s, kind: 'general' } };
  return { recent: { session: s, kind: 'folder', folder: baseName(s.workspaceRoot) } };
}

export function groupSessions(rows: readonly Session[], opts: GroupOptions): Groups {
  const projects: Record<string, Session[]> = {};
  for (const p of opts.pinned) projects[wsKey(p)] = [];
  const recent: RecentRow[] = [];
  const seen = new Set<string>();
  for (const s of rows) {
    if (seen.has(s.sessionId)) continue;
    seen.add(s.sessionId);
    const place = placeOf(s, opts);
    if (!place) continue;
    if ('project' in place) projects[place.project].push(s);
    else recent.push(place.recent);
  }
  recent.sort((a, b) => when(b.session) - when(a.session));
  return { projects, recent };
}

/**
 * Text shown for a session: its name, else the CLI title or first prompt of
 * the list row (`generatedName` only arrives through `session/nameChanged`),
 * else the cached preview (docs/cli-compat.md §1). Null when nothing is known.
 */
export function previewText(row: Pick<Session, 'name' | 'generatedName' | 'title' | 'firstUserPrompt'>, cached?: SessionPreview | null): string | null {
  const pick = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);
  return pick(row.name) ?? pick(row.generatedName) ?? pick(row.title) ?? pick(row.firstUserPrompt) ?? pick(cached?.title) ?? pick(cached?.firstPrompt);
}

/** The list row already carries a preview (no cache or `session/read` needed). */
export function hasOwnPreview(row: Pick<Session, 'name' | 'generatedName' | 'title' | 'firstUserPrompt'>): boolean {
  return previewText(row) !== null;
}
