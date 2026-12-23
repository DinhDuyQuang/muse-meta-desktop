import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PipelineRunner } from '../../src/main/pipeline-runner';
import { canTransition, summarizePipelineResult } from '../../src/shared/pipeline';

describe('PipelineRunner (REMOTE-02)', () => {
  let dir = '';

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'muse-pl-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 50 });
  });

  it('validates state machine transitions and gate summarization', () => {
    expect(canTransition('queued', 'running')).toBe(true);
    expect(canTransition('running', 'gating')).toBe(true);
    expect(canTransition('gating', 'passed')).toBe(true);
    expect(canTransition('passed', 'running')).toBe(false);
    expect(summarizePipelineResult(0, 0, true)).toBe('passed');
    expect(summarizePipelineResult(0, 1, true)).toBe('failed');
    expect(summarizePipelineResult(1, 0, true)).toBe('failed');
  });

  it('streams logs, passes gate, fails on failing gate, and cancels mid-run', async () => {
    const runnerPass = new PipelineRunner({
      dataDir: dir,
      execOverride: () => ({ command: process.execPath, args: ['-e', 'console.log("exec ok")'] }),
    });
    const res1 = await runnerPass.start({
      prompt: 'fix bug',
      workspace: dir,
      gateCommand: `"${process.execPath}" -e "console.log('gate ok')"`,
    });
    expect(res1.ok).toBe(true);
    for (let i = 0; i < 40; i++) {
      const cur = runnerPass.get(res1.job!.spec.id)!;
      if (cur.status === 'passed' || cur.status === 'failed') break;
      await new Promise((r) => setTimeout(r, 50));
    }
    const j1 = runnerPass.get(res1.job!.spec.id)!;
    expect(j1.status).toBe('passed');
    expect(j1.logs.some((l) => l.includes('exec ok'))).toBe(true);
    expect(j1.logs.some((l) => l.includes('gate ok'))).toBe(true);

    // Failing gate
    const res2 = await runnerPass.start({
      prompt: 'fail gate',
      workspace: dir,
      gateCommand: `"${process.execPath}" -e "process.exit(1)"`,
    });
    for (let i = 0; i < 40; i++) {
      const cur = runnerPass.get(res2.job!.spec.id)!;
      if (cur.status === 'passed' || cur.status === 'failed') break;
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(runnerPass.get(res2.job!.spec.id)!.status).toBe('failed');

    // Cancel mid-run
    const runnerSlow = new PipelineRunner({
      dataDir: dir,
      execOverride: () => ({ command: process.execPath, args: ['-e', 'setTimeout(() => {}, 10000)'] }),
    });
    const res3 = await runnerSlow.start({ prompt: 'slow', workspace: dir });
    await new Promise((r) => setTimeout(r, 100));
    const canceled = await runnerSlow.cancel(res3.job!.spec.id);
    expect(canceled.job!.status).toBe('canceled');
    await new Promise((r) => setTimeout(r, 150));
  });
});
