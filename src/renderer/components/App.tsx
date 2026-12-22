import { useEffect, useSyncExternalStore } from 'react';
import { closePopup, getState, openExplorer, setExplorerOpen, useStore } from '../store';
import { ExplorerPanel } from './FileExplorer';
import { applyPalette, resolveTheme } from '../themes';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { TabBar } from './TabBar';
import { Transcript } from './Transcript';
import { Composer } from './Composer';
import { SidePanel } from './SidePanel';
import { Modals } from './Modals';
import { Toasts } from './Toasts';
import { StartupScreen } from './StartupScreen';
import { DbErrorScreen } from './DbErrorScreen';
import { SandboxNotice } from './SandboxNotice';
import { ReconnectBanner } from './ReconnectBanner';
import { Home } from './Dashboard';
import { TasksView, WorkflowsView } from './Screens';
import { Modal } from './Modals';

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
const subscribeDark = (cb: () => void) => {
  darkQuery.addEventListener('change', cb);
  return () => darkQuery.removeEventListener('change', cb);
};

function Chat() {
  const panel = useStore((s) => s.panel);
  const explorer = useStore((s) => s.prefs?.explorerOpen ?? true);
  return (
    <>
      <Header />
      <div className="main-body">
        <div className="conversation">
          <Transcript />
          <SandboxNotice />
          <Composer />
        </div>
        {panel && <SidePanel />}
        {explorer && <ExplorerPanel />}
      </div>
    </>
  );
}

/** Ctrl+Shift+E shows/hides the File Explorer sidebar (like VS Code). */
function useExplorerShortcut() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey && e.shiftKey && !e.altKey && e.code === 'KeyE')) return;
      e.preventDefault();
      const s = getState();
      if (s.activeView !== 'chat') openExplorer();
      else setExplorerOpen(!(s.prefs?.explorerOpen ?? true));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** Workflows / Tác vụ nền on top of Home or the chat (the shared Dialog comes with Task 13). */
function Popups() {
  const popup = useStore((s) => s.popup);
  if (popup === 'workflows')
    return (
      <Modal title="Workflows" wide onClose={closePopup} className="popup-modal">
        <WorkflowsView />
      </Modal>
    );
  if (popup === 'tasks')
    return (
      <Modal title="Tác vụ nền" wide onClose={closePopup} className="popup-modal">
        <TasksView />
      </Modal>
    );
  return null;
}

export function App() {
  const hostStatus = useStore((s) => s.host.status);
  const view = useStore((s) => s.activeView);
  const db = useStore((s) => s.db);
  const theme = useStore((s) => s.prefs?.theme ?? 'muse-light');
  const colorMode = useStore((s) => s.prefs?.colorMode ?? 'light');
  const accent = useStore((s) => s.prefs?.accent ?? '');
  const fontScale = useStore((s) => s.prefs?.fontScale ?? 1);
  const density = useStore((s) => s.prefs?.density ?? 'comfortable');
  const radius = useStore((s) => s.prefs?.radius ?? 'md');
  const chatWidth = useStore((s) => s.prefs?.chatWidth ?? 'normal');
  const reduceMotion = useStore((s) => s.prefs?.reduceMotion ?? false);
  const tuiTheme = useStore((s) => s.cliFiles?.tuiTheme ?? null);
  const systemDark = useSyncExternalStore(subscribeDark, () => darkQuery.matches);
  useExplorerShortcut();

  useEffect(() => {
    applyPalette(resolveTheme({ theme, colorMode, accent, systemDark, tuiTheme }).palette, { fontScale, density, radius, chatWidth, reduceMotion });
  }, [theme, colorMode, accent, systemDark, tuiTheme, fontScale, density, radius, chatWidth, reduceMotion]);

  return (
    <div className="app">
      <Sidebar />
      <main className="main">
        {/* While reconnecting, the tabs stay on screen (read-only) under a status bar. */}
        {db?.state === 'error' ? (
          <DbErrorScreen db={db} />
        ) : hostStatus === 'ready' || hostStatus === 'reconnecting' ? (
          <>
            <TabBar />
            <ReconnectBanner />
            {view === 'home' ? <Home /> : <Chat />}
            <Popups />
          </>
        ) : (
          <StartupScreen />
        )}
      </main>
      <Modals />
      <Toasts />
    </div>
  );
}
