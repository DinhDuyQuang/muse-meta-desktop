import { useEffect, useRef, useState } from 'react';
import type { Session } from '../../shared/msp/msp';
import { muse } from '../api';
import { baseName, relTime, samePath, sessionTitle } from '../format';
import {
  addWorkspace,
  confirmDeleteSessions,
  exportSession,
  forkSession,
  loadWorkspace,
  newDraft,
  OTHER_WS,
  openInTerminal,
  openSession,
  pickProject,
  refreshSessions,
  removeWorkspace,
  setSelection,
  setState,
  sideChat,
  toggleSelected,
  toggleWorkspace,
  useStore,
  wsKey,
} from '../store';
import { Dropdown, type MenuItem } from './Menu';
import { IconChevron, IconFolder, IconHelp, IconMore, IconPlus, IconRefresh, IconSearch, IconSettings, IconTerminal } from './Icons';

/** Stable empty value: a store selector must not return a fresh [] on every call. */
const NO_WORKSPACES: string[] = [];

function SessionRow({ s, showWorkspace }: { s: Session; showWorkspace?: boolean }) {
  const activeId = useStore((st) => st.activeId);
  const open = useStore((st) => st.tabs.some((t) => t.sessionId === s.sessionId));
  const selection = useStore((st) => st.selection);
  const canRename = useStore((st) => (st.host.status === 'ready' ? st.host.init.grantedCapabilities.includes('sessionRename') : false));
  const pinned = useStore((st) => (st.prefs?.workspaces || []).some((w) => samePath(w, s.workspaceRoot)));
  const selecting = selection !== null;
  const checked = !!selection?.includes(s.sessionId);
  const running = s.status === 'running';

  const items: Array<MenuItem | 'sep'> = [
    { label: 'Mở trong tab', onClick: () => void openSession(s.sessionId) },
    { label: 'Mở trong terminal', hint: 'muse resume', onClick: () => void openInTerminal(s.sessionId) },
    { label: 'Rẽ nhánh (fork)', onClick: () => void forkSession(s.sessionId) },
    { label: 'Side chat', onClick: () => void sideChat(s.sessionId) },
    {
      label: 'Đổi tên…',
      disabled: !canRename,
      hint: canRename ? undefined : 'CLI chưa cấp quyền',
      onClick: () => setState({ modal: { kind: 'rename', sessionId: s.sessionId, current: s.name || '' } }),
    },
    'sep',
    { label: 'Xuất JSON…', hint: 'muse export', onClick: () => void exportSession(s.sessionId) },
    { label: 'Copy session ID', onClick: () => void muse.shell.copy(s.sessionId) },
    { label: 'Hiện log trong Explorer', disabled: !s.path, onClick: () => void muse.shell.showItemInFolder(s.path) },
  ];
  if (!pinned && s.workspaceRoot) items.push({ label: 'Ghim thư mục của session này', hint: baseName(s.workspaceRoot), onClick: () => void addWorkspace(s.workspaceRoot!, false) });
  items.push('sep', { label: 'Xoá session…', danger: true, disabled: running, hint: running ? 'đang chạy' : 'vào Thùng rác', onClick: () => confirmDeleteSessions([s.sessionId]) });

  const activate = () => (selecting ? toggleSelected(s.sessionId) : void openSession(s.sessionId));

  return (
    <div
      className={`session-row ${s.sessionId === activeId ? 'active' : ''} ${open ? 'open' : ''} ${checked ? 'checked' : ''}`}
      role="button"
      tabIndex={0}
      aria-pressed={selecting ? checked : undefined}
      onClick={activate}
      onAuxClick={(e) => e.button === 1 && void openSession(s.sessionId)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activate();
        }
        if (e.key === 'Delete' && !running) confirmDeleteSessions([s.sessionId]);
      }}
      title={sessionTitle(s)}
    >
      {selecting ? (
        <input type="checkbox" className="row-check" checked={checked} readOnly tabIndex={-1} aria-label="Chọn" />
      ) : (
        <span className={`dot ${s.status}`} aria-label={s.status} />
      )}
      <div className="session-meta">
        <div className="session-title">{sessionTitle(s)}</div>
        <div className="session-sub">
          {relTime(s.lastActivityAt || s.updatedAt)}
          {showWorkspace && s.workspaceRoot ? ` · ${baseName(s.workspaceRoot)}` : ''}
          {s.turnCount ? ` · ${s.turnCount} lượt` : ''}
          {s.attention?.length ? ' · cần xử lý' : ''}
        </div>
      </div>
      {!selecting && <Dropdown align="right" className="row-menu" title="Thao tác" trigger={<IconMore />} items={items} />}
    </div>
  );
}

function WorkspaceGroup({ ws }: { ws: string }) {
  const isOther = ws === OTHER_WS;
  const key = isOther ? OTHER_WS : wsKey(ws);
  const list = useStore((s) => s.wsLists[key]);
  const expanded = useStore((s) => (s.prefs?.expandedProjects || []).some((p) => (p === OTHER_WS ? OTHER_WS : wsKey(p)) === key));
  const sessions = useStore((s) => s.sessions);
  const activeWs = useStore((s) => s.project);
  const hostReady = useStore((s) => s.host.status === 'ready');
  const selection = useStore((s) => s.selection);
  const rows = (list?.ids || []).map((id) => sessions.find((x) => x.sessionId === id)).filter((x): x is Session => !!x);
  const runningCount = rows.filter((r) => r.status === 'running').length;

  const menu: Array<MenuItem | 'sep'> = isOther
    ? [
      { label: 'Làm mới', onClick: () => void loadWorkspace(OTHER_WS) },
      { label: 'Chọn nhiều để xoá', disabled: !rows.length, onClick: () => setSelection([]) },
    ]
    : [
      { label: 'Session mới ở đây', onClick: () => newDraft(ws) },
      { label: 'Mở muse trong terminal ở đây', onClick: () => void muse.cli.openTerminal({ cwd: ws, args: [] }) },
      { label: 'Hiện thư mục trong Explorer', onClick: () => void muse.shell.showItemInFolder(ws) },
      { label: 'Copy đường dẫn', onClick: () => void muse.shell.copy(ws) },
      'sep',
      { label: 'Làm mới', onClick: () => void loadWorkspace(ws) },
      { label: 'Chọn nhiều để xoá', disabled: !rows.length, onClick: () => setSelection([]) },
      'sep',
      { label: 'Bỏ khỏi sidebar', hint: 'không xoá gì', onClick: () => void removeWorkspace(ws) },
    ];

  return (
    <section className={`ws-group ${!isOther && samePath(activeWs, ws) ? 'current' : ''}`}>
      <div className="ws-head">
        <button className="ws-toggle" onClick={() => void toggleWorkspace(ws)} aria-expanded={expanded} title={isOther ? 'Session ở các thư mục chưa ghim' : ws}>
          <IconChevron size={13} className={`chev ${expanded ? 'down' : ''}`} />
          <IconFolder size={14} />
          <span className="ws-name">{isOther ? 'Khác' : baseName(ws)}</span>
          {runningCount > 0 && <span className="dot running" title={`${runningCount} đang chạy`} />}
        </button>
        {!isOther && (
          <button className="icon-btn tiny" title="Session mới trong dự án này" onClick={() => newDraft(ws)} disabled={!hostReady || selection !== null}>
            <IconPlus size={14} />
          </button>
        )}
        <Dropdown align="right" className="ws-menu" title="Thao tác dự án" trigger={<IconMore size={14} />} items={menu} />
      </div>
      {expanded && (
        <div className="ws-body">
          {!isOther && <div className="ws-path" title={ws}>{ws}</div>}
          {list?.error && <div className="error-text small pad">{list.error}</div>}
          {list?.loaded && rows.length === 0 && <div className="muted small ws-empty">{isOther ? 'Không có session nào ở thư mục khác.' : 'Chưa có session. Bấm + để bắt đầu.'}</div>}
          {rows.map((s) => (
            <SessionRow key={s.sessionId} s={s} showWorkspace={isOther} />
          ))}
          {list?.cursor && (
            <button className="btn ghost block small" onClick={() => void loadWorkspace(ws, true)} disabled={list.loading}>
              Tải thêm
            </button>
          )}
          {list?.loading && <div className="muted small ws-empty">Đang tải…</div>}
        </div>
      )}
    </section>
  );
}

function SelectionBar() {
  const selection = useStore((s) => s.selection);
  if (selection === null) return null;
  return (
    <div className="selection-bar" role="toolbar" aria-label="Chọn nhiều">
      <span className="small">{selection.length ? `Đã chọn ${selection.length}` : 'Bấm vào session để chọn'}</span>
      <div className="grow" />
      <button className="btn small" onClick={() => setSelection(null)}>
        Huỷ
      </button>
      <button className="btn small danger" disabled={!selection.length} onClick={() => confirmDeleteSessions(selection)}>
        Xoá {selection.length || ''}
      </button>
    </div>
  );
}

export function Sidebar() {
  const workspaces = useStore((s) => s.prefs?.workspaces ?? NO_WORKSPACES);
  const hostReady = useStore((s) => s.host.status === 'ready');
  const account = useStore((s) => s.account);
  const activeId = useStore((s) => s.activeId);
  const [q, setQ] = useState('');
  const lastQ = useRef('');

  useEffect(() => {
    if (q === lastQ.current) return;
    const t = setTimeout(() => {
      lastQ.current = q;
      setState({ search: q });
      if (hostReady) void refreshSessions();
    }, 350);
    return () => clearTimeout(t);
  }, [q, hostReady]);

  return (
    <aside className="sidebar" aria-label="Dự án và session">
      <div className="sidebar-top">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            M
          </span>
          <span>Muse Desktop</span>
        </div>
        <button className="btn primary block" onClick={() => newDraft()} disabled={!hostReady || !workspaces.length} title="Session mới trong dự án hiện tại (Ctrl+T)">
          <IconPlus /> Session mới
        </button>
      </div>

      <div className="sidebar-tools">
        <div className="search">
          <IconSearch />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo tên/tiêu đề" aria-label="Tìm session" />
        </div>
        <div className="row between">
          <span className="group-label">Dự án</span>
          <span className="row">
            <button className="icon-btn tiny" title="Làm mới (đọc từ Muse CLI)" onClick={() => void refreshSessions()} disabled={!hostReady}>
              <IconRefresh size={14} />
            </button>
            <button className="icon-btn tiny" title="Thêm dự án (chọn thư mục)" onClick={() => void pickProject()}>
              <IconPlus size={14} />
            </button>
          </span>
        </div>
      </div>

      <nav className="session-list">
        {workspaces.length === 0 && (
          <div className="ws-onboard">
            <p className="small muted">Thêm thư mục dự án để bắt đầu. Mỗi dự án có danh sách session riêng; Muse CLI luôn làm việc trong đúng thư mục đó.</p>
            <button className="btn block" onClick={() => void pickProject()}>
              <IconFolder /> Thêm dự án…
            </button>
          </div>
        )}
        {workspaces.map((w) => (
          <WorkspaceGroup key={wsKey(w)} ws={w} />
        ))}
        {hostReady && <WorkspaceGroup ws={OTHER_WS} />}
      </nav>

      <SelectionBar />

      <div className="sidebar-foot">
        <div className="account" title={account?.label || ''}>
          <span className={`dot ${account && account.state !== 'loggedOut' ? 'idle' : 'notLoaded'}`} />
          <span className="ellipsis">{account ? (account.state === 'loggedOut' ? 'Chưa đăng nhập' : account.label || account.state) : '—'}</span>
        </div>
        <button className="icon-btn" title="Mở muse trong terminal" onClick={() => void openInTerminal(activeId)} disabled={!hostReady}>
          <IconTerminal />
        </button>
        <button className="icon-btn" title="Trợ giúp & danh sách lệnh" onClick={() => setState({ modal: { kind: 'help' } })}>
          <IconHelp />
        </button>
        <button className="icon-btn" title="Cài đặt" onClick={() => setState({ modal: { kind: 'settings' } })}>
          <IconSettings />
        </button>
      </div>
    </aside>
  );
}
