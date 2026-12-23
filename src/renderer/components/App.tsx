import { useEffect, useSyncExternalStore } from 'react';
import { getState, openExplorer, setExplorerOpen, useStore } from '../store';
import { ExplorerPanel } from './FileExplorer';
import { applyPalette, resolveTheme } from '../themes';
import { computeSafeOverlay, resolveBackgroundUrl, sanitizeBackgroundPrefs } from '../../shared/background';
import { fontCssVars, sanitizeFontPrefs } from '../../shared/fonts';
import { cursorCssVars, DEFAULT_CURSOR_PREFS } from '../../shared/cursors';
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
import { Popups } from './Popups';
import { ImageViewer } from './ImageViewer';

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
  const bgPrefs = useStore((s) => s.prefs?.background);
  const fontPrefs = useStore((s) => s.prefs?.fonts);
  const cursorPrefs = useStore((s) => s.prefs?.cursors ?? DEFAULT_CURSOR_PREFS);
  const tuiTheme = useStore((s) => s.cliFiles?.tuiTheme ?? null);
  const systemDark = useSyncExternalStore(subscribeDark, () => darkQuery.matches);
  useExplorerShortcut();

  const resolvedPalette = resolveTheme({ theme, colorMode, accent, systemDark, tuiTheme }).palette;
  useEffect(() => {
    applyPalette(resolvedPalette, { fontScale, density, radius, chatWidth, reduceMotion });
  }, [resolvedPalette, fontScale, density, radius, chatWidth, reduceMotion]);

  useEffect(() => {
    const vars = fontCssVars(sanitizeFontPrefs(fontPrefs));
    const root = document.documentElement.style;
    for (const [k, v] of Object.entries(vars)) root.setProperty(k, v);
  }, [fontPrefs]);

  const bg = bgPrefs?.enabled ? sanitizeBackgroundPrefs(bgPrefs) : null;
  const safeOverlay = bg ? computeSafeOverlay(bg.overlay, bg.opacity, !resolvedPalette.light) : 0;
  const cursorVars = cursorCssVars(cursorPrefs);
  const hasCustomCursor = cursorPrefs.enabled && cursorPrefs.packId !== 'none';

  return (
    <div className="app" data-has-bg={bg ? '1' : '0'} data-custom-cursor={hasCustomCursor ? '1' : '0'} style={cursorVars as React.CSSProperties}>
      {bg && (
        <div className="app-bg-layer" aria-hidden="true">
          <div
            className="app-bg-img"
            style={{
              backgroundImage: `url("${resolveBackgroundUrl(bg)}")`,
              backgroundSize: bg.fit,
              backgroundPosition: bg.position,
              opacity: bg.opacity,
              filter: bg.blur > 0 ? `blur(${bg.blur}px)` : undefined,
            }}
          />
          <div className="app-bg-scrim" style={{ opacity: safeOverlay }} />
        </div>
      )}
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
            <ImageViewer />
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
