import { useEffect, useState } from 'react';
import type { TrashEntry } from '../../shared/ipc';
import { baseName, relTime, sessionTitle } from '../format';
import { confirmEmptyTrash, confirmPurgeTrash, loadTrash, restoreFromTrash, useStore } from '../store';
import { IconChat, IconFolder, IconRefresh, IconRestore, IconTrash } from './Icons';

const DAY = 24 * 60 * 60_000;

/** Where the chat belonged, as a badge: Chat chung, the project's name, or the folder's name. */
function scopeLabel(e: TrashEntry): { kind: 'general' | 'project' | 'folder'; text: string; title?: string } {
  if (e.scope.kind === 'general') return { kind: 'general', text: 'Chat chung' };
  return { kind: e.scope.kind, text: baseName(e.scope.path), title: e.scope.path };
}

function daysLeft(expiresAt: string): string {
  const ms = Date.parse(expiresAt) - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return 'tự xoá ở lần dọn tới';
  return `tự xoá sau ${Math.ceil(ms / DAY)} ngày`;
}

function TrashRow({ e, busy, onRestore }: { e: TrashEntry; busy: boolean; onRestore: () => void }) {
  const title = sessionTitle({ firstUserPrompt: e.title }) || 'Cuộc trò chuyện không tên';
  const place = scopeLabel(e);
  const soon = Date.parse(e.expiresAt) - Date.now() < DAY;
  return (
    <li className="trash-row" data-entry={e.id}>
      <span className="history-icon" aria-hidden="true">
        {place.kind === 'general' ? <IconChat size={15} /> : <IconFolder size={15} />}
      </span>
      <span className="history-main">
        <span className="history-title" title={e.title || undefined}>
          {title}
        </span>
        <span className="history-sub">
          <span className={`history-place ${place.kind}`} title={place.title}>
            {place.text}
          </span>
          <time dateTime={e.deletedAt} title={new Date(e.deletedAt).toLocaleString('vi-VN')}>
            Đã xoá {relTime(e.deletedAt)}
          </time>
          <span className={`trash-left ${soon ? 'soon' : ''}`} title={`Xoá vĩnh viễn lúc ${new Date(e.expiresAt).toLocaleString('vi-VN')}`}>
            {daysLeft(e.expiresAt)}
          </span>
        </span>
      </span>
      <span className="trash-actions">
        <button type="button" className="btn small" disabled={busy} aria-label={`Khôi phục: ${title}`} onClick={onRestore}>
          <IconRestore size={14} /> Khôi phục
        </button>
        <button type="button" className="btn small danger" disabled={busy} aria-label={`Xoá vĩnh viễn: ${title}`} onClick={() => confirmPurgeTrash(e)}>
          Xoá vĩnh viễn
        </button>
      </span>
    </li>
  );
}

/**
 * "Thùng rác" popup body (STORE-01): chats deleted from the sidebar stay here
 * 7 days, then main deletes them for good. Khôi phục moves the session folder
 * back; Xoá vĩnh viễn and Dọn sạch thùng rác always ask first and say the data
 * cannot be restored.
 */
export function TrashView() {
  const open = useStore((s) => s.popup === 'trash');
  const trash = useStore((s) => s.trash);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (open) void loadTrash();
  }, [open]);

  const count = trash.entries.length;
  const restore = async (e: TrashEntry) => {
    setBusy(e.id);
    try {
      await restoreFromTrash(e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="trash">
      <div className="trash-bar">
        <p className="muted small trash-note" role="status" aria-atomic="true">
          {count ? `${count} cuộc trò chuyện trong Thùng rác · mỗi mục tự xoá vĩnh viễn sau 7 ngày` : 'Cuộc trò chuyện đã xoá nằm ở đây 7 ngày, rồi tự xoá vĩnh viễn.'}
        </p>
        <button type="button" className="icon-btn" aria-label="Làm mới Thùng rác" title="Làm mới" disabled={trash.loading} onClick={() => void loadTrash()}>
          <IconRefresh size={15} />
        </button>
        <button type="button" className="btn small danger" disabled={!count || busy !== null} onClick={confirmEmptyTrash}>
          <IconTrash size={14} /> Dọn sạch thùng rác
        </button>
      </div>

      {trash.error && (
        <div className="error-text small history-error" role="alert">
          Không đọc được Thùng rác: {trash.error}{' '}
          <button type="button" className="btn small" onClick={() => void loadTrash()}>
            Thử lại
          </button>
        </div>
      )}

      {trash.loaded && !count && !trash.error && (
        <div className="trash-empty">
          <span className="trash-empty-icon" aria-hidden="true">
            <IconTrash size={22} />
          </span>
          <strong>Thùng rác trống</strong>
          <span className="muted small">Xoá một cuộc trò chuyện ở sidebar để chuyển nó vào đây; trong 7 ngày bạn khôi phục được.</span>
        </div>
      )}

      {count > 0 && (
        <ul className="history-list trash-list" aria-label="Cuộc trò chuyện trong Thùng rác">
          {trash.entries.map((e) => (
            <TrashRow key={e.id} e={e} busy={busy === e.id} onRestore={() => void restore(e)} />
          ))}
        </ul>
      )}
      {trash.loading && !trash.loaded && <div className="muted small history-empty">Đang tải…</div>}
    </div>
  );
}
