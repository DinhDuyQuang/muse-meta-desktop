import { shell } from 'electron';
import { existsSync, readdirSync, renameSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import type { TrashRequest, TrashResult } from '../shared/ipc';
import { UUID_RE } from '../shared/uuid';

/**
 * Deleting a session.
 *
 * Muse Code CLI 1.4.10 has no delete/archive command (verified: no such MSP
 * method, CLI subcommand or TUI action). A stored session is one directory,
 * `<museHome>\sessions\YYYY\MM\DD\<id>\` (log, locks, subagent children), plus
 * a derived view cache `<museHome>\sessions\.msp-view-*\<id>\`. Verified on an
 * isolated muse home: once the directory is gone the CLI answers
 * `sessionNotFound` and drops it from `session/list` after a host restart;
 * other sessions are unaffected.
 *
 * So "delete" = move those directories to the Windows Recycle Bin, which the
 * user can restore from. Guards:
 *  - the path must be exactly the directory the CLI reported for that id,
 *    inside the CLI's sessions root (never anything else);
 *  - a rename probe detects a session held open by another muse process
 *    (e.g. a terminal), which is then refused instead of deleted.
 */
export async function trashSession(req: TrashRequest, museHome: string | undefined): Promise<TrashResult> {
  if (!museHome) return { ok: false, reason: 'failed', error: 'Muse CLI chưa sẵn sàng.' };
  const id = String(req?.sessionId || '');
  if (!UUID_RE.test(id) || typeof req.logPath !== 'string' || !req.logPath) return { ok: false, reason: 'invalid', error: 'Session không hợp lệ.' };

  const root = resolve(museHome, 'sessions');
  const dir = resolve(dirname(req.logPath));
  const rel = relative(root, dir);
  const inside = rel && !rel.startsWith('..') && !rel.includes(`..${sep}`) && !/^[a-zA-Z]:/.test(rel);
  if (!inside || basename(dir).toLowerCase() !== id.toLowerCase() || basename(req.logPath) !== 'session.jsonl') {
    return { ok: false, reason: 'invalid', error: 'Đường dẫn session không nằm trong thư mục session của Muse CLI.' };
  }
  if (!existsSync(dir)) return { ok: false, reason: 'notFound', error: 'Session không còn trên đĩa.' };
  if (!statSync(dir).isDirectory()) return { ok: false, reason: 'invalid', error: 'Đường dẫn session không phải thư mục.' };

  // In-use probe: Windows refuses to rename a directory with open handles.
  // A freshly started `muse serve` briefly opens every session directory
  // (startup maintenance), so retry for a few seconds before concluding that
  // another muse process really holds this session (verified on an isolated
  // muse home: the transient lock clears within the first index read).
  const probe = `${dir}.muse-desktop-probe`;
  let renamed = false;
  for (let attempt = 0; attempt < 20 && !renamed; attempt++) {
    try {
      renameSync(dir, probe);
      renamed = true;
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code !== 'EBUSY' && code !== 'EPERM' && code !== 'EACCES') return { ok: false, reason: 'failed', error: (e as Error).message };
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  if (!renamed) {
    return { ok: false, reason: 'inUse', error: 'Session đang được một tiến trình Muse khác mở (ví dụ terminal). Hãy đóng nó trước.' };
  }
  try {
    renameSync(probe, dir);
  } catch (e) {
    return { ok: false, reason: 'failed', error: `Không khôi phục được tên thư mục sau khi kiểm tra: ${(e as Error).message}` };
  }

  try {
    await shell.trashItem(dir);
  } catch (e) {
    return { ok: false, reason: 'failed', error: (e as Error).message };
  }

  // Derived view cache (best effort; the CLI rebuilds it if ever needed).
  try {
    for (const entry of readdirSync(root)) {
      if (!entry.startsWith('.msp-view-')) continue;
      const cache = join(root, entry, id);
      if (existsSync(cache)) await shell.trashItem(cache).catch(() => undefined);
    }
  } catch {
    /* ignore */
  }
  return { ok: true };
}
