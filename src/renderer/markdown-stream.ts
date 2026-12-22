/**
 * Pure helpers for the chat Markdown renderer (CHAT-02).
 *
 * `stabilizeStreaming()` patches the tail of a Markdown answer that is still
 * streaming so each delta renders with the block structure it will have once
 * complete: an open code fence is closed, a half-typed fence marker is
 * dropped, and a table whose delimiter row has not arrived yet gets one, so
 * the header does not flash as a paragraph and then jump into a table.
 * Only the rendered copy is changed; the stored text stays as received.
 */

const FENCE_OPEN = /^(\s*)(`{3,}|~{3,})(.*)$/;
const FENCE_CLOSE = /^\s*(`{3,}|~{3,})\s*$/;
/** A line that can only be the start of a fence marker (1–2 backticks or tildes). */
const PARTIAL_FENCE = /^\s*(`{1,2}|~{1,2})\s*$/;
/** A delimiter row, complete or half-typed: only pipes, colons, dashes and spaces. */
const DELIMITER_ROW = /^\s*\|?[\s:|-]*$/;

interface Fence {
  char: string;
  len: number;
  indent: string;
}

/** Cells of a pipe table row (`| a | b |` → `['a', 'b']`), ignoring escaped pipes. */
export function tableCells(row: string): string[] {
  let s = row.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  return s.split(/(?<!\\)\|/).map((c) => c.trim());
}

/** A finished delimiter row for `count` columns (keeps the author's alignment colons). */
function isDelimiterRow(row: string, count: number): boolean {
  const cells = tableCells(row);
  return cells.length === count && cells.every((c) => /^:?-+:?$/.test(c));
}

export function stabilizeStreaming(text: string): string {
  if (!text) return text;
  const lines = text.split('\n');
  // A final '' is the terminator of the last line, not a blank line.
  const endsWithNewline = lines.length > 1 && lines[lines.length - 1] === '';
  if (endsWithNewline) lines.pop();

  let fence: Fence | null = null;
  let blockStart = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\r$/, '');
    if (fence) {
      const close = FENCE_CLOSE.exec(line);
      if (close && close[1][0] === fence.char && close[1].length >= fence.len) {
        fence = null;
        blockStart = i + 1;
      }
      continue;
    }
    const open = FENCE_OPEN.exec(line);
    // A backtick fence's info string cannot contain a backtick (CommonMark).
    if (open && !(open[2][0] === '`' && open[3].includes('`'))) {
      fence = { char: open[2][0], len: open[2].length, indent: open[1] };
      continue;
    }
    if (!line.trim()) blockStart = i + 1;
  }

  let changed = false;
  const last = lines.length - 1;
  const lastLine = (lines[last] ?? '').replace(/\r$/, '');
  if (!endsWithNewline && last >= 0) {
    const partial = PARTIAL_FENCE.exec(lastLine);
    // Inside a fence: the start of the closing marker. Outside: the start of an opening one.
    if (partial && (!fence || partial[1][0] === fence.char)) {
      lines.pop();
      changed = true;
    }
  }

  if (fence) {
    lines.push(fence.indent + fence.char.repeat(fence.len));
    changed = true;
  } else {
    const block = lines.slice(blockStart);
    const header = block[0]?.replace(/\r$/, '');
    if (header && header.trim().startsWith('|') && block.length <= 2) {
      const cells = tableCells(header);
      const second = block[1]?.replace(/\r$/, '');
      const complete = second !== undefined && isDelimiterRow(second, cells.length);
      if (cells.some(Boolean) && !complete && (second === undefined || DELIMITER_ROW.test(second))) {
        const delimiter = `| ${cells.map(() => '---').join(' | ')} |`;
        if (second === undefined) lines.push(delimiter);
        else lines[lines.length - 1] = delimiter;
        changed = true;
      }
    }
  }

  if (!changed) return text;
  return lines.join('\n') + (endsWithNewline ? '\n' : '');
}

/**
 * The only links the chat opens: absolute https URLs without credentials
 * (`https://good.example@evil.example` reads like the first host). Anything
 * else (http, javascript:, data:, file:, relative paths) is shown as text.
 */
export function safeExternalUrl(href: string | null | undefined): string | null {
  if (!href) return null;
  try {
    const url = new URL(href);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}
