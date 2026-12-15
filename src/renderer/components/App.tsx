import { useEffect, useSyncExternalStore } from 'react';
import { useStore } from '../store';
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
import { SandboxNotice } from './SandboxNotice';
import { Dashboard } from './Dashboard';
import { FilesScreen, TasksScreen, WorkflowsScreen } from './Screens';

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
const subscribeDark = (cb: () => void) => {
  darkQuery.addEventListener('change', cb);
  return () => darkQuery.removeEventListener('change', cb);
};

function Chat() {
  const panel = useStore((s) => s.panel);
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
      </div>
    </>
  );
}

export function App() {
  const hostStatus = useStore((s) => s.host.status);
  const screen = useStore((s) => s.screen);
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

  useEffect(() => {
    applyPalette(resolveTheme({ theme, colorMode, accent, systemDark, tuiTheme }).palette, { fontScale, density, radius, chatWidth, reduceMotion });
  }, [theme, colorMode, accent, systemDark, tuiTheme, fontScale, density, radius, chatWidth, reduceMotion]);

  return (
    <div className="app">
      <Sidebar />
      <main className="main">
        {hostStatus === 'ready' ? (
          <>
            <TabBar />
            {screen === 'dashboard' && <Dashboard />}
            {screen === 'workflows' && <WorkflowsScreen />}
            {screen === 'tasks' && <TasksScreen />}
            {screen === 'files' && <FilesScreen />}
            {screen === 'chat' && <Chat />}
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
