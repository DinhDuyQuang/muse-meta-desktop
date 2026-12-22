import { useMemo, useState } from 'react';
import { useCapability } from '../capabilities';
import { baseName, duration } from '../format';
import { openSession, useStore } from '../store';
import { cancelWorkflow, childControl, NOT_CONTROLLABLE, pauseWorkflow, resumeWorkflow } from '../workflow-actions';
import { collectWorkflows, currentAttempts, filterRuns, standaloneSubagents, type RunFilter, type WorkflowRun, type WorkflowStep } from '../workflows';
import { IconAlert, IconArrowRight, IconCheckCircle, IconCircle, IconPause, IconPlay, IconRetry, IconSkip, IconStop, IconUser, IconWorkflow } from './Icons';
import { Segmented, StatusChip, type Tone } from './ui';
import { WorkflowEngineNotice } from './WorkflowStatus';

/** Title text of a control whose `workflow/*` method the connected CLI does not serve. */
function useOff(method: string): string | undefined {
  const s = useCapability(method);
  return s.available ? undefined : s.reason;
}

const STATUS: Record<string, [Tone, string]> = {
  inProgress: ['accent', 'Đang chạy'],
  running: ['accent', 'Đang chạy'],
  completed: ['ok', 'Xong'],
  succeeded: ['ok', 'Xong'],
  failed: ['error', 'Lỗi'],
  cancelled: ['neutral', 'Đã huỷ'],
  interrupted: ['neutral', 'Đã dừng'],
  timedOut: ['error', 'Hết giờ'],
  skipped: ['neutral', 'Bỏ qua'],
  pending: ['neutral', 'Chờ'],
};

function statusChip(status: string) {
  const [tone, label] = STATUS[status] || (['neutral', status] as [Tone, string]);
  return <StatusChip tone={tone}>{label}</StatusChip>;
}

const STEP_TEXT: Record<WorkflowStep['state'], string> = { done: 'xong', failed: 'lỗi', running: 'đang chạy', todo: 'chờ' };

function StepMark({ state }: { state: WorkflowStep['state'] }) {
  if (state === 'done') return <IconCheckCircle size={16} />;
  if (state === 'failed') return <IconAlert size={16} />;
  if (state === 'running') return <span className="pill-spin" aria-hidden="true" />;
  return <IconCircle size={16} />;
}

function StepRow({ run, step, current }: { run: WorkflowRun; step: WorkflowStep; current: boolean }) {
  const off = useOff('workflow/childControl');
  const controls = run.active && run.controllable && current;
  const canSkip = controls && step.state !== 'done';
  const canRetry = controls && step.state === 'failed';
  return (
    <li className={`wf-step ${step.state}`}>
      <span className="wf-step-mark" aria-label={STEP_TEXT[step.state]} role="img">
        <StepMark state={step.state} />
      </span>
      <div className="wf-step-main">
        <div className="wf-step-title">
          {step.label}
          {step.attempt > 1 && <span className="pill">lần {step.attempt}</span>}
        </div>
        <div className="small muted">
          {[step.status, step.modelId, step.durationMs ? duration(step.durationMs) : ''].filter(Boolean).join(' · ')}
        </div>
        {step.failureReason && <div className="error-text small clamp2" title={step.failureReason}>{step.failureReason}</div>}
      </div>
      {(canSkip || canRetry) && (
        <div className="wf-step-actions">
          {canSkip && (
            <button className="btn tiny ghost" aria-label={`Bỏ qua bước ${step.label}`} disabled={!!off} title={off} onClick={() => childControl(run, step, 'skip')}>
              <IconSkip size={13} /> Bỏ qua
            </button>
          )}
          {canRetry && (
            <button className="btn tiny ghost" aria-label={`Chạy lại bước ${step.label}`} disabled={!!off} title={off} onClick={() => childControl(run, step, 'retry')}>
              <IconRetry size={13} /> Chạy lại
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function RunCard({ run }: { run: WorkflowRun }) {
  const [busy, setBusy] = useState(false);
  const pauseOff = useOff('workflow/pause');
  const resumeOff = useOff('workflow/resume');
  const cancelOff = useOff('workflow/cancel');
  const latest = useMemo(() => currentAttempts(run.children), [run.children]);
  const pct = run.total ? Math.round((run.done / run.total) * 100) : 0;
  return (
    <section className={`ui-card wf-run ${run.active ? 'active' : ''}`} aria-label={`Workflow ${run.entryId || run.scriptId || run.workflowRunId}`}>
      <header className="wf-run-head">
        <span className="wf-run-icon" aria-hidden="true">
          <IconWorkflow size={18} />
        </span>
        <div className="wf-run-text">
          <div className="wf-run-title">
            <strong>{run.entryId || run.scriptId || 'workflow'}</strong>
            {statusChip(run.status)}
            {run.paused && (
              <StatusChip tone="warn" icon={<IconPause size={13} />}>
                Tạm dừng
              </StatusChip>
            )}
            {run.unloaded && (
              <StatusChip tone="neutral" title="Session này chưa được nạp trên Muse CLI nào, nên không có gì đang chạy workflow.">
                Chưa nạp
              </StatusChip>
            )}
          </div>
          <div className="small muted ellipsis">
            {run.sessionTitle}
            {run.workspace ? ` · ${baseName(run.workspace)}` : ''} · <code title={run.workflowRunId}>{run.workflowRunId.slice(0, 8)}</code>
          </div>
        </div>
      </header>

      <div className="wf-progress">
        <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`Tiến độ ${run.done}/${run.total} bước`}>
          <span style={{ width: `${pct}%` }} />
        </div>
        <span className="small muted">
          {run.total ? `${run.done}/${run.total} bước` : 'Chưa có bước nào'}
          {run.failed ? ` · ${run.failed} lỗi` : ''}
        </span>
      </div>

      {run.steps.length > 0 && (
        <ol className="wf-steps">
          {run.steps.map((s) => (
            <StepRow key={`${s.childId}-${s.attempt}`} run={run} step={s} current={latest.get(s.childId) === s.attempt} />
          ))}
        </ol>
      )}

      {run.subagents.length > 0 && (
        <div className="wf-subs">
          <div className="label">Subagent của workflow</div>
          {run.subagents.map((a) => (
            <div key={a.itemId} className="wf-sub">
              <IconUser size={14} />
              <span className="ellipsis">
                <strong>{a.role || 'subagent'}</strong>
                {a.objective ? ` · ${a.objective}` : ''}
              </span>
              {statusChip(a.status)}
            </div>
          ))}
        </div>
      )}

      {run.unloaded && (
        <p className="small muted wf-run-note">
          Trạng thái là lần ghi cuối của session (ví dụ trước khi Muse CLI dừng hoặc khởi động lại), không phải trạng thái trực tiếp. Mở session để xem, hoặc Tạm dừng/Huỷ:
          Desktop nạp session mà không để CLI tự chạy tiếp lượt bị gián đoạn.
        </p>
      )}
      {run.active && !run.controllable && <p className="small muted wf-run-note">{NOT_CONTROLLABLE}</p>}

      <footer className="wf-run-actions">
        {run.controllable && run.stopAvailable && !run.paused && (
          <button
            className="btn small"
            disabled={busy || !!pauseOff}
            title={pauseOff}
            onClick={async () => {
              setBusy(true);
              try {
                await pauseWorkflow(run);
              } finally {
                setBusy(false);
              }
            }}
          >
            <IconPause size={14} /> Tạm dừng
          </button>
        )}
        {run.controllable && run.paused && (
          <button className="btn small primary" disabled={!!resumeOff} onClick={() => resumeWorkflow(run)} title={resumeOff || 'Dùng model'}>
            <IconPlay size={14} /> Tiếp tục
          </button>
        )}
        {run.controllable && run.stopAvailable && (
          <button className="btn small danger" disabled={!!cancelOff} title={cancelOff} onClick={() => cancelWorkflow(run)}>
            <IconStop size={14} /> Huỷ
          </button>
        )}
        <div className="grow" />
        <button className="link-btn" onClick={() => void openSession(run.sessionId)}>
          Mở session <IconArrowRight size={13} />
        </button>
      </footer>
    </section>
  );
}

const EMPTY: Record<RunFilter, string> = {
  running: 'Không có workflow nào đang chạy.',
  paused: 'Không có workflow nào đang tạm dừng.',
  done: 'Chưa có workflow nào đã xong.',
  all: 'Chưa có workflow nào trong các session đang mở.',
};

export function WorkflowsScreen() {
  const views = useStore((s) => s.views);
  const sessions = useStore((s) => s.sessions);
  const [filter, setFilter] = useState<RunFilter>('all');
  const runs = useMemo(() => [...collectWorkflows(views, sessions)].sort((a, b) => Number(b.active) - Number(a.active)), [views, sessions]);
  const subs = useMemo(() => standaloneSubagents(views, sessions), [views, sessions]);
  const shown = filterRuns(runs, filter);
  const count = (f: RunFilter) => filterRuns(runs, f).length;

  return (
    <div className="screen workflows">
      <div className="screen-inner narrow">
        <div className="screen-head">
          <span className="screen-icon" aria-hidden="true">
            <IconWorkflow size={20} />
          </span>
          <h1>Workflows</h1>
          <div className="grow" />
          <Segmented<RunFilter>
            label="Lọc workflow"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'running', label: `Đang chạy ${count('running')}` },
              { value: 'paused', label: `Tạm dừng ${count('paused')}` },
              { value: 'done', label: `Đã xong ${count('done')}` },
              { value: 'all', label: `Tất cả ${runs.length}` },
            ]}
          />
        </div>
        <p className="small muted screen-note">Chỉ hiện workflow của các session đang mở trên Desktop. Tạm dừng và Huỷ không dùng model; Tiếp tục, Bỏ qua và Chạy lại bước có thể dùng model.</p>
        <WorkflowEngineNotice />

        {shown.length === 0 ? (
          <div className="ui-card empty-state">
            <span className="placeholder-icon" aria-hidden="true">
              <IconWorkflow size={28} />
            </span>
            <h2>{EMPTY[filter]}</h2>
            <p className="muted">Workflow xuất hiện ở đây khi Muse chạy một workflow trong session (ví dụ một yêu cầu nhiều bước). Mở session bằng sidebar để theo dõi.</p>
          </div>
        ) : (
          <div className="wf-list">
            {shown.map((r) => (
              <RunCard key={r.key} run={r} />
            ))}
          </div>
        )}

        {subs.length > 0 && (
          <section className="ui-card wf-standalone">
            <header className="ui-card-head">
              <h3>Subagent riêng lẻ</h3>
              <span className="muted small">{subs.length}</span>
            </header>
            {subs.map((a) => (
              <button key={a.key} className="list-row" onClick={() => void openSession(a.sessionId)} title="Mở session của subagent này">
                <IconUser size={15} />
                <div className="list-main">
                  <div className="list-title">
                    <strong>{a.role || 'subagent'}</strong>
                    {a.objective ? ` · ${a.objective}` : ''}
                  </div>
                  <div className="list-sub">
                    {a.sessionTitle}
                    {a.durationMs ? ` · ${duration(a.durationMs)}` : ''}
                  </div>
                </div>
                {statusChip(a.status)}
              </button>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
