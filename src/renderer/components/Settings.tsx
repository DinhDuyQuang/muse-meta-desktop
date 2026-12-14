import { useEffect, useMemo, useState } from 'react';
import type { ActivityEntry, CliInfo, DesktopPrefs } from '../../shared/ipc';
import type { ReasoningEffort } from '../../shared/msp/msp';
import { CLASS_LABEL } from '../../shared/method-policy';
import { act, muse, read } from '../api';
import { EFFORTS } from '../commands';
import { dateTime } from '../format';
import { errorText, refreshAccount, refreshCliFiles, setAutoApprove, setState, toast, updatePrefs, useStore } from '../store';
import { THEME_IDS } from '../themes';
import { CliUpdateBox } from './CliUpdate';
import { HooksTab, McpTab, PluginsTab, SkillsTab } from './Extensions';
import { Modal } from './Modals';

type Tab = 'cli' | 'account' | 'skills' | 'mcp' | 'plugins' | 'hooks' | 'appearance' | 'desktop' | 'diagnostics';
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'desktop', label: 'Chung' },
  { id: 'appearance', label: 'Giao diện' },
  { id: 'skills', label: 'Skills' },
  { id: 'mcp', label: 'MCP' },
  { id: 'plugins', label: 'Plugins' },
  { id: 'hooks', label: 'Hooks' },
  { id: 'cli', label: 'Cấu hình Muse CLI' },
  { id: 'account', label: 'Tài khoản' },
  { id: 'diagnostics', label: 'Chẩn đoán' },
];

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
    const r = await act<{ results: Array<{ keyPath: string; effectiveValue: Val }> }>('settings/writeMany', { edits: changes.map(([keyPath, value]) => ({ keyPath, value })) });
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
    let input: React.ReactNode;
    if (sch.type === 'boolean') {
      input = (
        <select className="input" value={cur === undefined || cur === null ? '' : String(cur)} onChange={(e) => set(e.target.value === '' ? null : e.target.value === 'true')}>
          <option value="">(mặc định)</option>
          <option value="true">Bật</option>
          <option value="false">Tắt</option>
        </select>
      );
    } else if (k === 'model' && models) {
      input = (
        <select className="input" value={(cur as string) ?? ''} onChange={(e) => set(e.target.value || null)}>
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
        <select className="input" value={(cur as string) ?? ''} onChange={(e) => set(e.target.value || null)}>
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
        <select className="input" value={(cur as string) ?? ''} onChange={(e) => set(e.target.value || null)}>
          <option value="">(mặc định)</option>
          {sch.enum.map((o: string) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      );
    } else {
      input = <input className="input" value={(cur as string) ?? ''} placeholder="(mặc định)" onChange={(e) => set(e.target.value === '' ? null : e.target.value)} />;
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
      {schema && keys.map(control)}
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

function AccountTab() {
  const account = useStore((s) => s.account);
  const login = useStore((s) => s.login);
  const files = useStore((s) => s.cliFiles);
  const [apiKey, setApiKey] = useState('');
  const [confirmLogout, setConfirmLogout] = useState(false);

  const start = async (type: 'deviceCode' | 'apiKey') => {
    const r = await act<{ verificationUrl?: string; userCode?: string }>('account/loginStart', type === 'apiKey' ? { type, apiKey } : { type });
    if (!r.ok) return toast(errorText(r.error), 'error');
    setApiKey('');
    if (type === 'deviceCode') {
      setState({ login: { verificationUrl: r.result.verificationUrl, userCode: r.result.userCode } });
      if (r.result.verificationUrl) void muse.shell.openExternal(r.result.verificationUrl);
    } else {
      toast('Đã lưu API key qua Muse CLI.', 'ok');
      void refreshAccount();
    }
  };

  return (
    <div>
      <div className="kv">
        <span>Trạng thái</span>
        <strong>{account ? account.state : '—'}</strong>
      </div>
      {account?.label && (
        <div className="kv">
          <span>Tài khoản</span>
          <span>{account.label}</span>
        </div>
      )}
      {files && (
        <div className="kv">
          <span>File thông tin đăng nhập</span>
          <code className="small">{files.authPath}</code>
        </div>
      )}
      <p className="small muted">Desktop không đọc nội dung file thông tin đăng nhập. Mọi thao tác đăng nhập/đăng xuất đều do Muse CLI thực hiện.</p>
      {login?.verificationUrl && !login.outcome && (
        <div className="confirm-inline">
          <div>Mở trang sau để đăng nhập và xác nhận mã:</div>
          <div className="code-row">
            <code>{login.verificationUrl}</code>
            <button className="btn small" onClick={() => void muse.shell.openExternal(login.verificationUrl!)}>
              Mở
            </button>
          </div>
          <div>
            Mã: <strong className="usercode">{login.userCode}</strong>
          </div>
          <button className="btn small" onClick={() => void act('account/loginCancel').then(() => setState({ login: null }))}>
            Huỷ đăng nhập
          </button>
        </div>
      )}
      <div className="row gap wrap">
        <button className="btn primary" onClick={() => void start('deviceCode')}>
          Đăng nhập tài khoản Meta
        </button>
        <button className="btn" onClick={() => void muse.cli.openTerminal({ args: ['login'] })}>
          muse login trong terminal
        </button>
      </div>
      <div className="row gap">
        <input className="input grow" type="password" placeholder="Hoặc nhập API key" value={apiKey} onChange={(e) => setApiKey(e.target.value)} autoComplete="off" />
        <button className="btn" disabled={!apiKey.trim()} onClick={() => void start('apiKey')}>
          Lưu API key
        </button>
      </div>
      {account && account.state !== 'loggedOut' && (
        <div className="row gap">
          {confirmLogout ? (
            <>
              <span className="small">Muse CLI sẽ xoá thông tin đăng nhập đã lưu. Tiếp tục?</span>
              <button className="btn" onClick={() => setConfirmLogout(false)}>
                Huỷ
              </button>
              <button
                className="btn danger"
                onClick={async () => {
                  const r = await act('account/logout');
                  setConfirmLogout(false);
                  if (!r.ok) toast(errorText(r.error), 'error');
                  else void refreshAccount();
                }}
              >
                Đăng xuất
              </button>
            </>
          ) : (
            <button className="btn danger" onClick={() => setConfirmLogout(true)}>
              Đăng xuất…
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function AppearanceTab() {
  const prefs = useStore((s) => s.prefs);
  const tui = useStore((s) => s.cliFiles?.tuiTheme);
  if (!prefs) return null;
  return (
    <div>
      <label className="field">
        <span>Theme</span>
        <select className="input" value={prefs.theme} onChange={(e) => void updatePrefs({ theme: e.target.value })}>
          <option value="cli">Theo Muse CLI (tui.theme = {tui || 'mặc định'})</option>
          {THEME_IDS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <p className="small muted">Danh sách theme giống /theme trong TUI. Lựa chọn ở đây chỉ áp dụng cho Desktop; Desktop không ghi tui.theme của CLI.</p>
      <label className="field">
        <span>Cỡ chữ</span>
        <input type="range" min={0.85} max={1.3} step={0.05} value={prefs.fontScale} onChange={(e) => void updatePrefs({ fontScale: Number(e.target.value) })} />
      </label>
      <div className="theme-grid">
        {THEME_IDS.map((t) => (
          <button key={t} className={`theme-swatch ${prefs.theme === t ? 'on' : ''}`} onClick={() => void updatePrefs({ theme: t })} title={t}>
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}

function DesktopTab() {
  const prefs = useStore((s) => s.prefs);
  const [path, setPath] = useState(prefs?.cliPathOverride || '');
  const [cli, setCli] = useState<CliInfo | null>(null);
  const updated = useStore((s) => s.cliUpdate.result);
  useEffect(() => {
    void muse.cli.locate().then(setCli);
  }, [updated]);
  if (!prefs) return null;
  const save = async (patch: Partial<DesktopPrefs>, restart: boolean) => {
    await updatePrefs(patch);
    if (restart) {
      setState({ modal: null });
      await muse.host.restart();
    }
  };
  return (
    <div>
      <DefaultsSection />
      <p className="small muted">Cờ chạy được truyền cho muse serve theo từng lần chạy, giống tham số dòng lệnh, và không thay đổi cấu hình Muse CLI.</p>
      <h4>Muse Code CLI</h4>
      {cli && (
        <div className="small">
          <div className="kv">
            <span>Tìm thấy</span>
            <span>{cli.found ? `có (${cli.source})` : 'không'}</span>
          </div>
          {cli.launcherPath && (
            <div className="kv">
              <span>Launcher</span>
              <code>{cli.launcherPath}</code>
            </div>
          )}
          {cli.binaryPath && (
            <div className="kv">
              <span>Binary</span>
              <code>{cli.binaryPath}</code>
            </div>
          )}
          {cli.version && (
            <div className="kv">
              <span>Phiên bản / kênh</span>
              <span>
                {cli.version} · {cli.channel || '—'}
              </span>
            </div>
          )}
          {cli.notes.map((n) => (
            <div key={n} className="muted">
              {n}
            </div>
          ))}
        </div>
      )}
      {cli?.found && <CliUpdateBox />}
      <label className="field">
        <span>Đường dẫn CLI (tuỳ chọn)</span>
        <div className="row gap">
          <input className="input grow" value={path} placeholder="Tự tìm trong PATH / thư mục cài đặt mặc định" onChange={(e) => setPath(e.target.value)} />
          <button className="btn" onClick={() => void save({ cliPathOverride: path.trim() }, true)}>
            Lưu & kết nối lại
          </button>
        </div>
      </label>
      <label className="field">
        <span>Cách khởi chạy</span>
        <select className="input" value={prefs.launchMode} onChange={(e) => void save({ launchMode: e.target.value as DesktopPrefs['launchMode'] }, true)}>
          <option value="launcher">Qua muse.cmd (giống gõ muse trong terminal, gồm cả cơ chế tự cập nhật)</option>
          <option value="direct">Chạy thẳng binary đang hoạt động (bỏ qua bước kiểm tra cập nhật của launcher)</option>
        </select>
      </label>
      <h4>Cờ chạy cho muse serve</h4>
      <label className="check">
        <input type="checkbox" checked={prefs.hostFlags.trustWorkspace} onChange={(e) => void save({ hostFlags: { ...prefs.hostFlags, trustWorkspace: e.target.checked } }, true)} /> --trust-workspace (nạp skills/rules của workspace, không lưu trust)
      </label>
      <label className="check">
        <input type="checkbox" checked={prefs.hostFlags.disableSandbox} onChange={(e) => void save({ hostFlags: { ...prefs.hostFlags, disableSandbox: e.target.checked } }, true)} /> --disable-sandbox (tắt sandbox cho shell)
      </label>
      <label className="field">
        <span>--sandbox-network</span>
        <select className="input" value={prefs.hostFlags.sandboxNetwork} onChange={(e) => void save({ hostFlags: { ...prefs.hostFlags, sandboxNetwork: e.target.value as DesktopPrefs['hostFlags']['sandboxNetwork'] } }, true)}>
          <option value="">(mặc định của CLI)</option>
          <option value="restricted">restricted</option>
          <option value="proxy-only">proxy-only</option>
          <option value="enabled">enabled</option>
        </select>
      </label>
      <p className="small muted">Thay đổi cờ sẽ khởi động lại kết nối tới Muse CLI (các session đang mở được đóng có trật tự, dữ liệu không mất).</p>
    </div>
  );
}

/** Model/effort defaults, auto-approve, and where these settings live. */
function DefaultsSection() {
  const prefs = useStore((s) => s.prefs);
  const models = useStore((s) => s.models);
  const [path, setPath] = useState('');
  const [writing, setWriting] = useState(false);
  useEffect(() => {
    void muse.prefs.path().then(setPath);
  }, []);
  if (!prefs) return null;
  const row = models?.models.find((m) => m.modelId === prefs.defaultModel);
  const variants = (Array.isArray(row?.variants) ? (row!.variants as ReasoningEffort[]) : null) ?? [...EFFORTS];

  const writeCli = async () => {
    setWriting(true);
    try {
      const r = await act('settings/writeMany', { edits: [{ keyPath: 'model', value: prefs.defaultModel }, { keyPath: 'reasoning_effort', value: prefs.defaultEffort }] });
      if (r.ok) toast('Đã lưu làm mặc định cho Muse CLI (cả terminal).', 'ok');
      else toast(`Không lưu được: ${errorText(r.error)}`, 'error');
    } finally {
      setWriting(false);
    }
  };

  return (
    <>
      <h4>Mặc định cho session mới</h4>
      <div className="row gap wrap">
        <label className="field inline">
          <span>Model</span>
          <select className="input" value={prefs.defaultModel} onChange={(e) => void updatePrefs({ defaultModel: e.target.value })}>
            {!row && <option value={prefs.defaultModel}>{prefs.defaultModel}</option>}
            {models?.models.map((m) => (
              <option key={m.modelId} value={m.modelId}>
                {m.displayLabel}
              </option>
            ))}
          </select>
        </label>
        <label className="field inline">
          <span>Effort</span>
          <select className="input" value={prefs.defaultEffort} onChange={(e) => void updatePrefs({ defaultEffort: e.target.value })}>
            {variants.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <button className="btn small" disabled={writing} onClick={() => void writeCli()} title="Ghi model và reasoning_effort vào settings.json của Muse CLI (qua settings/writeMany)">
          Lưu làm mặc định cho Muse CLI
        </button>
      </div>
      <h4>Phê duyệt công cụ</h4>
      <label className="check">
        <input type="checkbox" checked={prefs.autoApprove} onChange={(e) => void setAutoApprove(e.target.checked)} /> Tự động cho phép (không hỏi Allow/Apply cho mỗi lệnh, chế độ <code>allowAll</code>)
      </label>
      <p className="small muted">Muse sẽ chạy lệnh shell, sửa file và gọi công cụ mà không hỏi trước. Chỉ bật khi bạn tin tưởng các dự án đang mở. Câu hỏi của Muse vẫn hiện như bình thường.</p>
      <h4>File cài đặt</h4>
      <div className="row gap">
        <code className="small grow ellipsis" title={path}>
          {path}
        </code>
        <button className="btn tiny" onClick={() => void muse.shell.showItemInFolder(path)}>
          Mở thư mục
        </button>
      </div>
      <p className="small muted">Cài đặt của Desktop lưu dạng JSON giống settings.json của Muse CLI. Sửa file bằng tay thì Desktop tự nạp lại.</p>
    </>
  );
}

function DiagnosticsTab() {
  const host = useStore((s) => s.host);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [stderr, setStderr] = useState<string[]>([]);
  const load = () => {
    void muse.msp.activity().then((a) => setActivity([...a].reverse()));
    void muse.host.stderr().then(setStderr);
  };
  useEffect(load, []);
  const counts = activity.reduce<Record<string, number>>((acc, a) => ((acc[a.cls] = (acc[a.cls] || 0) + 1), acc), {});
  return (
    <div>
      {host.status === 'ready' && (
        <>
          <div className="kv">
            <span>Muse CLI</span>
            <span>
              {host.init.serverInfo.name} {host.init.serverInfo.version}
            </span>
          </div>
          <div className="kv">
            <span>museHome</span>
            <code className="small">{host.init.museHome}</code>
          </div>
          <div className="kv">
            <span>Quyền được cấp</span>
            <span className="small">{host.init.grantedCapabilities.join(', ') || '—'}</span>
          </div>
          <div className="kv">
            <span>Sandbox</span>
            <span>{host.init.sandboxAvailability || 'không rõ'}</span>
          </div>
          <div className="kv">
            <span>Schema</span>
            <code className="small">{host.init.schema.fingerprint.slice(0, 23)}…</code>
          </div>
        </>
      )}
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
      <h4>Nhật ký thao tác với Muse CLI</h4>
      <p className="small muted">
        Mọi lệnh Desktop gửi tới Muse CLI trong lần chạy này, phân loại theo mức ảnh hưởng.{' '}
        {Object.entries(counts)
          .map(([k, n]) => `${CLASS_LABEL[k as keyof typeof CLASS_LABEL] || k}: ${n}`)
          .join(' · ')}
      </p>
      <button className="btn tiny ghost" onClick={load}>
        Làm mới
      </button>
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
      {stderr.length > 0 && (
        <details className="raw">
          <summary className="small">stderr của muse serve</summary>
          <pre className="output">{stderr.join('\n')}</pre>
        </details>
      )}
    </div>
  );
}

export function Settings() {
  const m = useStore((s) => s.modal);
  const initial = (m && m.kind === 'settings' && (m.tab as Tab)) || 'desktop';
  const [tab, setTab] = useState<Tab>(initial);
  return (
    <Modal title="Cài đặt" onClose={() => setState({ modal: null })} wide>
      <div className="settings">
        <nav className="settings-nav" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
        <div className="settings-body">
          {tab === 'cli' && <CliTab />}
          {tab === 'account' && <AccountTab />}
          {tab === 'skills' && <SkillsTab />}
          {tab === 'mcp' && <McpTab />}
          {tab === 'plugins' && <PluginsTab />}
          {tab === 'hooks' && <HooksTab />}
          {tab === 'appearance' && <AppearanceTab />}
          {tab === 'desktop' && <DesktopTab />}
          {tab === 'diagnostics' && <DiagnosticsTab />}
        </div>
      </div>
    </Modal>
  );
}
