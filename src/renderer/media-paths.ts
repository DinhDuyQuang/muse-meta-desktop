/**
 * Finds local image/video paths mentioned in agent text or tool output, for
 * the inline previews. Pure (unit-checked). The main process decides whether
 * a candidate really is a file inside the session's workspace.
 *
 * Matched: absolute Windows paths (`E:\x\clip.mp4`, `C:/x/a.png`) and
 * relative paths (`out/demo.png`, `./img/a.jpg`). Not matched: URLs and paths
 * containing spaces.
 */

const EXT = '(?:png|jpe?g|gif|webp|mp4|webm|mov)';
const ABS = new RegExp(`[A-Za-z]:[\\\\/][^\\s"'\`<>|*?()\\[\\]]*?\\.${EXT}(?![A-Za-z0-9])`, 'gi');
const REL = new RegExp(`(?<![A-Za-z0-9_/\\\\:.@-])(?:\\.{1,2}[\\\\/])?(?:[A-Za-z0-9_@.-]+[\\\\/])*[A-Za-z0-9_@-][A-Za-z0-9_@.-]*\\.${EXT}(?![A-Za-z0-9])`, 'gi');
const URL_RE = /\b[a-z][a-z0-9+.-]*:\/\/\S+/gi;

export function extractMediaPaths(text: string, max = 6): string[] {
  if (!text) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (p: string) => {
    const k = p.replace(/\\/g, '/').toLowerCase();
    if (seen.has(k) || out.length >= max) return;
    seen.add(k);
    out.push(p);
  };
  // Tool arguments are JSON text: `out\\a.png` there means `out\a.png`.
  let rest = text.replace(/\\\\/g, '\\').replace(URL_RE, ' ');
  for (const m of rest.match(ABS) || []) add(m);
  rest = rest.replace(ABS, ' ');
  for (const m of rest.match(REL) || []) add(m);
  return out;
}
