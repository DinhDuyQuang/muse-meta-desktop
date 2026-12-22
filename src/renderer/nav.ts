/**
 * Navigation rules of the main area (NAV-01, NAV-02), kept pure so they can be
 * unit-tested. Home is not a tab: the main area shows either Home or the chat
 * of the active tab, and a chat view always has an active tab.
 */

export type ActiveView = 'home' | 'chat';

export interface Nav {
  activeView: ActiveView;
  /** Key of the active tab, or null when no tab is open. */
  activeTab: string | null;
}

type Keyed = ReadonlyArray<{ key: string }>;

/** A tab was opened or picked: it becomes active and the chat shows. */
export function afterOpen(_nav: Nav, key: string): Nav {
  return { activeView: 'chat', activeTab: key };
}

/**
 * Tab `closedKey` was closed (`tabs` is the list before closing). The next
 * active tab is the right neighbour, else the left one; without tabs Home shows.
 * Closing a tab other than the active one keeps the current view and tab.
 */
export function afterClose(nav: Nav, tabs: Keyed, closedKey: string): Nav {
  const i = tabs.findIndex((t) => t.key === closedKey);
  const rest = tabs.filter((t) => t.key !== closedKey);
  if (!rest.length) return { activeView: 'home', activeTab: null };
  if (i < 0 || nav.activeTab !== closedKey) return normalize(nav, rest);
  const next = tabs[i + 1] ?? tabs[i - 1];
  return { activeView: nav.activeView, activeTab: next.key };
}

/** Shows Home; open tabs stay open and the active one stays selected. */
export function showHome(nav: Nav): Nav {
  return { activeView: 'home', activeTab: nav.activeTab };
}

/** Repairs a state that does not fit the tabs: no chat without a valid active tab. */
export function normalize(nav: Nav, tabs: Keyed): Nav {
  const valid = nav.activeTab !== null && tabs.some((t) => t.key === nav.activeTab);
  const activeTab = valid ? nav.activeTab : null;
  return { activeView: nav.activeView === 'chat' && activeTab ? 'chat' : 'home', activeTab };
}
