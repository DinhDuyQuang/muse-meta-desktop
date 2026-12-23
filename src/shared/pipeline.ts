/**
 * Pure types and state-machine helpers for Pipeline Runner (REMOTE-02).
 * No Node built-ins (imported by renderer, main, and tests).
 */

export type PipelineStatus = 'queued' | 'running' | 'gating' | 'passed' | 'failed' | 'canceled';

export type PipelineTarget = 'local' | { hostId: string };

export interface PipelineJobSpec {
  id: string;
  name: string;
  prompt: string;
  workspace: string;
  branch?: string;
  timeoutSec: number;
  maxModelSteps: number;
  permissionProfile: 'default' | 'read-only';
  gateCommand?: string;
  retentionDays: number;
  target: PipelineTarget;
}

export interface PipelineStartRequest {
  name?: string;
  prompt: string;
  workspace: string;
  branch?: string;
  timeoutSec?: number;
  maxModelSteps?: number;
  permissionProfile?: 'default' | 'read-only';
  gateCommand?: string;
  retentionDays?: number;
  target?: PipelineTarget;
}

export interface PipelineJob {
  spec: PipelineJobSpec;
  status: PipelineStatus;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  exitCode?: number | null;
  gateExitCode?: number | null;
  logs: string[];
  error?: string;
}

const VALID_TRANSITIONS: Record<PipelineStatus, ReadonlySet<PipelineStatus>> = {
  queued: new Set(['running', 'canceled', 'failed']),
  running: new Set(['gating', 'passed', 'failed', 'canceled']),
  gating: new Set(['passed', 'failed', 'canceled']),
  passed: new Set(),
  failed: new Set(),
  canceled: new Set(),
};

export function canTransition(from: PipelineStatus, to: PipelineStatus): boolean {
  return VALID_TRANSITIONS[from]?.has(to) ?? false;
}

export function summarizePipelineResult(
  execCode: number | null,
  gateCode: number | null | undefined,
  hasGate: boolean,
): 'passed' | 'failed' {
  if (execCode !== 0) return 'failed';
  if (hasGate && gateCode !== 0) return 'failed';
  return 'passed';
}
