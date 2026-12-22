import { useEffect, useRef, useState } from 'react';
import type { Session } from '../../shared/msp/msp';
import { muse } from '../api';
import { accountStateLabel, baseName, profileName, relTime, samePath, sessionTitle } from '../format';
import {
  addWorkspace,
  confirmDeleteSessions,
  exportSession,
  forkSession,
  loadWorkspace,
  newDraft,
  OTHER_WS,
  openExplorer,
  openInTerminal,
  openSession,
  pickProject,
  refreshSessions,
  removeWorkspace,
  setExplorerOpen,
  setSelection,
  openPopup,
  setState,
  showHome,
  sideChat,
  toggleSelected,
  toggleWorkspace,
  useStore,
  wsKey,
  type Popup,
} from '../store';
import { collectWorkflows } from '../workflows';
import { useCapability } from '../capabilities';
import type { MethodSupport } from '../../shared/capabilities';
import { Dropdown, type MenuItem } from './Menu';
import { Logo } from './Logo';
import { initials } from './ui';
import { IconChevron, IconFiles, IconMore, IconPlus, IconRefresh, IconSearch, IconSettings, IconTaskList, IconWorkflow } from './Icons';

/** Stable empty value: a store selector must not return a fresh [] on every call. */
const NO_WORKSPACES: string[] = [];

/** Menu props of an item whose MSP method the connected CLI does not serve. */
function unsupported(sup: MethodSupport): Pick<MenuItem, 'disabled' | 'hint' | 'title'> {
  return sup.available ? {} : { disabled: true, hint: 'không hỗ trợ', title: sup.reason };
}

function SessionRow({ s, showWorkspace }: { s: Session; showWorkspace?: boolean }) {
  const activeId = useStore((st) => st.activeId);
  const onChat = useStore((st) => st.activeView === 'chat');
  const open = useStore((st) => st.tabs.some((t) => t.sessionId === s.sessionId));
  const selection = useStore((st) => st.selection);
  const hostReady = useStore((st) => st.host.status === 'ready');
  const fork = useCapability('session/fork');
  const side = useCapability('session/sideChat');
  const rename = useCapability('session/rename');
  const pinned = useStore((st) => (st.prefs?.workspaces || []).some((w) => samePath(w, s.workspaceRoot)));
  const selecting = selection !== null;
  const checked = !!selection?.includes(s.sessionId);
  const running = s.status === 'running';
  const attention = !!s.attention?.length;

  const items: Array<MenuItem | 'sep'> = [
    { label: 'Mở trong tab', onClick: () => void openSession(s.sessionId) },
    { label: 'Mở trong terminal', hint: 'muse resume', onClick: () => void openInTerminal(s.sessionId) },
    { label: 'Rẽ nhánh (fork)', ...unsupported(fork), onClick: () => void forkSession(s.sessionId) },
    { label: 'Side chat', ...unsupported(side), onClick: () => void sideChat(s.sessionId) },
    {
      label: 'Đổi tên…',
      // Before the host is ready there is no grant to rename with.
      ...(hostReady ? unsupported(rename) : { disabled: true, hint: 'CLI chưa sẵn sàng' }),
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
  const sub = [relTime(s.lastActivityAt || s.updatedAt), showWorkspace && s.workspaceRoot ? baseName(s.workspaceRoot) : '', s.turnCount ? `${s.turnCount} lượt` : '', attention ? 'cần xử lý' : ''].filter(Boolean).join(' · ');
  const state = running ? 'running' : attention ? 'attention' : '';

  return (
    <div
      className={`session-row ${onChat && s.sessionId === activeId ? 'active' : ''} ${open ? 'open' : ''} ${checked ? 'checked' : ''}`}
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
      title={`${sessionTitle(s)}\n${sub}`}
    >
      {selecting ? (
        <input type="checkbox" className="row-check" checked={checked} readOnly tabIndex={-1} aria-label="Chọn" />
      ) : (
        <span className={`dot ${state}`} aria-label={running ? 'đang chạy' : attention ? 'cần xử lý' : undefined} />
      )}
      <div className="session-meta">
        <div className="session-title">{sessionTitle(s)}</div>
        {showWorkspace && s.workspaceRoot && <div className="session-sub">{baseName(s.workspaceRoot)}</div>}
      </div>
      {!selecting && <Dropdown iconOnly align="right" className="row-menu" title="Thao tác" trigger={<IconMore size={15} />} items={items} />}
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
    <section className={`ws-group ${expanded ? 'expanded' : ''} ${!isOther && samePath(activeWs, ws) ? 'current' : ''}`}>
      <div className="ws-head">
        <button className="ws-toggle" onClick={() => void toggleWorkspace(ws)} aria-expanded={expanded} title={isOther ? 'Session ở các thư mục chưa ghim' : ws}>
          <IconChevron size={14} className={`chev ${expanded ? 'down' : ''}`} />
          <span className="ws-name">{isOther ? 'Khác' : baseName(ws)}</span>
          {runningCount > 0 && <span className="dot running" title={`${runningCount} đang chạy`} />}
        </button>
        {!isOther && (
          <button className="icon-btn tiny" title="Session mới trong dự án này" aria-label={`Session mới trong ${baseName(ws)}`} onClick={() => newDraft(ws)} disabled={!hostReady || selection !== null}>
            <IconPlus size={14} />
          </button>
        )}
        <Dropdown iconOnly align="right" className="ws-menu" title="Thao tác dự án" trigger={<IconMore size={14} />} items={menu} />
      </div>
      {expanded && (
        <div className="ws-body">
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

/** Opens a popup (Workflows, Tác vụ nền) on top of Home or the chat. */
function NavItem({ popup, label, icon, count }: { popup: Exclude<Popup, null>; label: string; icon: React.ReactNode; count?: number }) {
  const on = useStore((s) => s.popup === popup);
  return (
    <button className={`nav-item ${on ? 'on' : ''}`} aria-haspopup="dialog" aria-expanded={on} onClick={() => openPopup(popup)}>
      {icon}
      <span className="nav-label">{label}</span>
      {count ? (
        <span className="nav-count" aria-label={`${count} mục`}>
          {count}
        </span>
      ) : null}
    </button>
  );
}

/** File Explorer lives on the right of the chat; this toggles it. */
function ExplorerNavItem() {
  const on = useStore((s) => s.activeView === 'chat' && (s.prefs?.explorerOpen ?? true));
  return (
    <button
      className={`nav-item ${on ? 'on' : ''}`}
      aria-pressed={on}
      title="File Explorer bên phải khung chat (Ctrl+Shift+E)"
      onClick={() => (on ? setExplorerOpen(false) : openExplorer())}
    >
      <IconFiles size={18} />
      <span className="nav-label">File Explorer</span>
      <kbd className="kbd-hint">Ctrl⇧E</kbd>
    </button>
  );
}

/** The account in one place: opens Hồ sơ; gear opens Settings. */
function ProfileCard() {
  const account = useStore((s) => s.account);
  const displayName = useStore((s) => s.prefs?.displayName ?? '');
  // The tier's display name from usage/refresh; `usage.tier` is an id, not for display.
  const tier = useStore((s) => s.usageTierName || '');
  const hostReady = useStore((s) => s.host.status === 'ready');
  const activeId = useStore((s) => s.activeId);
  const name = profileName(displayName, account?.label) || 'Hồ sơ';
  const line = [tier, account ? accountStateLabel(account.state) : hostReady ? 'đang kiểm tra…' : 'chưa kết nối'].filter(Boolean).join(' · ');
  return (
    <div className="profile-card">
      <button className="profile-main" onClick={() => setState({ modal: { kind: 'profile' } })} title="Hồ sơ: tài khoản, gói, hạn mức, tên hiển thị">
        <span className="avatar" aria-hidden="true">
          {initials(name)}
        </span>
        <span className="profile-text">
          <span className="profile-name">{name}</span>
          <small>{line}</small>
        </span>
      </button>
      <Dropdown
        iconOnly
        up
        align="right"
        className="profile-menu"
        title="Thêm"
        trigger={<IconMore size={15} />}
        items={[
          { label: 'Hồ sơ…', onClick: () => setState({ modal: { kind: 'profile' } }) },
          { label: 'Trợ giúp & danh sách lệnh', onClick: () => setState({ modal: { kind: 'help' } }) },
          { label: 'Mở muse trong terminal', disabled: !hostReady, onClick: () => void openInTerminal(activeId) },
        ]}
      />
      <button className="icon-btn" title="Cài đặt" aria-label="Cài đặt" onClick={() => setState({ modal: { kind: 'settings' } })}>
        <IconSettings />
      </button>
    </div>
  );
}

export function Sidebar() {
  const workspaces = useStore((s) => s.prefs?.workspaces ?? NO_WORKSPACES);
  const hostReady = useStore((s) => s.host.status === 'ready');
  const runningWorkflows = useStore((s) => collectWorkflows(s.views, s.sessions).filter((w) => w.active).length);
  const taskCount = useStore((s) => s.taskRows.length);
  const onHome = useStore((s) => s.activeView === 'home');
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
    <aside className="sidebar" aria-label="Điều hướng, dự án và session">
      <button className={`brand ${onHome ? 'on' : ''}`} onClick={showHome} aria-label="Muse Desktop: về Trang chủ" title="Trang chủ">
        <Logo size={34} />
        <span>Muse Desktop</span>
      </button>

      <nav className="nav" aria-label="Lối tắt">
        <NavItem popup="workflows" label="Workflows" icon={<IconWorkflow size={18} />} count={runningWorkflows} />
        <NavItem popup="tasks" label="Tác vụ nền" icon={<IconTaskList size={18} />} count={taskCount} />
        <ExplorerNavItem />
      </nav>

      <div className="sidebar-tools">
        <button className="btn block new-session" onClick={() => newDraft()} disabled={!hostReady || !workspaces.length} title="Cuộc trò chuyện mới trong dự án hiện tại (Ctrl+T)">
          <IconPlus /> Cuộc trò chuyện mới
          <kbd className="kbd-hint">Ctrl T</kbd>
        </button>
        <div className="search">
          <IconSearch />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm session theo tên" aria-label="Tìm session" />
        </div>
      </div>

      <div className="section-head">
        <span className="group-label">Dự án</span>
        <span className="row">
          <button className="icon-btn tiny" title="Làm mới (đọc từ Muse CLI)" aria-label="Làm mới danh sách session" onClick={() => void refreshSessions()} disabled={!hostReady}>
            <IconRefresh size={14} />
          </button>
          <button className="icon-btn tiny" title="Thêm dự án (chọn thư mục)" aria-label="Thêm dự án" onClick={() => void pickProject()}>
            <IconPlus size={14} />
          </button>
        </span>
      </div>

      <nav className="session-list" aria-label="Dự án">
        {workspaces.length === 0 && (
          <div className="ws-onboard">
            <p className="small muted">Thêm thư mục dự án để bắt đầu. Mỗi dự án có danh sách session riêng; Muse CLI luôn làm việc trong đúng thư mục đó.</p>
            <button className="btn block" onClick={() => void pickProject()}>
              <IconPlus /> Thêm dự án…
            </button>
          </div>
        )}
        {workspaces.map((w) => (
          <WorkspaceGroup key={wsKey(w)} ws={w} />
        ))}
        {hostReady && <WorkspaceGroup ws={OTHER_WS} />}
      </nav>

      <SelectionBar />
      <ProfileCard />
    </aside>
  );
}
