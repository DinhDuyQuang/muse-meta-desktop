/**
 * Masks credentials in text the app keeps or shows: `muse serve` stderr, the
 * activity journal, error messages and host state logs. Pure and idempotent
 * (redacting twice gives the same text), so it is safe to apply at every
 * layer that might pass a string on.
 *
 * It covers the shapes a CLI or HTTP library prints: Authorization headers,
 * `Bearer <token>`, URL query secrets (`?token=`), `key: value` / `key=value`
 * pairs (JSON included), `*_TOKEN=` environment variables, passwords in URLs
 * and well-known token formats (GitHub, OpenAI-style `sk-`, Slack, JWT,
 * Telegram bot tokens). Prose is left as it is.
 */

export const REDACTED = '[redacted]';
/** Value-matching patterns stop at `]`, so a masked value can show up without its closing bracket. */
const MASKED = REDACTED.slice(0, -1);

/** Replaces a value but keeps its quotes, and leaves already-masked values alone. */
function mask(value: string): string {
  if (value.startsWith('"')) return value.startsWith(`"${MASKED}`) ? value : `"${REDACTED}"`;
  if (value.startsWith("'")) return value.startsWith(`'${MASKED}`) ? value : `'${REDACTED}'`;
  return value.startsWith(MASKED) ? value : REDACTED;
}

const SECRET_KEYS =
  'access[_-]?token|refresh[_-]?token|id[_-]?token|auth[_-]?token|session[_-]?token|bot[_-]?token|token|api[_-]?key|apikey|client[_-]?secret|secret|password|passwd|pwd|private[_-]?key|cookie|set-cookie';

const RULES: Array<[RegExp, (...m: string[]) => string]> = [
  // Authorization / Proxy-Authorization header, with or without a scheme.
  [
    /(?<![A-Za-z0-9_])("?)((?:proxy-)?authorization)\1(\s*[:=]\s*)("?)(?:(bearer|basic|token|digest)\s+)?([^\s"',;]+)/gi,
    (m, q, name, sep, q2, scheme, value) => (value.startsWith(MASKED) ? m : `${q}${name}${q}${sep}${q2}${scheme ? scheme + ' ' : ''}${REDACTED}`),
  ],
  // A bare `Bearer <token>`.
  [/\b(bearer)\s+([A-Za-z0-9\-._~+/]{8,}=*)/gi, (_m, scheme) => `${scheme} ${REDACTED}`],
  // Password in a URL: scheme://user:secret@host
  [/\b([a-z][a-z0-9+.-]*:\/\/[^\s:@/]+):([^\s@/]+)@/gi, (m, head, value) => (value.startsWith(MASKED) ? m : `${head}:${REDACTED}@`)],
  // URL query / form parameters.
  [
    /([?&](?:access_token|refresh_token|id_token|token|api_key|apikey|key|client_secret|secret|password|code|sig|signature|auth))=([^&\s#"'<>()]+)/gi,
    (m, head, value) => (value.startsWith(MASKED) ? m : `${head}=${REDACTED}`),
  ],
  // key: value, key=value, "key": "value" (JSON).
  [
    new RegExp(`(?<![A-Za-z0-9_])("?)(${SECRET_KEYS})\\1(\\s*[:=]\\s*)("(?:[^"\\\\]|\\\\.)*"|'[^']*'|[^\\s,;&}\\])]+)`, 'gi'),
    (_m, q, key, sep, value) => `${q}${key}${q}${sep}${mask(value)}`,
  ],
  // Environment variables: GITHUB_TOKEN=…, MUSE_API_KEY: …
  [
    /\b([A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|PASSWD|API_KEY|APIKEY|PRIVATE_KEY))(\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;&)]+)/g,
    (_m, name, sep, value) => `${name}${sep}${mask(value)}`,
  ],
  // Well-known token formats appearing on their own.
  [
    /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}|\d{8,10}:[A-Za-z0-9_-]{35})\b/g,
    () => REDACTED,
  ],
];

export function redact(text: string): string;
export function redact(text: string | undefined): string | undefined;
export function redact(text: string | undefined): string | undefined {
  if (!text) return text;
  let out = text;
  for (const [rx, fn] of RULES) out = out.replace(rx, fn as (...m: string[]) => string);
  return out;
}
