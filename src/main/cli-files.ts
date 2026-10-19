import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CliFilesSnapshot } from '../shared/ipc';

/**
 * READ-ONLY access to the Muse CLI config directory, resolved the same way
 * the official launcher does: %XDG_CONFIG_HOME%\muse, else
 * %USERPROFILE%\.config\muse. The desktop app never writes these files;
 * settings changes go through the CLI's own `settings/write*` methods.
 */
export function cliConfigDir(): string {
  const xdg = process.env.XDG_CONFIG_HOME;
  const base = xdg && xdg.trim() ? xdg : join(process.env.USERPROFILE || process.env.HOME || '', '.config');
  return join(base, 'muse');
}

export function readCliFiles(): CliFilesSnapshot {
  const configDir = cliConfigDir();
  const settingsPath = join(configDir, 'settings.json');
  const authPath = process.env.MUSE_AUTH_PATH?.trim() || join(configDir, 'auth.json');
  let settings: Record<string, unknown> | null = null;
  const settingsExists = existsSync(settingsPath);
  if (settingsExists) {
    try {
      const parsed = JSON.parse(readFileSync(settingsPath, 'utf8'));
      if (parsed && typeof parsed === 'object') settings = parsed;
    } catch {
      settings = null;
    }
  }
  const tui = settings && typeof settings.tui === 'object' && settings.tui ? (settings.tui as Record<string, unknown>) : null;
  return {
    configDir,
    settingsPath,
    settingsExists,
    settings,
    tuiTheme: tui && typeof tui.theme === 'string' ? tui.theme : null,
    authPath,
    // Existence only. The credential file is never read by the desktop app.
    authExists: existsSync(authPath),
  };
}
