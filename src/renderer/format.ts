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
  const h = Math.floor(d / 3600);
  const m = Math.round((d % 3600) / 60);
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
