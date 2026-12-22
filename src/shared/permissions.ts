import type { DesktopPrefs, HostFlags, Runtime } from './ipc';
import type { Risk } from './audit';

/**
 * Trust, sandbox and approval posture shown in Cài đặt ▸ Quyền & Sandbox
 * (CORE-03), and which changes widen it (those need an explicit
 * confirmation). Pure, no I/O.
 */

/** Path key for comparisons: no `\\?\` prefix, `/` separators, no trailing slash, case-insensitive on Windows paths. */
export function normPath(p: string): string {
  let s = p.trim().replace(/^\\\\\?\\/, '').replace(/\\/g, '/');
  if (s.length > 1) s = s.replace(/\/+$/, '');
  return /^[A-Za-z]:/.test(s) ? s.toLowerCase() : s;
}

/** `trust.json` of the CLI (`{ projects: { <path>: { decision } } }`), read-only. Unknown shapes give `{}`. */
export function parseTrustFile(text: string | null): Record<string, string> {
  if (!text) return {};
  try {
    const v = JSON.parse(text) as { projects?: Record<string, { decision?: unknown }> };
    const out: Record<string, string> = {};
    if (!v || typeof v !== 'object' || !v.projects || typeof v.projects !== 'object') return out;
    for (const [k, d] of Object.entries(v.projects)) if (d && typeof d === 'object' && typeof d.decision === 'string') out[normPath(k)] = d.decision;
    return out;
  } catch {
    return {};
  }
}

export type TrustState = 'flag' | 'trusted' | 'parentTrusted' | 'untrusted' | 'unknown';

export interface ProjectTrust {
  state: TrustState;
  label: string;
  /** trust.json entry the state came from. */
  source?: string;
}

/**
 * Trust of one project: `--trust-workspace` trusts every project for this host;
 * otherwise the CLI's trust.json decision for the folder (or a parent folder,
 * reported as such).
 */
export function projectTrust(project: string, flags: Pick<HostFlags, 'trustWorkspace'>, trust: Record<string, string>): ProjectTrust {
  if (flags.trustWorkspace) return { state: 'flag', label: 'Tin cậy (mọi dự án, --trust-workspace)' };
  const key = normPath(project);
  const own = trust[key];
  if (own) return own === 'trusted' ? { state: 'trusted', label: 'Đã tin cậy (trust.json)', source: key } : { state: 'untrusted', label: `Không tin cậy (trust.json: ${own})`, source: key };
  const parents = Object.keys(trust)
    .filter((k) => trust[k] === 'trusted' && key.startsWith(k + '/'))
    .sort((a, b) => b.length - a.length);
  if (parents[0]) return { state: 'parentTrusted', label: `Thư mục cha đã tin cậy (${parents[0]})`, source: parents[0] };
  return { state: 'unknown', label: 'Chưa tin cậy: Muse CLI hỏi khi cần' };
}

export type SandboxState = 'off' | 'on' | 'unavailable' | 'unknown';

export interface HostPosture {
  sandbox: SandboxState;
  sandboxLabel: string;
  network: string;
  notes: string[];
}

/** What the running host enforces, from the flags Desktop passed and what `initialize` reported. */
export function hostPosture(flags: HostFlags, runtime: Runtime, availability: string | undefined): HostPosture {
  const notes: string[] = [];
  let sandbox: SandboxState;
  if (flags.disableSandbox) sandbox = 'off';
  else if (availability === 'available') sandbox = 'on';
  else if (availability === 'unavailable') sandbox = 'unavailable';
  else sandbox = 'unknown';
  const sandboxLabel = {
    off: 'Tắt (--disable-sandbox): lệnh shell chạy với quyền đầy đủ của tài khoản',
    on: 'Bật: lệnh shell bị giới hạn file và mạng',
    unavailable: 'Yêu cầu bật nhưng Muse CLI báo không khả dụng: lệnh shell bị chặn',
    unknown: 'Yêu cầu bật; Muse CLI chưa báo trạng thái',
  }[sandbox];
  const network = flags.disableSandbox ? 'Không giới hạn (sandbox tắt)' : flags.sandboxNetwork ? flags.sandboxNetwork : 'Mặc định của Muse CLI';
  if (runtime === 'docker') notes.push('CLI chạy trong container Docker: container là lớp cách ly ngoài; lệnh chỉ thấy các thư mục đã mount. Sandbox Windows không dùng được trong container.');
  else notes.push('CLI chạy trực tiếp trên máy này với tài khoản Windows của bạn.');
  return { sandbox, sandboxLabel, network, notes };
}

export interface PostureChange {
  risk: Risk;
  /** Vietnamese reasons, one per widened axis. */
  reasons: string[];
  /** Label of the box the user must tick before confirming (turning the sandbox off). */
  acknowledge?: string;
}

/**
 * The change from `before` to `after` widens what Muse may do without asking:
 * returns what to confirm, or null when nothing widens (narrowing applies directly).
 */
export function widening(before: HostFlags & { autoApprove: boolean }, after: HostFlags & { autoApprove: boolean }): PostureChange | null {
  const reasons: string[] = [];
  let acknowledge: string | undefined;
  if (!before.disableSandbox && after.disableSandbox) {
    reasons.push('Tắt sandbox: lệnh shell của model chạy trực tiếp với quyền tài khoản của bạn, không giới hạn file hay mạng.');
    acknowledge = 'Tôi hiểu rủi ro: lệnh shell sẽ chạy không có sandbox.';
  }
  if (!before.trustWorkspace && after.trustWorkspace) reasons.push('Tin cậy mọi dự án: skills, rules và hook của bất kỳ dự án nào được nạp mà không hỏi.');
  if (!after.disableSandbox && before.sandboxNetwork !== 'enabled' && after.sandboxNetwork === 'enabled') reasons.push('Mở mạng trong sandbox: lệnh shell được truy cập mạng tự do.');
  if (!before.autoApprove && after.autoApprove) {
    reasons.push('Tự động cho phép: Muse chạy lệnh, sửa file và gọi công cụ mà không hỏi trước.');
    acknowledge = acknowledge ?? 'Tôi hiểu Muse sẽ không hỏi trước khi chạy công cụ.';
  }
  return reasons.length ? { risk: 'execute', reasons, acknowledge } : null;
}

type PostureFields = Pick<DesktopPrefs, 'hostFlags' | 'autoApprove' | 'runtime'>;

/** Permission-related prefs that differ, as `field: before → after` lines (audit details). */
export function postureDiff(before: PostureFields, after: PostureFields): string[] {
  const show = (v: unknown) => (v === '' ? '(mặc định)' : String(v));
  const out: string[] = [];
  for (const k of ['trustWorkspace', 'disableSandbox', 'sandboxNetwork'] as const) {
    if (before.hostFlags[k] !== after.hostFlags[k]) out.push(`hostFlags.${k}: ${show(before.hostFlags[k])} → ${show(after.hostFlags[k])}`);
  }
  if (before.autoApprove !== after.autoApprove) out.push(`autoApprove: ${before.autoApprove} → ${after.autoApprove}`);
  if (before.runtime !== after.runtime) out.push(`runtime: ${before.runtime} → ${after.runtime}`);
  return out;
}
