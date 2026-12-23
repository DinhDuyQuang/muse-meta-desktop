import { shell } from 'electron';
import { execFile } from 'node:child_process';
import { createWriteStream, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type {
  CliInfo,
  HookRecipeOpRequest,
  HooksSnapshot,
  McpEntry,
  McpSaveRequest,
  McpSnapshot,
  OpResult,
  PluginOp,
  PluginsSnapshot,
  SkillAction,
  SkillCandidate,
  SkillInstallRequest,
  SkillPreview,
  SkillRow,
  SkillsSnapshot,
} from '../shared/ipc';
import { readCliFilesNow } from './cli-files';
import { HOOK_RECIPES, mergeHookRecipe, removeHookRecipe, toggleHookRecipe } from '../shared/hook-recipes';
import { failText, parseJsonOut, runMuse, type RunResult } from './cli-run';
import { copyIntoContainer, fromContainer } from './docker';
import type { TempFileManager, TempTask } from './temp-manager';

/**
 * Skills, MCP servers, plugins and hooks through the CLI's own one-shot
 * commands. These work without any loaded session, for the user scope and
 * for one project folder, and the CLI performs (and validates) every write.
 *
 * The only writes the app makes itself are the ones the CLI has no command
 * for: copying a downloaded skill into `<project>/.agents/skills/<id>/`
 * (project scope, a folder in the user's own repository) and moving a project
 * skill folder to the Recycle Bin.
 */

const ok = (details?: string[]): OpResult => ({ ok: true, details });
const fail = (error: string): OpResult => ({ ok: false, error });

function isDir(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function readJson(p: string): Record<string, any> | null {
  try {
    const v = JSON.parse(readFileSync(p, 'utf8'));
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}

function wsArgs(ws?: string): string[] {
  return ws && isDir(ws) ? ['--workspace', ws, '--trust-workspace'] : [];
}

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

function toRow(s: any): SkillRow {
  const id = String(s.id ?? '');
  const name = String(s.name ?? id);
  const scope = String(s.scope ?? '');
  // Plugin skills are invoked plugin-qualified (`plugin:<plugin>:<skill>` -> `<plugin>:<skill>`).
  const selector = scope === 'plugin' && id.startsWith('plugin:') ? id.slice('plugin:'.length) : name;
  const diag = Array.isArray(s.diagnostics) ? s.diagnostics.map((d: any) => (typeof d === 'string' ? d : d?.message || JSON.stringify(d))) : [];
  return {
    id,
    name,
    displayName: String(s.display_name ?? name),
    description: String(s.short_description || s.description || ''),
    activation: String(s.activation ?? 'on'),
    scope,
    path: String(s.path ?? ''),
    selector,
    diagnostics: diag,
  };
}

export async function skillsList(cli: CliInfo, ws?: string): Promise<SkillsSnapshot> {
  const r = await runMuse(cli, ['skills', 'list', '--source', 'all', ...wsArgs(ws), '--json'], { cwd: ws && isDir(ws) ? ws : undefined });
  const j = parseJsonOut<{ skills?: unknown[] }>(r);
  if (!j || !Array.isArray(j.skills)) return { ok: false, skills: [], workspace: ws, error: failText(r) };
  return { ok: true, skills: (await fromContainer(j.skills)).map(toRow), workspace: ws };
}

/**
 * Runs a one-shot command on a folder that lives on this machine (a
 * downloaded skill). Docker runtime: the folder is copied into the
 * container's /tmp first and removed afterwards.
 */
async function onLocalDir(cli: CliInfo, dir: string, task: TempTask, run: (path: string) => Promise<RunResult>): Promise<RunResult> {
  if (cli.source !== 'docker') return run(dir);
  const c = await copyIntoContainer(dir, basename(dir), task);
  if (!c.ok) return { code: null, stdout: '', stderr: '', error: c.error };
  try {
    return await run(c.path);
  } finally {
    await c.cleanup();
  }
}

const SKILL_ID = /^[A-Za-z0-9][A-Za-z0-9_.:@/-]{0,200}$/;

export async function skillSet(cli: CliInfo, id: string, action: SkillAction, scope: string, ws?: string): Promise<OpResult> {
  if (!SKILL_ID.test(id) || !['enable', 'disable', 'user-only'].includes(action)) return fail('Skill không hợp lệ.');
  const scopeArg = scope === 'bundled' ? 'built-in' : scope;
  if (!['user', 'project', 'built-in', 'plugin'].includes(scopeArg)) return fail('Phạm vi không hợp lệ.');
  const r = await runMuse(cli, ['skills', action, id, '--scope', scopeArg, ...wsArgs(ws), '--json'], { cwd: ws && isDir(ws) ? ws : undefined });
  return r.code === 0 ? ok() : fail(failText(r));
}

/** User skills: `muse skills uninstall`. Project skills: the folder goes to the Recycle Bin. */
export async function skillRemove(cli: CliInfo, row: SkillRow, ws?: string): Promise<OpResult> {
  if (row.scope === 'user') {
    if (!SKILL_ID.test(row.id)) return fail('Skill không hợp lệ.');
    let r = await runMuse(cli, ['skills', 'uninstall', row.id, '--json']);
    if (r.code !== 0 && row.name !== row.id && SKILL_ID.test(row.name)) r = await runMuse(cli, ['skills', 'uninstall', row.name, '--json']);
    return r.code === 0 ? ok() : fail(failText(r));
  }
  if (row.scope === 'project') {
    if (!ws) return fail('Chưa chọn dự án.');
    const root = resolve(ws, '.agents', 'skills');
    const dir = resolve(dirname(row.path));
    const rel = relative(root, dir);
    if (!rel || rel.startsWith('..') || isAbsolute(rel) || rel.includes(sep) || !isDir(dir)) return fail('Thư mục skill không nằm trong .agents/skills của dự án.');
    await shell.trashItem(dir);
    return ok(['Đã chuyển thư mục skill vào Thùng rác.']);
  }
  return fail('Skill có sẵn (bundled) hoặc của plugin không gỡ được; hãy tắt nó.');
}

// --- install from GitHub ----------------------------------------------------

interface Staged {
  root: string;
  /** `skill-download` temp task holding the extracted repository. */
  task: TempTask;
  temp: TempFileManager;
  source: string;
  candidates: SkillCandidate[];
  timer: NodeJS.Timeout;
}
const staged = new Map<string, Staged>();

const SEG = /^[A-Za-z0-9_.-]+$/;

interface GitSource {
  owner: string;
  repo: string;
  /** Path segments after /tree/ or /blob/ (ref + path, ambiguous split). */
  rest: string[];
}

export function parseGitHub(input: string): GitSource | null {
  let s = input.trim().replace(/[?#].*$/, '').replace(/\/+$/, '');
  if (!s) return null;
  let m = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.exec(s);
  if (m) return { owner: m[1], repo: m[2].replace(/\.git$/, ''), rest: [] };
  s = s.replace(/^git\+/, '');
  m = /^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)(?:\/(?:tree|blob)\/(.+))?$/i.exec(s);
  if (!m) return null;
  const rest = m[3] ? m[3].split('/').filter(Boolean) : [];
  const repo = m[2].replace(/\.git$/, '');
  if (!SEG.test(m[1]) || !SEG.test(repo) || rest.some((x) => !SEG.test(x) || x === '..' || x === '.')) return null;
  return { owner: m[1], repo, rest };
}

async function download(url: string, file: string): Promise<boolean> {
  const res = await fetch(url, { headers: { 'User-Agent': 'muse-desktop' }, redirect: 'follow', signal: AbortSignal.timeout(180_000) });
  if (!res.ok || !res.body) return false;
  const len = Number(res.headers.get('content-length') || 0);
  if (len > 200 * 1024 * 1024) throw new Error('Repository quá lớn (> 200 MB).');
  let total = 0;
  const limited = Readable.fromWeb(res.body as any).on('data', (c: Buffer) => {
    total += c.length;
    if (total > 200 * 1024 * 1024) limited.destroy(new Error('Repository quá lớn (> 200 MB).'));
  });
  await pipeline(limited, createWriteStream(file));
  return true;
}

function untar(file: string, dest: string): Promise<void> {
  // bsdtar (built into Windows 10+) refuses absolute and `..` member paths by default.
  const tar = process.platform === 'win32' ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
  return new Promise((res, rej) =>
    execFile(tar, ['-xzf', file, '-C', dest], { windowsHide: true, timeout: 180_000 }, (e, _o, se) => (e ? rej(new Error(String(se || e.message))) : res())),
  );
}

function frontmatter(skillMd: string): { name: string; description: string } {
  let text = '';
  try {
    text = readFileSync(skillMd, 'utf8');
  } catch {
    /* unreadable */
  }
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const body = m ? m[1] : '';
  const lines = body.split(/\r?\n/);
  const get = (k: string) => {
    const i = lines.findIndex((l) => l.startsWith(`${k}:`));
    if (i < 0) return '';
    const v = lines[i].slice(k.length + 1).trim();
    // YAML block scalars (`>`, `|`, `>-`…): the value is the indented lines that follow.
    if (/^[>|][+-]?$/.test(v)) {
      const out: string[] = [];
      for (let j = i + 1; j < lines.length && (/^\s+\S/.test(lines[j]) || !lines[j].trim()); j++) out.push(lines[j].trim());
      return out.join(' ').replace(/\s+/g, ' ').trim();
    }
    return v.replace(/^["']|["']$/g, '');
  };
  return { name: get('name'), description: get('description').slice(0, 400) };
}

function findSkills(base: string, root: string, depth = 0, out: SkillCandidate[] = []): SkillCandidate[] {
  if (depth > 6 || out.length > 200) return out;
  if (existsSync(join(base, 'SKILL.md'))) {
    const fm = frontmatter(join(base, 'SKILL.md'));
    out.push({ relPath: relative(root, base).split(sep).join('/'), name: fm.name || basename(base), description: fm.description });
    return out; // a skill folder's own subfolders are its resources
  }
  let entries: string[] = [];
  try {
    entries = readdirSync(base);
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e === 'node_modules' || (e.startsWith('.') && e !== '.agents' && e !== '.claude' && e !== '.muse')) continue;
    const p = join(base, e);
    if (isDir(p)) findSkills(p, root, depth + 1, out);
  }
  return out;
}

function dropStaged(token: string): void {
  const s = staged.get(token);
  if (!s) return;
  clearTimeout(s.timer);
  staged.delete(token);
  s.task.release();
  s.temp.remove(s.task.id);
}

/** A downloaded repository stays staged this long (its temp task lives 5 minutes longer). */
const STAGED_MS = 20 * 60_000;
const SKILL_TASK_TTL_MS = 25 * 60_000;

export async function skillsPreview(input: string, temp: TempFileManager): Promise<SkillPreview> {
  const src = parseGitHub(input);
  if (!src) return { ok: false, candidates: [], error: 'Chỉ hỗ trợ link GitHub: https://github.com/<owner>/<repo>[/tree/<nhánh>/<thư mục>] hoặc <owner>/<repo>.' };
  const task = temp.createTask({ kind: 'skill-download', label: `${src.owner}/${src.repo}` }, SKILL_TASK_TTL_MS);
  const tmp = task.working;
  try {
    const rest = [...src.rest];
    if (rest.length && rest[rest.length - 1] === 'SKILL.md') rest.pop();
    // The ref may itself contain slashes: try the shortest prefix first.
    const tries: Array<{ ref: string; path: string[] }> = rest.length ? rest.map((_, i) => ({ ref: rest.slice(0, i + 1).join('/'), path: rest.slice(i + 1) })).slice(0, 4) : [{ ref: 'HEAD', path: [] }];
    const archive = join(tmp, 'repo.tar.gz');
    let hit: { ref: string; path: string[] } | null = null;
    for (const t of tries) {
      if (await download(`https://codeload.github.com/${src.owner}/${src.repo}/tar.gz/${t.ref}`, archive)) {
        hit = t;
        break;
      }
    }
    if (!hit) throw new Error('Không tải được repository (kiểm tra link, nhánh, hoặc repo có phải public không).');
    const out = join(tmp, 'x');
    mkdirSync(out);
    await untar(archive, out);
    rmSync(archive, { force: true });
    const top = readdirSync(out).filter((e) => isDir(join(out, e)));
    if (top.length !== 1) throw new Error('Gói tải về không đúng định dạng.');
    const root = join(out, top[0]);
    const target = resolve(root, ...hit.path);
    if (relative(root, target).startsWith('..') || !isDir(target)) throw new Error(`Không có thư mục ${hit.path.join('/')} trong repository.`);
    const candidates = findSkills(target, root);
    if (!candidates.length) throw new Error('Không tìm thấy SKILL.md nào trong link này.');
    const token = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    staged.set(token, { root, task, temp, source: `${src.owner}/${src.repo}@${hit.ref}${hit.path.length ? ':' + hit.path.join('/') : ''}`, candidates, timer: setTimeout(() => dropStaged(token), STAGED_MS) });
    return { ok: true, token, source: staged.get(token)!.source, candidates };
  } catch (e) {
    task.release();
    temp.remove(task.id);
    return { ok: false, candidates: [], error: e instanceof Error ? e.message : String(e) };
  }
}

const PROJECT_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,100}$/;

export async function skillsInstall(cli: CliInfo, req: SkillInstallRequest): Promise<OpResult> {
  const s = staged.get(String(req?.token));
  if (!s) return fail('Phiên tải đã hết hạn. Hãy bấm Kiểm tra lại.');
  const picked = s.candidates.filter((c) => req.relPaths.includes(c.relPath));
  if (!picked.length) return fail('Chưa chọn skill nào.');
  if (req.scope === 'project' && (!req.workspace || !isDir(req.workspace))) return fail('Hãy chọn dự án để cài skill vào phạm vi dự án.');
  const details: string[] = [];
  let failed = 0;
  for (const c of picked) {
    const dir = resolve(s.root, ...c.relPath.split('/').filter(Boolean));
    if (relative(s.root, dir).startsWith('..')) continue;
    if (req.scope === 'user') {
      const r = await onLocalDir(cli, dir, s.task, (p) => runMuse(cli, ['skills', 'install', p, '--scope', 'user', ...(req.force ? ['--force'] : []), '--json'], { timeoutMs: 180_000 }));
      if (r.code === 0) details.push(`✓ ${c.name}: đã cài (toàn cục).`);
      else {
        failed++;
        details.push(`✗ ${c.name}: ${failText(r)}`);
      }
      continue;
    }
    const v = await onLocalDir(cli, dir, s.task, (p) => runMuse(cli, ['skills', 'validate', p, '--json']));
    if (v.code !== 0) {
      failed++;
      details.push(`✗ ${c.name}: SKILL.md không hợp lệ: ${failText(v)}`);
      continue;
    }
    const id = PROJECT_ID.test(c.name) ? c.name : basename(dir);
    if (!PROJECT_ID.test(id)) {
      failed++;
      details.push(`✗ ${c.name}: tên skill không dùng được làm tên thư mục.`);
      continue;
    }
    const dest = join(req.workspace!, '.agents', 'skills', id);
    if (existsSync(dest)) {
      if (!req.force) {
        failed++;
        details.push(`✗ ${id}: đã có trong dự án (bật "Ghi đè" để thay).`);
        continue;
      }
      await shell.trashItem(dest);
    }
    mkdirSync(dirname(dest), { recursive: true });
    cpSync(dir, dest, { recursive: true, filter: (p) => basename(p) !== '.git' });
    details.push(`✓ ${id}: đã cài vào ${join('.agents', 'skills', id)} của dự án.`);
  }
  if (!failed) dropStaged(req.token);
  return failed === picked.length ? { ok: false, error: details.join('\n'), details } : { ok: true, details };
}

// ---------------------------------------------------------------------------
// MCP servers
// ---------------------------------------------------------------------------

function repoRoot(ws?: string): string | null {
  if (!ws || !isDir(ws)) return null;
  let d = resolve(ws);
  for (let i = 0; i < 40; i++) {
    if (existsSync(join(d, '.git'))) return d;
    const up = dirname(d);
    if (up === d) return null;
    d = up;
  }
  return null;
}

function servers(doc: Record<string, any> | null): Record<string, any> {
  const m = doc && (doc.mcpServers ?? doc.mcp_servers);
  return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
}

export async function mcpList(ws?: string): Promise<McpSnapshot> {
  // User scope: the CLI's settings.json (inside the container in Docker mode).
  const files = await readCliFilesNow();
  const userFile = files.settingsPath;
  const root = repoRoot(ws);
  const projectFile = root ? join(root, '.mcp.json') : null;
  const entries: McpEntry[] = [];
  for (const [name, config] of Object.entries(servers(files.settings))) entries.push({ name, scope: 'user', config, file: userFile });
  if (projectFile) for (const [name, config] of Object.entries(servers(readJson(projectFile)))) entries.push({ name, scope: 'project', config, file: projectFile });
  return { ok: true, entries, userFile, projectFile };
}

const MCP_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

async function mcpAdd(cli: CliInfo, name: string, json: string, scope: 'user' | 'project', cwd?: string) {
  return runMuse(cli, ['mcp', 'add-json', name, json, scope === 'project' ? '--project' : '--user'], { cwd });
}

export async function mcpSave(cli: CliInfo, req: McpSaveRequest): Promise<OpResult> {
  if (!MCP_NAME.test(req.name)) return fail('Tên server chỉ gồm chữ, số, dấu chấm, gạch dưới, gạch ngang (tối đa 64 ký tự).');
  if (req.oldName && !MCP_NAME.test(req.oldName)) return fail('Tên cũ không hợp lệ.');
  let obj: unknown;
  try {
    obj = JSON.parse(req.json);
  } catch (e) {
    return fail(`JSON không hợp lệ: ${(e as Error).message}`);
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return fail('Cấu hình phải là một object JSON, ví dụ {"type":"stdio","command":"npx","args":[…]}.');
  const scope = req.scope === 'project' ? 'project' : 'user';
  const cwd = scope === 'project' ? repoRoot(req.workspace) : undefined;
  if (scope === 'project' && !cwd) return fail('Dự án hiện tại không phải git repository, nên không có .mcp.json cấp dự án.');
  const json = JSON.stringify(obj);
  const cur = (await mcpList(req.workspace)).entries.filter((e) => e.scope === scope);
  const old = req.oldName ? cur.find((e) => e.name === req.oldName) : cur.find((e) => e.name === req.name);
  if (!req.oldName && old) return fail(`Đã có server tên "${req.name}" trong phạm vi này.`);
  if (old) {
    const rm = await runMuse(cli, ['mcp', 'remove', old.name, scope === 'project' ? '--project' : '--user'], { cwd: cwd || undefined });
    if (rm.code !== 0) return fail(failText(rm));
  }
  const r = await mcpAdd(cli, req.name, json, scope, cwd || undefined);
  if (r.code === 0) return ok();
  // Put the previous entry back so a rejected edit never loses a server.
  if (old) await mcpAdd(cli, old.name, JSON.stringify(old.config), scope, cwd || undefined);
  return fail(failText(r));
}

export async function mcpRemove(cli: CliInfo, name: string, scope: 'user' | 'project', ws?: string): Promise<OpResult> {
  if (!MCP_NAME.test(name)) return fail('Tên không hợp lệ.');
  const cwd = scope === 'project' ? repoRoot(ws) : undefined;
  if (scope === 'project' && !cwd) return fail('Không tìm thấy repository của dự án.');
  const r = await runMuse(cli, ['mcp', 'remove', name, scope === 'project' ? '--project' : '--user'], { cwd: cwd || undefined });
  return r.code === 0 ? ok() : fail(failText(r));
}

export async function mcpToggle(cli: CliInfo, name: string, scope: 'user' | 'project', enabled: boolean, ws?: string): Promise<OpResult> {
  if (!MCP_NAME.test(name)) return fail('Tên không hợp lệ.');
  const list = await mcpList(ws);
  const entry = list.entries.find((e) => e.name === name && e.scope === scope);
  if (!entry) return fail(`Không tìm thấy MCP server "${name}".`);
  const next = { ...entry.config, enabled };
  return mcpSave(cli, { name, oldName: name, scope, json: JSON.stringify(next), workspace: ws });
}

export async function mcpTest(cli: CliInfo, name: string, scope: 'user' | 'project', ws?: string): Promise<OpResult> {
  if (!MCP_NAME.test(name)) return fail('Tên không hợp lệ.');
  const list = await mcpList(ws);
  const entry = list.entries.find((e) => e.name === name && e.scope === scope);
  if (!entry) return fail(`Không tìm thấy MCP server "${name}".`);
  const cfg = entry.config as Record<string, unknown>;
  if (typeof cfg.url === 'string' && cfg.url.trim()) {
    try {
      const res = await fetch(cfg.url, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
      return ok([`HTTP ${res.status} từ ${cfg.url}`]);
    } catch (e) {
      return fail(`Không kết nối được ${cfg.url}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const cwd = scope === 'project' ? repoRoot(ws) : undefined;
  const r = await runMuse(cli, ['mcp', 'get', name], { cwd: cwd || undefined, timeoutMs: 15_000 });
  if (r.code === 0) return ok([`Muse CLI nhận diện MCP "${name}" (${String(cfg.command || 'stdio')}).`]);
  const l = await runMuse(cli, ['mcp', 'list', '--json'], { cwd: cwd || undefined, timeoutMs: 15_000 });
  if (l.code === 0) return ok([`Đã kiểm tra cấu hình "${name}" qua Muse CLI.`]);
  return fail(failText(r));
}

export async function mcpLogin(cli: CliInfo, name: string, ws?: string): Promise<OpResult> {
  if (!MCP_NAME.test(name)) return fail('Tên không hợp lệ.');
  const cwd = repoRoot(ws) || (ws && isDir(ws) ? ws : undefined);
  const r = await runMuse(cli, ['mcp', 'login', name], { cwd, timeoutMs: 120_000 });
  return r.code === 0 ? ok([`Đã chạy muse mcp login ${name}.`]) : fail(failText(r));
}

// ---------------------------------------------------------------------------
// Plugins and hooks
// ---------------------------------------------------------------------------

export async function pluginsList(cli: CliInfo): Promise<PluginsSnapshot> {
  const [a, b, c] = await Promise.all([
    runMuse(cli, ['plugins', 'list', '--json']),
    runMuse(cli, ['plugins', 'list', '--available', '--json']),
    runMuse(cli, ['plugins', 'marketplace', 'list', '--json']),
  ]);
  const ja = parseJsonOut<{ plugins?: any[] }>(a);
  const jb = parseJsonOut<{ plugins?: any[]; available?: any[] }>(b);
  const jc = parseJsonOut<{ marketplaces?: any[] }>(c);
  if (!ja) return { ok: false, plugins: [], available: [], marketplaces: [], error: failText(a) };
  return { ok: true, plugins: ja.plugins || [], available: jb?.available || jb?.plugins || [], marketplaces: jc?.marketplaces || [] };
}

const PLUGIN_ID = /^[A-Za-z0-9][A-Za-z0-9_.:@/-]{0,200}$/;
const MARKET_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

function validSource(s: string): boolean {
  if (/^https:\/\/[^\s"'<>]+$/i.test(s)) return true;
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(s)) return true;
  return isAbsolute(s) && !/["%<>|]/.test(s);
}

export async function pluginOp(cli: CliInfo, op: PluginOp): Promise<OpResult> {
  let args: string[];
  switch (op.op) {
    case 'install': {
      const t = String(op.target || '').trim();
      if (!(PLUGIN_ID.test(t) || (isAbsolute(t) && isDir(t)))) return fail('Nhập <plugin>@<marketplace> hoặc đường dẫn thư mục plugin.');
      args = ['plugins', 'install', t, '--json'];
      break;
    }
    case 'enable':
    case 'disable':
    case 'remove':
    case 'update':
      if (!PLUGIN_ID.test(op.id)) return fail('Plugin không hợp lệ.');
      args = ['plugins', op.op, op.id, '--json'];
      break;
    case 'marketplaceAdd':
      if (!MARKET_NAME.test(op.name)) return fail('Tên marketplace chỉ gồm chữ, số, dấu chấm, gạch dưới, gạch ngang.');
      if (!validSource(op.source.trim())) return fail('Nguồn phải là https URL, <owner>/<repo>, hoặc đường dẫn tuyệt đối.');
      args = ['plugins', 'marketplace', 'add', op.name, op.source.trim(), '--json'];
      break;
    case 'marketplaceUpdate':
    case 'marketplaceRemove':
      if (!MARKET_NAME.test(op.name)) return fail('Tên marketplace không hợp lệ.');
      args = ['plugins', 'marketplace', op.op === 'marketplaceUpdate' ? 'update' : 'remove', op.name, '--json'];
      break;
    default:
      return fail('Thao tác không hợp lệ.');
  }
  const r = await runMuse(cli, args, { timeoutMs: 300_000 });
  if (r.code !== 0) return fail(failText(r));
  if (op.op === 'install' && op.autoEnable === false) {
    const parsed = parseJsonOut<{ id?: string; plugin?: { id?: string } }>(r);
    const installedId = parsed?.id || parsed?.plugin?.id || op.target.trim().split('@')[0];
    if (installedId && PLUGIN_ID.test(installedId)) {
      const dis = await runMuse(cli, ['plugins', 'disable', installedId, '--json'], { timeoutMs: 60_000 });
      if (dis.code !== 0) {
        return ok([`Đã cài ${installedId} nhưng chưa tự tắt được: ${failText(dis)}`]);
      }
      return ok([`Đã cài ${installedId} ở trạng thái tắt (chưa tự bật).`]);
    }
  }
  return ok();
}

export async function hooksList(ws?: string): Promise<HooksSnapshot> {
  const files = await readCliFilesNow();
  const projectFile = ws && isDir(ws) ? join(resolve(ws), '.muse', 'hooks.json') : null;
  const projectDoc = projectFile ? readJson(projectFile) : null;
  const projectHooks = projectDoc ? (projectDoc.hooks ?? projectDoc) : null;
  return {
    user: (files.settings as Record<string, unknown> | null)?.hooks ?? null,
    userFile: files.settingsPath,
    project: projectHooks,
    projectFile,
  };
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  renameSync(tmp, filePath);
}

async function mutateHooksFile(
  req: HookRecipeOpRequest,
  transform: (currentHooks: unknown) => Record<string, unknown>,
  label: string,
): Promise<OpResult> {
  const scope = req.scope === 'project' ? 'project' : 'user';
  if (scope === 'project') {
    if (!req.workspace || !isDir(req.workspace)) {
      return fail('Chưa chọn thư mục dự án hợp lệ.');
    }
    const file = join(resolve(req.workspace), '.muse', 'hooks.json');
    const curDoc = readJson(file) ?? {};
    const nextHooks = transform(curDoc.hooks ?? curDoc);
    const nextDoc = 'hooks' in curDoc || Object.keys(curDoc).length === 0 ? { ...curDoc, hooks: nextHooks } : nextHooks;
    writeJsonAtomic(file, nextDoc);
    return ok([`${label} tại ${file}`]);
  }
  const files = await readCliFilesNow();
  const file = files.settingsPath;
  const curDoc = readJson(file) ?? {};
  const nextHooks = transform(curDoc.hooks);
  writeJsonAtomic(file, { ...curDoc, hooks: nextHooks });
  return ok([`${label} tại ${file}`]);
}

export async function hookInstall(req: HookRecipeOpRequest): Promise<OpResult> {
  const recipe = HOOK_RECIPES.find((r) => r.id === req.recipeId);
  if (!recipe) return fail('Không tìm thấy hook recipe.');
  return mutateHooksFile(req, (cur) => mergeHookRecipe(cur, recipe, req.enabled !== false), `Đã cài hook "${recipe.name}"`);
}

export async function hookToggle(req: HookRecipeOpRequest): Promise<OpResult> {
  return mutateHooksFile(
    req,
    (cur) => toggleHookRecipe(cur, req.recipeId, req.enabled !== false),
    req.enabled !== false ? `Đã bật hook ${req.recipeId}` : `Đã tắt hook ${req.recipeId}`,
  );
}

export async function hookRemove(req: HookRecipeOpRequest): Promise<OpResult> {
  return mutateHooksFile(req, (cur) => removeHookRecipe(cur, req.recipeId), `Đã gỡ hook ${req.recipeId}`);
}
