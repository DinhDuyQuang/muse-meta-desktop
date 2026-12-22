import { homedir } from 'node:os';
import { posix, win32 } from 'node:path';

/**
 * Where Muse Desktop keeps its own data and temp files, outside every project
 * and outside the CLI's folders (STORE-01, TEMP-01).
 *
 * - Verification run (`MUSE_DESKTOP_USER_DATA` set): `<ud>/data`, `<ud>/temp`.
 * - Windows: `%LOCALAPPDATA%\Muse Desktop\data`, `%LOCALAPPDATA%\Muse Desktop\temp`
 *   (fallback `<home>\AppData\Local`).
 * - Other OS: `$XDG_DATA_HOME/muse-desktop` (fallback `~/.local/share/muse-desktop`)
 *   and `$XDG_CACHE_HOME/muse-desktop/temp` (fallback `~/.cache/muse-desktop/temp`).
 *
 * No `electron` import, so the unit tests run it in plain Node.
 */

export type DataKind = 'db' | 'library' | 'analysis' | 'image-versions' | 'memory' | 'rag' | 'cache' | 'trash' | 'general' | 'audit' | 'backgrounds' | 'cursors';

export const DATA_KINDS: readonly DataKind[] = ['db', 'library', 'analysis', 'image-versions', 'memory', 'rag', 'cache', 'trash', 'general', 'audit', 'backgrounds', 'cursors'];

export interface ResolvedAppPaths {
  dataRoot: string;
  tempRoot: string;
}

export interface PathInputs {
  platform: NodeJS.Platform | string;
  env: Record<string, string | undefined>;
  home: string;
}

export function resolveAppPaths({ platform, env, home }: PathInputs): ResolvedAppPaths {
  const win = platform === 'win32';
  const p = win ? win32 : posix;
  const test = env.MUSE_DESKTOP_USER_DATA?.trim();
  if (test) return { dataRoot: p.join(test, 'data'), tempRoot: p.join(test, 'temp') };
  if (win) {
    const local = env.LOCALAPPDATA?.trim() || p.join(home, 'AppData', 'Local');
    return { dataRoot: p.join(local, 'Muse Desktop', 'data'), tempRoot: p.join(local, 'Muse Desktop', 'temp') };
  }
  const data = env.XDG_DATA_HOME?.trim() || p.join(home, '.local', 'share');
  const cache = env.XDG_CACHE_HOME?.trim() || p.join(home, '.cache');
  return { dataRoot: p.join(data, 'muse-desktop'), tempRoot: p.join(cache, 'muse-desktop', 'temp') };
}

function current(): ResolvedAppPaths {
  return resolveAppPaths({ platform: process.platform, env: process.env, home: homedir() });
}

/** The data root of this process (see `resolveAppPaths`). */
export function dataRoot(): string {
  return current().dataRoot;
}

/** `<data root>/<kind>`. Callers create the folder when they need it. */
export function dataPath(kind: DataKind): string {
  const p = process.platform === 'win32' ? win32 : posix;
  return p.join(current().dataRoot, kind);
}

/** The single temp root (src/main/temp-manager.ts owns everything under it). */
export function tempRoot(): string {
  return current().tempRoot;
}
