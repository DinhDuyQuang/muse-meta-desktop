import { useEffect } from 'react';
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

export function App() {
  const hostStatus = useStore((s) => s.host.status);
  const theme = useStore((s) => s.prefs?.theme ?? 'cli');
  const fontScale = useStore((s) => s.prefs?.fontScale ?? 1);
  const tuiTheme = useStore((s) => s.cliFiles?.tuiTheme ?? null);
  const panel = useStore((s) => s.panel);

  useEffect(() => {
    applyPalette(resolveTheme(theme, tuiTheme).palette, fontScale);
  }, [theme, tuiTheme, fontScale]);

  return (
    <div className="app">
      <Sidebar />
      <main className="main">
        {hostStatus === 'ready' ? (
          <>
            <TabBar />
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
        ) : (
          <StartupScreen />
        )}
      </main>
      <Modals />
      <Toasts />
    </div>
  );
}
