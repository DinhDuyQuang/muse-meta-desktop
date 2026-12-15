import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CliFilesSnapshot } from '../shared/ipc';
import { CONTAINER_CONFIG_DIR, containerName, isDocker, runDocker } from './docker';

/**
 * READ-ONLY access to the Muse CLI config directory, resolved the same way
 * the official launcher does: %XDG_CONFIG_HOME%\muse, else
 * %USERPROFILE%\.config\muse. The desktop app never writes these files;
 * settings changes go through the CLI's own `settings/write*` methods.
 *
 * Docker runtime: the files live in the container's muse-config volume and
 * are read with `docker exec <container> cat …/settings.json` and
 * `test -f …/auth.json` (fixed argv; auth.json content is never read).
 */
export function cliConfigDir(): string {
  if (isDocker()) return CONTAINER_CONFIG_DIR;
  const xdg = process.env.XDG_CONFIG_HOME;
  const base = xdg && xdg.trim() ? xdg : join(process.env.USERPROFILE || process.env.HOME || '', '.config');
  return join(base, 'muse');
}

function parseSettings(text: string | null): Record<string, unknown> | null {
  if (text === null) return null;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function snapshot(configDir: string, settingsPath: string, authPath: string, text: string | null, authExists: boolean): CliFilesSnapshot {
  const settings = parseSettings(text);
  const tui = settings && typeof settings.tui === 'object' && settings.tui ? (settings.tui as Record<string, unknown>) : null;
  return {
    configDir,
    settingsPath,
    settingsExists: text !== null,
    settings,
    tuiTheme: tui && typeof tui.theme === 'string' ? tui.theme : null,
    authPath,
    // Existence only. The credential file is never read by the desktop app.
    authExists,
  };
}

let dockerCache: CliFilesSnapshot | null = null;

/** settings.json text inside the container (null when missing) and whether auth.json exists. */
async function readDockerFiles(): Promise<CliFilesSnapshot> {
  const c = containerName();
  const settingsPath = `${CONTAINER_CONFIG_DIR}/settings.json`;
  const authPath = `${CONTAINER_CONFIG_DIR}/auth.json`;
  const [s, a] = await Promise.all([runDocker(['exec', c, 'cat', settingsPath]), runDocker(['exec', c, 'test', '-f', authPath])]);
  dockerCache = snapshot(CONTAINER_CONFIG_DIR, settingsPath, authPath, s.code === 0 ? s.stdout : null, a.code === 0);
  return dockerCache;
}

/** Synchronous read (local runtime). In Docker mode: the last snapshot read from the container. */
export function readCliFiles(): CliFilesSnapshot {
  if (isDocker()) return dockerCache || snapshot(CONTAINER_CONFIG_DIR, `${CONTAINER_CONFIG_DIR}/settings.json`, `${CONTAINER_CONFIG_DIR}/auth.json`, null, false);
  const configDir = cliConfigDir();
  const settingsPath = join(configDir, 'settings.json');
  const authPath = process.env.MUSE_AUTH_PATH?.trim() || join(configDir, 'auth.json');
  let text: string | null = null;
  if (existsSync(settingsPath)) {
    try {
      text = readFileSync(settingsPath, 'utf8');
    } catch {
      text = '';
    }
  }
  return snapshot(configDir, settingsPath, authPath, text, existsSync(authPath));
}

/** Current CLI files for either runtime. */
export async function readCliFilesNow(): Promise<CliFilesSnapshot> {
  return isDocker() ? readDockerFiles() : readCliFiles();
}
