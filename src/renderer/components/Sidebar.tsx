import { useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '../../shared/msp/msp';
import { muse } from '../api';
import { accountStateLabel, baseName, profileName, relTime, samePath, sessionTitle } from '../format';
import {
  addWorkspace,
  confirmDeleteSessions,
  exportSession,
  forkSession,
  getState,
  loadWorkspace,
  newDraft,
  openInTerminal,
  openPopup,
  openSession,
  pickProject,
  RECENT_KEY,
  refreshSessions,
  removeWorkspace,
  setSelection,
  setState,
  showHome,
  sideChat,
  toggleSelected,
  toggleWorkspace,
  updatePrefs,
  useStore,
  wsKey,
  type Popup,
} from '../store';
import { groupSessions, previewText } from '../session-groups';
import { collectWorkflows } from '../workflows';
import { useCapability } from '../capabilities';
import type { MethodSupport } from '../../shared/capabilities';
import { orderProjects, PROJECT_ICON_LABEL, PROJECT_ICONS, type ProjectIcon, type ProjectStat } from '../../shared/project-icon';
import { ContextMenu, Dropdown, useContextMenu, type MenuEntry, type MenuItem } from './Menu';
import { Dialog } from './Dialog';
import { Logo } from './Logo';
import { NewChatButton } from './NewChatPopover';
import { initials } from './ui';
import { IconChevron, IconFilter, IconFolder, IconHistory, IconLibrary, IconMore, IconPlus, IconRefresh, IconSettings, IconSpark, IconTaskList, IconTrash, IconWorkflow, ProjectGlyph } from './Icons';

/** Stable empty values: a store selector must not return a fresh [] on every call. */
const NO_WORKSPACES: string[] = [];
const NO_IDS: string[] = [];

/** Menu props of an item whose MSP method the connected CLI does not serve. */
function unsupported(sup: MethodSupport): Pick<MenuItem, 'disabled' | 'hint' | 'title'> {
  return sup.available ? {} : { disabled: true, hint: 'không hỗ trợ', title: sup.reason };
}

/**
 * One session in the sidebar. The text is the row's own name/title/first
 * prompt, else the cached preview, else the first message of an open view.
 * `recent`: "Gần đây" row (relative time, folder badge for unpinned folders).
 */
function SessionRow({ s, recent, badge }: { s: Session; recent?: boolean; badge?: string }) {
  const activeId = useStore((st) => st.activeId);
  const onChat = useStore((st) => st.activeView === 'chat');
  const open = useStore((st) => st.tabs.some((t) => t.sessionId === s.sessionId));
  const selection = useStore((st) => st.selection);
  const hostReady = useStore((st) => st.host.status === 'ready');
  const cached = useStore((st) => st.previews[s.sessionId]);
  const viewPrompt = useStore((st) => {
    const v = st.views[s.sessionId];
    return v ? v.order.map((k) => v.items[k]).find((i) => i?.kind === 'userMessage')?.text : undefined;
  });
  const fork = useCapability('session/fork');
  const side = useCapability('session/sideChat');
  const rename = useCapability('session/rename');
  const pinned = useStore((st) => (st.prefs?.workspaces || []).some((w) => samePath(w, s.workspaceRoot)));
  const isGeneral = useStore((st) => !s.workspaceRoot || wsKey(s.workspaceRoot) === wsKey(st.generalDir));
  const selecting = selection !== null;
  const checked = !!selection?.includes(s.sessionId);
  const running = s.status === 'running';
  const attention = !!s.attention?.length;
  const title = sessionTitle({ firstUserPrompt: previewText(s, cached) ?? viewPrompt ?? '' });
  const when = relTime(s.lastActivityAt || s.updatedAt);
  const ctx = useContextMenu();

  const items: MenuEntry[] = [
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
  // A folder that is not pinned (never the general chat folder) can become a project.
  if (!pinned && !isGeneral && s.workspaceRoot) items.push({ label: 'Ghim thành dự án', hint: baseName(s.workspaceRoot), onClick: () => void addWorkspace(s.workspaceRoot!, false) });
  items.push('sep', { label: 'Xoá session…', danger: true, disabled: running, hint: running ? 'đang chạy' : 'vào Thùng rác', onClick: () => confirmDeleteSessions([s.sessionId]) });

  const activate = () => (selecting ? toggleSelected(s.sessionId) : void openSession(s.sessionId));
  const sub = [when, badge ? `thư mục ${badge}` : '', s.turnCount ? `${s.turnCount} lượt` : '', attention ? 'cần xử lý' : ''].filter(Boolean).join(' · ');
  const state = running ? 'running' : attention ? 'attention' : '';

  return (
    <div
      className={`session-row ${onChat && s.sessionId === activeId ? 'active' : ''} ${open ? 'open' : ''} ${checked ? 'checked' : ''}`}
      role="button"
      tabIndex={0}
      aria-pressed={selecting ? checked : undefined}
      onClick={activate}
      onAuxClick={(e) => e.button === 1 && void openSession(s.sessionId)}
      onContextMenu={selecting ? undefined : ctx.onContextMenu}
      onKeyDown={(e) => {
        if (!selecting && ctx.onKey(e)) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activate();
        }
        if (e.key === 'Delete' && !running) confirmDeleteSessions([s.sessionId]);
      }}
      title={`${title}\n${sub}${s.workspaceRoot ? `\n${s.workspaceRoot}` : ''}`}
    >
      {selecting ? (
        <input type="checkbox" className="row-check" checked={checked} readOnly tabIndex={-1} aria-label="Chọn" />
      ) : (
        <span className={`dot ${state}`} aria-label={running ? 'đang chạy' : attention ? 'cần xử lý' : undefined} />
      )}
      <div className="session-meta">
        <div className="session-title">{title}</div>
        {recent && (
          <div className="session-sub recent-sub">
            {badge && (
              <span className="folder-badge" data-testid="folder-badge">
                <IconFolder size={11} />
                {badge}
              </span>
            )}
            <span>{when}</span>
          </div>
        )}
      </div>
      {!selecting && <Dropdown iconOnly align="right" className="row-menu" title="Thao tác" trigger={<IconMore size={15} />} items={items} />}
      {ctx.at && <ContextMenu x={ctx.at.x} y={ctx.at.y} items={items} label="Thao tác cuộc trò chuyện" onClose={ctx.close} />}
    </div>
  );
}

/** Icons detected per project in this run (fs:projectIcon reads the top level once). */
const detectedIcons = new Map<string, ProjectIcon>();

/** The icon a project shows: the one chosen with "Đổi biểu tượng", else the detected one. */
function useProjectIcon(ws: string): { icon: ProjectIcon; detected: ProjectIcon; chosen: ProjectIcon | null } {
  const key = wsKey(ws);
  const chosen = useStore((s) => {
    const icons = s.prefs?.projectIcons;
    if (!icons) return null;
    const hit = Object.keys(icons).find((p) => wsKey(p) === key);
    return hit ? icons[hit] : null;
  });
  const [detected, setDetected] = useState<ProjectIcon>(() => detectedIcons.get(key) ?? 'folder');
  useEffect(() => {
    const known = detectedIcons.get(key);
    if (known) return setDetected(known);
    let live = true;
    void muse.fs.projectIcon(ws).then((icon) => {
      detectedIcons.set(key, icon);
      if (live) setDetected(icon);
    });
    return () => {
      live = false;
    };
  }, [key, ws]);
  return { icon: chosen ?? detected, detected, chosen };
}

/** Saves (or with null clears) the icon chosen for a project in userSettings.json. */
function chooseIcon(ws: string, icon: ProjectIcon | null): void {
  const cur = getState().prefs?.projectIcons ?? {};
  const next: Record<string, ProjectIcon> = {};
  for (const [p, id] of Object.entries(cur)) if (wsKey(p) !== wsKey(ws)) next[p] = id;
  if (icon) next[ws] = icon;
  void updatePrefs({ projectIcons: next });
}

/** "Đổi biểu tượng": the icon grid of one project. */
function IconPicker({ ws, onClose }: { ws: string; onClose: () => void }) {
  const { icon, detected, chosen } = useProjectIcon(ws);
  return (
    <Dialog title={`Đổi biểu tượng: ${baseName(ws)}`} open onClose={onClose} size="sm" className="icon-picker">
      <div className="icon-grid" role="group" aria-label="Biểu tượng">
        {PROJECT_ICONS.map((id) => (
          <button
            key={id}
            type="button"
            className={`icon-choice ${icon === id ? 'on' : ''}`}
            aria-pressed={icon === id}
            data-icon={id}
            onClick={() => {
              chooseIcon(ws, id);
              onClose();
            }}
          >
            <span className="project-icon" data-icon={id} aria-hidden="true">
              <ProjectGlyph id={id} size={20} />
            </span>
            <span>{PROJECT_ICON_LABEL[id]}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        className="btn block small icon-auto"
        disabled={!chosen}
        onClick={() => {
          chooseIcon(ws, null);
          onClose();
        }}
      >
        Tự nhận diện ({PROJECT_ICON_LABEL[detected]})
      </button>
    </Dialog>
  );
}

function WorkspaceGroup({ ws }: { ws: string }) {
  const key = wsKey(ws);
  const list = useStore((s) => s.wsLists[key]);
  const expanded = useStore((s) => (s.prefs?.expandedProjects || []).some((p) => wsKey(p) === key));
  const sessions = useStore((s) => s.sessions);
  const activeWs = useStore((s) => s.project);
  const hostReady = useStore((s) => s.host.status === 'ready');
  const selection = useStore((s) => s.selection);
  const { icon } = useProjectIcon(ws);
  const ctx = useContextMenu();
  const [picking, setPicking] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const rows = (list?.ids || []).map((id) => sessions.find((x) => x.sessionId === id)).filter((x): x is Session => !!x);
  const runningCount = rows.filter((r) => r.status === 'running').length;

  const menu: MenuEntry[] = [
    { label: 'Cuộc trò chuyện mới ở đây', disabled: !hostReady, onClick: () => newDraft({ project: ws }) },
    { label: 'Đổi biểu tượng…', onClick: () => setPicking(true) },
    { label: 'Mở muse trong terminal ở đây', onClick: () => void muse.cli.openTerminal({ cwd: ws, args: [] }) },
    { label: 'Hiện thư mục trong Explorer', onClick: () => void muse.shell.showItemInFolder(ws) },
    { label: 'Copy đường dẫn', onClick: () => void muse.shell.copy(ws) },
    'sep',
    { label: 'Làm mới', disabled: !hostReady, onClick: () => void loadWorkspace(ws) },
    { label: 'Chọn nhiều để xoá', disabled: !rows.length, onClick: () => setSelection([]) },
    'sep',
    { label: 'Bỏ ghim (không xoá gì)', onClick: () => void removeWorkspace(ws) },
  ];

  return (
    <section className={`ws-group ${expanded ? 'expanded' : ''} ${samePath(activeWs, ws) ? 'current' : ''}`} data-project={ws}>
      <div className="ws-head" onContextMenu={ctx.onContextMenu}>
        <button ref={toggleRef} className="ws-toggle" onClick={() => void toggleWorkspace(ws)} onKeyDown={ctx.onKey} aria-expanded={expanded} title={ws}>
          <span className="project-icon" data-icon={icon} aria-hidden="true">
            <ProjectGlyph id={icon} size={16} />
          </span>
          <span className="ws-name">{baseName(ws)}</span>
          {runningCount > 0 && <span className="dot running" title={`${runningCount} đang chạy`} />}
          <IconChevron size={12} className={`chev ${expanded ? 'down' : ''}`} />
        </button>
        <button className="icon-btn tiny" title="Cuộc trò chuyện mới trong dự án này" aria-label={`Cuộc trò chuyện mới trong ${baseName(ws)}`} onClick={() => newDraft({ project: ws })} disabled={!hostReady || selection !== null}>
          <IconPlus size={14} />
        </button>
        <Dropdown iconOnly align="right" className="ws-menu" title="Thao tác dự án" trigger={<IconMore size={14} />} items={menu} />
      </div>
      {ctx.at && <ContextMenu x={ctx.at.x} y={ctx.at.y} items={menu} label={`Thao tác dự án ${baseName(ws)}`} onClose={ctx.close} />}
      {picking && (
        <IconPicker
          ws={ws}
          onClose={() => {
            setPicking(false);
            toggleRef.current?.focus();
          }}
        />
      )}
      {expanded && (
        <div className="ws-body">
          {list?.error && <div className="error-text small pad">{list.error}</div>}
          {list?.loaded && rows.length === 0 && !list.error && <div className="muted small ws-empty">Không có cuộc trò chuyện nào</div>}
          {rows.map((s) => (
            <SessionRow key={s.sessionId} s={s} />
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

/** "Gần đây" (NAV-03): chats without a project (no badge) and chats of folders that are not pinned (folder badge). */
function RecentGroup() {
  const list = useStore((s) => s.wsLists[RECENT_KEY]);
  const sessions = useStore((s) => s.sessions);
  const pinned = useStore((s) => s.prefs?.workspaces ?? NO_WORKSPACES);
  const generalDir = useStore((s) => s.generalDir);
  const deleted = useStore((s) => s.deleted);
  const analysisDir = useStore((s) => s.analysisDir);
  const ids = list?.ids ?? NO_IDS;
  const rows = useMemo(() => {
    const found = ids.map((id) => sessions.find((x) => x.sessionId === id)).filter((x): x is Session => !!x);
    // Hidden analysis sessions (LIB-03) never show.
    return groupSessions(found, { pinned, generalDir, deleted, hiddenRoots: analysisDir ? [analysisDir] : [] }).recent;
  }, [ids, sessions, pinned, generalDir, deleted, analysisDir]);

  return (
    <section className="recent-group" aria-labelledby="recent-head">
      <div className="section-head">
        <span className="group-label" id="recent-head">
          Gần đây
        </span>
        <span className="row">
          <button className="icon-btn tiny" title="Làm mới Gần đây" aria-label="Làm mới Gần đây" onClick={() => void loadWorkspace(RECENT_KEY)} disabled={list?.loading}>
            <IconRefresh size={14} />
          </button>
          <Dropdown
            iconOnly
            align="right"
            className="ws-menu"
            title="Thao tác Gần đây"
            trigger={<IconMore size={14} />}
            items={[{ label: 'Chọn nhiều để xoá', disabled: !rows.length, onClick: () => setSelection([]) }]}
          />
        </span>
      </div>
      {list?.error && <div className="error-text small pad">{list.error}</div>}
      {list?.loaded && rows.length === 0 && !list.error && <div className="muted small ws-empty">Không có cuộc trò chuyện nào</div>}
      {rows.map((r) => (
        <SessionRow key={r.session.sessionId} s={r.session} recent badge={r.kind === 'folder' ? r.folder : undefined} />
      ))}
      {list?.cursor && (
        <button className="btn ghost block small" onClick={() => void loadWorkspace(RECENT_KEY, true)} disabled={list.loading}>
          Tải thêm
        </button>
      )}
      {list?.loading && <div className="muted small ws-empty">Đang tải…</div>}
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

/** Opens a popup (Workflows, Tác vụ nền, Lịch sử) on top of Home or the chat. */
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

/** ms of an MSP timestamp (ISO string); 0 when missing or invalid. */
const ms = (v: unknown): number => (typeof v === 'number' ? v : (typeof v === 'string' && Date.parse(v)) || 0);

/**
 * "Dự án": pinned projects with their icon, collapsible (state.json), sorted
 * and filtered from its menu (userSettings.json), `+` pins a folder.
 */
function ProjectsSection() {
  const workspaces = useStore((s) => s.prefs?.workspaces ?? NO_WORKSPACES);
  const collapsed = useStore((s) => s.prefs?.projectsCollapsed ?? false);
  const sort = useStore((s) => s.prefs?.projectSort ?? 'recent');
  const hideEmpty = useStore((s) => s.prefs?.hideEmptyProjects ?? false);
  const wsLists = useStore((s) => s.wsLists);
  const sessions = useStore((s) => s.sessions);
  const hostReady = useStore((s) => s.host.status === 'ready');

  const ordered = useMemo(() => {
    const byId = new Map(sessions.map((x) => [x.sessionId, x]));
    const stats: Record<string, ProjectStat | undefined> = {};
    for (const w of workspaces) {
      const l = wsLists[wsKey(w)];
      if (!l?.loaded) continue;
      let last = 0;
      for (const id of l.ids) {
        const row = byId.get(id);
        last = Math.max(last, ms(row?.lastActivityAt) || ms(row?.updatedAt));
      }
      stats[w] = { count: l.ids.length, lastActivity: last };
    }
    return orderProjects(workspaces, { sort, hideEmpty }, stats);
  }, [workspaces, wsLists, sessions, sort, hideEmpty]);

  const menu: MenuEntry[] = [
    { header: 'Sắp xếp' },
    { label: 'Lần dùng gần nhất', checked: sort === 'recent', onClick: () => void updatePrefs({ projectSort: 'recent' }) },
    { label: 'Sắp xếp theo tên', checked: sort === 'name', onClick: () => void updatePrefs({ projectSort: 'name' }) },
    'sep',
    { label: 'Ẩn dự án chưa có chat', checked: hideEmpty, onClick: () => void updatePrefs({ hideEmptyProjects: !hideEmpty }) },
    'sep',
    { label: 'Làm mới danh sách', hint: 'đọc từ Muse CLI', disabled: !hostReady, onClick: () => void refreshSessions() },
  ];
  const hidden = workspaces.length - ordered.length;

  return (
    <section className={`projects-section ${collapsed ? 'collapsed' : ''}`} aria-labelledby="projects-head">
      <div className="section-head">
        <button type="button" className="section-toggle" aria-expanded={!collapsed} aria-controls="projects-body" onClick={() => void updatePrefs({ projectsCollapsed: !collapsed })}>
          <span className="group-label" id="projects-head">
            Dự án
          </span>
          <IconChevron size={12} className={`chev ${collapsed ? '' : 'down'}`} />
        </button>
        <span className="row">
          <Dropdown iconOnly align="right" className="section-menu" title="Lọc và sắp xếp dự án" trigger={<IconFilter size={14} />} items={menu} />
          <button className="icon-btn tiny" title="Thêm dự án (chọn thư mục)" aria-label="Thêm dự án" onClick={() => void pickProject()}>
            <IconPlus size={14} />
          </button>
        </span>
      </div>
      {!collapsed && (
        <div id="projects-body">
          {workspaces.length === 0 && (
            <div className="ws-onboard">
              <p className="small muted">Ghim một thư mục dự án để có danh sách riêng; Muse CLI làm việc trong đúng thư mục đó. Chat không chọn dự án nằm ở Gần đây.</p>
              <button className="btn block" onClick={() => void pickProject()}>
                <IconPlus /> Thêm dự án…
              </button>
            </div>
          )}
          {ordered.map((w) => (
            <WorkspaceGroup key={wsKey(w)} ws={w} />
          ))}
          {hidden > 0 && (
            <p className="muted small ws-hidden">
              Đang ẩn {hidden} dự án chưa có chat.{' '}
              <button type="button" className="link-btn" onClick={() => void updatePrefs({ hideEmptyProjects: false })}>
                Hiện tất cả
              </button>
            </p>
          )}
        </div>
      )}
    </section>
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

/**
 * Left menu (NAV-04/NAV-05), top-down: brand (Home), "Cuộc trò chuyện mới",
 * the popups (Workflows, Tác vụ nền, Lịch sử, Thùng rác), "Dự án", "Gần đây", account.
 * No File Explorer item: the explorer is the Right Sidebar (Ctrl+Shift+E).
 */
export function Sidebar() {
  const hostReady = useStore((s) => s.host.status === 'ready');
  const runningWorkflows = useStore((s) => collectWorkflows(s.views, s.sessions).filter((w) => w.active).length);
  const taskCount = useStore((s) => s.taskRows.length);
  const trashCount = useStore((s) => s.trash.entries.length);
  const onHome = useStore((s) => s.activeView === 'home');

  return (
    <aside className="sidebar" aria-label="Điều hướng, dự án và cuộc trò chuyện">
      <button className={`brand ${onHome ? 'on' : ''}`} onClick={showHome} aria-label="Muse Desktop: về Trang chủ" title="Trang chủ">
        <Logo size={34} />
        <span>Muse Desktop</span>
      </button>

      <div className="sidebar-tools">
        <NewChatButton wrapClass="block" className="btn block new-session" disabled={!hostReady} title="Cuộc trò chuyện mới: chọn dự án hoặc chat chung">
          <IconPlus /> Cuộc trò chuyện mới
          <kbd className="kbd-hint">Ctrl T</kbd>
        </NewChatButton>
      </div>

      <nav className="nav" aria-label="Lối tắt">
        <NavItem popup="workflows" label="Workflows" icon={<IconWorkflow size={18} />} count={runningWorkflows} />
        <NavItem popup="pipeline" label="Pipeline" icon={<IconTaskList size={18} />} />
        <NavItem popup="tasks" label="Tác vụ nền" icon={<IconTaskList size={18} />} count={taskCount} />
        <NavItem popup="history" label="Lịch sử" icon={<IconHistory size={18} />} />
        <NavItem popup="library" label="Thư viện" icon={<IconLibrary size={18} />} />
        <NavItem popup="memory" label="Memory" icon={<IconSpark size={18} />} />
        <NavItem popup="trash" label="Thùng rác" icon={<IconTrash size={18} />} count={trashCount} />
      </nav>

      <nav className="session-list" aria-label="Dự án và cuộc trò chuyện">
        <ProjectsSection />
        {hostReady && <RecentGroup />}
      </nav>

      <SelectionBar />
      <ProfileCard />
    </aside>
  );
}
