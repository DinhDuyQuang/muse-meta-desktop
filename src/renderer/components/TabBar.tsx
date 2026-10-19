import { useEffect, useState } from 'react';
import { baseName, sessionTitle } from '../format';
import { activateTab, closeOtherTabs, closeTab, cycleTab, getState, moveTab, newDraft, useStore, type Tab } from '../store';
import { IconPlus, IconX } from './Icons';

function TabItem({ tab, index, onMenu }: { tab: Tab; index: number; onMenu: (key: string, x: number, y: number) => void }) {
  const active = useStore((s) => s.activeTab === tab.key);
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
        const a = getState().activeTab;
        if (a) closeTab(a);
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
    <div className="tabbar" role="tablist" aria-label="Session đang mở">
      <div className="tabs-scroll">
        {tabs.map((t, i) => (
          <TabItem key={t.key} tab={t} index={i} onMenu={(key, x, y) => setMenu({ key, x, y })} />
        ))}
      </div>
      <button className="icon-btn tab-new" title="Tab mới (Ctrl+T)" onClick={() => newDraft()} disabled={!canNew}>
        <IconPlus size={15} />
      </button>
      {menu && <TabMenu menu={menu} onClose={() => setMenu(null)} />}
    </div>
  );
}
