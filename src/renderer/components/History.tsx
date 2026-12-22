import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '../../shared/msp/msp';
import { read } from '../api';
import { baseName, relTime, sessionTitle } from '../format';
import { errorText, getState, hiddenRoots, openSession, rememberSessions, useStore } from '../store';
import { isHiddenRoot, previewText, wsKey } from '../session-groups';
import { IconChat, IconFolder, IconRefresh } from './Icons';

const PAGE = 50;
const NO_WS: string[] = [];

/** One scope list: ids into State.sessions, newest first as `session/list` returns them. */
interface ScopeList {
  ids: string[];
  cursor: string | null;
  loading: boolean;
  loaded: boolean;
  error?: string;
}

const EMPTY: ScopeList = { ids: [], cursor: null, loading: false, loaded: false };

/** Filter chip value: every chat, chats without a project, or one pinned project (its wsKey). */
type Scope = 'all' | 'general' | string;

/**
 * "Lịch sử" popup body: every root session, newest first, filtered by scope
 * (Tất cả / Chat chung / each pinned project). No name search (NAV-03): time
 * and the first message identify a chat. Read-only (`session/list`, paged
 * with "Tải thêm"); clicking a row opens the chat in a tab.
 */
export function HistoryView() {
  const open = useStore((s) => s.popup === 'history');
  const hostReady = useStore((s) => s.host.status === 'ready');
  const pinned = useStore((s) => s.prefs?.workspaces ?? NO_WS);
  const generalDir = useStore((s) => s.generalDir);
  const sessions = useStore((s) => s.sessions);
  const deleted = useStore((s) => s.deleted);
  const previews = useStore((s) => s.previews);
  const [scope, setScope] = useState<Scope>('all');
  const [lists, setLists] = useState<Record<string, ScopeList>>({});
  const listsRef = useRef(lists);
  listsRef.current = lists;

  const rootOf = useCallback((sc: Scope): string | undefined => (sc === 'all' ? undefined : sc === 'general' ? generalDir : pinned.find((p) => wsKey(p) === sc)), [generalDir, pinned]);

  /** `first`: replace; `more`: next page; `merge`: put new rows of the first page on top (reopen keeps pages and scroll). */
  const load = useCallback(
    async (sc: Scope, mode: 'first' | 'more' | 'merge') => {
      const cur = listsRef.current[sc] ?? EMPTY;
      if (cur.loading) return;
      const root = rootOf(sc);
      if (sc !== 'all' && !root) return;
      const patch = (p: Partial<ScopeList>) => setLists((l) => ({ ...l, [sc]: { ...(l[sc] ?? EMPTY), ...p } }));
      patch({ loading: true, error: undefined });
      const params: Record<string, unknown> = { limit: PAGE };
      if (root) params.workspaceRoot = root;
      if (mode === 'more' && cur.cursor) params.cursor = cur.cursor;
      const r = await read<{ sessions: Session[]; nextCursor: string | null }>('session/list', params);
      if (!r.ok) return patch({ loading: false, error: errorText(r.error) });
      // Hidden analysis sessions (LIB-03, `<data>/analysis`) never show.
      const hidden = hiddenRoots(getState());
      const rows = r.result.sessions.filter((x) => (!x.kind || x.kind === 'root') && !isHiddenRoot(x.workspaceRoot, hidden));
      rememberSessions(rows);
      const ids = rows.map((x) => x.sessionId);
      setLists((l) => {
        const prev = l[sc] ?? EMPTY;
        if (mode === 'more') return { ...l, [sc]: { ids: [...prev.ids, ...ids.filter((i) => !prev.ids.includes(i))], cursor: r.result.nextCursor, loading: false, loaded: true } };
        if (mode === 'merge' && prev.loaded) return { ...l, [sc]: { ...prev, ids: [...ids.filter((i) => !prev.ids.includes(i)), ...prev.ids], loading: false } };
        return { ...l, [sc]: { ids, cursor: r.result.nextCursor, loading: false, loaded: true } };
      });
    },
    [rootOf],
  );

  // A pinned project that is gone: back to "Tất cả".
  useEffect(() => {
    if (scope !== 'all' && scope !== 'general' && !pinned.some((p) => wsKey(p) === scope)) setScope('all');
  }, [pinned, scope]);

  // First open of a scope loads it; reopening the popup (or the scope) adds what is new on top.
  useEffect(() => {
    if (!open || !hostReady) return;
    void load(scope, listsRef.current[scope]?.loaded ? 'merge' : 'first');
  }, [open, hostReady, scope, load]);

  const list = lists[scope] ?? EMPTY;
  const byId = useMemo(() => new Map(sessions.map((s) => [s.sessionId, s])), [sessions]);
  const rows = list.ids.map((id) => byId.get(id)).filter((s): s is Session => !!s && !deleted.includes(s.sessionId));
  const chips: Array<{ value: Scope; label: string; title?: string }> = [
    { value: 'all', label: 'Tất cả' },
    { value: 'general', label: 'Chat chung', title: 'Cuộc trò chuyện không thuộc dự án nào' },
    ...pinned.map((p) => ({ value: wsKey(p), label: baseName(p), title: p })),
  ];

  const placeLabel = (s: Session): { kind: 'general' | 'project' | 'folder'; text: string } => {
    const key = wsKey(s.workspaceRoot);
    if (!key || key === wsKey(generalDir)) return { kind: 'general', text: 'Chat chung' };
    const proj = pinned.find((p) => wsKey(p) === key);
    return proj ? { kind: 'project', text: baseName(proj) } : { kind: 'folder', text: baseName(s.workspaceRoot || '') };
  };

  return (
    <div className="history">
      <div className="history-bar">
        <div className="chip-filter" role="group" aria-label="Lọc theo phạm vi">
          {chips.map((c) => (
            <button key={c.value} type="button" className={`filter-chip ${scope === c.value ? 'on' : ''}`} aria-pressed={scope === c.value} title={c.title} onClick={() => setScope(c.value)}>
              {c.label}
            </button>
          ))}
        </div>
        <button type="button" className="icon-btn" aria-label="Làm mới Lịch sử" title="Làm mới (đọc lại từ Muse CLI)" disabled={!hostReady || list.loading} onClick={() => void load(scope, 'first')}>
          <IconRefresh size={15} />
        </button>
      </div>

      {!hostReady && <p className="muted small">Muse CLI chưa sẵn sàng; danh sách hiện khi kết nối xong.</p>}
      {list.error && (
        <div className="error-text small history-error" role="alert">
          {list.error}{' '}
          <button type="button" className="btn small" onClick={() => void load(scope, 'first')}>
            Thử lại
          </button>
        </div>
      )}
      {list.loaded && rows.length === 0 && !list.error && <div className="muted history-empty">Không có cuộc trò chuyện nào</div>}

      <ul className="history-list" aria-label="Cuộc trò chuyện">
        {rows.map((s) => {
          const title = sessionTitle({ firstUserPrompt: previewText(s, previews[s.sessionId]) ?? '' });
          const when = s.lastActivityAt || s.updatedAt;
          const place = placeLabel(s);
          return (
            <li key={s.sessionId}>
              <button type="button" className="history-row" onClick={() => void openSession(s.sessionId)} title={`${title}${s.workspaceRoot ? `\n${s.workspaceRoot}` : ''}`}>
                <span className="history-icon" aria-hidden="true">
                  {place.kind === 'general' ? <IconChat size={15} /> : <IconFolder size={15} />}
                </span>
                <span className="history-main">
                  <span className="history-title">{title}</span>
                  <span className="history-sub">
                    <span className={`history-place ${place.kind}`}>{place.text}</span>
                    {s.turnCount ? <span>{s.turnCount} lượt</span> : null}
                  </span>
                </span>
                <time className="history-time" dateTime={when || undefined} title={when ? new Date(when).toLocaleString('vi-VN') : undefined}>
                  {relTime(when)}
                </time>
              </button>
            </li>
          );
        })}
      </ul>

      {list.cursor && (
        <button type="button" className="btn ghost block small" onClick={() => void load(scope, 'more')} disabled={list.loading}>
          Tải thêm
        </button>
      )}
      {list.loading && <div className="muted small history-empty">Đang tải…</div>}
    </div>
  );
}
