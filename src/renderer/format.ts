export function relTime(iso?: string | number | null): string {
  if (iso === undefined || iso === null || iso === '') return '';
  const t = typeof iso === 'number' ? iso : Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const d = (Date.now() - t) / 1000;
  if (d < 45) return 'vừa xong';
  if (d < 3600) return `${Math.round(d / 60)} phút trước`;
  if (d < 86400) return `${Math.round(d / 3600)} giờ trước`;
  if (d < 86400 * 7) return `${Math.round(d / 86400)} ngày trước`;
  return new Date(t).toLocaleDateString('vi-VN');
}

export function untilTime(ms?: number | null): string {
  if (!ms) return '';
  const d = (ms - Date.now()) / 1000;
  if (d <= 0) return 'đã đặt lại';
  // Round once on whole minutes, so 1 h 59 m 40 s reads "2 giờ 0 phút", never "1 giờ 60 phút".
  const total = Math.round(d / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h >= 24) {
    const days = Math.floor(h / 24);
    return `${days} ngày ${h % 24} giờ`;
  }
  return h > 0 ? `${h} giờ ${m} phút` : `${m} phút`;
}

export function dateTime(ms?: number | string | null): string {
  if (ms === undefined || ms === null || ms === '') return '';
  const t = typeof ms === 'number' ? ms : Date.parse(ms);
  if (!Number.isFinite(t)) return '';
  return new Date(t).toLocaleString('vi-VN');
}

export function num(n?: number | null): string {
  if (n === undefined || n === null || !Number.isFinite(n)) return '—';
  return n.toLocaleString('vi-VN');
}

export function compact(n?: number | null): string {
  if (n === undefined || n === null || !Number.isFinite(n)) return '—';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return String(n);
}

/** File size, e.g. "512 B", "4,2 KB", "18 MB". */
export function bytes(n?: number | null): string {
  if (n === undefined || n === null || !Number.isFinite(n) || n < 0) return '—';
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString('vi-VN', { maximumFractionDigits: v >= 10 ? 0 : 1 })} ${units[i]}`;
}

export function duration(ms?: number | null): string {
  if (!ms && ms !== 0) return '';
  if (ms < 1000) return `${ms} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)} s`;
  return `${Math.floor(s / 60)} phút ${Math.round(s % 60)} s`;
}

export function baseName(p?: string | null): string {
  if (!p) return '';
  const parts = p.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || p;
}

/** Lower-case, accents removed (đ → d), for diacritic-insensitive search. */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
}

/** Every whitespace-separated term of `query` occurs in `text` (both folded). */
export function matchesAll(text: string, query: string): boolean {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const t = fold(text);
  return terms.every((w) => t.includes(w));
}

export function samePath(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  const n = (s: string) => s.replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase();
  return n(a) === n(b);
}

export function sessionTitle(s: { name?: string; generatedName?: string; title?: string; firstUserPrompt?: string } | undefined | null): string {
  if (!s) return 'Session mới';
  const raw = s.name || s.generatedName || s.title || s.firstUserPrompt || '';
  // Titles are derived from the first prompt; drop markdown markers for display.
  const one = raw
    .replace(/(\*\*|__|~~|`+)/g, '')
    .replace(/^\s*#{1,6}\s+/, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return one ? (one.length > 90 ? one.slice(0, 88) + '…' : one) : 'Session chưa có tiêu đề';
}

export function prettyJson(raw?: string): string {
  if (!raw) return '';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

/** Name shown in the profile card and greeting: Desktop display name, else the account label (email local part). */
export function profileName(displayName: string | undefined, accountLabel: string | undefined): string {
  const d = (displayName || '').trim();
  if (d) return d;
  const l = (accountLabel || '').trim();
  return l.includes('@') ? l.split('@')[0] : l;
}

/** Vietnamese greeting by local hour. */
export function greeting(hour = new Date().getHours()): string {
  if (hour >= 5 && hour < 11) return 'Chào buổi sáng';
  if (hour >= 11 && hour < 13) return 'Chào buổi trưa';
  if (hour >= 13 && hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

const ACCOUNT_STATE_LABEL: Record<string, string> = {
  loggedOut: 'chưa đăng nhập',
  accountLogin: 'đã đăng nhập',
  apiKey: 'API key',
  envKey: 'khoá từ biến môi trường',
};

export function accountStateLabel(state: string | undefined): string {
  if (!state) return 'đang kiểm tra…';
  return ACCOUNT_STATE_LABEL[state] || state;
}
