import { useEffect, useState } from 'react';
import { baseName, sessionTitle } from '../format';
import { activateTab, closeOtherTabs, closeTab, cycleTab, getState, moveTab, newDraft, setState, showScreen, useStore, type Tab } from '../store';
import { IconContainer, IconDashboard, IconPlus, IconX } from './Icons';
import { StatusChip } from './ui';

/** The fixed first tab: not draggable, not closable. */
function DashboardTab() {
  const active = useStore((s) => s.screen === 'dashboard');
  return (
    <div role="tab" aria-selected={active} tabIndex={active ? 0 : -1} className={`tab dash ${active ? 'active' : ''}`} title="Dashboard" onClick={() => showScreen('dashboard')} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && showScreen('dashboard')}>
      <IconDashboard size={14} />
      <span className="tab-title">Dashboard</span>
    </div>
  );
}

function TabItem({ tab, index, onMenu }: { tab: Tab; index: number; onMenu: (key: string, x: number, y: number) => void }) {
  const active = useStore((s) => s.screen === 'chat' && s.activeTab === tab.key);
  const row = useStore((s) => (tab.sessionId ? s.sessions.find((x) => x.sessionId === tab.sessionId) : undefined));
  const view = useStore((s) => (tab.sessionId ? s.views[tab.sessionId] : undefined));
  const multiWs = useStore((s) => new Set(s.tabs.map((t) => t.workspace.toLowerCase())).size > 1);
  const [dragOver, setDragOver] = useState(false);

  const firstPrompt = view ? view.order.map((k) => view.items[k]).find((i) => i?.kind === 'userMessage')?.text : undefined;
  const title = tab.sessionId ? sessionTitle(row?.name || row?.title || row?.firstUserPrompt ? row : { firstUserPrompt: firstPrompt }) : 'Session mới';
  const running = !!view?.activeTurnId || row?.status === 'running';
  const attention = Object.keys(view?.approvals || {}).length + Object.keys(view?.inputs || {}).length > 0;

  return (
    <div
      role="tab"
      aria-selected={active}
      tabIndex={active ? 0 : -1}
      className={`tab ${active ? 'active' : ''} ${dragOver ? 'drag-over' : ''}`}
      title={`${title}\n${tab.workspace}`}
      draggable
      onDragStart={(e) => e.dataTransfer.setData('text/x-muse-tab', tab.key)}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('text/x-muse-tab')) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        setDragOver(false);
        const from = e.dataTransfer.getData('text/x-muse-tab');
        if (from && from !== tab.key) moveTab(from, tab.key);
      }}
      onClick={() => activateTab(tab.key)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && activateTab(tab.key)}
      onAuxClick={(e) => {
        if (e.button === 1) closeTab(tab.key);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu(tab.key, e.clientX, e.clientY);
      }}
      data-index={index}
    >
      <span className={`tab-dot ${running ? 'running' : attention ? 'attention' : tab.sessionId ? (view?.mode === 'live' ? 'live' : '') : 'draft'}`} aria-hidden="true" />
      <span className="tab-title">{title}</span>
      {multiWs && <span className="tab-ws">{baseName(tab.workspace)}</span>}
      <button
        className="tab-close"
        aria-label="Đóng tab"
        title="Đóng tab (Ctrl+W). Không xoá session; lượt đang chạy vẫn tiếp tục."
        onClick={(e) => {
          e.stopPropagation();
          closeTab(tab.key);
        }}
      >
        <IconX size={12} />
      </button>
    </div>
  );
}

function TabMenu({ menu, onClose }: { menu: { key: string; x: number; y: number }; onClose: () => void }) {
  useEffect(() => {
    const close = () => onClose();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('mousedown', close);
    window.addEventListener('blur', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('blur', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);
  const run = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
    onClose();
  };
  const tab = getState().tabs.find((t) => t.key === menu.key);
  return (
    <div className="dropdown-menu ctx" role="menu" style={{ left: menu.x, top: menu.y }} onMouseDown={(e) => e.stopPropagation()}>
      <button className="dropdown-item" role="menuitem" onClick={run(() => closeTab(menu.key))}>
        <span className="check" />
        <span className="label">Đóng tab</span>
        <span className="hint">Ctrl+W</span>
      </button>
      <button className="dropdown-item" role="menuitem" onClick={run(() => closeOtherTabs(menu.key))}>
        <span className="check" />
        <span className="label">Đóng các tab khác</span>
      </button>
      <button className="dropdown-item" role="menuitem" onClick={run(() => getState().tabs.forEach((t) => closeTab(t.key)))}>
        <span className="check" />
        <span className="label">Đóng tất cả tab</span>
      </button>
      {tab && (
        <>
          <div className="dropdown-sep" />
          <button className="dropdown-item" role="menuitem" onClick={run(() => newDraft(tab.workspace))}>
            <span className="check" />
            <span className="label">Session mới trong {baseName(tab.workspace)}</span>
          </button>
        </>
      )}
    </div>
  );
}

/** Top-right status chips: CLI connection and auto-approve. */
function StatusChips() {
  const version = useStore((s) => (s.host.status === 'ready' ? s.host.init.serverInfo.version : ''));
  const container = useStore((s) => (s.host.status === 'ready' && s.host.cli.source === 'docker' ? s.host.cli.container || 'docker' : ''));
  const auto = useStore((s) => !!s.prefs?.autoApprove);
  return (
    <div className="tabbar-status">
      <button
        className="chip-btn"
        onClick={() => setState({ modal: { kind: 'settings', tab: 'runtime' } })}
        title={container ? `Muse Code CLI chạy trong container ${container} (docker exec … muse serve)` : 'Muse Code CLI đang chạy trên máy này (muse serve)'}
      >
        <StatusChip tone="ok" icon={container ? <IconContainer size={13} /> : undefined}>
          Muse CLI {version} · {container ? 'Docker' : 'máy này'}
        </StatusChip>
      </button>
      <button className="chip-btn" onClick={() => setState({ modal: { kind: 'settings', tab: 'approval' } })} title="Tự động cho phép công cụ (allowAll). Bấm để đổi trong Cài đặt.">
        <StatusChip tone={auto ? 'warn' : 'neutral'}>Tự động cho phép: {auto ? 'bật' : 'tắt'}</StatusChip>
      </button>
    </div>
  );
}

export function TabBar() {
  const tabs = useStore((s) => s.tabs);
  const canNew = useStore((s) => s.host.status === 'ready' && ((s.prefs?.workspaces.length ?? 0) > 0 || !!s.project));
  const [menu, setMenu] = useState<{ key: string; x: number; y: number } | null>(null);

  // Ctrl+T new tab, Ctrl+W close, Ctrl+Tab / Ctrl+Shift+Tab cycle, Ctrl+1..9 jump.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey || getState().modal) return;
      const k = e.key.toLowerCase();
      if (k === 't' && !e.shiftKey) {
        e.preventDefault();
        newDraft();
      } else if (k === 'w') {
        e.preventDefault();
        // The Dashboard tab cannot be closed; Ctrl+W only closes a session tab being shown.
        const a = getState().activeTab;
        if (a && getState().screen === 'chat') closeTab(a);
      } else if (e.key === 'Tab') {
        e.preventDefault();
        cycleTab(e.shiftKey ? -1 : 1);
      } else if (/^[1-9]$/.test(e.key)) {
        const t = getState().tabs;
        const target = e.key === '9' ? t[t.length - 1] : t[Number(e.key) - 1];
        if (target) {
          e.preventDefault();
          activateTab(target.key);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="tabbar">
      <div className="tabs-scroll" role="tablist" aria-label="Dashboard và session đang mở">
        <DashboardTab />
        {tabs.map((t, i) => (
          <TabItem key={t.key} tab={t} index={i} onMenu={(key, x, y) => setMenu({ key, x, y })} />
        ))}
      </div>
      <button className="icon-btn tab-new" title="Tab mới (Ctrl+T)" aria-label="Tab mới" onClick={() => newDraft()} disabled={!canNew}>
        <IconPlus size={15} />
      </button>
      <div className="grow" />
      <StatusChips />
      {menu && <TabMenu menu={menu} onClose={() => setMenu(null)} />}
    </div>
  );
}
