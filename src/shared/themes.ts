/**
 * Color themes. No DOM code here: the main process imports this module too
 * (window background, native light/dark), and scripts/check-units.mjs checks
 * the contrast of every Muse palette and accent.
 *
 * - Muse families: the warm cream base of the Muse mascot with one accent
 *   each (rose, plus blues and greens), every family in a light and a dark
 *   variant.
 * - TUI themes: the theme ids built into the Muse Code TUI (`/theme`,
 *   `tui.theme` in the CLI settings). The desktop option "cli" follows
 *   whatever the TUI uses.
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

export type ColorMode = 'light' | 'dark' | 'system';

const t = (p: Palette) => p;

function hex(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** `a` moved `w` (0..1) of the way towards `b`, as #rrggbb. */
export function mixHex(a: string, b: string, w: number): string {
  const x = hex(a);
  const y = hex(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * w).toString(16).padStart(2, '0')).join('');
}

// The Muse base palettes (approved design checkpoint, design/preview.html).
const MUSE_LIGHT_BASE = t({ light: true, bg: '#faf7f2', panel: '#f3eee6', surface: '#ffffff', surface2: '#f1ebe2', border: '#e6ded2', fg: '#2b2622', muted: '#71675d', accent: '#bf4659', accentFg: '#ffffff', green: '#2b7f50', yellow: '#985f00', red: '#b8323b', blue: '#2a64a6', purple: '#7d52b3' });
const MUSE_DARK_BASE = t({ light: false, bg: '#1b1917', panel: '#151311', surface: '#24211e', surface2: '#2e2a26', border: '#38322c', fg: '#eee7dd', muted: '#a49989', accent: '#f08a9b', accentFg: '#1b1917', green: '#7fcf9a', yellow: '#e8bf6a', red: '#f2777f', blue: '#8bb8ef', purple: '#c4a3f0' });

/** Accent colors, usable on any theme. Every light accent keeps >= 4.5:1 against the cream canvas and white text. */
export interface Accent {
  id: string;
  label: string;
  light: { accent: string; accentFg: string };
  dark: { accent: string; accentFg: string };
}

export const ACCENTS: Accent[] = [
  { id: 'rose', label: 'Hồng Muse', light: { accent: '#bf4659', accentFg: '#ffffff' }, dark: { accent: '#f08a9b', accentFg: '#1b1917' } },
  { id: 'sea', label: 'Xanh biển', light: { accent: '#0f7285', accentFg: '#ffffff' }, dark: { accent: '#5ec3d4', accentFg: '#1b1917' } },
  { id: 'sky', label: 'Xanh da trời', light: { accent: '#2369b5', accentFg: '#ffffff' }, dark: { accent: '#7ab8f5', accentFg: '#1b1917' } },
  { id: 'indigo', label: 'Chàm', light: { accent: '#4f4fc4', accentFg: '#ffffff' }, dark: { accent: '#a3a6f7', accentFg: '#1b1917' } },
  { id: 'mint', label: 'Bạc hà', light: { accent: '#1d7a62', accentFg: '#ffffff' }, dark: { accent: '#7fdcc0', accentFg: '#1b1917' } },
  { id: 'emerald', label: 'Ngọc lục bảo', light: { accent: '#12784a', accentFg: '#ffffff' }, dark: { accent: '#5fcf8f', accentFg: '#1b1917' } },
  { id: 'moss', label: 'Rêu', light: { accent: '#5b6e1f', accentFg: '#ffffff' }, dark: { accent: '#b5c46a', accentFg: '#1b1917' } },
  { id: 'amber', label: 'Hổ phách', light: { accent: '#9a5600', accentFg: '#ffffff' }, dark: { accent: '#f0b45a', accentFg: '#1b1917' } },
  { id: 'violet', label: 'Tím', light: { accent: '#7a48c2', accentFg: '#ffffff' }, dark: { accent: '#c4a3f0', accentFg: '#1b1917' } },
];

export const ACCENT_IDS = ACCENTS.map((a) => a.id);

/** A Muse theme family: one accent on the cream base, in light and dark. */
export interface MuseFamily {
  id: string;
  label: string;
  lightId: string;
  darkId: string;
}

/**
 * Families and the hue their neutrals lean towards. The tint is small (a few
 * percent) so the cream stays recognisable; contrast is checked by
 * scripts/check-units.mjs.
 */
const FAMILY_DEFS: Array<{ id: string; accent: string; label: string; tint: string | null; lightId: string; darkId: string }> = [
  { id: 'rose', accent: 'rose', label: 'Muse Hồng', tint: null, lightId: 'muse-light', darkId: 'muse-dark' },
  { id: 'sea', accent: 'sea', label: 'Muse Biển', tint: '#2a8fa3', lightId: 'muse-sea-light', darkId: 'muse-sea-dark' },
  { id: 'sky', accent: 'sky', label: 'Muse Trời', tint: '#3d7fd0', lightId: 'muse-sky-light', darkId: 'muse-sky-dark' },
  { id: 'indigo', accent: 'indigo', label: 'Muse Chàm', tint: '#5a5ad6', lightId: 'muse-indigo-light', darkId: 'muse-indigo-dark' },
  { id: 'mint', accent: 'mint', label: 'Muse Bạc hà', tint: '#2f9d80', lightId: 'muse-mint-light', darkId: 'muse-mint-dark' },
  { id: 'emerald', accent: 'emerald', label: 'Muse Ngọc', tint: '#1f9a5f', lightId: 'muse-emerald-light', darkId: 'muse-emerald-dark' },
  { id: 'moss', accent: 'moss', label: 'Muse Rêu', tint: '#76893a', lightId: 'muse-moss-light', darkId: 'muse-moss-dark' },
];

function familyPalette(base: Palette, tint: string | null, acc: { accent: string; accentFg: string }): Palette {
  if (!tint) return { ...base, ...acc };
  const w = base.light ? 0.06 : 0.07;
  return {
    ...base,
    bg: mixHex(base.bg, tint, w * 0.6),
    panel: mixHex(base.panel, tint, w),
    surface2: mixHex(base.surface2, tint, w),
    border: mixHex(base.border, tint, w * 1.4),
    surface: base.light ? base.surface : mixHex(base.surface, tint, w * 0.8),
    ...acc,
  };
}

export const MUSE_FAMILIES: MuseFamily[] = FAMILY_DEFS.map((f) => ({ id: f.id, label: f.label, lightId: f.lightId, darkId: f.darkId }));

const MUSE_THEMES: Record<string, Palette> = {};
for (const f of FAMILY_DEFS) {
  const a = ACCENTS.find((x) => x.id === f.accent)!;
  MUSE_THEMES[f.lightId] = familyPalette(MUSE_LIGHT_BASE, f.tint, a.light);
  MUSE_THEMES[f.darkId] = familyPalette(MUSE_DARK_BASE, f.tint, a.dark);
}

const TUI_THEMES: Record<string, Palette> = {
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

export const THEMES: Record<string, Palette> = { ...MUSE_THEMES, ...TUI_THEMES };

export const THEME_IDS = Object.keys(THEMES).sort();
export const MUSE_THEME_IDS = Object.keys(MUSE_THEMES);
export const TUI_THEME_IDS = Object.keys(TUI_THEMES).sort();
export const DEFAULT_THEME = 'muse-light';

/** Light <-> dark counterpart of every paired theme (both directions). */
export const THEME_PAIRS: Record<string, string> = {};
const PAIRS: Array<[string, string]> = [
  ...FAMILY_DEFS.map((f): [string, string] => [f.lightId, f.darkId]),
  ['catppuccin-latte', 'catppuccin-mocha'],
  ['everforest-light', 'everforest-dark'],
  ['github-light-default', 'github-dark-default'],
  ['gruvbox-light-medium', 'gruvbox-dark-medium'],
  ['kanagawa-lotus', 'kanagawa-wave'],
  ['one-light', 'one-dark-pro'],
  ['rose-pine-dawn', 'rose-pine-moon'],
  ['ayu-light', 'ayu-dark'],
];
for (const [l, d] of PAIRS) {
  THEME_PAIRS[l] = d;
  THEME_PAIRS[d] = l;
}

/** The Muse family a theme id belongs to, if any. */
export function familyOf(themeId: string): MuseFamily | undefined {
  return MUSE_FAMILIES.find((f) => f.lightId === themeId || f.darkId === themeId);
}

export interface ThemeInput {
  theme: string;
  colorMode?: ColorMode | string;
  /** '' = the theme's own accent. */
  accent?: string;
  systemDark?: boolean;
  tuiTheme?: string | null;
}

export interface ResolvedTheme {
  id: string;
  palette: Palette;
  followsCli: boolean;
}

/**
 * Picks the palette to show.
 * - `theme: 'cli'` follows `tui.theme` and ignores `colorMode`.
 * - A paired theme shows the variant that matches `colorMode`
 *   (`system` uses `systemDark`). Unpaired themes ignore `colorMode`.
 * - A non-empty `accent` replaces the theme's accent with that accent's
 *   light or dark variant.
 */
export function resolveTheme(input: ThemeInput): ResolvedTheme {
  const followsCli = input.theme === 'cli';
  let id: string;
  if (followsCli) {
    id = input.tuiTheme && THEMES[input.tuiTheme] ? input.tuiTheme : DEFAULT_THEME;
  } else {
    id = THEMES[input.theme] ? input.theme : DEFAULT_THEME;
    const pair = THEME_PAIRS[id];
    if (pair) {
      const wantDark = input.colorMode === 'dark' || (input.colorMode === 'system' && !!input.systemDark);
      const wantLight = input.colorMode === 'light' || (input.colorMode === 'system' && !input.systemDark);
      if ((wantDark && THEMES[id].light) || (wantLight && !THEMES[id].light)) id = pair;
    }
  }
  let palette = THEMES[id];
  const acc = input.accent ? ACCENTS.find((a) => a.id === input.accent) : undefined;
  if (acc) palette = { ...palette, ...(palette.light ? acc.light : acc.dark) };
  return { id, palette, followsCli };
}
