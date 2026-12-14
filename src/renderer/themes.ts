/**
 * Color themes matching the theme ids built into the Muse Code TUI
 * (`/theme`, persisted by the TUI as `tui.theme` in settings.json).
 * The desktop default ("cli") follows whatever the TUI currently uses.
 */
export interface Palette {
  light: boolean;
  bg: string; // main canvas
  panel: string; // sidebar / header
  surface: string; // cards, inputs
  surface2: string; // hover / raised
  border: string;
  fg: string;
  muted: string;
  accent: string;
  accentFg: string;
  green: string;
  yellow: string;
  red: string;
  blue: string;
  purple: string;
}

const t = (p: Palette) => p;

export const THEMES: Record<string, Palette> = {
  // Muse Desktop's own palettes, taken from the Muse mascot (cream fur, rosy cheeks).
  'muse-light': t({ light: true, bg: '#faf7f2', panel: '#f3eee6', surface: '#ffffff', surface2: '#f1ebe2', border: '#e6ded2', fg: '#2b2622', muted: '#776d63', accent: '#c94f63', accentFg: '#ffffff', green: '#2f8a57', yellow: '#a86a00', red: '#c8363f', blue: '#2f6fb5', purple: '#8a5cc2' }),
  'muse-dark': t({ light: false, bg: '#1b1917', panel: '#151311', surface: '#24211e', surface2: '#2e2a26', border: '#38322c', fg: '#eee7dd', muted: '#a49989', accent: '#f08a9b', accentFg: '#1b1917', green: '#7fcf9a', yellow: '#e8bf6a', red: '#f2777f', blue: '#8bb8ef', purple: '#c4a3f0' }),
  'catppuccin-mocha': t({ light: false, bg: '#1e1e2e', panel: '#181825', surface: '#313244', surface2: '#45475a', border: '#3a3b50', fg: '#cdd6f4', muted: '#9399b2', accent: '#cba6f7', accentFg: '#1e1e2e', green: '#a6e3a1', yellow: '#f9e2af', red: '#f38ba8', blue: '#89b4fa', purple: '#f5c2e7' }),
  'catppuccin-latte': t({ light: true, bg: '#eff1f5', panel: '#e6e9ef', surface: '#dce0e8', surface2: '#ccd0da', border: '#ccd0da', fg: '#4c4f69', muted: '#7c7f93', accent: '#8839ef', accentFg: '#eff1f5', green: '#40a02b', yellow: '#df8e1d', red: '#d20f39', blue: '#1e66f5', purple: '#ea76cb' }),
  dracula: t({ light: false, bg: '#282a36', panel: '#21222c', surface: '#343746', surface2: '#44475a', border: '#3c3f52', fg: '#f8f8f2', muted: '#8a92c0', accent: '#bd93f9', accentFg: '#21222c', green: '#50fa7b', yellow: '#f1fa8c', red: '#ff5555', blue: '#8be9fd', purple: '#ff79c6' }),
  'everforest-dark': t({ light: false, bg: '#2d353b', panel: '#232a2e', surface: '#343f44', surface2: '#3d484d', border: '#475258', fg: '#d3c6aa', muted: '#859289', accent: '#a7c080', accentFg: '#232a2e', green: '#a7c080', yellow: '#dbbc7f', red: '#e67e80', blue: '#7fbbb3', purple: '#d699b6' }),
  'everforest-light': t({ light: true, bg: '#fdf6e3', panel: '#f4f0d9', surface: '#efebd4', surface2: '#e6e2cc', border: '#e0dcc7', fg: '#5c6a72', muted: '#939f91', accent: '#8da101', accentFg: '#fdf6e3', green: '#8da101', yellow: '#dfa000', red: '#f85552', blue: '#3a94c5', purple: '#df69ba' }),
  'github-dark-default': t({ light: false, bg: '#0d1117', panel: '#010409', surface: '#161b22', surface2: '#21262d', border: '#30363d', fg: '#e6edf3', muted: '#7d8590', accent: '#2f81f7', accentFg: '#ffffff', green: '#3fb950', yellow: '#d29922', red: '#f85149', blue: '#58a6ff', purple: '#a371f7' }),
  'github-light-default': t({ light: true, bg: '#ffffff', panel: '#f6f8fa', surface: '#f6f8fa', surface2: '#eaeef2', border: '#d0d7de', fg: '#1f2328', muted: '#656d76', accent: '#0969da', accentFg: '#ffffff', green: '#1a7f37', yellow: '#9a6700', red: '#d1242f', blue: '#0969da', purple: '#8250df' }),
  'gruvbox-dark-medium': t({ light: false, bg: '#282828', panel: '#1d2021', surface: '#3c3836', surface2: '#504945', border: '#504945', fg: '#ebdbb2', muted: '#a89984', accent: '#fe8019', accentFg: '#1d2021', green: '#b8bb26', yellow: '#fabd2f', red: '#fb4934', blue: '#83a598', purple: '#d3869b' }),
  'gruvbox-light-medium': t({ light: true, bg: '#fbf1c7', panel: '#f2e5bc', surface: '#ebdbb2', surface2: '#d5c4a1', border: '#d5c4a1', fg: '#3c3836', muted: '#7c6f64', accent: '#af3a03', accentFg: '#fbf1c7', green: '#79740e', yellow: '#b57614', red: '#9d0006', blue: '#076678', purple: '#8f3f71' }),
  houston: t({ light: false, bg: '#17191e', panel: '#111317', surface: '#23262d', surface2: '#2c3039', border: '#2e323b', fg: '#eef0f9', muted: '#858b98', accent: '#00daef', accentFg: '#111317', green: '#4bf3c8', yellow: '#ffd493', red: '#f4587e', blue: '#54b9ff', purple: '#acafff' }),
  'kanagawa-lotus': t({ light: true, bg: '#f2ecbc', panel: '#e5ddb0', surface: '#e7dba0', surface2: '#dcd5ac', border: '#d5cea3', fg: '#545464', muted: '#8a8980', accent: '#4d699b', accentFg: '#f2ecbc', green: '#6f894e', yellow: '#77713f', red: '#c84053', blue: '#4d699b', purple: '#624c83' }),
  'kanagawa-wave': t({ light: false, bg: '#1f1f28', panel: '#16161d', surface: '#2a2a37', surface2: '#363646', border: '#363646', fg: '#dcd7ba', muted: '#8a8980', accent: '#7e9cd8', accentFg: '#16161d', green: '#98bb6c', yellow: '#e6c384', red: '#e46876', blue: '#7fb4ca', purple: '#957fb8' }),
  monokai: t({ light: false, bg: '#272822', panel: '#1e1f1c', surface: '#3e3d32', surface2: '#49483e', border: '#49483e', fg: '#f8f8f2', muted: '#a59f85', accent: '#a6e22e', accentFg: '#1e1f1c', green: '#a6e22e', yellow: '#e6db74', red: '#f92672', blue: '#66d9ef', purple: '#ae81ff' }),
  nord: t({ light: false, bg: '#2e3440', panel: '#272c36', surface: '#3b4252', surface2: '#434c5e', border: '#434c5e', fg: '#eceff4', muted: '#8892a6', accent: '#88c0d0', accentFg: '#2e3440', green: '#a3be8c', yellow: '#ebcb8b', red: '#bf616a', blue: '#81a1c1', purple: '#b48ead' }),
  'one-dark-pro': t({ light: false, bg: '#282c34', panel: '#21252b', surface: '#2c313a', surface2: '#3e4451', border: '#3e4451', fg: '#abb2bf', muted: '#7f848e', accent: '#61afef', accentFg: '#21252b', green: '#98c379', yellow: '#e5c07b', red: '#e06c75', blue: '#61afef', purple: '#c678dd' }),
  'one-light': t({ light: true, bg: '#fafafa', panel: '#f0f0f1', surface: '#eaeaeb', surface2: '#dbdbdc', border: '#dbdbdc', fg: '#383a42', muted: '#80818a', accent: '#4078f2', accentFg: '#ffffff', green: '#50a14f', yellow: '#c18401', red: '#e45649', blue: '#4078f2', purple: '#a626a4' }),
  poimandres: t({ light: false, bg: '#1b1e28', panel: '#171922', surface: '#252b37', surface2: '#303340', border: '#303340', fg: '#e4f0fb', muted: '#767c9d', accent: '#5de4c7', accentFg: '#171922', green: '#5de4c7', yellow: '#fffac2', red: '#d0679d', blue: '#89ddff', purple: '#fcc5e9' }),
  'rose-pine-dawn': t({ light: true, bg: '#faf4ed', panel: '#fffaf3', surface: '#f2e9e1', surface2: '#dfdad9', border: '#dfdad9', fg: '#575279', muted: '#9893a5', accent: '#907aa9', accentFg: '#faf4ed', green: '#286983', yellow: '#ea9d34', red: '#b4637a', blue: '#56949f', purple: '#907aa9' }),
  'rose-pine-moon': t({ light: false, bg: '#232136', panel: '#2a273f', surface: '#393552', surface2: '#44415a', border: '#44415a', fg: '#e0def4', muted: '#908caa', accent: '#c4a7e7', accentFg: '#232136', green: '#9ccfd8', yellow: '#f6c177', red: '#eb6f92', blue: '#3e8fb0', purple: '#c4a7e7' }),
  'snazzy-light': t({ light: true, bg: '#fafbf9', panel: '#f1f2f0', surface: '#eceeeb', surface2: '#e2e4e1', border: '#dedfdc', fg: '#565869', muted: '#8c8e9b', accent: '#09a1ed', accentFg: '#ffffff', green: '#2dae58', yellow: '#cf9c00', red: '#ff5c57', blue: '#09a1ed', purple: '#f767bb' }),
  'synthwave-84': t({ light: false, bg: '#262335', panel: '#1e1a2b', surface: '#34294f', surface2: '#3f3460', border: '#463a68', fg: '#f0eff1', muted: '#9a95b8', accent: '#ff7edb', accentFg: '#1e1a2b', green: '#72f1b8', yellow: '#fede5d', red: '#fe4450', blue: '#36f9f6', purple: '#ff7edb' }),
  'tokyo-night': t({ light: false, bg: '#1a1b26', panel: '#16161e', surface: '#24283b', surface2: '#292e42', border: '#292e42', fg: '#c0caf5', muted: '#7982a9', accent: '#7aa2f7', accentFg: '#16161e', green: '#9ece6a', yellow: '#e0af68', red: '#f7768e', blue: '#7dcfff', purple: '#bb9af7' }),
  'ayu-dark': t({ light: false, bg: '#0d1017', panel: '#0b0e14', surface: '#131721', surface2: '#1c212c', border: '#1f2430', fg: '#bfbdb6', muted: '#6c7380', accent: '#e6b450', accentFg: '#0b0e14', green: '#aad94c', yellow: '#ffb454', red: '#f07178', blue: '#59c2ff', purple: '#d2a6ff' }),
  'ayu-light': t({ light: true, bg: '#fcfcfc', panel: '#f3f4f5', surface: '#eef0f2', surface2: '#e7eaed', border: '#e1e4e8', fg: '#5c6166', muted: '#8a9199', accent: '#fa8d3e', accentFg: '#ffffff', green: '#86b300', yellow: '#f2ae49', red: '#f07171', blue: '#399ee6', purple: '#a37acc' }),
};

export const THEME_IDS = Object.keys(THEMES).sort();
export const DEFAULT_THEME = 'muse-light';

export function resolveTheme(pref: string, tuiTheme: string | null): { id: string; palette: Palette; followsCli: boolean } {
  if (pref === 'cli') {
    const id = tuiTheme && THEMES[tuiTheme] ? tuiTheme : DEFAULT_THEME;
    return { id, palette: THEMES[id], followsCli: true };
  }
  const id = THEMES[pref] ? pref : DEFAULT_THEME;
  return { id, palette: THEMES[id], followsCli: false };
}

export function applyPalette(p: Palette, fontScale: number): void {
  const r = document.documentElement.style;
  const map: Record<string, string> = {
    '--bg': p.bg,
    '--panel': p.panel,
    '--surface': p.surface,
    '--surface2': p.surface2,
    '--border': p.border,
    '--fg': p.fg,
    '--muted': p.muted,
    '--accent': p.accent,
    '--accent-fg': p.accentFg,
    '--green': p.green,
    '--yellow': p.yellow,
    '--red': p.red,
    '--blue': p.blue,
    '--purple': p.purple,
  };
  for (const [k, v] of Object.entries(map)) r.setProperty(k, v);
  r.setProperty('--font-scale', String(fontScale || 1));
  document.documentElement.dataset.light = p.light ? '1' : '0';
}
