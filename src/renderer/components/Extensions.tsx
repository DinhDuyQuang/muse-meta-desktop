import { useEffect, useMemo, useState } from 'react';
import type { HooksSnapshot, McpEntry, PluginsSnapshot, SkillPreview, SkillRow } from '../../shared/ipc';
import { BROWSER_MCP } from '../../shared/cli-settings';
import { muse } from '../api';
import { baseName } from '../format';
import { confirmAction, getState, toast, useStore, type ConfirmSpec } from '../store';
import { marketplaceSource, mcpDiff, pluginSource, reviewMcp } from '../../shared/extension-risk';
import { HOOK_RECIPES, listInstalledRecipes, mergeHookRecipe, type HookRecipe } from '../../shared/hook-recipes';
import { diffPluginPermissions, MCP_CATALOG, parsePluginRecord, validateMcpConfig, type McpCatalogEntry, type McpCategory, type PluginCatalogItem } from '../../shared/extension-catalog';
import { IconVideo } from './Icons';
import { StatusChip } from './ui';

/** User guide section on creating video with the bundled blender skill. */
const GUIDE_URL = 'https://github.com/DinhDuyQuang/muse-meta-desktop/blob/main/docs/guide.md#t%E1%BA%A1o-video-b%E1%BA%B1ng-skill-blender';

/**
 * Skills, MCP servers, plugins and hooks of the user (global) scope and of
 * one project, read and written through the CLI's own one-shot commands
 * (`muse skills|mcp|plugins …`). No session is needed.
 */

const SCOPE_LABEL: Record<string, string> = { bundled: 'Có sẵn', user: 'Toàn cục', project: 'Dự án', plugin: 'Plugin' };
const ACTIVATION_LABEL: Record<string, string> = { on: 'Bật', off: 'Tắt', userInvocableOnly: 'Chỉ gọi tay', 'user-only': 'Chỉ gọi tay' };

/** Project picker shared by the tabs: "" = user scope only. */
const NO_WORKSPACES: string[] = [];

export function useProjectPick(): [string, (p: string) => void, string[]] {
  const workspaces = useStore((s) => s.prefs?.workspaces ?? NO_WORKSPACES);
  const project = useStore((s) => s.project);
  const [pick, setPick] = useState(project || workspaces[0] || '');
  return [pick, setPick, workspaces];
}

export function ProjectSelect({ value, onChange, options, allowNone = true }: { value: string; onChange: (v: string) => void; options: string[]; allowNone?: boolean }) {
  return (
    <label className="field inline">
      <span>Dự án</span>
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {allowNone && <option value="">(chỉ toàn cục)</option>}
        {options.map((w) => (
          <option key={w} value={w} title={w}>
            {baseName(w)} — {w}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Removal and other writes: a plain `write` confirmation. Installs build a full ConfirmSpec (provenance, permissions). */
function confirm(title: string, body: string, confirmLabel: string, onConfirm: () => void | Promise<void>, danger = false, extra: Partial<ConfirmSpec> = {}) {
  confirmAction({ title, body, confirmLabel, danger, risk: 'write', onConfirm, ...extra });
}

/** What every plugin may bring (CLI plugin format: skills, hooks, MCP servers, commands). */
const PLUGIN_PERMISSIONS = [
  'Thêm skills, lệnh và MCP server vào Muse CLI.',
  'Hook của plugin chạy lệnh shell trên máy này theo sự kiện (trước/sau khi gọi công cụ, khi bắt đầu session…).',
];

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

function InstallSkill({ project, onDone }: { project: string; onDone: () => void }) {
  const lastScope = useStore((s) => s.prefs?.skillInstallScope ?? 'user');
  const [url, setUrl] = useState('');
  const [scope, setScope] = useState<'user' | 'project'>(lastScope);
  const [force, setForce] = useState(false);
  const [busy, setBusy] = useState<'' | 'preview' | 'install'>('');
  const [preview, setPreview] = useState<SkillPreview | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [log, setLog] = useState<string[]>([]);

  const check = async () => {
    if (!url.trim()) return;
    setBusy('preview');
    setLog([]);
    setPreview(null);
    try {
      const p = await muse.admin.skillsPreview(url.trim());
      setPreview(p);
      if (!p.ok) toast(p.error || 'Không đọc được link.', 'error');
      // A whole collection: let the user pick; a single skill installs as is.
      else setPicked(p.candidates.length === 1 ? [p.candidates[0].relPath] : []);
      return p;
    } finally {
      setBusy('');
    }
  };

  const install = async () => {
    let p = preview;
    if (!p?.ok) p = (await check()) ?? null;
    if (!p?.ok || !p.token) return;
    const relPaths = p.candidates.length === 1 ? [p.candidates[0].relPath] : picked;
    if (!relPaths.length) return toast('Chọn ít nhất một skill.', 'error');
    if (scope === 'project' && !project) return toast('Chọn dự án ở trên để cài vào phạm vi dự án.', 'error');
    const names = p.candidates.filter((c) => relPaths.includes(c.relPath)).map((c) => `${c.name} (${c.relPath || '/'})`);
    const token = p.token;
    confirmAction({
      title: names.length === 1 ? 'Cài skill' : `Cài ${names.length} skill`,
      risk: 'execute',
      body: 'Skill là chỉ dẫn (và có thể kèm script) mà Muse làm theo khi skill được dùng. Chỉ cài skill từ nguồn bạn tin tưởng.',
      provenance: [
        ['Nguồn', `GitHub ${p.source ?? url.trim()}`],
        ['Phạm vi', scope === 'project' ? `Dự án ${project}` : 'Toàn cục (mọi dự án)'],
      ],
      permissions: [
        scope === 'project' ? `Desktop chép thư mục skill vào ${project}\\.agents\\skills\\ (Muse CLI không có lệnh cài skill cấp dự án).` : 'Muse CLI cài vào thư mục skills toàn cục (muse skills install).',
        'Script đi kèm skill chạy bằng công cụ shell của Muse, qua cơ chế phê duyệt hiện tại.',
      ],
      warnings: force ? ['Ghi đè: skill cùng tên đang có sẽ bị thay thế.'] : undefined,
      details: names,
      confirmLabel: 'Cài đặt',
      onConfirm: () => runInstall(token, relPaths),
    });
  };

  const runInstall = async (token: string, relPaths: string[]) => {
    setBusy('install');
    try {
      const r = await muse.admin.skillsInstall({ token, relPaths, scope, workspace: project || undefined, force });
      setLog(r.details || (r.error ? [r.error] : []));
      if (r.ok) {
        toast('Đã cài skill.', 'ok');
        setUrl('');
        setPreview(null);
        onDone();
      } else toast('Cài skill thất bại.', 'error');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="card install-card">
      <div className="card-head">
        <strong>Cài skill từ GitHub</strong>
      </div>
      <p className="small muted">Dán link repository hoặc thư mục skill, rồi bấm Cài đặt. Desktop tải trực tiếp từ GitHub và cài bằng Muse CLI, không cần chat.</p>
      <div className="row gap">
        <input
          className="input grow"
          placeholder="https://github.com/owner/repo  hoặc  https://github.com/owner/repo/tree/main/skills/ten-skill"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setPreview(null);
          }}
          onKeyDown={(e) => e.key === 'Enter' && void install()}
          spellCheck={false}
        />
        <button className="btn" disabled={!url.trim() || !!busy} onClick={() => void check()}>
          {busy === 'preview' ? 'Đang tải…' : 'Kiểm tra'}
        </button>
        <button className="btn primary" disabled={!url.trim() || !!busy} onClick={() => void install()}>
          {busy === 'install' ? 'Đang cài…' : 'Cài đặt'}
        </button>
      </div>
      <div className="row gap wrap">
        <div className="segmented" role="radiogroup" aria-label="Phạm vi cài đặt">
          <button role="radio" aria-checked={scope === 'user'} className={scope === 'user' ? 'on' : ''} onClick={() => setScope('user')}>
            Toàn cục
          </button>
          <button role="radio" aria-checked={scope === 'project'} className={scope === 'project' ? 'on' : ''} onClick={() => setScope('project')} disabled={!project} title={project ? project : 'Chọn dự án trước'}>
            Dự án {project ? `(${baseName(project)})` : ''}
          </button>
        </div>
        <label className="check">
          <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} /> Ghi đè nếu đã có
        </label>
      </div>
      {preview?.ok && (
        <div className="small">
          <div className="muted">
            Nguồn: <code>{preview.source}</code> · tìm thấy {preview.candidates.length} skill
          </div>
          {preview.candidates.length > 1 && (
            <>
              <div className="row gap">
                <span className="muted">Đã chọn {picked.length}</span>
                <button className="btn tiny ghost" onClick={() => setPicked(preview.candidates.map((c) => c.relPath))}>
                  Chọn tất cả
                </button>
                <button className="btn tiny ghost" onClick={() => setPicked([])}>
                  Bỏ chọn
                </button>
              </div>
              <ul className="plain pick-list">
                {preview.candidates.map((c) => (
                  <li key={c.relPath}>
                    <label className="pick-item">
                      <input type="checkbox" checked={picked.includes(c.relPath)} onChange={(e) => setPicked((x) => (e.target.checked ? [...x, c.relPath] : x.filter((k) => k !== c.relPath)))} />
                      <span className="pick-text">
                        <strong>{c.name}</strong> <code className="muted">{c.relPath || '/'}</code>
                        {c.description && <span className="muted clamp2">{c.description}</span>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
          {preview.candidates.length === 1 && (
            <div>
              <strong>{preview.candidates[0].name}</strong> <span className="muted">{preview.candidates[0].description.slice(0, 200)}</span>
            </div>
          )}
        </div>
      )}
      {log.length > 0 && <pre className="output small">{log.join('\n')}</pre>}
    </div>
  );
}

export function SkillsTab() {
  const [project, setProject, options] = useProjectPick();
  const [rows, setRows] = useState<SkillRow[] | null>(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<string>('all');
  const [busyId, setBusyId] = useState('');

  const load = async () => {
    setErr('');
    const r = await muse.admin.skillsList(project || undefined);
    if (r.ok) setRows(r.skills);
    else {
      setRows([]);
      setErr(r.error || 'Không đọc được danh sách skill.');
    }
  };
  useEffect(() => {
    setRows(null);
    void load();
  }, [project]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (rows || []).filter((r) => (scope === 'all' || r.scope === scope) && (!needle || `${r.name} ${r.displayName} ${r.description}`.toLowerCase().includes(needle)));
  }, [rows, q, scope]);
  const counts = useMemo(() => (rows || []).reduce<Record<string, number>>((a, r) => ((a[r.scope] = (a[r.scope] || 0) + 1), a), {}), [rows]);

  const setActivation = async (r: SkillRow, action: 'enable' | 'disable' | 'user-only') => {
    setBusyId(r.id);
    try {
      const res = await muse.admin.skillSet(r.id, action, r.scope, project || undefined);
      if (!res.ok) toast(res.error || 'Không đổi được trạng thái skill.', 'error');
      await load();
    } finally {
      setBusyId('');
    }
  };

  const blender = rows?.find((r) => r.id === 'bundled:blender');

  return (
    <div className="ext-tab">
      <div className="ext-feature">
        <span className="ext-feature-icon" aria-hidden="true">
          <IconVideo size={20} />
        </span>
        <div className="ext-feature-text">
          <div className="row gap">
            <strong>Tạo video bằng Blender</strong>
            {blender ? (
              <StatusChip tone={blender.activation === 'off' ? 'neutral' : 'ok'}>{blender.activation === 'off' ? 'Đang tắt' : ACTIVATION_LABEL[blender.activation] || 'Đang bật'}</StatusChip>
            ) : rows ? (
              <StatusChip tone="warn">Không thấy skill blender</StatusChip>
            ) : null}
          </div>
          <div className="small muted">
            Skill <code>blender</code> có sẵn của Muse dựng cảnh 3D và render ảnh/video ngay trên máy (miễn phí). Cần cài Blender và ffmpeg (miễn phí) và có trong PATH. Video và ảnh Muse tạo trong dự án hiện ngay trong khung chat, có nút Tải về.
          </div>
        </div>
        <div className="ext-feature-actions">
          {blender && blender.activation === 'off' && (
            <button className="btn small primary" disabled={busyId === blender.id} onClick={() => void setActivation(blender, 'enable')}>
              Bật skill blender
            </button>
          )}
          <button className="link-btn" onClick={() => void muse.shell.openExternal(GUIDE_URL)}>
            Hướng dẫn
          </button>
        </div>
      </div>
      <InstallSkill project={project} onDone={() => void load()} />
      <div className="row gap wrap between">
        <ProjectSelect value={project} onChange={setProject} options={options} />
        <div className="segmented small" role="tablist">
          {['all', 'user', 'project', 'bundled', 'plugin'].map((s) => (
            <button key={s} className={scope === s ? 'on' : ''} onClick={() => setScope(s)}>
              {s === 'all' ? `Tất cả ${rows ? rows.length : ''}` : `${SCOPE_LABEL[s]} ${counts[s] || 0}`}
            </button>
          ))}
        </div>
        <input className="input" placeholder="Tìm skill…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn ghost small" onClick={() => void load()}>
          Tải lại
        </button>
      </div>
      {err && <p className="error-text small">{err}</p>}
      {rows === null && <p className="small muted">Đang đọc từ Muse CLI…</p>}
      {rows && shown.length === 0 && <p className="small muted">Không có skill nào khớp.</p>}
      <div className="ext-list">
        {shown.map((r) => (
          <div key={r.id} className={`ext-row ${r.activation === 'off' ? 'off' : ''}`}>
            <div className="ext-main">
              <div className="row gap">
                <strong>{r.displayName}</strong>
                <code className="small muted">/{r.selector}</code>
                <span className={`pill scope-${r.scope}`}>{SCOPE_LABEL[r.scope] || r.scope}</span>
              </div>
              <div className="small muted clamp2" title={r.description}>
                {r.description}
              </div>
              {r.diagnostics.length > 0 && <div className="small warn">{r.diagnostics.join(' · ')}</div>}
            </div>
            <div className="ext-actions">
              <select className="input small" value={r.activation === 'userInvocableOnly' ? 'user-only' : r.activation === 'off' ? 'disable' : 'enable'} disabled={busyId === r.id} onChange={(e) => void setActivation(r, e.target.value as 'enable' | 'disable' | 'user-only')} aria-label={`Trạng thái ${r.name}`}>
                <option value="enable">{ACTIVATION_LABEL.on}</option>
                <option value="user-only">{ACTIVATION_LABEL.userInvocableOnly}</option>
                <option value="disable">{ACTIVATION_LABEL.off}</option>
              </select>
              {(r.scope === 'user' || r.scope === 'project') && (
                <button
                  className="btn tiny danger ghost"
                  onClick={() =>
                    confirm('Gỡ skill', r.scope === 'project' ? `Thư mục của skill "${r.name}" trong dự án sẽ được chuyển vào Thùng rác.` : `Muse CLI sẽ gỡ skill "${r.name}" khỏi phạm vi toàn cục.`, 'Gỡ', async () => {
                      const res = await muse.admin.skillRemove(r, project || undefined);
                      if (!res.ok) toast(res.error || 'Không gỡ được.', 'error');
                      else toast('Đã gỡ skill.', 'ok');
                      await load();
                    }, true)
                  }
                >
                  Gỡ
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// MCP
// ---------------------------------------------------------------------------

export { BROWSER_MCP };

const PRESETS: Array<{ id: string; label: string; desc: string; name: string; config: Record<string, unknown> }> = [
  { id: 'browser', label: 'Browser MCP (Chrome)', desc: 'Cho Muse điều khiển Chrome thật của bạn (cần extension Browser MCP và Node.js 20+).', name: BROWSER_MCP.name, config: BROWSER_MCP.config },
  { id: 'stdio', label: 'Server stdio', desc: 'Một lệnh chạy cục bộ.', name: 'my-server', config: { type: 'stdio', command: 'npx', args: ['-y', '<package>'], env: {}, mode: 'optional' } },
  { id: 'http', label: 'Server HTTP', desc: 'Streamable HTTP endpoint.', name: 'my-http', config: { type: 'streamable-http', url: 'https://example.com/mcp', headers: {}, mode: 'optional' } },
];

function anyRunning(): boolean {
  return Object.values(getState().views).some((v) => v.mode === 'live' && v.activeTurnId);
}

/** MCP servers load when a session starts; reconnect so open sessions get the change. */
export async function applyMcpNow(): Promise<void> {
  if (anyRunning()) {
    toast('Đã lưu. Có lượt chat đang chạy, nên cấu hình mới áp dụng cho session mới; kết nối lại sau khi lượt chat xong để áp dụng cho session đang mở.', 'info');
    return;
  }
  await muse.host.restart();
  toast('Đã áp dụng: kết nối lại Muse CLI.', 'ok');
}

interface Editing {
  scope: 'user' | 'project';
  oldName?: string;
  name: string;
  text: string;
}

const MCP_CATEGORY_LABEL: Record<'all' | McpCategory, string> = {
  all: 'Tất cả nhóm',
  browser: 'Trình duyệt',
  dev: 'Phát triển',
  data: 'Dữ liệu',
  search: 'Tìm kiếm',
  utility: 'Tiện ích',
};

export function McpTab() {
  const [project, setProject, options] = useProjectPick();
  const dockerMode = useStore((s) => s.prefs?.runtime === 'docker');
  const [entries, setEntries] = useState<McpEntry[] | null>(null);
  const [files, setFiles] = useState<{ user: string; project: string | null }>({ user: '', project: null });
  const [editing, setEditing] = useState<Editing | null>(null);
  const [jsonErr, setJsonErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [catQ, setCatQ] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | McpCategory>('all');
  const [trFilter, setTrFilter] = useState<'all' | 'stdio' | 'streamable_http'>('all');
  const [secretKeys, setSecretKeys] = useState<Set<string>>(() => new Set());

  const load = async () => {
    const [r, secs] = await Promise.all([muse.admin.mcpList(project || undefined), muse.secrets.list()]);
    setEntries(r.entries);
    setFiles({ user: r.userFile, project: r.projectFile });
    const keys = new Set<string>();
    for (const s of secs) {
      if (s.status !== 'ok') continue;
      if (s.name.startsWith('mcp.env.')) keys.add(s.name.slice('mcp.env.'.length));
      if (s.name === 'telegram.botToken') keys.add('TELEGRAM_BOT_TOKEN');
    }
    setSecretKeys(keys);
  };
  useEffect(() => {
    void load();
  }, [project]);

  const startEdit = (e: McpEntry) => setEditing({ scope: e.scope, oldName: e.name, name: e.name, text: JSON.stringify(e.config, null, 2) });
  const startNew = (preset: { name: string; config: Record<string, unknown> }, scope: 'user' | 'project' = 'user') => setEditing({ scope, name: preset.name, text: JSON.stringify(preset.config, null, 2) });
  const startCatalog = (item: McpCatalogEntry) => startNew({ name: item.name, config: item.config }, 'user');

  const validate = (text: string) => {
    try {
      const v = JSON.parse(text);
      const res = validateMcpConfig(v, secretKeys);
      return res.ok ? '' : res.errors[0] || 'Cấu hình MCP không hợp lệ.';
    } catch (e) {
      return (e as Error).message;
    }
  };

  const editorValidation = useMemo(() => {
    if (!editing) return null;
    try {
      return validateMcpConfig(JSON.parse(editing.text), secretKeys);
    } catch {
      return null;
    }
  }, [editing, secretKeys]);

  const catalogShown = useMemo(() => {
    const needle = catQ.trim().toLowerCase();
    return MCP_CATALOG.filter(
      (c) =>
        (catFilter === 'all' || c.category === catFilter) &&
        (trFilter === 'all' || c.transport === trFilter) &&
        (!needle || `${c.name} ${c.label} ${c.description}`.toLowerCase().includes(needle)),
    );
  }, [catQ, catFilter, trFilter]);

  /** Shows what the server will run or reach, and the change, before Muse CLI writes it. */
  const save = () => {
    if (!editing) return;
    const err = validate(editing.text);
    setJsonErr(err);
    if (err) return;
    const config = JSON.parse(editing.text) as Record<string, unknown>;
    const before = editing.oldName ? entries?.find((e) => e.scope === editing.scope && e.name === editing.oldName)?.config ?? null : null;
    const review = reviewMcp(config);
    const name = editing.name.trim();
    const file = editing.scope === 'user' ? files.user : files.project || '.mcp.json';
    confirmAction({
      title: editing.oldName ? `Cập nhật MCP server ${editing.oldName}` : `Thêm MCP server ${name}`,
      risk: review.transport === 'http' ? 'write' : 'execute',
      body: 'Muse CLI kiểm tra rồi ghi cấu hình (muse mcp add-json); Desktop kết nối lại để session dùng cấu hình mới. Giá trị env và header được che trong hộp thoại này.',
      provenance: [
        ['Tên', editing.oldName && editing.oldName !== name ? `${editing.oldName} → ${name}` : name],
        ['Phạm vi', editing.scope === 'user' ? 'Toàn cục (mọi dự án)' : `Dự án ${project}`],
        ['File', file],
        ['Kiểu', review.transport === 'unknown' ? 'không rõ' : review.transport],
      ],
      permissions: review.permissions,
      warnings: review.warnings.length ? review.warnings : undefined,
      diff: mcpDiff(before, config),
      confirmLabel: editing.oldName ? 'Áp dụng thay đổi' : 'Thêm server',
      onConfirm: () => runSave(editing),
    });
  };

  const runSave = async (editing: Editing) => {
    setBusy(true);
    try {
      const r = await muse.admin.mcpSave({ name: editing.name.trim(), oldName: editing.oldName, scope: editing.scope, json: editing.text, workspace: project || undefined });
      if (!r.ok) {
        setJsonErr(r.error || 'Muse CLI từ chối cấu hình này.');
        return;
      }
      setEditing(null);
      await load();
      await applyMcpNow();
    } finally {
      setBusy(false);
    }
  };

  const hasBrowser = entries?.some((e) => e.name === BROWSER_MCP.name);

  return (
    <div className="ext-tab">
      <div className="row gap wrap between">
        <ProjectSelect value={project} onChange={setProject} options={options} />
        <button className="btn ghost small" onClick={() => void load()}>
          Tải lại
        </button>
      </div>
      {dockerMode && (
        <p className="small muted" role="note">
          Đang dùng CLI trên Docker: MCP toàn cục nằm trong container, và server stdio chạy bên trong container (Linux). Browser MCP không dùng được từ Docker vì extension Chrome chỉ lắng nghe ở 127.0.0.1 của máy này.
        </p>
      )}
      {!hasBrowser && entries && (
        <div className="card highlight">
          <div className="card-head">
            <strong>Điều khiển Chrome bằng Browser MCP</strong>
          </div>
          <p className="small muted">
            Muse làm việc trong các tab Chrome riêng, dùng phiên đăng nhập sẵn có của bạn. Cần cài extension Browser MCP trong Chrome và Node.js 20+. Lần đầu dùng, bấm Allow trong popup của extension.
          </p>
          <div className="row gap">
            <button className="btn primary small" onClick={() => startNew(PRESETS[0])}>
              Thêm Browser MCP…
            </button>
            <button className="btn small" onClick={() => void muse.shell.openExternal('https://browsermcp.io/')}>
              Hướng dẫn và extension
            </button>
          </div>
        </div>
      )}
      <div className="ext-list">
        {entries?.length === 0 && <p className="small muted">Chưa có MCP server nào.</p>}
        {entries?.map((e) => {
          const c = e.config as Record<string, any>;
          const what = c.url ? String(c.url) : [c.command, ...(Array.isArray(c.args) ? c.args : [])].filter(Boolean).join(' ');
          return (
            <div key={e.scope + e.name} className={`ext-row ${c.enabled === false ? 'off' : ''}`}>
              <div className="ext-main">
                <div className="row gap">
                  <strong>{e.name}</strong>
                  <span className={`pill scope-${e.scope}`}>{e.scope === 'user' ? 'Toàn cục' : 'Dự án'}</span>
                  <span className="pill">{String(c.type || (c.url ? 'http' : 'stdio'))}</span>
                </div>
                <div className="small mono muted ellipsis" title={what}>
                  {what}
                </div>
              </div>
                <div className="ext-actions">
                <button
                  className="btn tiny"
                  disabled={!!busyId}
                  onClick={async () => {
                    setBusyId(`t:${e.scope}:${e.name}`);
                    try {
                      const r = await muse.admin.mcpToggle(e.name, e.scope, c.enabled === false, project || undefined);
                      if (!r.ok) toast(r.error || 'Không đổi được trạng thái.', 'error');
                      else {
                        await load();
                        await applyMcpNow();
                      }
                    } finally {
                      setBusyId('');
                    }
                  }}
                >
                  {c.enabled === false ? 'Bật' : 'Tắt'}
                </button>
                <button
                  className="btn tiny"
                  disabled={!!busyId}
                  onClick={async () => {
                    setBusyId(`k:${e.scope}:${e.name}`);
                    try {
                      const r = await muse.admin.mcpTest(e.name, e.scope, project || undefined);
                      toast(r.ok ? r.details?.[0] || 'Kết nối MCP hợp lệ.' : r.error || 'Kiểm tra thất bại.', r.ok ? 'ok' : 'error');
                    } finally {
                      setBusyId('');
                    }
                  }}
                >
                  {busyId === `k:${e.scope}:${e.name}` ? 'Đang thử…' : 'Kiểm tra'}
                </button>
                {c.url && (
                  <button
                    className="btn tiny"
                    disabled={!!busyId}
                    onClick={async () => {
                      setBusyId(`l:${e.scope}:${e.name}`);
                      try {
                        const r = await muse.admin.mcpLogin(e.name, project || undefined);
                        toast(r.ok ? r.details?.[0] || 'Đã đăng nhập MCP.' : r.error || 'Đăng nhập MCP thất bại.', r.ok ? 'ok' : 'error');
                      } finally {
                        setBusyId('');
                      }
                    }}
                  >
                    Đăng nhập
                  </button>
                )}
                <button className="btn tiny" onClick={() => startEdit(e)}>
                  Sửa JSON
                </button>
                <button
                  className="btn tiny danger ghost"
                  onClick={() =>
                    confirm('Xoá MCP server', `Muse CLI sẽ xoá "${e.name}" khỏi ${e.scope === 'user' ? 'settings.json' : '.mcp.json của dự án'}.`, 'Xoá', async () => {
                      const r = await muse.admin.mcpRemove(e.name, e.scope, project || undefined);
                      if (!r.ok) return toast(r.error || 'Không xoá được.', 'error');
                      await load();
                      await applyMcpNow();
                    }, true)
                  }
                >
                  Xoá
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {editing ? (
        <div className="card editor-card">
          <div className="card-head">
            <strong>{editing.oldName ? `Sửa ${editing.oldName}` : 'Thêm MCP server'}</strong>
          </div>
          <div className="row gap wrap">
            <label className="field inline">
              <span>Tên</span>
              <input className="input" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} spellCheck={false} />
            </label>
            <div className="segmented" role="radiogroup" aria-label="Phạm vi">
              <button className={editing.scope === 'user' ? 'on' : ''} onClick={() => setEditing({ ...editing, scope: 'user' })} disabled={!!editing.oldName}>
                Toàn cục
              </button>
              <button className={editing.scope === 'project' ? 'on' : ''} onClick={() => setEditing({ ...editing, scope: 'project' })} disabled={!!editing.oldName || !files.project} title={files.project || 'Dự án không phải git repository'}>
                Dự án
              </button>
            </div>
            <span className="small muted mono ellipsis">{editing.scope === 'user' ? files.user : files.project}</span>
          </div>
          <textarea
            className="input code-editor"
            spellCheck={false}
            value={editing.text}
            onChange={(e) => {
              setEditing({ ...editing, text: e.target.value });
              setJsonErr(validate(e.target.value));
            }}
            rows={14}
            aria-label="Cấu hình JSON"
          />
          {jsonErr && <div className="error-text small">{jsonErr}</div>}
          {editorValidation && editorValidation.warnings.length > 0 && (
            <div className="small warn">{editorValidation.warnings.join(' · ')}</div>
          )}
          {editorValidation && editorValidation.secretRefs.length > 0 && (
            <div className="small muted">
              Tham chiếu secret: {editorValidation.secretRefs.map((k) => `\${${k}}`).join(', ')} (cấu hình tại Cài đặt ▸ Bí mật dưới tên <code>mcp.env.&lt;TÊN&gt;</code>).
            </div>
          )}
          <div className="row gap">
            <button className="btn" onClick={() => setEditing(null)}>
              Huỷ
            </button>
            <button className="btn primary" disabled={busy || !!validate(editing.text) || !editing.name.trim()} onClick={save}>
              {busy ? 'Đang áp dụng…' : 'Apply'}
            </button>
            <span className="small muted">Muse CLI kiểm tra rồi mới ghi (muse mcp add-json); Desktop kết nối lại để áp dụng ngay.</span>
          </div>
        </div>
      ) : (
        <>
          <div className="row gap wrap">
            {PRESETS.map((p) => (
              <button key={p.id} className="btn small" onClick={() => startNew(p)} title={p.desc}>
                + {p.label}
              </button>
            ))}
          </div>
          <h4>Danh mục MCP (mặc định mode: optional)</h4>
          <div className="row gap wrap">
            <input className="input grow" placeholder="Tìm MCP theo tên hoặc mô tả…" value={catQ} onChange={(e) => setCatQ(e.target.value)} />
            <select className="input" aria-label="Lọc nhóm MCP" value={catFilter} onChange={(e) => setCatFilter(e.target.value as 'all' | McpCategory)}>
              {(Object.keys(MCP_CATEGORY_LABEL) as Array<'all' | McpCategory>).map((k) => (
                <option key={k} value={k}>
                  {MCP_CATEGORY_LABEL[k]}
                </option>
              ))}
            </select>
            <select className="input" aria-label="Lọc transport MCP" value={trFilter} onChange={(e) => setTrFilter(e.target.value as 'all' | 'stdio' | 'streamable_http')}>
              <option value="all">Mọi transport</option>
              <option value="stdio">stdio</option>
              <option value="streamable_http">streamable_http</option>
            </select>
          </div>
          <div className="ext-list">
            {catalogShown.map((item) => {
              const missing = item.requiredSecrets.filter((k) => !secretKeys.has(k));
              return (
                <div key={item.id} className="ext-row">
                  <div className="ext-main">
                    <div className="row gap wrap">
                      <strong>{item.label}</strong>
                      <span className="pill">{MCP_CATEGORY_LABEL[item.category]}</span>
                      <span className="pill">{item.transport}</span>
                      <span className="pill">optional</span>
                    </div>
                    <div className="small muted">{item.description}</div>
                    {missing.length > 0 && (
                      <div className="small warn">
                        Cần thêm tại Cài đặt ▸ Bí mật: {missing.map((k) => `mcp.env.${k}`).join(', ')}
                      </div>
                    )}
                  </div>
                  <div className="ext-actions">
                    <button className="btn tiny primary" onClick={() => startCatalog(item)}>
                      + Thêm
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Plugins
// ---------------------------------------------------------------------------

const str = (v: unknown) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));

export function PluginsTab() {
  const [snap, setSnap] = useState<PluginsSnapshot | null>(null);
  const [busy, setBusy] = useState('');
  const [market, setMarket] = useState({ name: '', source: '' });
  const [target, setTarget] = useState('');
  const [q, setQ] = useState('');
  const [autoEnable, setAutoEnable] = useState(false);

  const load = async () => setSnap(await muse.admin.pluginsList());
  useEffect(() => {
    void load();
  }, []);

  const run = async (key: string, op: Parameters<typeof muse.admin.pluginOp>[0], okText: string) => {
    setBusy(key);
    try {
      const r = await muse.admin.pluginOp(op);
      if (!r.ok) toast(r.error || 'Thao tác thất bại.', 'error');
      else toast(r.details?.[0] || okText, 'ok');
      await load();
      return r.ok;
    } finally {
      setBusy('');
    }
  };

  /** Source of the marketplace a `<plugin>@<marketplace>` target names, when it is configured. */
  const marketOf = (name: string) => {
    const m = snap?.marketplaces.find((x) => str(x.name) === name);
    if (!m) return '';
    return m.source && typeof m.source === 'object' ? str((m.source as any).path || (m.source as any).url || (m.source as any).repo) : str(m.source);
  };

  const installedItems = useMemo(() => {
    const markets = snap?.marketplaces ?? [];
    const needle = q.trim().toLowerCase();
    return (snap?.plugins ?? [])
      .map((p) => parsePluginRecord(p, markets))
      .filter((item) => !needle || `${item.id} ${item.name} ${item.publisher} ${item.description}`.toLowerCase().includes(needle));
  }, [snap, q]);

  const availableItems = useMemo(() => {
    const markets = snap?.marketplaces ?? [];
    const needle = q.trim().toLowerCase();
    return (snap?.available ?? [])
      .map((p) => parsePluginRecord(p, markets))
      .filter((item) => !needle || `${item.id} ${item.name} ${item.publisher} ${item.marketplace} ${item.description}`.toLowerCase().includes(needle));
  }, [snap, q]);

  const confirmInstall = (t: string, key: string, item?: PluginCatalogItem, onDone?: () => void) => {
    const src = pluginSource(t);
    const mk = item?.marketplace || (src.kind === 'marketplace' ? t.slice(t.lastIndexOf('@') + 1) : '');
    const marketSrc = mk ? marketOf(mk) : '';
    const warnings: string[] = [];
    if (src.kind === 'local') warnings.push('Cài từ thư mục cục bộ: không qua marketplace, Desktop không xác minh được người phát hành.');
    else if (src.kind === 'unknown') warnings.push('Không rõ marketplace của plugin này.');
    else if (mk && !marketSrc) warnings.push(`Marketplace "${mk}" chưa có trong danh sách đã thêm.`);
    if (item?.warnings.length) {
      for (const w of item.warnings) if (!warnings.includes(w)) warnings.push(w);
    }
    if (!autoEnable) {
      warnings.push('Plugin sẽ được cài ở trạng thái TẮT; bạn cần bấm Bật riêng sau khi kiểm tra.');
    }

    confirmAction({
      title: 'Cài plugin',
      risk: 'execute',
      body: 'Muse CLI cài plugin (muse plugins install). Plugin chạy với quyền của Muse CLI trên máy này, nên chỉ cài từ nguồn bạn tin tưởng.',
      provenance: [
        ['Plugin', t],
        ['Nguồn', src.label],
        ...(item?.publisher ? ([['Nhà phát hành', item.publisher]] as Array<[string, string]>) : []),
        ...(marketSrc ? ([['Marketplace', marketSrc]] as Array<[string, string]>) : []),
        ...(item?.version ? ([['Phiên bản', item.version]] as Array<[string, string]>) : []),
        ...(item?.dependencies.length ? ([['Phụ thuộc', item.dependencies.join(', ')]] as Array<[string, string]>) : []),
      ],
      permissions: item?.permissions.length ? item.permissions : PLUGIN_PERMISSIONS,
      warnings: warnings.length ? warnings : undefined,
      confirmLabel: 'Cài plugin',
      onConfirm: () => void run(key, { op: 'install', target: t, autoEnable }, 'Đã cài plugin.').then((ok) => ok && onDone?.()),
    });
  };

  const confirmUpdate = (item: PluginCatalogItem) => {
    const avail = availableItems.find((a) => a.name === item.name || a.id === item.id);
    const permDiff = avail ? diffPluginPermissions(item.permissions, avail.permissions) : { added: [], removed: [] };
    const details = [
      ...(avail?.version ? [`Phiên bản: ${item.version || '?'} → ${avail.version}`] : []),
      ...permDiff.added.map((p) => `+ Quyền mới: ${p}`),
      ...permDiff.removed.map((p) => `- Bỏ quyền: ${p}`),
    ];
    confirmAction({
      title: `Cập nhật plugin ${item.id}`,
      risk: 'execute',
      body: 'Kiểm tra thay đổi quyền và phiên bản trước khi cập nhật plugin.',
      provenance: [
        ['Plugin', item.id],
        ['Nhà phát hành', item.publisher],
        ...(item.source ? ([['Nguồn', item.source]] as Array<[string, string]>) : []),
      ],
      permissions: avail?.permissions.length ? avail.permissions : item.permissions,
      warnings: permDiff.added.length ? ['Bản cập nhật có thêm quyền mới.'] : undefined,
      details: details.length ? details : ['Không có thay đổi quyền được khai báo.'],
      confirmLabel: 'Cập nhật',
      onConfirm: () => void run(`u:${item.id}`, { op: 'update', id: item.id }, 'Đã cập nhật plugin.'),
    });
  };

  const confirmMarketplace = () => {
    const name = market.name.trim();
    const source = market.source.trim();
    const src = marketplaceSource(source);
    confirmAction({
      title: 'Thêm marketplace',
      risk: 'write',
      body: 'Muse CLI thêm nguồn plugin này (muse plugins marketplace add). Chưa có plugin nào được cài; mỗi lần cài sẽ hỏi lại.',
      provenance: [
        ['Tên', name],
        ['Nguồn', src.label],
      ],
      warnings: src.kind === 'unknown' ? ['Không nhận ra dạng nguồn: Muse CLI sẽ kiểm tra và có thể từ chối.'] : src.kind === 'local' ? ['Nguồn là thư mục cục bộ: plugin trong đó không qua kiểm duyệt nào.'] : undefined,
      confirmLabel: 'Thêm',
      onConfirm: () => void run('market', { op: 'marketplaceAdd', name, source }, 'Đã thêm marketplace.').then((ok) => ok && setMarket({ name: '', source: '' })),
    });
  };

  return (
    <div className="ext-tab">
      <div className="card install-card">
        <div className="card-head">
          <strong>Thêm marketplace</strong>
        </div>
        <p className="small muted">Nguồn có thể là link GitHub, &lt;owner&gt;/&lt;repo&gt;, git URL hoặc thư mục cục bộ. Sau đó cài plugin từ danh sách bên dưới.</p>
        <div className="row gap">
          <input className="input" placeholder="tên (vd. acme)" value={market.name} onChange={(e) => setMarket({ ...market, name: e.target.value })} spellCheck={false} />
          <input className="input grow" placeholder="https://github.com/owner/repo" value={market.source} onChange={(e) => setMarket({ ...market, source: e.target.value })} spellCheck={false} />
          <button
            className="btn primary"
            disabled={!market.name.trim() || !market.source.trim() || !!busy}
            onClick={confirmMarketplace}
          >
            {busy === 'market' ? 'Đang thêm…' : 'Thêm'}
          </button>
        </div>
        <div className="row gap">
          <input className="input grow" placeholder="Cài trực tiếp: <plugin>@<marketplace> hoặc C:\đường\dẫn\plugin" value={target} onChange={(e) => setTarget(e.target.value)} spellCheck={false} />
          <button className="btn" disabled={!target.trim() || !!busy} onClick={() => confirmInstall(target.trim(), 'install', undefined, () => setTarget(''))}>
            {busy === 'install' ? 'Đang cài…' : 'Cài plugin'}
          </button>
        </div>
        <div className="row gap wrap between">
          <label className="check small">
            <input type="checkbox" checked={autoEnable} onChange={(e) => setAutoEnable(e.target.checked)} /> Tự bật sau khi cài (mặc định tắt để kiểm tra trước)
          </label>
          <input className="input" placeholder="Tìm plugin…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {snap && !snap.ok && <p className="error-text small">{snap.error}</p>}
      <h4>Đã cài ({installedItems.length})</h4>
      <div className="ext-list">
        {installedItems.length === 0 && <p className="small muted">Chưa cài plugin nào khớp.</p>}
        {installedItems.map((p) => {
          const id = p.id;
          const enabled = p.enabled;
          return (
            <div key={id} className={`ext-row ${enabled ? '' : 'off'}`}>
              <div className="ext-main">
                <div className="row gap wrap">
                  <strong>{id}</strong>
                  {p.version && <span className="small muted">{p.version}</span>}
                  {p.source && <span className="pill">{p.source}</span>}
                  <span className="pill">{p.publisher}</span>
                  {p.unknownSource && <StatusChip tone="warn">Nguồn lạ</StatusChip>}
                </div>
                {p.description && <div className="small muted clamp2">{p.description}</div>}
                <div className="small muted">
                  Quyền: {p.permissions.join(' · ')}
                  {p.dependencies.length > 0 && ` · Phụ thuộc: ${p.dependencies.join(', ')}`}
                </div>
              </div>
              <div className="ext-actions">
                <button className="btn tiny" disabled={!!busy} onClick={() => confirmUpdate(p)}>
                  Cập nhật
                </button>
                <button
                  className="btn tiny"
                  disabled={!!busy}
                  onClick={() =>
                    enabled
                      ? void run(id, { op: 'disable', id }, 'Đã tắt plugin.')
                      : confirmAction({
                          title: 'Bật plugin',
                          risk: 'execute',
                          body: `Muse CLI bật lại plugin "${id}". Skills, hook và MCP server của plugin có hiệu lực từ session mới.`,
                          provenance: [
                            ['Plugin', id],
                            ['Nhà phát hành', p.publisher],
                            ...(p.version ? ([['Phiên bản', p.version]] as Array<[string, string]>) : []),
                            ...(p.source ? ([['Nguồn', p.source]] as Array<[string, string]>) : []),
                          ],
                          permissions: p.permissions,
                          warnings: p.warnings.length ? p.warnings : undefined,
                          confirmLabel: 'Bật plugin',
                          onConfirm: () => void run(id, { op: 'enable', id }, 'Đã bật plugin.'),
                        })
                  }
                >
                  {enabled ? 'Tắt' : 'Bật'}
                </button>
                <button className="btn tiny danger ghost" disabled={!!busy} onClick={() => confirm('Gỡ plugin', `Muse CLI sẽ gỡ plugin "${id}".`, 'Gỡ', () => void run(id, { op: 'remove', id }, 'Đã gỡ plugin.'), true)}>
                  Gỡ
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {snap && availableItems.length > 0 && (
        <>
          <h4>Có thể cài từ marketplace ({availableItems.length})</h4>
          <div className="ext-list">
            {availableItems.map((p) => {
              const t = p.marketplace ? `${p.name}@${p.marketplace}` : p.name;
              return (
                <div key={t} className="ext-row">
                  <div className="ext-main">
                    <div className="row gap wrap">
                      <strong>{p.name}</strong>
                      {p.version && <span className="small muted">{p.version}</span>}
                      {p.marketplace && <span className="pill">{p.marketplace}</span>}
                      <span className="pill">{p.publisher}</span>
                      {p.unknownSource && <StatusChip tone="warn">Nguồn lạ</StatusChip>}
                    </div>
                    {p.description && <div className="small muted clamp2">{p.description}</div>}
                    <div className="small muted">
                      Quyền: {p.permissions.join(' · ')}
                      {p.dependencies.length > 0 && ` · Phụ thuộc: ${p.dependencies.join(', ')}`}
                    </div>
                  </div>
                  <div className="ext-actions">
                    <button className="btn tiny primary" disabled={!!busy} onClick={() => confirmInstall(t, t, p)}>
                      {busy === t ? 'Đang cài…' : 'Cài'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
      <h4>Marketplace ({snap?.marketplaces.length ?? '…'})</h4>
      <div className="ext-list">
        {snap?.marketplaces.length === 0 && <p className="small muted">Chưa có marketplace nào.</p>}
        {snap?.marketplaces.map((m) => {
          const name = str(m.name);
          const src = m.source && typeof m.source === 'object' ? str((m.source as any).path || (m.source as any).url) : str(m.source);
          return (
            <div key={name} className="ext-row">
              <div className="ext-main">
                <strong>{name}</strong>
                <div className="small mono muted ellipsis">{src}</div>
              </div>
              <div className="ext-actions">
                <button className="btn tiny" disabled={!!busy} onClick={() => void run('m:' + name, { op: 'marketplaceUpdate', name }, 'Đã cập nhật marketplace.')}>
                  Cập nhật
                </button>
                <button className="btn tiny danger ghost" disabled={!!busy} onClick={() => confirm('Xoá marketplace', `Xoá nguồn "${name}" khỏi Muse CLI.`, 'Xoá', () => void run('m:' + name, { op: 'marketplaceRemove', name }, 'Đã xoá marketplace.'), true)}>
                  Xoá
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

interface HookLine {
  event: string;
  source: string;
  command: string;
  enabled: boolean;
}

/** Flattens the settings.json `hooks` member, whatever its exact nesting (event -> handlers). */
function flattenHooks(v: unknown, source: string): HookLine[] {
  const out: HookLine[] = [];
  if (!v || typeof v !== 'object') return out;
  const walk = (event: string, h: any) => {
    if (Array.isArray(h)) return h.forEach((x) => walk(event, x));
    if (!h || typeof h !== 'object') return;
    if (Array.isArray(h.hooks)) return h.hooks.forEach((x: any) => walk(event, { ...x, matcher: h.matcher }));
    const cmd = Array.isArray(h.command) ? h.command.join(' ') : str(h.command || h.url || h.id);
    out.push({ event, source, command: (h.matcher ? `[${h.matcher}] ` : '') + cmd, enabled: h.enabled !== false });
  };
  for (const [event, h] of Object.entries(v as Record<string, unknown>)) walk(event, h);
  return out;
}

export function HooksTab() {
  const [project, setProject, options] = useProjectPick();
  const views = useStore((s) => s.views);
  const [snap, setSnap] = useState<HooksSnapshot | null>(null);
  const [live, setLive] = useState<Array<{ event: string; key: string; handlerKind: string; enabled: boolean }> | null>(null);
  const [previewRecipe, setPreviewRecipe] = useState<HookRecipe | null>(null);
  const [scope, setScope] = useState<'user' | 'project'>('user');
  const [ackCommand, setAckCommand] = useState(false);
  const [busy, setBusy] = useState('');
  const liveId = Object.values(views).find((v) => v.mode === 'live')?.sessionId;

  const load = async () => {
    setSnap(await muse.admin.hooksList(project || undefined));
  };
  useEffect(() => {
    void load();
  }, [project]);
  useEffect(() => {
    if (!liveId) return setLive(null);
    void muse.msp.call<{ hooks: Array<{ event: string; key: string; handlerKind: string; enabled: boolean }> }>('hook/list', { sessionId: liveId }).then((r) => setLive(r.ok ? r.result.hooks : null));
  }, [liveId]);

  const user = snap ? flattenHooks(snap.user, 'Toàn cục') : [];
  const proj = snap ? flattenHooks(snap.project, 'Dự án') : [];
  const userRecipes = useMemo(() => listInstalledRecipes(snap?.user), [snap]);
  const projRecipes = useMemo(() => listInstalledRecipes(snap?.project), [snap]);

  const previewJson = useMemo(() => {
    if (!previewRecipe) return '';
    const base = scope === 'project' ? snap?.project : snap?.user;
    return JSON.stringify(mergeHookRecipe(base, previewRecipe, true), null, 2);
  }, [previewRecipe, scope, snap]);

  const installRecipe = (recipe: HookRecipe) => {
    if (scope === 'project' && !project) {
      toast('Hãy chọn dự án trước khi cài hook cấp dự án.', 'error');
      return;
    }
    const targetFile = scope === 'project' ? snap?.projectFile || '.muse/hooks.json' : snap?.userFile || 'settings.json';
    confirmAction({
      title: `Cài hook "${recipe.name}"`,
      risk: 'execute',
      body: `Hook sẽ chạy lệnh shell trên máy này ở sự kiện ${recipe.event}.`,
      provenance: [
        ['Sự kiện', recipe.matcher ? `${recipe.event} (${recipe.matcher})` : recipe.event],
        ['Phạm vi', scope === 'project' ? `Dự án ${project}` : 'Toàn cục (settings.json)'],
        ['File ghi', targetFile],
      ],
      permissions: recipe.permissions,
      warnings: [
        recipe.riskNote,
        ...(scope === 'project' ? ['Hook cấp dự án chạy lệnh trong repository này — chỉ cài khi bạn tin tưởng dự án.'] : []),
      ],
      details: [`Lệnh sẽ chạy: ${recipe.command}`],
      confirmLabel: 'Cài hook',
      onConfirm: async () => {
        setBusy(recipe.id);
        try {
          const r = await muse.admin.hookInstall({ recipeId: recipe.id, scope, workspace: project || undefined, enabled: true });
          if (!r.ok) toast(r.error || 'Không cài được hook.', 'error');
          else {
            toast(r.details?.[0] || 'Đã cài hook.', 'ok');
            setPreviewRecipe(null);
            setAckCommand(false);
            await load();
          }
        } finally {
          setBusy('');
        }
      },
    });
  };

  const toggleRecipe = async (recipeId: string, s: 'user' | 'project', enabled: boolean) => {
    setBusy(`${s}:${recipeId}`);
    try {
      const r = await muse.admin.hookToggle({ recipeId, scope: s, workspace: project || undefined, enabled });
      if (!r.ok) toast(r.error || 'Không đổi được trạng thái hook.', 'error');
      else toast(r.details?.[0] || 'Đã cập nhật hook.', 'ok');
      await load();
    } finally {
      setBusy('');
    }
  };

  const removeRecipe = (recipeId: string, s: 'user' | 'project') => {
    confirm(
      'Gỡ hook recipe',
      `Xoá hook "${recipeId}" khỏi ${s === 'project' ? snap?.projectFile || '.muse/hooks.json' : snap?.userFile || 'settings.json'}?`,
      'Gỡ',
      async () => {
        setBusy(`${s}:${recipeId}`);
        try {
          const r = await muse.admin.hookRemove({ recipeId, scope: s, workspace: project || undefined });
          if (!r.ok) toast(r.error || 'Không gỡ được hook.', 'error');
          else toast(r.details?.[0] || 'Đã gỡ hook.', 'ok');
          await load();
        } finally {
          setBusy('');
        }
      },
      true,
    );
  };

  return (
    <div className="ext-tab">
      <div className="row gap wrap between">
        <ProjectSelect value={project} onChange={setProject} options={options} />
        <button className="btn ghost small" onClick={() => void load()}>
          Tải lại
        </button>
      </div>
      <p className="small muted">
        Hook chạy lệnh shell ở các mốc như trước/sau khi gọi công cụ. Hook toàn cục nằm trong khoá <code>hooks</code> của <code>{snap?.userFile}</code>; hook dự án nằm trong <code>{snap?.projectFile || '<project>/.muse/hooks.json'}</code>.
      </p>

      <h4>Danh mục Hook Recipes</h4>
      <div className="ext-list">
        {HOOK_RECIPES.map((recipe) => (
          <div key={recipe.id} className="ext-row">
            <div className="ext-main">
              <div className="row gap wrap">
                <strong>{recipe.name}</strong>
                <span className="pill">{recipe.event}</span>
                {recipe.matcher && <span className="pill">{recipe.matcher}</span>}
              </div>
              <div className="small muted">{recipe.description}</div>
              <div className="small mono muted ellipsis" title={recipe.command}>
                {recipe.command}
              </div>
            </div>
            <div className="ext-actions">
              <button
                className="btn tiny primary"
                onClick={() => {
                  setPreviewRecipe(recipe);
                  setScope('user');
                  setAckCommand(false);
                }}
              >
                Xem trước &amp; Cài
              </button>
            </div>
          </div>
        ))}
      </div>

      {previewRecipe && (
        <div className="card editor-card">
          <div className="card-head row between">
            <strong>Xem trước Hook: {previewRecipe.name}</strong>
            <button className="btn tiny ghost" onClick={() => setPreviewRecipe(null)}>
              Đóng
            </button>
          </div>
          <p className="small muted">Chế độ xem trước chỉ hiển thị lệnh và cấu hình sẽ ghi — tuyệt đối không chạy lệnh này.</p>
          <div className="row gap wrap">
            <div className="segmented" role="radiogroup" aria-label="Phạm vi hook">
              <button className={scope === 'user' ? 'on' : ''} onClick={() => setScope('user')}>
                Toàn cục (mặc định)
              </button>
              <button className={scope === 'project' ? 'on' : ''} onClick={() => setScope('project')} disabled={!project} title={project || 'Chọn dự án ở trên'}>
                Dự án (.muse/hooks.json)
              </button>
            </div>
            <span className="small mono muted ellipsis">{scope === 'project' ? snap?.projectFile : snap?.userFile}</span>
          </div>
          <div className="small">
            <strong>Lệnh shell sẽ chạy:</strong>
            <pre className="output small">{previewRecipe.command}</pre>
          </div>
          <div className="small warn">{previewRecipe.riskNote}</div>
          <details className="raw">
            <summary className="small">Xem JSON cấu hình sẽ ghi</summary>
            <pre className="output small">{previewJson}</pre>
          </details>
          <label className="check small">
            <input type="checkbox" checked={ackCommand} onChange={(e) => setAckCommand(e.target.checked)} /> Tôi đã đọc kỹ lệnh shell sẽ chạy và chấp nhận quyền thực thi.
          </label>
          <div className="row gap">
            <button className="btn" onClick={() => setPreviewRecipe(null)}>
              Huỷ
            </button>
            <button className="btn primary" disabled={!ackCommand || !!busy} onClick={() => installRecipe(previewRecipe)}>
              {busy === previewRecipe.id ? 'Đang cài…' : 'Cài hook'}
            </button>
          </div>
        </div>
      )}

      {(userRecipes.length > 0 || projRecipes.length > 0) && (
        <>
          <h4>Hook Recipes đã cài</h4>
          <div className="ext-list">
            {userRecipes.map((h) => (
              <div key={`user:${h.recipeId}`} className={`ext-row ${h.enabled ? '' : 'off'}`}>
                <div className="ext-main">
                  <div className="row gap">
                    <strong>{h.recipeId}</strong>
                    <span className="pill scope-user">Toàn cục</span>
                    <span className="pill">{h.event}</span>
                  </div>
                  <div className="small mono muted ellipsis">{h.command}</div>
                </div>
                <div className="ext-actions">
                  <button className="btn tiny" disabled={!!busy} onClick={() => void toggleRecipe(h.recipeId, 'user', !h.enabled)}>
                    {h.enabled ? 'Tắt' : 'Bật'}
                  </button>
                  <button className="btn tiny danger ghost" disabled={!!busy} onClick={() => removeRecipe(h.recipeId, 'user')}>
                    Gỡ
                  </button>
                </div>
              </div>
            ))}
            {projRecipes.map((h) => (
              <div key={`proj:${h.recipeId}`} className={`ext-row ${h.enabled ? '' : 'off'}`}>
                <div className="ext-main">
                  <div className="row gap">
                    <strong>{h.recipeId}</strong>
                    <span className="pill scope-project">Dự án</span>
                    <span className="pill">{h.event}</span>
                  </div>
                  <div className="small mono muted ellipsis">{h.command}</div>
                </div>
                <div className="ext-actions">
                  <button className="btn tiny" disabled={!!busy} onClick={() => void toggleRecipe(h.recipeId, 'project', !h.enabled)}>
                    {h.enabled ? 'Tắt' : 'Bật'}
                  </button>
                  <button className="btn tiny danger ghost" disabled={!!busy} onClick={() => removeRecipe(h.recipeId, 'project')}>
                    Gỡ
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <h4>Tất cả Hook đã cấu hình ({user.length + proj.length})</h4>
      <div className="ext-list">
        {snap && user.length + proj.length === 0 && <p className="small muted">Chưa có hook nào trong settings.json hoặc .muse/hooks.json.</p>}
        {[...user, ...proj].map((h, i) => (
          <div key={i} className={`ext-row ${h.enabled ? '' : 'off'}`}>
            <div className="ext-main">
              <div className="row gap">
                <strong>{h.event}</strong>
                <span className="pill">{h.source}</span>
              </div>
              <div className="small mono muted ellipsis">{h.command}</div>
            </div>
          </div>
        ))}
      </div>
      <h4>Đang có hiệu lực trong session đang mở</h4>
      {!live && <p className="small muted">Mở một session để xem toàn bộ hook có hiệu lực (gồm hook của dự án và plugin).</p>}
      {live && live.length === 0 && <p className="small muted">Không có hook nào.</p>}
      <div className="ext-list">
        {live?.map((h) => (
          <div key={h.key + h.event} className={`ext-row ${h.enabled ? '' : 'off'}`}>
            <div className="ext-main">
              <div className="row gap">
                <strong>{h.event}</strong>
                <span className="pill">{h.handlerKind}</span>
              </div>
              <div className="small mono muted ellipsis">{h.key}</div>
            </div>
          </div>
        ))}
      </div>
      {snap?.user != null && (
        <details className="raw">
          <summary className="small">JSON của khoá hooks (chỉ đọc)</summary>
          <pre className="output">{JSON.stringify(snap.user, null, 2)}</pre>
        </details>
      )}
    </div>
  );
}
