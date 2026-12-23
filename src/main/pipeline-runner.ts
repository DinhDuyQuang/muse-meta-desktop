import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import {
  canTransition,
  summarizePipelineResult,
  type PipelineJob,
  type PipelineStartRequest,
  type PipelineStatus,
} from '../shared/pipeline';
import { redact } from '../shared/redact';
import type { RemoteManager } from './remote-manager';

export interface PipelineRunnerOptions {
  dataDir: string;
  cliCommand?: () => Promise<string>;
  remote?: RemoteManager;
  /** Test override: spawn a custom command instead of `muse exec --json`. */
  execOverride?: (job: PipelineJob) => { command: string; args: string[] };
}

export class PipelineRunner extends EventEmitter {
  private jobs = new Map<string, PipelineJob>();
  private procs = new Map<string, ChildProcess>();
  private canceledIds = new Set<string>();

  constructor(private readonly opts: PipelineRunnerOptions) {
    super();
    this.loadPersisted();
    this.cleanupExpired();
  }

  private rootDir(): string {
    return join(this.opts.dataDir, 'pipelines');
  }

  private jobDir(id: string): string {
    return join(this.rootDir(), id);
  }

  private loadPersisted(): void {
    const root = this.rootDir();
    if (!existsSync(root)) return;
    try {
      for (const entry of readdirSync(root)) {
        const metaFile = join(root, entry, 'job.json');
        if (!existsSync(metaFile)) continue;
        try {
          const job = JSON.parse(readFileSync(metaFile, 'utf8')) as PipelineJob;
          if (job?.spec?.id) {
            if (job.status === 'running' || job.status === 'gating' || job.status === 'queued') {
              job.status = 'failed';
              job.error = job.error || 'Tiến trình bị gián đoạn khi khởi động lại.';
            }
            this.jobs.set(job.spec.id, job);
          }
        } catch {
          /* ignore corrupt job */
        }
      }
    } catch {
      /* ignore */
    }
  }

  cleanupExpired(nowMs = Date.now()): void {
    for (const [id, job] of this.jobs) {
      if (job.status === 'running' || job.status === 'gating' || job.status === 'queued') continue;
      const days = Math.max(1, job.spec.retentionDays || 7);
      const created = Date.parse(job.createdAt) || nowMs;
      if (nowMs - created > days * 86_400_000) {
        this.jobs.delete(id);
        try {
          rmSync(this.jobDir(id), { recursive: true, force: true });
        } catch {
          /* ignore */
        }
      }
    }
  }

  private persist(job: PipelineJob): void {
    try {
      const dir = this.jobDir(job.spec.id);
      mkdirSync(dir, { recursive: true });
      const file = join(dir, 'job.json');
      const tmp = `${file}.tmp-${process.pid}`;
      writeFileSync(tmp, JSON.stringify(job, null, 2), 'utf8');
      renameSync(tmp, file);
    } catch {
      /* ignore */
    }
  }

  private setStatus(job: PipelineJob, next: PipelineStatus): void {
    if (!canTransition(job.status, next)) return;
    job.status = next;
    this.persist(job);
    this.emit('update', this.snapshot(job));
  }

  private appendLog(job: PipelineJob, line: string): void {
    const clean = redact(line);
    job.logs.push(clean);
    if (job.logs.length > 2000) job.logs.shift();
    this.emit('update', this.snapshot(job));
  }

  private snapshot(job: PipelineJob): PipelineJob {
    return { ...job, spec: { ...job.spec }, logs: [...job.logs] };
  }

  list(): PipelineJob[] {
    return [...this.jobs.values()]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((j) => this.snapshot(j));
  }

  get(id: string): PipelineJob | undefined {
    const j = this.jobs.get(id);
    return j ? this.snapshot(j) : undefined;
  }

  async start(req: PipelineStartRequest): Promise<{ ok: boolean; job?: PipelineJob; error?: string }> {
    const prompt = String(req.prompt || '').trim();
    const workspace = String(req.workspace || '').trim();
    if (!prompt || !workspace) {
      return { ok: false, error: 'Thiếu prompt hoặc thư mục dự án.' };
    }
    if (req.target && req.target !== 'local' && this.opts.remote) {
      const res = await this.opts.remote.authedJson(req.target.hostId, 'POST', '/api/pipeline/start', req);
      return res.json;
    }

    const id = `pl-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
    const job: PipelineJob = {
      spec: {
        id,
        name: (req.name || prompt.slice(0, 48)).trim(),
        prompt,
        workspace,
        branch: req.branch?.trim() || undefined,
        timeoutSec: Math.max(10, Math.min(3600, Number(req.timeoutSec) || 600)),
        maxModelSteps: Math.max(1, Math.min(200, Number(req.maxModelSteps) || 30)),
        permissionProfile: req.permissionProfile === 'read-only' ? 'read-only' : 'default',
        gateCommand: req.gateCommand?.trim() || undefined,
        retentionDays: Math.max(1, Math.min(90, Number(req.retentionDays) || 7)),
        target: req.target ?? 'local',
      },
      status: 'queued',
      createdAt: new Date().toISOString(),
      logs: [],
    };
    this.jobs.set(id, job);
    this.persist(job);
    void this.runLocal(job);
    return { ok: true, job: this.snapshot(job) };
  }

  private async runLocal(job: PipelineJob): Promise<void> {
    job.startedAt = new Date().toISOString();
    this.setStatus(job, 'running');

    let cmd = 'muse';
    let args: string[] = [];
    if (this.opts.execOverride) {
      const ov = this.opts.execOverride(job);
      cmd = ov.command;
      args = ov.args;
    } else {
      cmd = (await this.opts.cliCommand?.()) || 'muse';
      args = ['exec', '--json', '--max-model-steps', String(job.spec.maxModelSteps)];
      if (process.env.MUSE_DESKTOP_TEST_ECHO === '1') args.push('--provider', 'echo');
      args.push(job.spec.prompt);
    }

    const execCode = await this.spawnLogged(job, cmd, args, job.spec.workspace, job.spec.timeoutSec * 1000);
    job.exitCode = execCode;

    if (this.canceledIds.has(job.spec.id)) {
      job.finishedAt = new Date().toISOString();
      this.setStatus(job, 'canceled');
      return;
    }

    if (execCode === 0 && job.spec.gateCommand) {
      this.setStatus(job, 'gating');
      this.appendLog(job, `[gate] Running: ${job.spec.gateCommand}`);
      const gateCode = await this.spawnLogged(job, job.spec.gateCommand, [], job.spec.workspace, job.spec.timeoutSec * 1000, true);
      job.gateExitCode = gateCode;
    }

    if (this.canceledIds.has(job.spec.id)) {
      job.finishedAt = new Date().toISOString();
      this.setStatus(job, 'canceled');
      return;
    }

    const finalStatus = summarizePipelineResult(job.exitCode, job.gateExitCode, !!job.spec.gateCommand);
    job.finishedAt = new Date().toISOString();
    this.setStatus(job, finalStatus);
  }

  private spawnLogged(job: PipelineJob, command: string, args: string[], cwd: string, timeoutMs: number, shell = false): Promise<number | null> {
    return new Promise((resolve) => {
      const child = spawn(command, args, {
        cwd,
        shell,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
      this.procs.set(job.spec.id, child);
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          this.appendLog(job, `[timeout] Exceeded ${timeoutMs} ms`);
          this.killProc(child);
        }
      }, timeoutMs);

      const handleChunk = (chunk: Buffer) => {
        for (const line of chunk.toString('utf8').split(/\r?\n/)) {
          if (line.trim()) this.appendLog(job, line);
        }
      };
      child.stdout?.on('data', handleChunk);
      child.stderr?.on('data', handleChunk);
      child.on('error', (err) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.procs.delete(job.spec.id);
        this.appendLog(job, `[error] ${err.message}`);
        resolve(1);
      });
      child.on('exit', (code) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.procs.delete(job.spec.id);
        resolve(code);
      });
    });
  }

  private killProc(child: ChildProcess): void {
    if (process.platform === 'win32' && child.pid) {
      execFile('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => undefined);
    } else {
      child.kill('SIGKILL');
    }
  }

  async cancel(id: string): Promise<{ ok: boolean; job?: PipelineJob; error?: string }> {
    const job = this.jobs.get(id);
    if (!job) return { ok: false, error: 'Không tìm thấy job.' };
    if (job.status === 'passed' || job.status === 'failed' || job.status === 'canceled') {
      return { ok: true, job: this.snapshot(job) };
    }
    this.canceledIds.add(id);
    const proc = this.procs.get(id);
    if (proc) this.killProc(proc);
    job.finishedAt = new Date().toISOString();
    this.setStatus(job, 'canceled');
    return { ok: true, job: this.snapshot(job) };
  }
}
