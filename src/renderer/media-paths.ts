/**
 * Finds local image/video/3D paths mentioned in agent text or tool output, for
 * the inline previews (CHAT-05). Pure (unit-checked). The main process decides
 * whether a candidate really is a file inside the session's workspace, so a
 * wrong guess here only costs a lookup.
 *
 * Matched:
 *  - absolute Windows paths (`E:\x\clip.mp4`, `C:/x/a.png`), also with spaces
 *    in folder or file names (`E:\My Projects\Kết quả 1.png`);
 *  - relative paths (`out/demo.png`, `./img/a.jpg`, `generated_videos\a.mp4`);
 *  - paths with spaces inside quotes or backticks (`"out/my clip.mp4"`),
 *    Markdown link targets (`[x](<out/a b.png>)`, `[x](out/a%20b.png)`) and
 *    `file:///E:/x/a%20b.png` URLs.
 * A bare video name (`clip.mp4`) is also looked up in `generated_videos/`
 * (where Muse Video 2 saves) by main (src/main/media.ts `resolveMedia`).
 * Not matched: web URLs, and relative paths with spaces outside quotes/links.
 */

const EXT = '(?:png|jpe?g|gif|webp|mp4|webm|mov|glb|fbx|usdz)';
const END = `\\.${EXT}(?![A-Za-z0-9])`;
const ABS = new RegExp(`[A-Za-z]:[\\\\/][^\\s"'\`<>|*?()\\[\\]]*?${END}`, 'gi');
/** One character of a folder/file name that may hold spaces: never a quote, newline, drive colon, or the end of a sentence/list item (`. `, `, `). */
const SP = `(?:(?![.,;!?]\\s)[^\\n"'\`<>|*?:\\\\/])`;
/** Absolute path whose folder or file names contain spaces. */
const ABS_SPACED = new RegExp(`[A-Za-z]:[\\\\/](?:${SP}+[\\\\/])*${SP}*?${END}`, 'gi');
const REL = new RegExp(`(?<![A-Za-z0-9_/\\\\:.@-])(?:\\.{1,2}[\\\\/])?(?:[A-Za-z0-9_@.-]+[\\\\/])*[A-Za-z0-9_@-][A-Za-z0-9_@.-]*${END}`, 'gi');
const URL_RE = /\b[a-z][a-z0-9+.-]*:\/\/\S+/gi;
/** `file:///E:/x/a%20b.png` (the one URL form that names a local file). */
const FILE_URL = new RegExp(`file:///([A-Za-z]:/[^\\s"'\`<>|*?()\\[\\]]*?${END})`, 'gi');
/** `"…"`, `'…'` or `` `…` `` whose whole content is a media path. */
const QUOTED = new RegExp(`(["'\`])([^"'\`\\n<>|*?]+?${END})\\1`, 'gi');
/** Markdown link or image target: `](<a b.png>)` or `](a%20b.png "title")`. */
const MD_LINK = new RegExp(`\\]\\(\\s*(?:<([^<>\\n]+?${END})>|([^()<>\\n"]+?${END}))(?:\\s+"[^"\\n]*")?\\s*\\)`, 'gi');
const blank = (s: string) => ' '.repeat(s.length);

function decode(s: string): string {
  if (!s.includes('%')) return s;
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function extractMediaPaths(text: string, max = 6): string[] {
  if (!text) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (p: string) => {
    p = p.trim();
    const k = p.replace(/\\/g, '/').toLowerCase();
    if (!p || seen.has(k) || out.length >= max) return;
    seen.add(k);
    out.push(p);
  };
  // Tool arguments are JSON text: `out\\a.png` there means `out\a.png`.
  let rest = text.replace(/\\\\/g, '\\');
  rest = rest.replace(FILE_URL, (_m, p: string) => {
    add(decode(p));
    return blank(_m);
  });
  rest = rest.replace(URL_RE, blank);
  // Spans that may hold spaces: only these need the span (the other passes find the rest).
  rest = rest.replace(MD_LINK, (m, angle: string | undefined, bare: string | undefined) => {
    const raw = (angle ?? bare ?? '').trim();
    const p = decode(raw);
    if (!/\s/.test(p) && p === raw) return m;
    add(p);
    return blank(m);
  });
  rest = rest.replace(QUOTED, (m, _q: string, p: string) => {
    if (!/\s/.test(p) || /:\/\//.test(p)) return m;
    add(p);
    return blank(m);
  });
  rest = rest.replace(ABS_SPACED, (m) => {
    if (!/\s/.test(m)) return m;
    add(m);
    return blank(m);
  });
  for (const m of rest.match(ABS) || []) add(m);
  rest = rest.replace(ABS, blank);
  for (const m of rest.match(REL) || []) add(m);
  return out;
}
