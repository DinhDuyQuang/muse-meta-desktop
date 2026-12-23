import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { ActivityEntry, AppPaths, CliInfo, DesktopPrefs, DockerState, DockerStatus, OpResult, Runtime, SecretKind, SecretMeta, TempSnapshot } from '../../shared/ipc';
import type { TelegramWorkerStatus } from '../../shared/telegram';
import type { RemoteHost, RemoteProbeResult } from '../../shared/remote';
import { BACKGROUND_PRESETS, computeSafeOverlay, DEFAULT_BACKGROUND, resolveBackgroundUrl, sanitizeBackgroundPrefs } from '../../shared/background';
import { DEFAULT_FONT_PREFS, FONT_AREAS, FONT_FAMILY_CHOICES, FONT_PRESETS, sanitizeFontPrefs, type FontArea } from '../../shared/fonts';
import { CURSOR_PACKS, cursorCssVars, DEFAULT_CURSOR_PREFS, type CursorPrefs } from '../../shared/cursors';
import { isMounted, toContainer } from '../../shared/path-map';
import type { ReasoningEffort, Session, SessionLimits } from '../../shared/msp/msp';
import { hostPosture, projectTrust, type SandboxState, type TrustState } from '../../shared/permissions';
import { RISK_LABEL, type AuditEntry } from '../../shared/audit';
import { CLASS_LABEL } from '../../shared/method-policy';
import { SOURCE_LABEL, VERSION_STATUS_LABEL, type VersionStatus } from '../../shared/capabilities';
import { useCapability } from '../capabilities';
import { withProvider } from '../../shared/cli-settings';
import { AUTO_KINDS, defaultAutoModel, type AutoKind, type AutoRule } from '../../shared/auto-model';
import { act, muse, read } from '../api';
import { EFFORTS } from '../commands';
import { bytes, dateTime, fold, samePath } from '../format';
import { openDbFolder } from './DbErrorScreen';
import { changeHostFlags, confirmAction, errorText, openPopup, refreshCliFiles, requestAutoApprove, setState, toast, updatePrefs, useStore } from '../store';
import { ACCENTS, familyOf, MUSE_FAMILIES, resolveTheme, THEME_PAIRS, THEMES, TUI_THEME_IDS, type Palette } from '../themes';
import { AccountSection } from './AccountSection';
import { CliUpdateBox } from './CliUpdate';
import { HooksTab, McpTab, PluginsTab, SkillsTab } from './Extensions';
import { Modal } from './Modals';
import { Field, Segmented, StatusChip, Switch, type Tone } from './ui';
import { WorkflowDiagnostics } from './WorkflowStatus';
import { StorageTab } from './Storage';
import {
  IconAlert,
  IconCheck,
  IconContainer,
  IconCopy,
  IconCpu,
  IconCube,
  IconDatabase,
  IconFolder,
  IconTerminal,
  IconHook,
  IconMonitor,
  IconMoon,
  IconPalette,
  IconPlug,
  IconSearch,
  IconSettings,
  IconShield,
  IconSliders,
  IconSpark,
  IconStethoscope,
  IconSun,
  IconUser,
  IconX,
} from './Icons';

type Tab = 'general' | 'appearance' | 'personalization' | 'model' | 'approval' | 'storage' | 'secrets' | 'connections' | 'skills' | 'mcp' | 'plugins' | 'hooks' | 'cli' | 'account' | 'runtime' | 'diagnostics';

interface TabDef {
  id: Tab;
  label: string;
  desc: string;
  icon: ReactNode;
}

const GROUPS: Array<{ label: string; tabs: TabDef[] }> = [
  {
    label: 'Ứng dụng',
    tabs: [
      { id: 'general', label: 'Chung', desc: 'File cài đặt của Desktop và hiển thị transcript.', icon: <IconSettings size={16} /> },
      { id: 'appearance', label: 'Giao diện', desc: 'Chế độ sáng/tối, theme, màu nhấn, mật độ, cỡ chữ, bo góc, độ rộng khung chat và chuyển động.', icon: <IconPalette size={16} /> },
      { id: 'personalization', label: 'Cá nhân hoá', desc: 'Hồ sơ và hướng dẫn mặc định được chèn vào lượt đầu của cuộc trò chuyện mới trong ngân sách token.', icon: <IconUser size={16} /> },
      { id: 'model', label: 'Model', desc: 'Model và mức suy luận cho session mới.', icon: <IconCpu size={16} /> },
      { id: 'approval', label: 'Quyền & Sandbox', desc: 'Trạng thái tin cậy, sandbox và phê duyệt theo runtime và dự án; mở rộng quyền luôn cần xác nhận và được ghi nhật ký kiểm toán.', icon: <IconShield size={16} /> },
      {
        id: 'storage',
        label: 'Lưu trữ',
        desc: 'Dung lượng theo nhóm dữ liệu của Desktop (Thư viện, Memory, RAG, Cache, Thùng rác, File tạm, cơ sở dữ liệu), dữ liệu nào tái tạo được và dọn từng nhóm.',
        icon: <IconDatabase size={16} />,
      },
      { id: 'secrets', label: 'Bí mật', desc: 'Lưu secret gắn với thiết bị trong secrets.json (mã hoá safeStorage); giá trị luôn bị che sau khi lưu.', icon: <IconShield size={16} /> },
      { id: 'connections', label: 'Kết nối', desc: 'Trạng thái kết nối GitHub, Vercel và Telegram.', icon: <IconPlug size={16} /> },
    ],
  },
  {
    label: 'Mở rộng',
    tabs: [
      { id: 'skills', label: 'Skills', desc: 'Skills của Muse CLI (toàn cục và dự án), cài từ GitHub.', icon: <IconSpark size={16} /> },
      { id: 'mcp', label: 'MCP', desc: 'Máy chủ MCP: xem, sửa JSON, thêm mới và áp dụng ngay.', icon: <IconPlug size={16} /> },
      { id: 'plugins', label: 'Plugins', desc: 'Plugin và marketplace của Muse CLI.', icon: <IconCube size={16} /> },
      { id: 'hooks', label: 'Hooks', desc: 'Hook đang cấu hình trong settings.json của Muse CLI.', icon: <IconHook size={16} /> },
    ],
  },
  {
    label: 'Muse CLI',
    tabs: [
      { id: 'cli', label: 'Cấu hình Muse CLI', desc: 'Cấu hình thật của Muse CLI, đọc và ghi qua chính CLI.', icon: <IconSliders size={16} /> },
      { id: 'account', label: 'Tài khoản', desc: 'Đăng nhập, API key và đăng xuất (do Muse CLI thực hiện).', icon: <IconUser size={16} /> },
      { id: 'runtime', label: 'CLI/Runtime', desc: 'CLI trên máy tính hoặc trên Docker, vị trí và phiên bản, cập nhật, cách khởi chạy.', icon: <IconMonitor size={16} /> },
    ],
  },
  {
    label: 'Hỗ trợ',
    tabs: [{ id: 'diagnostics', label: 'Chẩn đoán', desc: 'Kết nối, workflow, quyền được cấp, nhật ký thao tác với Muse CLI và nhật ký kiểm toán.', icon: <IconStethoscope size={16} /> }],
  },
];
const ALL_TABS = GROUPS.flatMap((g) => g.tabs);

/** Old tab ids still accepted by `{ kind: 'settings', tab }`. */
const TAB_ALIASES: Record<string, Tab> = { desktop: 'runtime' };

/** Search index: Vietnamese and English words per section. */
const SETTINGS_INDEX: Array<{ tab: Tab; title: string; keywords: string[] }> = [
  { tab: 'general', title: 'Chung', keywords: ['chung', 'general', 'file cài đặt', 'usersettings', 'json', 'thư mục', 'nội bộ', 'internal', 'hook', 'reminder', 'transcript'] },
  { tab: 'appearance', title: 'Giao diện', keywords: ['giao diện', 'appearance', 'theme', 'chủ đề', 'sáng', 'tối', 'light', 'dark', 'hệ thống', 'system', 'màu', 'màu nhấn', 'accent', 'xanh', 'blue', 'green', 'hồng', 'mật độ', 'density', 'gọn', 'compact', 'cỡ chữ', 'font', 'bo góc', 'radius', 'độ rộng', 'chat width', 'chuyển động', 'motion', 'animation', 'tui'] },
  { tab: 'personalization', title: 'Cá nhân hoá', keywords: ['cá nhân hoá', 'personalization', 'profile', 'hồ sơ', 'prompt', 'context', 'ngữ cảnh', 'hướng dẫn'] },
  { tab: 'model', title: 'Model', keywords: ['model', 'mô hình', 'effort', 'suy luận', 'reasoning', 'mặc định', 'default', 'muse-spark', 'tự động', 'auto', 'orchestrator', 'muse-wonder'] },
  { tab: 'approval', title: 'Quyền & Sandbox', keywords: ['phê duyệt', 'approval', 'tự động cho phép', 'allow', 'apply', 'allowall', 'quyền', 'permission', 'tin cậy', 'trust', 'sandbox', 'network', 'mạng', 'bảo mật', 'security', 'dự án'] },
  {
    tab: 'storage',
    title: 'Lưu trữ',
    keywords: ['lưu trữ', 'storage', 'dung lượng', 'disk', 'cache', 'bộ nhớ đệm', 'dọn', 'clear', 'cleanup', 'thư viện', 'library', 'memory', 'rag', 'thùng rác', 'trash', 'file tạm', 'temp', 'cơ sở dữ liệu', 'database', 'sao lưu', 'backup', 'xuất', 'export', 'toàn vẹn', 'integrity'],
  },
  { tab: 'secrets', title: 'Bí mật', keywords: ['bí mật', 'secret', 'secrets.json', 'token', 'oauth', 'client secret', 'api key'] },
  { tab: 'connections', title: 'Kết nối', keywords: ['kết nối', 'connections', 'github', 'vercel', 'telegram', 'oauth'] },
  { tab: 'skills', title: 'Skills', keywords: ['skill', 'skills', 'github', 'cài', 'install', 'blender'] },
  { tab: 'mcp', title: 'MCP', keywords: ['mcp', 'server', 'máy chủ', 'browser', 'json', 'chrome'] },
  { tab: 'plugins', title: 'Plugins', keywords: ['plugin', 'plugins', 'marketplace', 'tiện ích'] },
  { tab: 'hooks', title: 'Hooks', keywords: ['hook', 'hooks', 'sự kiện', 'event'] },
  { tab: 'cli', title: 'Cấu hình Muse CLI', keywords: ['cấu hình', 'config', 'settings.json', 'cli', 'web search', 'web fetch', 'workflow', 'artifact', 'provider'] },
  { tab: 'account', title: 'Tài khoản', keywords: ['tài khoản', 'account', 'đăng nhập', 'login', 'đăng xuất', 'logout', 'api key', 'khoá', 'meta'] },
  { tab: 'runtime', title: 'CLI/Runtime', keywords: ['runtime', 'cli', 'phiên bản', 'version', 'cập nhật', 'update', 'đường dẫn', 'path', 'launcher', 'binary', 'khởi chạy', 'docker', 'container', 'compose', 'mount', 'máy tính', 'wsl'] },
  { tab: 'diagnostics', title: 'Chẩn đoán', keywords: ['chẩn đoán', 'diagnostics', 'nhật ký', 'log', 'activity', 'stderr', 'kết nối lại', 'restart', 'sandbox', 'quyền được cấp', 'audit', 'kiểm toán', 'workflow', 'token', 'telemetry', 'đo lường'] },
];

function matchTabs(q: string): Tab[] {
  const f = fold(q.trim());
  if (!f) return ALL_TABS.map((t) => t.id);
  return SETTINGS_INDEX.filter((e) => fold(e.title).includes(f) || e.keywords.some((k) => fold(k).includes(f))).map((e) => e.tab);
}

type Val = string | boolean | null;

const KEY_LABEL: Record<string, string> = {
  model: 'Model mặc định',
  provider: 'Provider',
  reasoning_effort: 'Mức suy luận mặc định',
  'permissions.default_profile': 'Quyền mặc định cho session mới',
  'run.workflow_trigger_mode': 'Kích hoạt workflow',
  'tools.artifact.enabled': 'Công cụ artifact',
  'tools.web_fetch.enabled': 'Công cụ web fetch',
  'tools.web_search.mode': 'Tìm kiếm web',
  contributor_mode_enabled: 'Contributor mode',
};

const show = (v: unknown) => (v === undefined ? '(mặc định)' : v === null ? '(xoá → mặc định)' : JSON.stringify(v));

/** Settings served by the CLI itself. Writes go through settings/writeMany. */
function CliTab() {
  const models = useStore((s) => s.models);
  const profiles = useStore((s) => s.profiles);
  const files = useStore((s) => s.cliFiles);
  const [schema, setSchema] = useState<Record<string, any> | null>(null);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [edits, setEdits] = useState<Record<string, Val>>({});
  const [confirming, setConfirming] = useState(false);
  const [err, setErr] = useState('');

  const load = async () => {
    const [s, v] = await Promise.all([read<{ keys: Record<string, any> }>('settings/readSchema'), read<{ values: Record<string, unknown> }>('settings/read')]);
    if (!s.ok) return setErr(errorText(s.error));
    if (!v.ok) return setErr(errorText(v.error));
    setSchema(s.result.keys);
    setValues(v.result.values);
    setEdits({});
    setErr('');
    void refreshCliFiles();
  };
  useEffect(() => {
    void load();
  }, []);

  const keys = useMemo(() => (schema ? Object.keys(schema).filter((k) => !schema[k].hidden).sort() : []), [schema]);
  const changes = Object.entries(edits).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(values[k] ?? null) || (v === null && k in values));

  const save = async () => {
    const provider = (typeof values.provider === 'string' && values.provider) || models?.providerId || 'meta';
    const r = await act<{ results: Array<{ keyPath: string; effectiveValue: Val }> }>('settings/writeMany', {
      edits: withProvider(
        changes.map(([keyPath, value]) => ({ keyPath, value })),
        provider,
      ),
    });
    setConfirming(false);
    if (!r.ok) return toast(`Không lưu được: ${errorText(r.error)}`, 'error');
    toast('Đã lưu vào cấu hình Muse CLI.', 'ok');
    await load();
  };

  const control = (k: string) => {
    const sch = schema![k];
    const cur = (k in edits ? edits[k] : values[k]) as Val | undefined;
    const managed = sch.constraint ? <span className="pill">được quản lý</span> : null;
    const set = (v: Val) => setEdits((e) => ({ ...e, [k]: v }));
    let input: ReactNode;
    if (sch.type === 'boolean') {
      input = (
        <Segmented
          small
          label={KEY_LABEL[k] || k}
          value={cur === undefined || cur === null ? '' : String(cur)}
          onChange={(v) => set(v === '' ? null : v === 'true')}
          options={[
            { value: '', label: 'Mặc định' },
            { value: 'true', label: 'Bật' },
            { value: 'false', label: 'Tắt' },
          ]}
        />
      );
    } else if (k === 'model' && models) {
      input = (
        <select className="input" aria-label={KEY_LABEL[k]} value={(cur as string) ?? ''} onChange={(e) => set(e.target.value || null)}>
          <option value="">(mặc định của provider)</option>
          {models.models.map((m) => (
            <option key={m.modelId} value={m.modelId}>
              {m.displayLabel}
            </option>
          ))}
          {typeof cur === 'string' && cur && !models.models.some((m) => m.modelId === cur) && <option value={cur}>{cur}</option>}
        </select>
      );
    } else if (k === 'permissions.default_profile' && profiles.length) {
      input = (
        <select className="input" aria-label={KEY_LABEL[k]} value={(cur as string) ?? ''} onChange={(e) => set(e.target.value || null)}>
          <option value="">(mặc định)</option>
          {profiles.map((p) => (
            <option key={p.profileId} value={p.profileId}>
              {p.label} ({p.profileId})
            </option>
          ))}
        </select>
      );
    } else if (Array.isArray(sch.enum)) {
      input = (
        <select className="input" aria-label={KEY_LABEL[k] || k} value={(cur as string) ?? ''} onChange={(e) => set(e.target.value || null)}>
          <option value="">(mặc định)</option>
          {sch.enum.map((o: string) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      );
    } else {
      input = <input className="input" aria-label={KEY_LABEL[k] || k} value={(cur as string) ?? ''} placeholder="(mặc định)" onChange={(e) => set(e.target.value === '' ? null : e.target.value)} />;
    }
    return (
      <div key={k} className={`setting ${k in edits ? 'dirty' : ''}`}>
        <div>
          <div>
            {KEY_LABEL[k] || k} {managed}
          </div>
          <code className="small muted">{k}</code>
        </div>
        {input}
      </div>
    );
  };

  return (
    <div>
      <p className="small muted">
        Đây là cấu hình thật của Muse CLI. Desktop đọc bằng <code>settings/read</code> và chỉ ghi khi bạn bấm Lưu, thông qua chính Muse CLI (<code>settings/writeMany</code>). Terminal và Desktop luôn thấy cùng giá trị.
      </p>
      {files && (
        <p className="small muted">
          File: <code>{files.settingsPath}</code>
        </p>
      )}
      {err && <p className="error-text small">{err}</p>}
      <div className="settings-group">{schema && keys.map(control)}</div>
      {confirming ? (
        <div className="confirm-inline">
          <strong>Ghi {changes.length} thay đổi vào cấu hình Muse CLI?</strong>
          <ul className="detail-list">
            {changes.map(([k, v]) => (
              <li key={k}>
                <code>{k}</code>: {show(values[k])} → <strong>{show(v)}</strong>
              </li>
            ))}
          </ul>
          <div className="row gap">
            <button className="btn" onClick={() => setConfirming(false)}>
              Huỷ
            </button>
            <button className="btn primary" onClick={() => void save()}>
              Xác nhận ghi
            </button>
          </div>
        </div>
      ) : (
        <div className="row gap">
          <button className="btn" onClick={() => setEdits({})} disabled={!changes.length}>
            Bỏ thay đổi
          </button>
          <button className="btn primary" onClick={() => setConfirming(true)} disabled={!changes.length}>
            Lưu thay đổi…
          </button>
          <button className="btn ghost" onClick={() => void load()}>
            Tải lại
          </button>
        </div>
      )}
      {files?.settings && (
        <details className="raw">
          <summary className="small">Toàn bộ settings.json (chỉ đọc, gồm cả thiết lập riêng của TUI)</summary>
          <pre className="output">{JSON.stringify(files.settings, null, 2)}</pre>
        </details>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Giao diện
// ---------------------------------------------------------------------------

function Swatch({ p }: { p: Palette }) {
  return (
    <span className="swatch" style={{ background: p.bg, borderColor: p.border }} aria-hidden="true">
      <i style={{ background: p.panel }} />
      <b style={{ background: p.surface, borderColor: p.border }}>
        <em style={{ background: p.accent }} />
      </b>
    </span>
  );
}

/** Radio group of cards with arrow-key navigation. */
function CardGroup({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const onKey = (e: React.KeyboardEvent) => {
    const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'];
    if (!keys.includes(e.key)) return;
    const items = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)') || []);
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    const next = items[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
    next.focus();
    next.click();
  };
  return (
    <div ref={ref} role="radiogroup" aria-label={label} className={className} onKeyDown={onKey}>
      {children}
    </div>
  );
}

function AppearanceTab() {
  const prefs = useStore((s) => s.prefs);
  const tui = useStore((s) => s.cliFiles?.tuiTheme);
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  if (!prefs) return null;
  const wantDark = prefs.colorMode === 'dark' || (prefs.colorMode === 'system' && systemDark);
  const family = familyOf(prefs.theme);
  const paired = prefs.theme !== 'cli' && !!THEME_PAIRS[prefs.theme];
  const set = (patch: Partial<DesktopPrefs>) => void updatePrefs(patch);
  const activeFamilyId = family?.id;
  const shownLight = resolveTheme({ theme: prefs.theme, colorMode: prefs.colorMode, systemDark, tuiTheme: tui }).palette.light;
  const accentRadio = (id: string, label: string, color: string | null) => {
    const on = prefs.accent === id;
    return (
      <button key={id || 'theme'} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} className={`accent-dot ${on ? 'on' : ''}`} title={label} onClick={() => set({ accent: id })}>
        <span className="accent-fill" style={color ? { background: color } : undefined} aria-hidden="true">
          {on && <IconCheck size={14} />}
        </span>
        <span className="accent-label">{label}</span>
      </button>
    );
  };

  return (
    <div className="appearance">
      <div className="settings-group">
        <Field
          label="Chế độ màu"
          hint={
            prefs.theme === 'cli'
              ? 'Đang theo theme của Muse CLI nên chế độ màu không áp dụng.'
              : !paired
                ? `Theme ${prefs.theme} chỉ có một biến thể nên chế độ màu không áp dụng.`
                : 'Theo hệ thống: đổi theo cài đặt sáng/tối của Windows.'
          }
        >
          <Segmented
            label="Chế độ màu"
            value={prefs.colorMode}
            onChange={(v) => {
              // Keep the stored id on the variant that matches the new mode.
              const dark = v === 'dark' || (v === 'system' && systemDark);
              const pair = THEME_PAIRS[prefs.theme];
              const themeFix = pair && prefs.theme !== 'cli' && THEMES[prefs.theme].light === dark ? { theme: pair } : {};
              set({ colorMode: v, ...themeFix });
            }}
            options={[
              { value: 'light', label: <><IconSun size={14} /> Sáng</> },
              { value: 'dark', label: <><IconMoon size={14} /> Tối</> },
              { value: 'system', label: <><IconMonitor size={14} /> Theo hệ thống</> },
            ]}
          />
        </Field>
      </div>

      <h3 className="settings-sub">Theme Muse</h3>
      <p className="small muted">Nền kem ấm của Muse với màu nhấn hồng, các sắc xanh dương và xanh lá. Mỗi theme có bản sáng và tối.</p>
      <CardGroup label="Theme Muse" className="theme-gallery">
        {MUSE_FAMILIES.map((f) => {
          const on = activeFamilyId === f.id && prefs.theme !== 'cli';
          return (
            <button key={f.id} type="button" role="radio" aria-checked={on} tabIndex={on || (!activeFamilyId && f.id === 'rose') ? 0 : -1} className={`theme-card ${on ? 'on' : ''}`} onClick={() => set({ theme: wantDark ? f.darkId : f.lightId })}>
              <span className="theme-card-swatches">
                <Swatch p={THEMES[f.lightId]} />
                <Swatch p={THEMES[f.darkId]} />
              </span>
              <span className="theme-card-label">
                {on && <IconCheck size={14} />} {f.label}
              </span>
            </button>
          );
        })}
      </CardGroup>

      <h3 className="settings-sub">Theme của TUI</h3>
      <p className="small muted">Giống /theme trong TUI. Lựa chọn ở đây chỉ áp dụng cho Desktop; Desktop không ghi tui.theme của CLI.</p>
      <CardGroup label="Theme của TUI" className="theme-grid">
        <button type="button" role="radio" aria-checked={prefs.theme === 'cli'} tabIndex={prefs.theme === 'cli' ? 0 : -1} className={`theme-chip ${prefs.theme === 'cli' ? 'on' : ''}`} onClick={() => set({ theme: 'cli' })}>
          <IconMonitor size={14} /> Theo Muse CLI (tui.theme = {tui || 'mặc định'})
        </button>
        {TUI_THEME_IDS.map((t) => {
          const p = THEMES[t];
          const on = prefs.theme === t;
          return (
            <button key={t} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} className={`theme-chip ${on ? 'on' : ''}`} onClick={() => set({ theme: t })} title={t}>
              <span className="mini-swatch" style={{ background: p.bg, borderColor: p.border }} aria-hidden="true">
                <em style={{ background: p.accent }} />
              </span>
              <span className="ellipsis">{t}</span>
            </button>
          );
        })}
      </CardGroup>

      <h3 className="settings-sub">Màu nhấn</h3>
      <CardGroup label="Màu nhấn" className="accent-grid">
        {accentRadio('', 'Theo theme', null)}
        {ACCENTS.map((a) => accentRadio(a.id, a.label, shownLight ? a.light.accent : a.dark.accent))}
      </CardGroup>

      <div className="settings-group">
        <Field label="Mật độ" hint="Gọn: nút, ô nhập, dòng danh sách và khoảng cách nhỏ hơn, hiện được nhiều nội dung hơn. Vùng bấm vẫn ít nhất 32 px.">
          <Segmented label="Mật độ" value={prefs.density} onChange={(v) => set({ density: v })} options={[{ value: 'comfortable', label: 'Thoải mái' }, { value: 'compact', label: 'Gọn' }]} />
        </Field>
        <Field label="Bo góc" hint="Độ bo của thẻ và nút.">
          <Segmented label="Bo góc" value={prefs.radius} onChange={(v) => set({ radius: v })} options={[{ value: 'sm', label: 'Nhỏ' }, { value: 'md', label: 'Vừa' }, { value: 'lg', label: 'Lớn' }]} />
        </Field>
        <Field label="Độ rộng khung chat" hint="Chiều rộng tối đa của cột hội thoại.">
          <Segmented
            label="Độ rộng khung chat"
            value={prefs.chatWidth}
            onChange={(v) => set({ chatWidth: v })}
            options={[{ value: 'narrow', label: 'Hẹp' }, { value: 'normal', label: 'Vừa' }, { value: 'wide', label: 'Rộng' }, { value: 'full', label: 'Toàn màn hình' }]}
          />
        </Field>
        <Field label="Cỡ chữ" hint={`${Math.round(prefs.fontScale * 100)}% so với mặc định.`} htmlFor="font-scale">
          <div className="range-row">
            <span className="small muted" aria-hidden="true">A</span>
            <input id="font-scale" type="range" min={0.85} max={1.3} step={0.05} value={prefs.fontScale} onChange={(e) => set({ fontScale: Number(e.target.value) })} />
            <span aria-hidden="true">A</span>
          </div>
        </Field>
        <Field label="Giảm chuyển động" hint="Desktop luôn tôn trọng cài đặt giảm chuyển động của Windows; bật để luôn tắt hiệu ứng.">
          <Switch label="Giảm chuyển động" checked={prefs.reduceMotion} onChange={(v) => set({ reduceMotion: v })} />
        </Field>
      </div>

      <BackgroundSection />
      <FontSection />
      <CursorSection />
    </div>
  );
}

function CursorSection() {
  const saved = useStore((s) => s.prefs?.cursors ?? DEFAULT_CURSOR_PREFS);
  const [draft, setDraft] = useState<CursorPrefs>(saved);
  useEffect(() => {
    setDraft(saved);
  }, [saved]);

  const previewVars = cursorCssVars({ ...draft, enabled: draft.packId !== 'none' });

  return (
    <>
      <h3 className="settings-sub">Bộ con trỏ chuột (trong cửa sổ app)</h3>
      <div className="settings-group">
        <div className="settings-pad">
          <div className="row gap-sm wrap">
            <button
              type="button"
              className={`btn small ${draft.packId === 'none' ? 'primary' : ''}`}
              onClick={() => setDraft({ enabled: false, packId: 'none' })}
            >
              Mặc định hệ thống
            </button>
            {CURSOR_PACKS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`btn small ${draft.packId === p.id ? 'primary' : ''}`}
                onClick={() => setDraft({ ...draft, enabled: true, packId: p.id })}
              >
                {p.name}
              </button>
            ))}
          </div>
          <div
            className="cursor-preview"
            style={{
              ...(previewVars as Record<string, string>),
              cursor: previewVars['--cursor-default'] || 'default',
            }}
          >
            <strong className="small">Vùng xem trước (di chuột vào từng mục bên dưới)</strong>
            <div className="row gap-sm wrap">
              <span className="pill" style={{ cursor: previewVars['--cursor-pointer'] || 'pointer' }}>Nút bấm (pointer)</span>
              <span className="pill" style={{ cursor: previewVars['--cursor-text'] || 'text' }}>Vùng chữ (text)</span>
              <span className="pill" style={{ cursor: previewVars['--cursor-grab'] || 'grab' }}>Kéo thả (grab)</span>
              <span className="pill" style={{ cursor: previewVars['--cursor-wait'] || 'wait' }}>Đang chờ (wait)</span>
              <span className="pill" style={{ cursor: previewVars['--cursor-resize'] || 'ew-resize' }}>Đổi cỡ (resize)</span>
            </div>
          </div>
        </div>
        <div className="settings-actions">
          <button
            type="button"
            className="btn small"
            onClick={async () => {
              const r = await muse.appearance.importCursor('default');
              if (r.canceled) return;
              if (!r.ok || !r.dataUrl) toast(r.error || 'Không nhập được con trỏ.', 'error');
              else {
                setDraft({
                  ...draft,
                  enabled: true,
                  packId: draft.packId === 'none' ? CURSOR_PACKS[0].id : draft.packId,
                  custom: { ...draft.custom, default: { dataUrl: r.dataUrl, hotX: 4, hotY: 4 } },
                });
              }
            }}
          >
            Nhập file con trỏ tuỳ chọn (≤128 KB)…
          </button>
          <button
            type="button"
            className="btn small primary"
            onClick={() => void updatePrefs({ cursors: draft }).then(() => toast('Đã áp dụng bộ con trỏ.', 'ok'))}
          >
            Áp dụng
          </button>
          <button type="button" className="btn small" onClick={() => setDraft(saved)}>
            Huỷ
          </button>
          <button
            type="button"
            className="btn small ghost"
            onClick={() => {
              setDraft(DEFAULT_CURSOR_PREFS);
              void updatePrefs({ cursors: DEFAULT_CURSOR_PREFS });
            }}
          >
            Khôi phục mặc định
          </button>
        </div>
      </div>
    </>
  );
}

function FontSection() {
  const prefs = useStore((s) => s.prefs);
  const fonts = sanitizeFontPrefs(prefs?.fonts);
  const applyPreset = (presetId: string) => {
    const found = FONT_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    void updatePrefs({ fonts: { preset: found.id, areas: JSON.parse(JSON.stringify(found.areas)) } });
  };
  const setArea = (area: FontArea, patch: Partial<(typeof fonts.areas)[FontArea]>) => {
    void updatePrefs({
      fonts: {
        preset: 'custom',
        areas: {
          ...fonts.areas,
          [area]: { ...fonts.areas[area], ...patch },
        },
      },
    });
  };
  const resetArea = (area: FontArea) => {
    setArea(area, DEFAULT_FONT_PREFS.areas[area]);
  };

  return (
    <>
      <h3 className="settings-sub">Font chữ theo khu vực</h3>
      <div className="settings-group">
        <div className="settings-pad">
          <div className="row gap-sm wrap between">
            <div className="row gap-sm wrap">
              {FONT_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`btn small ${fonts.preset === p.id ? 'primary' : ''}`}
                  onClick={() => applyPreset(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn small ghost"
              onClick={() => void updatePrefs({ fonts: JSON.parse(JSON.stringify(DEFAULT_FONT_PREFS)) })}
            >
              Khôi phục tất cả
            </button>
          </div>
        </div>
        <div className="font-area-list">
          {FONT_AREAS.map((a) => {
            const cfg = fonts.areas[a.id];
            return (
              <div key={a.id} className="font-area-row">
                <strong className="small">{a.label}</strong>
                <select className="input" aria-label={`Font ${a.label}`} value={cfg.family} onChange={(e) => setArea(a.id, { family: e.target.value })}>
                  {FONT_FAMILY_CHOICES.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  className="input"
                  aria-label={`Cỡ chữ ${a.label}`}
                  min={10}
                  max={28}
                  value={cfg.sizePx}
                  onChange={(e) => setArea(a.id, { sizePx: Number(e.target.value) })}
                />
                <select className="input" aria-label={`Độ đậm ${a.label}`} value={cfg.weight} onChange={(e) => setArea(a.id, { weight: Number(e.target.value) })}>
                  <option value={400}>400</option>
                  <option value={500}>500</option>
                  <option value={600}>600</option>
                  <option value={700}>700</option>
                </select>
                <button type="button" className="btn tiny ghost" onClick={() => resetArea(a.id)}>
                  Đặt lại
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

function BackgroundSection() {
  const prefs = useStore((s) => s.prefs);
  const bg = sanitizeBackgroundPrefs(prefs?.background);
  const setBg = (patch: Partial<typeof bg>) => void updatePrefs({ background: { ...bg, ...patch } });
  const safeOverlay = computeSafeOverlay(bg.overlay, bg.opacity, false);

  return (
    <>
      <h3 className="settings-sub">Ảnh nền</h3>
      <div className="settings-group">
        <Field label="Bật ảnh nền" hint="Mặc định tắt. Tự động tăng lớp phủ để giữ độ tương phản chữ.">
          <Switch label="Bật ảnh nền" checked={bg.enabled} onChange={(v) => setBg({ enabled: v })} />
        </Field>
        <div className="settings-pad">
          <div className="bg-preview" aria-label="Xem trước ảnh nền">
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backgroundImage: `url("${resolveBackgroundUrl(bg)}")`,
                backgroundSize: bg.fit,
                backgroundPosition: bg.position,
                opacity: bg.enabled ? bg.opacity : 0.25,
                filter: bg.blur > 0 ? `blur(${bg.blur}px)` : undefined,
              }}
            />
            <div style={{ position: 'absolute', inset: 0, background: 'var(--bg)', opacity: safeOverlay }} />
            <div style={{ position: 'relative', zIndex: 1 }}>
              <strong>Xem trước độ tương phản</strong>
              <div className="small muted">Văn bản luôn dễ đọc kể cả khi tăng độ rõ ảnh nền (overlay thực tế: {Math.round(safeOverlay * 100)}%).</div>
            </div>
          </div>
          <div className="row gap-sm wrap">
            {BACKGROUND_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`btn small ${!bg.customDataUrl && bg.presetId === p.id ? 'primary' : ''}`}
                onClick={() => setBg({ enabled: true, presetId: p.id, customDataUrl: undefined, customFile: undefined })}
              >
                {p.name}
              </button>
            ))}
          </div>
          <div className="row gap-sm wrap">
            <select className="input" aria-label="Kiểu hiển thị ảnh nền" value={bg.fit} onChange={(e) => setBg({ fit: e.target.value === 'contain' ? 'contain' : 'cover' })}>
              <option value="cover">Phủ kín (cover)</option>
              <option value="contain">Vừa khung (contain)</option>
            </select>
            <select className="input" aria-label="Vị trí ảnh nền" value={bg.position} onChange={(e) => setBg({ position: e.target.value as 'center' | 'top' | 'bottom' })}>
              <option value="center">Giữa</option>
              <option value="top">Trên</option>
              <option value="bottom">Dưới</option>
            </select>
            <button
              type="button"
              className="btn small"
              onClick={async () => {
                const r = await muse.appearance.importBackground();
                if (r.canceled) return;
                if (!r.ok || !r.dataUrl) toast(r.error || 'Không nhập được ảnh.', 'error');
                else setBg({ enabled: true, customFile: r.fileName, customDataUrl: r.dataUrl });
              }}
            >
              Chọn ảnh từ máy (≤8 MB)…
            </button>
            <button
              type="button"
              className="btn small ghost"
              onClick={() => {
                if (bg.customFile) void muse.appearance.removeBackground(bg.customFile);
                void updatePrefs({ background: { ...DEFAULT_BACKGROUND } });
              }}
            >
              Khôi phục mặc định
            </button>
          </div>
        </div>
        <Field label="Độ rõ ảnh" hint={`${Math.round(bg.opacity * 100)}%`}>
          <input type="range" min={0.05} max={1} step={0.05} value={bg.opacity} onChange={(e) => setBg({ opacity: Number(e.target.value) })} />
        </Field>
        <Field label="Lớp phủ nền" hint={`${Math.round(bg.overlay * 100)}% (tối thiểu an toàn ${Math.round(safeOverlay * 100)}%)`}>
          <input type="range" min={0} max={0.95} step={0.05} value={bg.overlay} onChange={(e) => setBg({ overlay: Number(e.target.value) })} />
        </Field>
        <Field label="Làm mờ (blur)" hint={`${bg.blur} px`}>
          <input type="range" min={0} max={24} step={1} value={bg.blur} onChange={(e) => setBg({ blur: Number(e.target.value) })} />
        </Field>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Chung, Model, Quyền & Sandbox, CLI/Runtime
// ---------------------------------------------------------------------------

function GeneralTab() {
  const prefs = useStore((s) => s.prefs);
  const [path, setPath] = useState('');
  useEffect(() => {
    void muse.prefs.path().then(setPath);
  }, []);
  if (!prefs) return null;
  return (
    <div className="settings-group">
      <Field label="File cài đặt" hint="Cài đặt của Desktop lưu dạng JSON giống settings.json của Muse CLI. Sửa file bằng tay thì Desktop tự nạp lại.">
        <div className="row gap-sm">
          <code className="small ellipsis path-code" title={path}>
            {path}
          </code>
          <button className="btn small" onClick={() => void muse.shell.showItemInFolder(path)}>
            Mở thư mục
          </button>
        </div>
      </Field>
      <Field label="Hiện tác vụ nội bộ" hint="Hiện reminder, hook và các item nội bộ khác trong transcript.">
        <Switch label="Hiện tác vụ nội bộ" checked={prefs.showInternalItems} onChange={(v) => void updatePrefs({ showInternalItems: v })} />
      </Field>
    </div>
  );
}

/** Model/effort defaults for new sessions. */
function PersonalizationTab() {
  const prefs = useStore((s) => s.prefs);
  const writeCap = useCapability('settings/writeValue');
  const p = prefs?.personalization ?? { enabled: false, instructions: '', tokenBudget: 1200 };
  const [text, setText] = useState(p.instructions);
  useEffect(() => {
    setText(p.instructions);
  }, [p.instructions]);
  if (!prefs) return null;

  const est = Math.ceil(text.trim().length / 4);
  const save = (next: Partial<typeof p>) => void updatePrefs({ personalization: { ...p, ...next } });
  const applyCliGlobal = () => {
    const val = text.trim();
    if (!val) {
      toast('Nhập hướng dẫn trước khi áp dụng vào Muse CLI.', 'info');
      return;
    }
    confirmAction({
      title: 'Áp dụng toàn cục vào Muse CLI',
      body: 'Ghi nội dung này vào khoá `run.system_prompt_append` của Muse CLI để áp dụng cho mọi phiên (kể cả ngoài Desktop). Không ghi đè chính sách bảo mật của CLI.',
      confirmLabel: 'Ghi cấu hình CLI',
      risk: 'write',
      onConfirm: async () => {
        const res = await act('settings/writeValue', { key: 'run.system_prompt_append', value: val });
        if (res.ok) toast('Đã ghi `run.system_prompt_append` vào Muse CLI.', 'ok');
        else toast(res.error?.message || 'Không ghi được cấu hình CLI.', 'error');
      },
    });
  };

  return (
    <div className="settings-group">
      <Field label="Bật hồ sơ cá nhân hoá" hint="Chỉ chèn vào lượt đầu của cuộc trò chuyện mới (có chip xem/bỏ chọn trên khung soạn). Không ghi đè quyền hoặc chính sách của Muse CLI.">
        <Switch label="Bật hồ sơ cá nhân hoá" checked={p.enabled} onChange={(v) => save({ enabled: v })} />
      </Field>
      <Field label="Hướng dẫn mặc định" hint={`Ước lượng: ~${est} token (tối đa 12 000 ký tự).`} stacked>
        <textarea
          className="input"
          rows={5}
          aria-label="Hướng dẫn mặc định"
          placeholder="Ví dụ: Luôn trả lời ngắn gọn bằng tiếng Việt; ưu tiên giải thích rõ lý do thay đổi."
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            if (text !== p.instructions) save({ instructions: text });
          }}
        />
      </Field>
      <Field label="Ngân sách token ngữ cảnh" hint="Giới hạn token tối đa cho khối ngữ cảnh do Desktop ghép ở lượt đầu.">
        <select
          className="input"
          aria-label="Ngân sách token ngữ cảnh"
          value={String(p.tokenBudget)}
          onChange={(e) => save({ tokenBudget: Number(e.target.value) })}
        >
          <option value="600">600 token</option>
          <option value="1200">1200 token (mặc định)</option>
          <option value="2000">2000 token</option>
          <option value="4000">4000 token</option>
        </select>
      </Field>
      <div className="settings-actions">
        <button
          type="button"
          className="btn small"
          onClick={() => {
            setText('');
            void updatePrefs({ personalization: { enabled: false, instructions: '', tokenBudget: 1200 } });
            toast('Đã đặt lại hồ sơ cá nhân hoá.', 'ok');
          }}
        >
          Đặt lại mặc định
        </button>
        <button
          type="button"
          className="btn small ghost"
          disabled={!writeCap.available}
          title={writeCap.available ? 'Ghi vào run.system_prompt_append của Muse CLI' : writeCap.reason}
          onClick={applyCliGlobal}
        >
          Áp dụng toàn cục vào Muse CLI…
        </button>
      </div>
    </div>
  );
}

function SecretsTab() {
  const [file, setFile] = useState('');
  const [items, setItems] = useState<SecretMeta[]>([]);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<SecretKind>('oauth-client');
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');

  const load = async () => {
    const [p, list] = await Promise.all([muse.secrets.filePath(), muse.secrets.list()]);
    setFile(p);
    setItems(list);
  };
  useEffect(() => {
    void load();
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await muse.secrets.set({ name: name.trim(), value, kind, note: note.trim() || undefined });
    if (!res.ok) {
      toast(res.error || 'Không lưu được secret.', 'error');
      return;
    }
    setName('');
    setValue('');
    setNote('');
    toast('Đã mã hoá và lưu secret.', 'ok');
    void load();
  };

  const test = async (n: string) => {
    const r = await muse.secrets.test(n);
    toast(r.message, r.ok ? 'ok' : 'error');
  };

  const remove = (n: string) => {
    confirmAction({
      title: 'Xoá secret',
      body: `Xoá secret "${n}" khỏi secrets.json?`,
      confirmLabel: 'Xoá',
      danger: true,
      risk: 'write',
      onConfirm: async () => {
        const r = await muse.secrets.remove(n);
        if (r.ok) {
          toast(`Đã xoá ${n}.`, 'ok');
          void load();
        } else toast(r.error || 'Không xoá được secret.', 'error');
      },
    });
  };

  return (
    <div className="mem-view">
      <div className="row between wrap gap-sm">
        <code className="small path-code">{file || '…'}</code>
        <button type="button" className="btn tiny ghost" onClick={() => void muse.secrets.openFolder()}>
          <IconFolder size={13} /> Mở thư mục
        </button>
      </div>
      <form className="mem-form" onSubmit={(e) => void save(e)}>
        <div className="row gap-sm wrap">
          <input className="input grow" aria-label="Tên secret" placeholder="Tên secret (vd. github.clientId, mcp.env.MY_KEY)" value={name} onChange={(e) => setName(e.target.value)} />
          <select className="input" aria-label="Loại secret" value={kind} onChange={(e) => setKind(e.target.value as SecretKind)}>
            <option value="oauth-client">OAuth Client</option>
            <option value="oauth-token">OAuth Token</option>
            <option value="bot-token">Bot Token</option>
            <option value="remote-token">Remote Token</option>
            <option value="mcp-env">MCP Env (${'{VAR}'})</option>
            <option value="other">Khác</option>
          </select>
        </div>
        <input type="password" className="input" aria-label="Giá trị secret" placeholder="Giá trị secret (luôn bị che sau khi lưu)" value={value} onChange={(e) => setValue(e.target.value)} />
        <div className="row gap-sm">
          <input className="input grow" aria-label="Ghi chú secret" placeholder="Ghi chú (tuỳ chọn)" value={note} onChange={(e) => setNote(e.target.value)} />
          <button type="submit" className="btn small primary">
            Lưu secret
          </button>
        </div>
      </form>
      {items.length === 0 ? (
        <p className="small muted">Chưa có secret nào được lưu.</p>
      ) : (
        <div className="mem-list">
          {items.map((s) => (
            <div key={s.name} className="mem-card" data-secret-name={s.name}>
              <div className="row between gap-sm">
                <div className="row gap-sm">
                  <code>{s.name}</code>
                  <span className="pill">{s.masked}</span>
                  {s.usedBy.map((u) => (
                    <span key={u} className="pill cls-read">
                      {u}
                    </span>
                  ))}
                  {s.status !== 'ok' && <span className="pill cls-write">{s.status === 'wrong-device' ? 'Thiết bị khác' : 'Không khả dụng'}</span>}
                </div>
                <span className="small muted">{dateTime(s.createdAt)}</span>
              </div>
              {s.note && <p className="small muted">{s.note}</p>}
              <div className="row gap-sm">
                <button type="button" className="btn tiny ghost" onClick={() => void test(s.name)}>
                  Kiểm tra
                </button>
                <button type="button" className="btn tiny danger" onClick={() => remove(s.name)}>
                  Xoá
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ConnectionsTab() {
  const prefs = useStore((s) => s.prefs);
  const [secrets, setSecrets] = useState<SecretMeta[]>([]);
  const [gh, setGh] = useState<{ connected: boolean; login?: string; readOnly: boolean; error?: string } | null>(null);
  const [vc, setVc] = useState<{ connected: boolean; restApiOk: boolean; username?: string; email?: string; error?: string } | null>(null);
  const [tg, setTg] = useState<TelegramWorkerStatus | null>(null);
  const [tgMcpInstalled, setTgMcpInstalled] = useState(false);
  const [remoteHost, setRemoteHost] = useState<RemoteHost | null>(null);
  const [remoteTg, setRemoteTg] = useState<(TelegramWorkerStatus & { offline?: boolean; error?: string }) | null>(null);
  const [pat, setPat] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const [sec, ghSt, vcSt, tgSt, tgMcp, remList] = await Promise.all([
      muse.secrets.list(),
      muse.github.status(),
      muse.vercel.status(),
      muse.telegram.status(),
      muse.telegram.mcpStatus(),
      muse.remote.list(),
    ]);
    setSecrets(sec);
    setGh(ghSt);
    setVc(vcSt);
    setTg(tgSt);
    setTgMcpInstalled(tgMcp.installed);
    const active = remList.hosts.find((h) => h.id === remList.activeHostId) ?? remList.hosts[0] ?? null;
    setRemoteHost(active);
    if (active) {
      setRemoteTg(await muse.remote.telegramStatus(active.id));
    } else {
      setRemoteTg(null);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const connectGh = async (writeScope = false) => {
    setBusy(true);
    try {
      const r = await muse.github.connect({ writeScope });
      if (r.ok) {
        toast('Đã kết nối GitHub.', 'ok');
        void load();
      } else toast(r.error || 'Không kết nối được GitHub.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const connectGhPat = async () => {
    setBusy(true);
    try {
      const r = await muse.github.connectPat(pat);
      if (r.ok) {
        setPat('');
        toast('Đã kết nối GitHub bằng PAT.', 'ok');
        void load();
      } else toast(r.error || 'PAT không hợp lệ.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const has = (prefix: string) => secrets.some((s) => s.name.startsWith(prefix) && s.status === 'ok');
  return (
    <div className="mem-list" data-testid="connections-tab">
      <div className="mem-card">
        <div className="row between gap-sm">
          <strong>GitHub</strong>
          <StatusChip tone={gh?.connected ? 'ok' : 'warn'}>{gh?.connected ? `@${gh.login} (${gh.readOnly ? 'chỉ đọc' : 'đọc & ghi'})` : 'Chưa kết nối'}</StatusChip>
        </div>
        <p className="small muted">{gh?.error || 'Kết nối qua trình duyệt (Web flow / Device flow) hoặc PAT dự phòng. Mặc định chỉ đọc.'}</p>
        <div className="row gap-sm wrap">
          {!gh?.connected ? (
            <>
              <button type="button" className="btn small primary" disabled={busy} onClick={() => void connectGh(false)}>
                Kết nối GitHub
              </button>
              <input type="password" className="input grow" aria-label="GitHub PAT dự phòng" placeholder="Hoặc dán PAT dự phòng…" value={pat} onChange={(e) => setPat(e.target.value)} />
              <button type="button" className="btn small" disabled={busy || !pat.trim()} onClick={() => void connectGhPat()}>
                Dùng PAT
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn small primary" onClick={() => { setState({ modal: null }); openPopup('github'); }}>
                Mở quản lý GitHub
              </button>
              {gh.readOnly && (
                <button
                  type="button"
                  className="btn small"
                  disabled={busy}
                  onClick={() =>
                    confirmAction({
                      title: 'Cấp quyền ghi cho GitHub',
                      body: 'Nâng phạm vi OAuth lên `repo` để cho phép merge PR và đóng issue từ Muse Desktop?',
                      confirmLabel: 'Cấp quyền ghi',
                      risk: 'write',
                      onConfirm: () => connectGh(true),
                    })
                  }
                >
                  Nâng quyền ghi…
                </button>
              )}
              <button type="button" className="btn small danger" onClick={() => void muse.github.disconnect().then(() => load())}>
                Ngắt kết nối
              </button>
            </>
          )}
        </div>
      </div>

      <div className="mem-card">
        <div className="row between gap-sm">
          <strong>Vercel</strong>
          <StatusChip tone={vc?.connected && vc.restApiOk ? 'ok' : 'warn'}>
            {vc?.connected ? `${vc.username || vc.email}` : 'Chưa kết nối'}
          </StatusChip>
        </div>
        <p className="small muted">{vc?.error || 'Sign in with Vercel (OAuth 2.0 + PKCE, không cần client secret).'}</p>
        <div className="row gap-sm wrap">
          {!vc?.connected ? (
            <button
              type="button"
              className="btn small primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const r = await muse.vercel.connect();
                  if (r.ok) {
                    toast('Đã kết nối Vercel.', 'ok');
                    void load();
                  } else toast(r.error || 'Không kết nối được Vercel.', 'error');
                } finally {
                  setBusy(false);
                }
              }}
            >
              Sign in with Vercel
            </button>
          ) : (
            <>
              <button type="button" className="btn small primary" onClick={() => { setState({ modal: null }); openPopup('vercel'); }}>
                Mở quản lý Vercel
              </button>
              <button type="button" className="btn small danger" onClick={() => void muse.vercel.disconnect().then(() => load())}>
                Ngắt kết nối
              </button>
            </>
          )}
        </div>
      </div>

      <div className="mem-card">
        <div className="row between gap-sm">
          <strong>Telegram Worker</strong>
          <StatusChip tone={tg?.running ? (tg.paused ? 'warn' : 'ok') : has('telegram.botToken') ? 'neutral' : 'warn'}>
            {tg?.running ? (tg.paused ? 'Đang tạm dừng' : `@${tg.botUsername || 'bot'} · Đang chạy`) : has('telegram.botToken') ? 'Đã dừng' : 'Chưa có token'}
          </StatusChip>
        </div>
        <p className="small muted">
          {tg?.lastError || 'Chạy worker Telegram long-polling trên Windows (ELECTRON_RUN_AS_NODE), dùng telegram.botToken trong Bí mật.'}
        </p>
        <div className="row gap-sm wrap">
          {!tg?.running ? (
            <button
              type="button"
              className="btn small primary"
              disabled={busy || !has('telegram.botToken')}
              onClick={async () => {
                setBusy(true);
                try {
                  const r = await muse.telegram.start();
                  if (!r.ok) toast(r.error || 'Không khởi động được Telegram worker.', 'error');
                  else toast('Đã khởi động Telegram worker.', 'ok');
                  setTg(r.status);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Khởi động Worker
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn small"
                disabled={busy}
                onClick={async () => setTg(await muse.telegram.pause(!tg.paused))}
              >
                {tg.paused ? 'Tiếp tục' : 'Tạm dừng'}
              </button>
              <button
                type="button"
                className="btn small"
                disabled={busy}
                onClick={async () => {
                  const p = await muse.telegram.pair();
                  if (!p) toast('Không tạo được mã ghép nối.', 'error');
                  setTg(await muse.telegram.status());
                }}
              >
                Tạo mã ghép nối (5 phút)
              </button>
              <button
                type="button"
                className="btn small danger"
                disabled={busy}
                onClick={async () => setTg(await muse.telegram.stop())}
              >
                Dừng Worker
              </button>
            </>
          )}
        </div>
        {tg?.pairingCode && (
          <p className="small">
            Mã ghép nối: <code>/pair {tg.pairingCode.code}</code> (hết hạn lúc {dateTime(tg.pairingCode.expiresAt)})
          </p>
        )}
        {tg && tg.allowedChats.length > 0 && (
          <div className="mem-list">
            {tg.allowedChats.map((c) => (
              <div key={c.chatId} className="row between gap-sm small">
                <span>
                  <code>{c.chatId}</code> {c.username ? `(@${c.username})` : ''}
                </span>
                <button
                  type="button"
                  className="btn tiny danger"
                  onClick={async () => setTg(await muse.telegram.revoke(c.chatId))}
                >
                  Thu hồi
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="row between gap-sm">
          <span className="small muted">Tự khởi động cùng Windows (chỉ khi bật)</span>
          <Switch
            label="Tự khởi động Telegram worker"
            checked={!!tg?.autoStart}
            onChange={(next) => {
              if (!next) {
                void muse.telegram.setAutoStart(false).then(setTg);
                return;
              }
              confirmAction({
                title: 'Bật tự khởi động Telegram worker',
                body: 'Cho phép Muse Desktop tự khởi động cùng Windows để chạy Telegram worker?',
                confirmLabel: 'Đồng ý',
                risk: 'write',
                onConfirm: async () => setTg(await muse.telegram.setAutoStart(true)),
              });
            }}
          />
        </div>
        <div className="row between gap-sm">
          <span className="small muted">Bật Telegram MCP tuỳ chọn (cho agent gửi tin từ session)</span>
          <Switch
            label="Bật Telegram MCP"
            checked={!!prefs?.telegramMcpEnabled}
            onChange={(next) => void updatePrefs({ telegramMcpEnabled: next })}
          />
        </div>
        {prefs?.telegramMcpEnabled && (
          <div className="row gap-sm wrap">
            {!tgMcpInstalled ? (
              <button
                type="button"
                className="btn small"
                disabled={busy}
                onClick={() =>
                  confirmAction({
                    title: 'Cài đặt MCP Telegram',
                    body: 'Thêm MCP server `telegram` (mode: optional) dùng ${TELEGRAM_BOT_TOKEN} từ Bí mật. Không ảnh hưởng tới Telegram worker.',
                    confirmLabel: 'Cài đặt MCP Telegram',
                    risk: 'write',
                    onConfirm: async () => {
                      const r = await muse.telegram.mcpInstall();
                      if (!r.ok) toast(r.error || 'Không cài được MCP Telegram.', 'error');
                      else {
                        toast('Đã cài đặt MCP Telegram.', 'ok');
                        setTgMcpInstalled(true);
                      }
                    },
                  })
                }
              >
                Cài đặt MCP Telegram
              </button>
            ) : (
              <button
                type="button"
                className="btn small danger"
                disabled={busy}
                onClick={() =>
                  confirmAction({
                    title: 'Gỡ MCP Telegram',
                    body: 'Gỡ MCP server `telegram` khỏi settings.json? Telegram worker vẫn hoạt động độc lập.',
                    confirmLabel: 'Gỡ MCP Telegram',
                    danger: true,
                    risk: 'write',
                    onConfirm: async () => {
                      const r = await muse.telegram.mcpRemove();
                      if (!r.ok) toast(r.error || 'Không gỡ được MCP Telegram.', 'error');
                      else {
                        toast('Đã gỡ MCP Telegram.', 'ok');
                        setTgMcpInstalled(false);
                      }
                    },
                  })
                }
              >
                Gỡ MCP Telegram
              </button>
            )}
          </div>
        )}
      </div>

      {remoteHost && (
        <div className="mem-card">
          <div className="row between gap-sm">
            <strong>Telegram trên Remote Host ({remoteHost.name})</strong>
            <StatusChip tone={remoteTg?.offline ? 'error' : remoteTg?.running ? (remoteTg.paused ? 'warn' : 'ok') : 'neutral'}>
              {remoteTg?.offline ? 'Ngoại tuyến' : remoteTg?.running ? (remoteTg.paused ? 'Đang tạm dừng' : 'Đang chạy') : 'Không hoạt động'}
            </StatusChip>
          </div>
          <p className="small muted">
            {remoteTg?.offline
              ? remoteTg.error || 'Không kết nối được máy chủ remote.'
              : `Quản lý Telegram worker chạy trên ${remoteHost.host}:${remoteHost.port}.`}
          </p>
          {!remoteTg?.offline && remoteTg && (
            <>
              <div className="row gap-sm wrap">
                <button
                  type="button"
                  className="btn small"
                  onClick={async () => setRemoteTg(await muse.remote.telegramPause(remoteHost.id, !remoteTg.paused))}
                >
                  {remoteTg.paused ? 'Tiếp tục' : 'Tạm dừng'}
                </button>
                <button
                  type="button"
                  className="btn small"
                  onClick={async () => {
                    await muse.remote.telegramPair(remoteHost.id);
                    setRemoteTg(await muse.remote.telegramStatus(remoteHost.id));
                  }}
                >
                  Tạo mã ghép nối (5 phút)
                </button>
                <button
                  type="button"
                  className="btn small ghost"
                  onClick={async () => setRemoteTg(await muse.remote.telegramStatus(remoteHost.id))}
                >
                  Làm mới
                </button>
              </div>
              {remoteTg.pairingCode && (
                <p className="small">
                  Mã ghép nối: <code>/pair {remoteTg.pairingCode.code}</code>
                </p>
              )}
              {remoteTg.allowedChats?.length > 0 && (
                <div className="mem-list">
                  {remoteTg.allowedChats.map((c) => (
                    <div key={c.chatId} className="row between gap-sm small">
                      <span>
                        <code>{c.chatId}</code> {c.username ? `(@${c.username})` : ''}
                      </span>
                      <button
                        type="button"
                        className="btn tiny danger"
                        onClick={async () => setRemoteTg(await muse.remote.telegramRevoke(remoteHost.id, c.chatId))}
                      >
                        Thu hồi
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function ModelTab() {
  const prefs = useStore((s) => s.prefs);
  const models = useStore((s) => s.models);
  const [writing, setWriting] = useState(false);
  if (!prefs) return null;
  const row = models?.models.find((m) => m.modelId === prefs.defaultModel);
  // `variants` is an array, or an "unknown capability" object on some catalogs.
  const variants = (Array.isArray(row?.variants) ? (row!.variants as ReasoningEffort[]) : null) ?? [...EFFORTS];

  const writeCli = async () => {
    setWriting(true);
    try {
      // The CLI only accepts `model` together with its `provider` (withProvider).
      const provider = row?.providerId || models?.providerId || 'meta';
      const edits = withProvider([{ keyPath: 'model', value: prefs.defaultModel }, { keyPath: 'reasoning_effort', value: prefs.defaultEffort }], provider);
      const r = await act('settings/writeMany', { edits });
      if (r.ok) toast('Đã lưu làm mặc định cho Muse CLI (cả terminal).', 'ok');
      else toast(`Không lưu được: ${errorText(r.error)}`, 'error');
    } finally {
      setWriting(false);
    }
  };

  return (
    <>
      <div className="settings-group">
        <Field label="Model cho session mới" htmlFor="default-model" hint="Desktop luôn tạo session mới với model này, trừ khi bạn chọn model khác ở khung soạn.">
          <select id="default-model" className="input" value={prefs.defaultModel} onChange={(e) => void updatePrefs({ defaultModel: e.target.value })}>
            {!row && <option value={prefs.defaultModel}>{prefs.defaultModel}</option>}
            {models?.models.map((m) => (
              <option key={m.modelId} value={m.modelId}>
                {m.displayLabel}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Mức suy luận (effort)" htmlFor="default-effort" hint="Mặc định là medium.">
          <select id="default-effort" className="input" value={prefs.defaultEffort} onChange={(e) => void updatePrefs({ defaultEffort: e.target.value })}>
            {variants.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Mặc định cho Muse CLI" hint="Ghi model và reasoning_effort vào settings.json của Muse CLI (qua settings/writeMany), để terminal khởi động giống Desktop.">
          <button className="btn small" disabled={writing} onClick={() => void writeCli()}>
            Lưu làm mặc định cho Muse CLI
          </button>
        </Field>
      </div>
      <AutoModelSection />
    </>
  );
}

const KIND_HINT: Record<AutoKind, string> = {
  text: 'Câu hỏi, trò chuyện ngắn',
  code: 'Có code, file được tag, lỗi, hoặc yêu cầu dài',
  image: 'Có ảnh đính kèm',
  video: 'Có video đính kèm',
  voice: 'Nội dung nói qua micro',
};

/** "Tự động" mode: model + effort per input kind (userSettings.json `autoModel`). */
function AutoModelSection() {
  const am = useStore((s) => s.prefs?.autoModel);
  const models = useStore((s) => s.models);
  if (!am) return null;
  const setRule = (k: AutoKind, patch: Partial<AutoRule>) => void updatePrefs({ autoModel: { ...am, rules: { ...am.rules, [k]: { ...am.rules[k], ...patch } } } });
  return (
    <div className="settings-group">
      <Field label="Chế độ Tự động" hint="Trước mỗi lượt, Desktop chọn model và mức suy luận theo loại yêu cầu (ưu tiên chất lượng). Model chỉ đổi giữa các lượt; lượt xếp hàng giữ model hiện tại. Bật/tắt nhanh ở nút model trong khung soạn.">
        <Switch label="Chế độ Tự động" checked={am.enabled} onChange={(v) => void updatePrefs({ autoModel: { ...am, enabled: v } })} />
      </Field>
      <div className="ui-field stacked">
        <table className="table auto-table">
          <thead>
            <tr>
              <th scope="col">Loại yêu cầu</th>
              <th scope="col">Model</th>
              <th scope="col">Mức suy luận</th>
            </tr>
          </thead>
          <tbody>
            {AUTO_KINDS.map((k) => {
              const rule = am.rules[k];
              const row = models?.models.find((m) => m.modelId === rule.model);
              // `variants` is an array, or an "unknown capability" object on some catalogs.
              const variants: string[] = Array.isArray(row?.variants) ? (row!.variants as string[]) : [...EFFORTS];
              return (
                <tr key={k}>
                  <th scope="row">
                    <div>{KIND_LABEL_LONG[k]}</div>
                    <div className="small muted">{KIND_HINT[k]}</div>
                  </th>
                  <td>
                    <select className="input small" aria-label={`Model cho ${KIND_LABEL_LONG[k]}`} value={rule.model} onChange={(e) => setRule(k, { model: e.target.value })}>
                      {!row && <option value={rule.model}>{rule.model} (không có trong danh sách)</option>}
                      {models?.models.map((m) => (
                        <option key={m.modelId} value={m.modelId}>
                          {m.displayLabel}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select className="input small" aria-label={`Mức suy luận cho ${KIND_LABEL_LONG[k]}`} value={rule.effort} onChange={(e) => setRule(k, { effort: e.target.value })}>
                      {!variants.includes(rule.effort) && <option value={rule.effort}>{rule.effort}</option>}
                      {variants.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="auto-foot">
          <button className="btn small" onClick={() => void updatePrefs({ autoModel: { ...defaultAutoModel(), enabled: am.enabled } })}>
            Khôi phục mặc định
          </button>
          <span className="small muted">Mặc định: tin nhắn và giọng nói dùng muse-spark-1.3 · medium; code, ảnh, video dùng muse-wonder-1.0 (code: high).</span>
        </div>
      </div>
    </div>
  );
}

const KIND_LABEL_LONG: Record<AutoKind, string> = {
  text: 'Tin nhắn ngắn',
  code: 'Code / việc phức tạp',
  image: 'Ảnh',
  video: 'Video',
  voice: 'Giọng nói',
};

async function saveAndReconnect(patch: Partial<DesktopPrefs>): Promise<void> {
  await updatePrefs(patch);
  setState({ modal: null });
  await muse.host.restart();
}

const SANDBOX_TONE: Record<SandboxState, Tone> = { on: 'ok', off: 'warn', unavailable: 'error', unknown: 'neutral' };
const SANDBOX_CHIP: Record<SandboxState, string> = { on: 'Sandbox bật', off: 'Sandbox tắt', unavailable: 'Sandbox không khả dụng', unknown: 'Sandbox chưa rõ' };
const TRUST_TONE: Record<TrustState, Tone> = { flag: 'warn', trusted: 'ok', parentTrusted: 'ok', untrusted: 'neutral', unknown: 'neutral' };
const yesNo = (v: boolean, yes: string, no: string) => (v ? yes : no);

/** Effective limits the CLI reported for the newest session of a project (`Session.currentLimits`). */
function lastLimits(sessions: Session[], project: string): { limits: SessionLimits; at: string } | null {
  let best: Session | null = null;
  for (const s of sessions) {
    if (!s.currentLimits || !s.workspaceRoot || !samePath(s.workspaceRoot, project)) continue;
    if (!best || (s.updatedAt || s.createdAt) > (best.updatedAt || best.createdAt)) best = s;
  }
  return best?.currentLimits ? { limits: best.currentLimits, at: best.updatedAt || best.createdAt } : null;
}

/**
 * Cài đặt ▸ Quyền & Sandbox (CORE-03): what the running host enforces, per
 * runtime and per pinned project, and the switches that change it. Widening
 * goes through confirmAction (the sandbox needs a ticked risk box); every
 * change lands in the audit log (main).
 */
function ApprovalTab() {
  const prefs = useStore((s) => s.prefs);
  const host = useStore((s) => s.host);
  const files = useStore((s) => s.cliFiles);
  const sessions = useStore((s) => s.sessions);
  useEffect(() => {
    void refreshCliFiles();
  }, []);
  if (!prefs) return null;
  const f = prefs.hostFlags;
  const docker = prefs.runtime === 'docker';
  const ready = host.status === 'ready' ? host : null;
  const posture = hostPosture(f, prefs.runtime, ready?.init.sandboxAvailability);
  const trust = files?.trust ?? {};
  return (
    <>
      <section className="posture" aria-label="Trạng thái hiện tại">
        <div className="posture-head">
          <IconShield size={18} />
          <div>
            <strong>{docker ? `CLI trên Docker (container ${prefs.docker.container})` : 'CLI trên máy tính'}</strong>
            <div className="small muted">{ready ? `muse serve ${ready.init.serverInfo.version} · ${ready.init.platformOs}` : 'Muse CLI chưa sẵn sàng: hiển thị theo cài đặt của Desktop.'}</div>
          </div>
        </div>
        <div className="posture-chips" role="list">
          <span role="listitem">
            <StatusChip tone={SANDBOX_TONE[posture.sandbox]} icon={posture.sandbox === 'on' ? <IconShield size={13} /> : <IconAlert size={13} />}>
              {SANDBOX_CHIP[posture.sandbox]}
            </StatusChip>
          </span>
          <span role="listitem">
            <StatusChip tone={f.trustWorkspace ? 'warn' : 'ok'}>{f.trustWorkspace ? 'Tin cậy mọi dự án' : 'Tin cậy theo từng dự án'}</StatusChip>
          </span>
          <span role="listitem">
            <StatusChip tone={prefs.autoApprove ? 'warn' : 'ok'}>{prefs.autoApprove ? 'Tự động cho phép (allowAll)' : 'Hỏi trước khi chạy công cụ'}</StatusChip>
          </span>
        </div>
        <dl className="posture-kv small">
          <dt>Sandbox</dt>
          <dd>{posture.sandboxLabel}</dd>
          <dt>Mạng</dt>
          <dd>{posture.network}</dd>
          {ready?.init.sandboxUnavailableReason && (
            <>
              <dt>Lý do</dt>
              <dd>{ready.init.sandboxUnavailableReason}</dd>
            </>
          )}
        </dl>
        {posture.notes.map((n) => (
          <p key={n} className="small muted">
            {n}
          </p>
        ))}
      </section>

      <h3 className="settings-sub">Phê duyệt</h3>
      <div className="settings-group">
        <Field
          label="Tự động cho phép"
          hint={
            <>
              Không hỏi Allow/Apply cho mỗi lệnh (chế độ <code>allowAll</code>). Mặc định tắt; bật cần xác nhận. Câu hỏi của Muse vẫn hiện như bình thường.
            </>
          }
        >
          <Switch label="Tự động cho phép" checked={prefs.autoApprove} onChange={(v) => requestAutoApprove(v)} />
        </Field>
      </div>
      <h3 className="settings-sub">Cờ chạy cho muse serve</h3>
      <p className="small muted">Cờ chạy được truyền cho muse serve theo từng lần chạy, giống tham số dòng lệnh, và không thay đổi cấu hình Muse CLI. Thay đổi sẽ khởi động lại kết nối tới Muse CLI (các session đang mở được đóng có trật tự, dữ liệu không mất). Mở rộng quyền luôn cần xác nhận.</p>
      <div className="settings-group">
        <Field label="Tin cậy mọi dự án" hint="--trust-workspace: nạp skills/rules của mọi dự án, không lưu trust.json.">
          <Switch label="Tin cậy mọi dự án (--trust-workspace)" checked={f.trustWorkspace} onChange={(v) => changeHostFlags({ ...f, trustWorkspace: v })} />
        </Field>
        <Field label="Tắt sandbox cho shell" hint={docker ? '--disable-sandbox: lệnh shell chạy không giới hạn bên trong container.' : '--disable-sandbox: lệnh shell chạy trực tiếp với quyền tài khoản Windows của bạn.'}>
          <Switch label="Tắt sandbox (--disable-sandbox)" checked={f.disableSandbox} onChange={(v) => changeHostFlags({ ...f, disableSandbox: v })} />
        </Field>
        <Field label="Mạng trong sandbox" hint="--sandbox-network. Chỉ có tác dụng khi sandbox đang bật.">
          <Segmented
            small
            label="Mạng trong sandbox"
            value={f.sandboxNetwork}
            onChange={(v) => changeHostFlags({ ...f, sandboxNetwork: v })}
            options={[
              { value: '', label: 'Mặc định' },
              { value: 'restricted', label: 'restricted' },
              { value: 'proxy-only', label: 'proxy-only' },
              { value: 'enabled', label: 'enabled' },
            ]}
          />
        </Field>
      </div>

      <h3 className="settings-sub">Theo dự án</h3>
      <p className="small muted">
        Tin cậy lấy từ cờ của Desktop hoặc <code>{files?.trustPath || 'trust.json'}</code> của Muse CLI (chỉ đọc). Cột cuối là giới hạn Muse CLI báo cho session gần nhất của dự án.
      </p>
      <div className="activity">
        <table className="table posture-table" aria-label="Quyền theo dự án">
          <thead>
            <tr>
              <th>Dự án</th>
              <th>Tin cậy</th>
              <th>Session gần nhất</th>
            </tr>
          </thead>
          <tbody>
            {prefs.workspaces.length === 0 && (
              <tr>
                <td colSpan={3} className="small muted">
                  Chưa ghim dự án nào.
                </td>
              </tr>
            )}
            {prefs.workspaces.map((w) => {
              const t = projectTrust(docker ? toContainer(w) || w : w, f, trust);
              const l = lastLimits(sessions, w);
              return (
                <tr key={w}>
                  <td>
                    <code className="small path-code" title={w}>
                      {w}
                    </code>
                  </td>
                  <td>
                    <StatusChip tone={TRUST_TONE[t.state]}>{t.label}</StatusChip>
                  </td>
                  <td className="small">
                    {l
                      ? [
                          yesNo(l.limits.sandboxEnabled, 'sandbox bật', 'sandbox tắt'),
                          yesNo(l.limits.workspaceTrusted, 'đã tin cậy', 'chưa tin cậy'),
                          yesNo(l.limits.writesEnabled, 'được ghi file', 'không ghi file'),
                          yesNo(l.limits.shellEnabled, 'có shell', 'không shell'),
                        ].join(' · ')
                      : <span className="muted">—</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

const CONTAINER_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

const DOCKER_CHIP: Record<DockerState, { tone: 'ok' | 'warn' | 'error'; label: string }> = {
  running: { tone: 'ok', label: 'Container đang chạy' },
  'container-stopped': { tone: 'warn', label: 'Container đang dừng' },
  'container-missing': { tone: 'warn', label: 'Chưa có container' },
  'engine-down': { tone: 'error', label: 'Docker Desktop chưa chạy' },
  'docker-missing': { tone: 'error', label: 'Chưa cài Docker' },
};

function confirmRuntime(next: Runtime): void {
  const title =
    next === 'docker'
      ? 'Chuyển sang CLI trên Docker'
      : next === 'remote'
        ? 'Chuyển sang CLI trên Remote (muse-host)'
        : 'Chuyển về CLI trên máy tính';
  const body =
    next === 'remote'
      ? 'Desktop sẽ khởi động lại kết nối tới Muse CLI qua WSS Gateway trên máy chủ Remote đã chọn; các session đang mở được đóng có trật tự, dữ liệu không mất.'
      : 'Desktop sẽ khởi động lại kết nối tới Muse CLI; các session đang mở được đóng có trật tự, dữ liệu không mất. ' +
        'CLI trên Docker có session, đăng nhập và cấu hình riêng (trong volume của container), tách khỏi CLI trên máy này.';
  confirmAction({
    title,
    risk: 'write',
    body,
    details:
      next === 'docker'
        ? ['Cần Docker Desktop đang chạy và container đã tạo (docker compose up -d).', 'Dự án phải được mount vào container thì Muse mới đọc được file của dự án.']
        : undefined,
    confirmLabel: 'Chuyển',
    onConfirm: () => saveAndReconnect({ runtime: next }),
  });
}

/**
 * "Cập nhật mount" outlives the Settings modal (the confirm dialog replaces
 * it), so its progress and result live at module level.
 */
let applyRun: { busy: boolean; result: OpResult | null } = { busy: false, result: null };
const applyListeners = new Set<() => void>();
function setApplyRun(v: typeof applyRun): void {
  applyRun = v;
  applyListeners.forEach((f) => f());
}
function useApplyRun(): typeof applyRun {
  return useSyncExternalStore(
    (cb) => {
      applyListeners.add(cb);
      return () => applyListeners.delete(cb);
    },
    () => applyRun,
  );
}

/** Docker runtime: status, container, compose folder, mounts of the pinned projects, login and limits. */
function DockerSection() {
  const prefs = useStore((s) => s.prefs);
  const [status, setStatus] = useState<DockerStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [container, setContainer] = useState(prefs?.docker.container || 'muse-cli');
  const [dir, setDir] = useState(prefs?.docker.composeDir || '');
  const { busy, result } = useApplyRun();
  const load = async () => {
    setChecking(true);
    try {
      setStatus(await muse.docker.status());
    } finally {
      setChecking(false);
    }
  };
  useEffect(() => {
    void load();
  }, [prefs?.docker.container, prefs?.docker.composeDir, busy]);
  if (!prefs) return null;
  const docker = prefs.runtime === 'docker';
  const save = (patch: Partial<DesktopPrefs['docker']>) => {
    const next = { ...prefs.docker, ...patch };
    void (docker ? saveAndReconnect({ docker: next }) : updatePrefs({ docker: next }));
  };
  const containerOk = CONTAINER_RE.test(container);
  const dirOk = dir === '' || (/^[A-Za-z]:[\\/]/.test(dir) && !/["%<>|*?]/.test(dir));
  const mounts = status?.mounts ?? [];
  const chip = status ? DOCKER_CHIP[status.state] : null;
  const loginCmd = `docker exec -it ${prefs.docker.container} muse login`;
  const apply = () =>
    confirmAction({
      title: 'Cập nhật mount theo dự án đã ghim',
      risk: 'execute',
      body: `Desktop ghi docker-compose.override.yml (mỗi dự án đã ghim là một bind mount) rồi chạy docker compose up -d trong thư mục compose. Container ${prefs.docker.container} được tạo lại${docker ? ' và các session đang mở trên Docker được đóng có trật tự' : ''}. Lần đầu, Docker build image và tải Muse CLI (khoảng 470 MB).`,
      permissions: ['Muse CLI trong container đọc và ghi được các thư mục được mount.'],
      details: prefs.workspaces.map((w) => `${w} → ${toContainer(w) || '(không hỗ trợ)'}`),
      confirmLabel: 'Cập nhật mount',
      onConfirm: async () => {
        setApplyRun({ busy: true, result: null });
        let r: OpResult = { ok: false, error: 'Không chạy được docker compose.' };
        try {
          r = await muse.docker.applyMounts();
          if (r.ok) toast('Đã cập nhật mount và khởi động container.', 'ok');
          else toast('Cập nhật mount thất bại. Xem chi tiết trong Cài đặt ▸ CLI/Runtime.', 'error');
        } finally {
          setApplyRun({ busy: false, result: r });
        }
      },
    });
  return (
    <>
      <div className="settings-group">
        <Field label="Trạng thái Docker" hint={status && status.state !== 'running' ? status.message : status?.serverVersion ? `Docker Engine ${status.serverVersion}` : undefined}>
          <div className="row gap-sm">
            {chip ? (
              <StatusChip tone={chip.tone} icon={chip.tone === 'ok' ? <IconContainer size={13} /> : undefined}>
                {chip.label}
              </StatusChip>
            ) : (
              <span className="muted small">Đang kiểm tra…</span>
            )}
            <button className="btn small ghost" onClick={() => void load()} disabled={checking}>
              {checking ? 'Đang kiểm tra…' : 'Kiểm tra lại'}
            </button>
          </div>
        </Field>
        <Field label="Tên container" htmlFor="docker-container" hint={containerOk ? 'docker exec -i <tên> muse serve. Mặc định muse-cli (docker-compose.yml).' : 'Chỉ gồm chữ, số, dấu chấm, gạch dưới, gạch ngang; bắt đầu bằng chữ hoặc số.'} stacked>
          <div className="row gap-sm">
            <input id="docker-container" className="input grow" value={container} aria-invalid={!containerOk} onChange={(e) => setContainer(e.target.value.trim())} />
            <button className="btn" disabled={!containerOk || container === prefs.docker.container} onClick={() => save({ container })}>
              Lưu
            </button>
          </div>
        </Field>
        <Field label="Thư mục compose" htmlFor="docker-dir" hint={dirOk ? `Chứa docker-compose.yml. Để trống: bản sao của Desktop (${status?.composeDir || '…'}).` : 'Cần đường dẫn tuyệt đối, không chứa " % < > | * ?.'} stacked>
          <div className="row gap-sm">
            <input id="docker-dir" className="input grow" value={dir} placeholder={status?.composeDir || ''} aria-invalid={!dirOk} onChange={(e) => setDir(e.target.value)} />
            <button className="btn" disabled={!dirOk || dir === prefs.docker.composeDir} onClick={() => save({ composeDir: dir.trim() })}>
              Lưu
            </button>
            <button
              className="btn"
              onClick={() =>
                void muse.docker.openComposeDir().then((r) => {
                  if (!r.ok) toast(r.error || 'Không mở được thư mục.', 'error');
                })
              }
            >
              <IconFolder size={14} /> Mở thư mục
            </button>
          </div>
        </Field>
      </div>

      <h3 className="settings-sub">Mount dự án vào container</h3>
      <p className="small muted">
        Muse CLI trong container chỉ đọc được các thư mục được bind-mount. Docker Desktop (WSL2) không cần chia sẻ từng ổ đĩa, nhưng mỗi dự án phải được mount. Desktop mount mỗi dự án đã ghim theo quy tắc <code>E:\x\y</code> → <code>/host/e/x/y</code> và tự chuyển đường dẫn qua lại (thư mục dự án, đường dẫn trong tin nhắn, @file). Ảnh đính kèm đi kèm tin nhắn (base64), video gửi qua media/upload, nên không cần mount.
      </p>
      <div className="activity">
        <table className="table mount-table">
          <thead>
            <tr>
              <th>Dự án đã ghim</th>
              <th>Trong container</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {prefs.workspaces.length === 0 && (
              <tr>
                <td colSpan={3} className="small muted">
                  Chưa ghim dự án nào. Thêm dự án ở thanh bên trái rồi bấm Cập nhật mount.
                </td>
              </tr>
            )}
            {prefs.workspaces.map((w) => {
              const target = toContainer(w);
              const on = isMounted(w, mounts);
              return (
                <tr key={w}>
                  <td>
                    <code className="small path-code" title={w}>
                      {w}
                    </code>
                  </td>
                  {/* U+200E keeps the leading "/" in place inside the right-to-left ellipsis box. */}
                  <td>{target ? <code className="small path-code" title={target}>{'\u200E' + target}</code> : <span className="small muted">Không hỗ trợ (chỉ đường dẫn dạng E:\…)</span>}</td>
                  <td>{target && (status?.state === 'running' ? <StatusChip tone={on ? 'ok' : 'warn'}>{on ? 'Đã mount' : 'Chưa mount'}</StatusChip> : <StatusChip tone="neutral">Không rõ</StatusChip>)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="row gap wrap">
        <button className="btn primary" onClick={apply} disabled={busy || status?.state === 'docker-missing' || status?.state === 'engine-down'}>
          {busy ? 'Đang chạy docker compose up -d…' : 'Cập nhật mount theo dự án đã ghim'}
        </button>
        {(status?.state === 'docker-missing' || status?.state === 'engine-down') && <span className="small muted">Cần Docker Desktop đang chạy.</span>}
      </div>
      {result && !result.ok && (
        <div className="error-text small" role="alert">
          {result.error}
        </div>
      )}

      <h3 className="settings-sub">Đăng nhập (một lần)</h3>
      <p className="small muted">Đăng nhập của CLI trên Docker nằm trong volume muse-config, tách khỏi máy này. Chạy lệnh sau một lần (đăng nhập bằng mã thiết bị):</p>
      <div className="code-row">
        <code>{loginCmd}</code>
        <button className="btn small" onClick={() => void muse.shell.copy(loginCmd)}>
          <IconCopy size={14} /> Copy
        </button>
        {docker && (
          <button className="btn small" onClick={() => void muse.cli.openTerminal({ args: ['login'] }).then((r) => !r.ok && toast(r.error || 'Không mở được terminal.', 'error'))}>
            <IconTerminal size={14} /> Mở terminal
          </button>
        )}
      </div>

      <h3 className="settings-sub">Giới hạn khi chạy trên Docker</h3>
      <ul className="detail-list small">
        <li>Browser MCP không dùng được: extension Chrome lắng nghe ở 127.0.0.1 của máy này, container không kết nối tới được.</li>
        <li>Nhập bằng giọng nói: Desktop chép file ghi âm vào /tmp của container, chạy muse voice transcribe rồi xoá file.</li>
        <li>Session, đăng nhập, skills và MCP toàn cục của CLI trên Docker tách khỏi CLI trên máy này. Desktop không xoá được session trên Docker.</li>
        <li>Tạo video bằng skill blender cần Blender và ffmpeg cài bên trong container.</li>
        <li>Cập nhật CLI: build lại image (docker compose build --pull, rồi docker compose up -d).</li>
      </ul>
    </>
  );
}

function RemoteSection() {
  const [hosts, setHosts] = useState<RemoteHost[]>([]);
  const [activeId, setActiveId] = useState('');
  const [name, setName] = useState('');
  const [host, setHost] = useState('');
  const [port, setPort] = useState('7433');
  const [probe, setProbe] = useState<RemoteProbeResult | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const r = await muse.remote.list();
    setHosts(r.hosts);
    setActiveId(r.activeHostId);
  };
  useEffect(() => {
    void load();
  }, []);

  const check = async () => {
    setBusy(true);
    setProbe(null);
    try {
      const r = await muse.remote.probe(host.trim(), Number(port) || 7433);
      setProbe(r);
      if (!r.ok) toast(r.error || 'Không kiểm tra được máy chủ.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const doPair = async () => {
    if (!probe?.ok || !probe.fingerprint256) return;
    setBusy(true);
    try {
      const r = await muse.remote.pair({
        name: name.trim() || `${host.trim()}:${port}`,
        host: host.trim(),
        port: Number(port) || 7433,
        fingerprint256: probe.fingerprint256,
        code: code.trim(),
      });
      if (!r.ok) toast(r.error || 'Ghép nối thất bại.', 'error');
      else {
        toast('Đã ghép nối máy chủ Remote.', 'ok');
        setName('');
        setHost('');
        setCode('');
        setProbe(null);
        await load();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="settings-group">
      <div className="settings-pad">
        <div className="mem-card">
          <strong>Thêm máy chủ Remote (muse-host)</strong>
          <div className="row gap-sm wrap">
            <input className="input" placeholder="Tên gợi nhớ (vd. Ubuntu Server)" value={name} onChange={(e) => setName(e.target.value)} />
            <input className="input grow" placeholder="IP hoặc hostname (vd. 192.168.1.50)" value={host} onChange={(e) => { setHost(e.target.value); setProbe(null); }} />
            <input className="input" style={{ width: 90 }} placeholder="7433" value={port} onChange={(e) => { setPort(e.target.value); setProbe(null); }} />
            <button type="button" className="btn small" disabled={busy || !host.trim()} onClick={() => void check()}>
              Kiểm tra
            </button>
          </div>
          {probe?.ok && (
            <div className="mem-list">
              <p className="small">
                Độ trễ: <strong>{probe.latencyMs} ms</strong> · Phiên bản: <code>{probe.version || '0.1.0'}</code>
              </p>
              <p className="small">
                SHA-256 Fingerprint: <code>{probe.fingerprint256}</code>
              </p>
              <div className="row gap-sm">
                <input className="input" placeholder="Mã pairing 6 số" value={code} onChange={(e) => setCode(e.target.value)} />
                <button type="button" className="btn small primary" disabled={busy || !code.trim()} onClick={() => void doPair()}>
                  Kết nối
                </button>
              </div>
            </div>
          )}
        </div>
        {hosts.length > 0 && (
          <div className="mem-list">
            {hosts.map((h) => (
              <div key={h.id} className="mem-card">
                <div className="row between gap-sm">
                  <div>
                    <strong>{h.name}</strong> <code className="small">{h.host}:{h.port}</code>
                    {h.id === activeId && <span className="pill cls-read">Đang chọn</span>}
                  </div>
                  <div className="row gap-sm">
                    {h.id !== activeId && (
                      <button type="button" className="btn tiny" onClick={() => void muse.remote.select(h.id).then(() => load())}>
                        Chọn
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn tiny danger"
                      onClick={() =>
                        confirmAction({
                          title: `Thu hồi máy chủ "${h.name}"`,
                          body: 'Ngắt kết nối và thu hồi token truy cập máy chủ Remote này?',
                          confirmLabel: 'Thu hồi',
                          danger: true,
                          risk: 'write',
                          onConfirm: () => void muse.remote.remove(h.id).then(() => load()),
                        })
                      }
                    >
                      Thu hồi
                    </button>
                  </div>
                </div>
                <div className="small muted">Fingerprint: <code>{h.fingerprint256}</code></div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function RuntimeTab() {
  const prefs = useStore((s) => s.prefs);
  const [path, setPath] = useState(prefs?.cliPathOverride || '');
  const [cli, setCli] = useState<CliInfo | null>(null);
  const updated = useStore((s) => s.cliUpdate.result);
  useEffect(() => {
    void muse.cli.locate().then(setCli);
  }, [updated]);
  if (!prefs) return null;
  const docker = prefs.runtime === 'docker';
  const remote = prefs.runtime === 'remote';
  return (
    <>
      <div className="settings-group">
        <Field
          label="Muse CLI chạy ở đâu"
          hint={
            remote
              ? 'Desktop kết nối qua WSS Gateway tới muse-host trên máy chủ từ xa.'
              : docker
                ? 'Desktop chạy docker exec -i <container> muse serve; lệnh một lần (skills, MCP, plugins, giọng nói) cũng chạy trong container.'
                : 'Desktop chạy muse serve của bản cài trên máy này.'
          }
        >
          <Segmented
            label="Muse CLI chạy ở đâu"
            value={prefs.runtime}
            onChange={(v) => v !== prefs.runtime && confirmRuntime(v)}
            options={[
              { value: 'local', label: 'CLI trên máy tính' },
              { value: 'docker', label: 'CLI trên Docker' },
              { value: 'remote', label: 'Remote' },
            ]}
          />
        </Field>
      </div>
      {remote && (
        <>
          <h3 className="settings-sub">Máy chủ Remote (WSS Gateway)</h3>
          <RemoteSection />
        </>
      )}
      {docker && (
        <>
          <h3 className="settings-sub">CLI trên Docker</h3>
          <DockerSection />
        </>
      )}
      <h3 className="settings-sub">CLI trên máy tính{docker ? ' (không dùng khi chạy trên Docker)' : ''}</h3>
      <div className="settings-group">
        <Field label="Muse Code CLI" hint={cli?.notes.join(' ') || undefined}>
          {cli ? <StatusChip tone={cli.found ? 'ok' : 'error'}>{cli.found ? `Tìm thấy (${cli.source})` : 'Không tìm thấy'}</StatusChip> : <span className="muted small">Đang tìm…</span>}
        </Field>
        {cli?.version && (
          <Field label="Phiên bản / kênh">
            <span>
              {cli.version} · {cli.channel || '—'}
            </span>
          </Field>
        )}
        {cli?.launcherPath && (
          <Field label="Launcher">
            <code className="small path-code">{cli.launcherPath}</code>
          </Field>
        )}
        {cli?.binaryPath && (
          <Field label="Binary">
            <code className="small path-code">{cli.binaryPath}</code>
          </Field>
        )}
      </div>
      {cli?.found && !docker && (
        <>
          <h3 className="settings-sub">Cập nhật</h3>
          <CliUpdateBox />
        </>
      )}
      <h3 className="settings-sub">Khởi chạy</h3>
      <div className="settings-group">
        <Field label="Đường dẫn CLI (tuỳ chọn)" htmlFor="cli-path" stacked>
          <div className="row gap-sm">
            <input id="cli-path" className="input grow" value={path} placeholder="Tự tìm trong PATH / thư mục cài đặt mặc định" onChange={(e) => setPath(e.target.value)} />
            <button className="btn" onClick={() => void saveAndReconnect({ cliPathOverride: path.trim() })}>
              Lưu & kết nối lại
            </button>
          </div>
        </Field>
        <Field
          label="Cách khởi chạy"
          hint={prefs.launchMode === 'launcher' ? 'Qua muse.cmd, giống gõ muse trong terminal, gồm cả cơ chế tự cập nhật.' : 'Chạy thẳng binary đang hoạt động, bỏ qua bước kiểm tra cập nhật của launcher.'}
        >
          <Segmented
            label="Cách khởi chạy"
            value={prefs.launchMode}
            onChange={(v) => void saveAndReconnect({ launchMode: v })}
            options={[
              { value: 'launcher', label: 'Qua muse.cmd' },
              { value: 'direct', label: 'Chạy thẳng binary' },
            ]}
          />
        </Field>
      </div>
    </>
  );
}

/** Chẩn đoán ▸ Dữ liệu ứng dụng: where Desktop keeps its own data and how the database is. */
function AppDataDiagnostics() {
  const db = useStore((s) => s.db);
  const [paths, setPaths] = useState<AppPaths | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => void muse.db.status().then((d) => setState({ db: d }));
  useEffect(() => {
    void muse.paths.get().then(setPaths);
    refresh();
  }, []);
  const backupNow = async () => {
    setBusy(true);
    try {
      const r = await muse.db.backupNow();
      setState({ db: r.status });
      toast(r.ok ? 'Đã sao lưu cơ sở dữ liệu.' : r.error || 'Không sao lưu được.', r.ok ? 'ok' : 'error');
    } finally {
      setBusy(false);
    }
  };
  const newest = db?.backups[0];
  return (
    <>
      <div className="row between">
        <h3 className="settings-sub">Dữ liệu ứng dụng</h3>
        <div className="row gap-sm">
          <button className="btn tiny ghost" onClick={refresh}>
            Làm mới
          </button>
          <button className="btn tiny ghost" onClick={openDbFolder}>
            <IconFolder size={13} /> Mở thư mục
          </button>
        </div>
      </div>
      <div className="settings-group" aria-label="Dữ liệu ứng dụng" data-testid="app-data">
        <Field label="Thư mục dữ liệu">
          <code className="small path-code">{paths?.dataRoot || '…'}</code>
        </Field>
        <Field label="Cơ sở dữ liệu">
          <code className="small path-code" data-testid="db-path">
            {db?.path || '…'}
          </code>
        </Field>
        <Field label="Trạng thái">
          {db ? (
            <StatusChip tone={db.state === 'ok' ? 'ok' : 'warn'}>
              <span data-testid="db-state">{db.state}</span>
            </StatusChip>
          ) : (
            <span className="small muted">Đang đọc…</span>
          )}
        </Field>
        {db && (
          <>
            <Field label="Phiên bản schema">
              <span className="small">
                {db.version} / {db.latest}
              </span>
            </Field>
            <Field label="Dung lượng">
              <span className="small">{bytes(db.sizeBytes)}</span>
            </Field>
            <Field label="Tìm kiếm toàn văn (FTS5)">
              <StatusChip tone={db.fts5 ? 'ok' : 'warn'}>{db.fts5 ? 'Có' : 'Không có'}</StatusChip>
            </Field>
            <Field label="integrity_check">
              <code className="small">{db.integrity ?? '—'}</code>
            </Field>
            <Field label="Bản sao lưu mới nhất" hint="Desktop tự sao lưu trước mỗi lần nâng cấp schema và giữ 5 bản mới nhất.">
              <div className="row gap-sm wrap">
                <span className="small">{newest ? `${dateTime(newest.at)} · ${bytes(newest.bytes)}` : 'Chưa có'}</span>
                <button className="btn tiny" disabled={busy || db.state !== 'ok'} aria-busy={busy} onClick={() => void backupNow()}>
                  Sao lưu ngay
                </button>
              </div>
            </Field>
            {db.message && (
              <p className="small error-text" role="status">
                {db.message}
              </p>
            )}
          </>
        )}
      </div>
    </>
  );
}

const TEMP_OWNER_LABEL: Record<string, string> = {
  voice: 'Giọng nói',
  'skill-download': 'Tải skill',
  'docker-copy': 'Chép vào Docker',
  export: 'Xuất session',
  'library-import': 'Nhập thư viện',
};

/** Chẩn đoán ▸ File tạm: every task folder under the one temp root (src/main/temp-manager.ts). */
function TempFilesDiagnostics() {
  const [snap, setSnap] = useState<TempSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => void muse.temp.list().then(setSnap);
  useEffect(load, []);
  const cleanup = async () => {
    setBusy(true);
    try {
      const r = await muse.temp.cleanup();
      const n = r.details?.length ?? 0;
      toast(n ? `Đã dọn ${n} tác vụ tạm.` : 'Không có file tạm nào hết hạn.', 'ok');
    } finally {
      setBusy(false);
      load();
    }
  };
  const remove = async (id: string) => {
    const r = await muse.temp.remove(id);
    if (!r.ok) toast(r.error || 'Không xoá được.', 'error');
    load();
  };
  const tasks = snap?.tasks ?? [];
  return (
    <>
      <div className="row between">
        <h3 className="settings-sub">File tạm</h3>
        <div className="row gap-sm">
          <button className="btn tiny ghost" onClick={load}>
            Làm mới
          </button>
          <button className="btn tiny" disabled={busy} aria-busy={busy} onClick={() => void cleanup()}>
            Dọn file hết hạn
          </button>
        </div>
      </div>
      <p className="small muted">
        Desktop chỉ tạo file tạm trong <code className="path-code">{snap?.root || '…'}</code>, mỗi tác vụ một thư mục có <code>manifest.json</code>. File đã xong hoặc hết hạn được dọn khi mở app và mỗi giờ; file đang dùng không bị xoá.
      </p>
      <div className="activity">
        <table className="table temp-table" aria-label="File tạm">
          <thead>
            <tr>
              <th>Tác vụ</th>
              <th>Chủ sở hữu</th>
              <th>Dung lượng</th>
              <th>Tạo lúc</th>
              <th>Hết hạn</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {snap && tasks.length === 0 && (
              <tr>
                <td colSpan={7} className="small muted">
                  Không có file tạm nào.
                </td>
              </tr>
            )}
            {tasks.map((t) => (
              <tr key={t.id} data-temp-id={t.id}>
                <td>
                  <code className="small">{t.id}</code>
                </td>
                <td className="small">
                  {TEMP_OWNER_LABEL[t.owner.kind] || t.owner.kind}
                  {t.owner.label && <div className="muted">{t.owner.label}</div>}
                </td>
                <td className="small">{bytes(t.bytes)}</td>
                <td className="small">{dateTime(t.createdAt)}</td>
                <td className="small">{dateTime(t.expiresAt)}</td>
                <td>
                  {t.inUse ? <StatusChip tone="warn">đang dùng</StatusChip> : t.releasedAt ? <StatusChip tone="neutral">đã xong</StatusChip> : <StatusChip tone="ok">chờ</StatusChip>}
                </td>
                <td>
                  <button
                    className="btn tiny ghost"
                    disabled={t.inUse}
                    title={t.inUse ? 'Đang được dùng, chưa xoá được' : undefined}
                    aria-label={`Xoá tác vụ tạm ${t.id}`}
                    onClick={() => void remove(t.id)}
                  >
                    Xoá
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

const COMPAT_TONE: Record<VersionStatus, Tone> = { tested: 'ok', supported: 'ok', newer: 'accent', tooOld: 'warn', unknown: 'neutral' };

/** Chẩn đoán ▸ Đo lường token: local per-turn telemetry from AppData SQLite (TOK-01). */
function TelemetryDiagnostics() {
  const [snap, setSnap] = useState<{ summary: { turns: number; calls: number; promptTokens: number; outputTokens: number; cachedTokens: number; avgDurationMs: number | null; failedTurns: number }; recent: Array<{ id: string; modelId: string | null; calls: number; promptTokens: number; outputTokens: number; durationMs: number | null; terminal: string | null; createdAt: string }> } | null>(null);
  const load = () => void muse.telemetry.snapshot(30).then(setSnap);
  useEffect(load, []);
  const s = snap?.summary;
  return (
    <>
      <div className="row between">
        <h3 className="settings-sub">Đo lường token</h3>
        <button className="btn tiny ghost" onClick={load}>
          Làm mới
        </button>
      </div>
      <div className="settings-group" aria-label="Đo lường token" data-testid="telemetry-diagnostics">
        <Field label="Tổng quan">
          <span className="small">
            {s
              ? `${s.turns} lượt · ${s.calls} lần gọi model · Prompt ${s.promptTokens} · Output ${s.outputTokens} · Cache ${s.cachedTokens}${s.avgDurationMs !== null ? ` · TB ${s.avgDurationMs} ms` : ''}`
              : 'Đang đọc…'}
          </span>
        </Field>
      </div>
      <div className="activity">
        <table className="table" aria-label="Lịch sử đo lường token">
          <thead>
            <tr>
              <th>Thời gian</th>
              <th>Model</th>
              <th>Gọi</th>
              <th>Prompt</th>
              <th>Output</th>
              <th>Trễ</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {!snap?.recent.length ? (
              <tr>
                <td colSpan={7} className="small muted">
                  Chưa có lượt chat nào được ghi lại.
                </td>
              </tr>
            ) : (
              snap.recent.map((r) => (
                <tr key={r.id}>
                  <td className="small">{dateTime(r.createdAt)}</td>
                  <td className="small">{r.modelId || '—'}</td>
                  <td className="small">{r.calls}</td>
                  <td className="small">{r.promptTokens}</td>
                  <td className="small">{r.outputTokens}</td>
                  <td className="small">{r.durationMs !== null ? `${r.durationMs} ms` : '—'}</td>
                  <td className="small">{r.terminal || '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function DiagnosticsTab() {
  const host = useStore((s) => s.host);
  const caps = useStore((s) => s.caps);
  const disabled = useMemo(() => Object.entries(caps?.disabled ?? {}).sort(([a], [b]) => a.localeCompare(b)), [caps]);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [stderr, setStderr] = useState<string[]>([]);
  const [audit, setAudit] = useState<{ path: string; entries: AuditEntry[] } | null>(null);
  const load = () => {
    void muse.msp.activity().then((a) => setActivity([...a].reverse()));
    void muse.host.stderr().then(setStderr);
    void muse.audit.read(200).then(setAudit);
  };
  useEffect(load, []);
  const counts = activity.reduce<Record<string, number>>((acc, a) => ((acc[a.cls] = (acc[a.cls] || 0) + 1), acc), {});
  return (
    <div>
      {host.status === 'ready' && (
        <div className="settings-group">
          <Field label="Muse CLI">
            <StatusChip tone="ok">
              {host.init.serverInfo.name} {host.init.serverInfo.version}
            </StatusChip>
          </Field>
          <Field label="museHome">
            <code className="small path-code">{host.init.museHome}</code>
          </Field>
          <Field label="Quyền được cấp">
            <span className="small">{host.init.grantedCapabilities.join(', ') || '—'}</span>
          </Field>
          <Field label="Sandbox">
            <span>{host.init.sandboxAvailability || 'không rõ'}</span>
          </Field>
          <Field label="Schema">
            <code className="small">{host.init.schema.fingerprint.slice(0, 23)}…</code>
          </Field>
          {caps && (
            <Field label="Tương thích">
              <div className="compat">
                <StatusChip tone={COMPAT_TONE[caps.versionStatus]}>{VERSION_STATUS_LABEL[caps.versionStatus]}</StatusChip>
                <span className="small muted">
                  Tối thiểu {caps.minVersion} · đã kiểm thử {caps.testedVersion} · kiểu MSP của Desktop sinh từ {caps.schemaVersion}
                </span>
                {caps.versionStatus === 'tooOld' && (
                  <span className="small warn" role="status">
                    Muse CLI {caps.cliVersion} cũ hơn bản tối thiểu {caps.minVersion}: một số thao tác có thể lỗi. Cập nhật CLI trong Cài đặt ▸ CLI.
                  </span>
                )}
              </div>
            </Field>
          )}
        </div>
      )}
      {host.status === 'ready' && <WorkflowDiagnostics />}
      {host.status === 'ready' && caps && (
        <>
          <h3 className="settings-sub">Phương thức bị tắt</h3>
          {disabled.length === 0 ? (
            <p className="small muted">Mọi phương thức Desktop dùng đều khả dụng trên Muse CLI này.</p>
          ) : (
            <div className="activity">
              <table className="table" aria-label="Phương thức bị tắt">
                <thead>
                  <tr>
                    <th>Phương thức</th>
                    <th>Nguồn</th>
                    <th>Lý do</th>
                  </tr>
                </thead>
                <tbody>
                  {disabled.map(([method, off]) => (
                    <tr key={method} data-method={method}>
                      <td>
                        <code>{method}</code>
                      </td>
                      <td className="small">{SOURCE_LABEL[off.source]}</td>
                      <td className="small">{off.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      <AppDataDiagnostics />
      <TempFilesDiagnostics />
      <TelemetryDiagnostics />
      <div className="row gap wrap">
        <button className="btn" onClick={() => void muse.host.restart()}>
          Khởi động lại kết nối CLI
        </button>
        <button className="btn" onClick={() => void muse.cli.openTerminal({ args: ['sandbox', 'windows', 'check'] })}>
          Kiểm tra sandbox (terminal)
        </button>
        <button className="btn" onClick={() => void muse.cli.openTerminal({ args: ['sandbox', 'windows', 'setup'] })}>
          Thiết lập sandbox Windows (terminal)
        </button>
        <button className="btn" onClick={() => void muse.cli.openTerminal({ args: ['--help'] })}>
          muse --help
        </button>
      </div>
      <div className="row between">
        <h3 className="settings-sub">Nhật ký thao tác với Muse CLI</h3>
        <button className="btn tiny ghost" onClick={load}>
          Làm mới
        </button>
      </div>
      <p className="small muted">
        Mọi lệnh Desktop gửi tới Muse CLI trong lần chạy này, phân loại theo mức ảnh hưởng.{' '}
        {Object.entries(counts)
          .map(([k, n]) => `${CLASS_LABEL[k as keyof typeof CLASS_LABEL] || k}: ${n}`)
          .join(' · ')}
      </p>
      <div className="activity">
        <table className="table">
          <thead>
            <tr>
              <th>Thời gian</th>
              <th>Phương thức</th>
              <th>Loại</th>
              <th>Kết quả</th>
            </tr>
          </thead>
          <tbody>
            {activity.slice(0, 200).map((a, i) => (
              <tr key={i}>
                <td className="small">{dateTime(a.at)}</td>
                <td>
                  <code>{a.method}</code>
                </td>
                <td>
                  <span className={`pill cls-${a.cls}`}>{CLASS_LABEL[a.cls as keyof typeof CLASS_LABEL] || a.cls}</span>
                </td>
                <td className="small">{a.ok ? `ok · ${a.ms} ms` : a.error}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row between">
        <h3 className="settings-sub">Nhật ký kiểm toán</h3>
        <div className="row gap-sm">
          <button className="btn tiny ghost" onClick={() => void muse.audit.read(200).then(setAudit)}>
            Làm mới
          </button>
          <button className="btn tiny ghost" onClick={() => void muse.audit.openFolder().then((r) => !r.ok && toast(r.error || 'Không mở được thư mục.', 'error'))}>
            <IconFolder size={13} /> Mở thư mục
          </button>
        </div>
      </div>
      <p className="small muted">
        Thao tác ghi dữ liệu, đổi quyền, cài extension và chạy lệnh, lưu lâu dài (JSONL, đã che secret, xoay vòng 5 file × 1 MB) tại <code className="path-code">{audit?.path || '…'}</code>.
      </p>
      <div className="activity">
        <table className="table audit-table" aria-label="Nhật ký kiểm toán">
          <thead>
            <tr>
              <th>Thời gian</th>
              <th>Thao tác</th>
              <th>Mức</th>
              <th>Kết quả</th>
            </tr>
          </thead>
          <tbody>
            {audit && audit.entries.length === 0 && (
              <tr>
                <td colSpan={4} className="small muted">
                  Chưa có thao tác nào được ghi.
                </td>
              </tr>
            )}
            {audit?.entries.map((e, i) => (
              <tr key={i} data-action={e.action}>
                <td className="small">{dateTime(e.at)}</td>
                <td>
                  <code>{e.action}</code>
                  {e.origin !== 'user' && <span className="pill">{e.origin === 'app' ? 'Desktop tự làm' : 'sửa file'}</span>}
                  {(e.target || e.details?.length) && <div className="small muted audit-detail">{[e.target, ...(e.details || [])].filter(Boolean).join(' · ')}</div>}
                </td>
                <td>
                  <span className={`risk-badge risk-${e.risk}`}>{RISK_LABEL[e.risk]}</span>
                </td>
                <td className="small">{e.ok ? 'ok' : e.error || 'lỗi'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {stderr.length > 0 && (
        <details className="raw">
          <summary className="small">stderr của muse serve</summary>
          <pre className="output">{stderr.join('\n')}</pre>
        </details>
      )}
    </div>
  );
}

function resolveTab(id: string | undefined): Tab {
  if (!id) return 'general';
  if (TAB_ALIASES[id]) return TAB_ALIASES[id];
  return ALL_TABS.some((t) => t.id === id) ? (id as Tab) : 'general';
}

export function Settings() {
  const m = useStore((s) => s.modal);
  const [tab, setTab] = useState<Tab>(resolveTab(m && m.kind === 'settings' ? m.tab : undefined));
  const [q, setQ] = useState('');
  const matches = useMemo(() => matchTabs(q), [q]);
  const def = ALL_TABS.find((t) => t.id === tab)!;
  const close = () => setState({ modal: null });

  // Searching moves the view to the first matching section.
  useEffect(() => {
    if (q.trim() && matches.length && !matches.includes(tab)) setTab(matches[0]);
  }, [q, matches, tab]);

  return (
    <Modal title="Cài đặt" onClose={close} wide className="settings-modal">
      <div className="settings">
        <aside className="settings-side">
          <div className="search settings-search">
            <IconSearch />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && matches[0]) setTab(matches[0]);
              }}
              placeholder="Tìm cài đặt"
              aria-label="Tìm cài đặt"
            />
            {q && (
              <button className="icon-btn tiny" aria-label="Xoá tìm kiếm" onClick={() => setQ('')}>
                <IconX size={12} />
              </button>
            )}
          </div>
          <nav className="settings-nav" aria-label="Nhóm cài đặt">
            {matches.length === 0 && <p className="small muted pad-sm">Không tìm thấy cài đặt phù hợp. Thử “theme”, “model” hoặc “đăng nhập”.</p>}
            {GROUPS.map((g) => {
              const tabs = g.tabs.filter((t) => matches.includes(t.id));
              if (!tabs.length) return null;
              return (
                <div key={g.label} className="settings-nav-group">
                  <div className="group-label">{g.label}</div>
                  {tabs.map((t) => (
                    <button key={t.id} className={`settings-nav-item ${tab === t.id ? 'on' : ''}`} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
                      {t.icon}
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </nav>
        </aside>
        <div className="settings-body">
          <header className="settings-head">
            <h2>{def.label}</h2>
            <p className="muted small">{def.desc}</p>
          </header>
          {tab === 'general' && <GeneralTab />}
          {tab === 'appearance' && <AppearanceTab />}
          {tab === 'personalization' && <PersonalizationTab />}
          {tab === 'model' && <ModelTab />}
          {tab === 'approval' && <ApprovalTab />}
          {tab === 'storage' && <StorageTab />}
          {tab === 'secrets' && <SecretsTab />}
          {tab === 'connections' && <ConnectionsTab />}
          {tab === 'skills' && <SkillsTab />}
          {tab === 'mcp' && <McpTab />}
          {tab === 'plugins' && <PluginsTab />}
          {tab === 'hooks' && <HooksTab />}
          {tab === 'cli' && <CliTab />}
          {tab === 'account' && <AccountSection />}
          {tab === 'runtime' && <RuntimeTab />}
          {tab === 'diagnostics' && <DiagnosticsTab />}
        </div>
      </div>
    </Modal>
  );
}
