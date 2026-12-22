import { useEffect, useMemo, useState } from 'react';
import { SOURCE_LABEL } from '../../shared/capabilities';
import { read } from '../api';
import { errorText, setState, useStore } from '../store';
import { workflowAvailability, type WorkflowAvailability, type WorkflowEngineState } from '../workflows';
import { IconAlert, IconRefresh, IconWorkflow } from './Icons';
import { Field, StatusChip, type Tone } from './ui';

const TONE: Record<WorkflowEngineState, Tone> = { available: 'ok', explicit: 'ok', partial: 'warn', off: 'warn', unavailable: 'error', unknown: 'neutral' };

/**
 * Workflow engine availability (FLOW-01): the capability registry plus
 * `run.workflow_trigger_mode` read with `settings/read` (read-only, no model).
 * Re-read when the host becomes ready again or on `reload()`.
 */
export function useWorkflowAvailability(): WorkflowAvailability & { reload: () => void; loading: boolean } {
  const hostReady = useStore((s) => s.host.status === 'ready');
  const caps = useStore((s) => s.caps);
  const [mode, setMode] = useState<{ value: string | null | undefined; error?: string }>({ value: undefined });
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!hostReady) return;
    let live = true;
    setLoading(true);
    void read<{ values?: Record<string, unknown> }>('settings/read', {}).then((r) => {
      if (!live) return;
      setLoading(false);
      if (!r.ok) setMode({ value: null, error: errorText(r.error) });
      else {
        const v = r.result.values?.['run.workflow_trigger_mode'];
        setMode({ value: typeof v === 'string' ? v : undefined });
      }
    });
    return () => {
      live = false;
    };
  }, [hostReady, tick]);
  const a = useMemo(() => workflowAvailability({ hostReady, caps, triggerMode: mode.value, readError: mode.error }), [hostReady, caps, mode]);
  return { ...a, loading, reload: () => setTick((t) => t + 1) };
}

const openCliSettings = () => setState({ modal: { kind: 'settings', tab: 'cli' } });

/** Settings ▸ Chẩn đoán ▸ Workflows. */
export function WorkflowDiagnostics() {
  const a = useWorkflowAvailability();
  return (
    <section className="wf-diag" aria-label="Chẩn đoán Workflows">
      <div className="row between">
        <h3 className="settings-sub">Workflows</h3>
        <button className="btn tiny ghost" onClick={a.reload} disabled={a.loading} aria-label="Đọc lại trạng thái workflow">
          <IconRefresh size={13} /> Làm mới
        </button>
      </div>
      <div className="settings-group">
        <Field label="Trạng thái">
          <div className="compat">
            <span data-testid="workflow-engine-state" data-state={a.state}>
              <StatusChip tone={TONE[a.state]}>{a.label}</StatusChip>
            </span>
            <span className="small" role="status">
              {a.reason}
            </span>
          </div>
        </Field>
        <Field label="Kích hoạt (run.workflow_trigger_mode)">
          <div className="row gap-sm wrap">
            <code className="small">{a.loading ? '…' : (a.mode ?? '—')}</code>
            <button className="link-btn small" onClick={openCliSettings}>
              Đổi trong Cấu hình Muse CLI
            </button>
          </div>
        </Field>
        <Field label="Tín hiệu từ Muse CLI">
          <span className="small muted">
            Muse CLI không công bố capability hay cờ rollout riêng cho workflow trong lúc bắt tay. Desktop dựa vào cài đặt trên và việc CLI có nhận các phương thức
            workflow không (từ chối kèm tên gate). Desktop không tự tạo workflow; workflow chỉ xuất hiện khi Muse chạy nó trong một session.
          </span>
        </Field>
      </div>
      <div className="activity">
        <table className="table" aria-label="Phương thức workflow">
          <thead>
            <tr>
              <th>Phương thức</th>
              <th>Trạng thái</th>
              <th>Lý do</th>
            </tr>
          </thead>
          <tbody>
            {a.methods.map((m) => (
              <tr key={m.method} data-method={m.method}>
                <td>
                  <code>{m.method}</code>
                </td>
                <td className="small">{m.off ? SOURCE_LABEL[m.off.source] : 'Khả dụng'}</td>
                <td className="small">{m.off ? m.off.reason : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Workflows screen: why no workflow can run or be controlled, when that is the case. */
export function WorkflowEngineNotice() {
  const a = useWorkflowAvailability();
  if (a.state !== 'off' && a.state !== 'unavailable' && a.state !== 'partial') return null;
  return (
    <div className={`wf-notice ${a.state}`} role="status" data-state={a.state}>
      <span className="wf-notice-icon" aria-hidden="true">
        {a.state === 'partial' ? <IconWorkflow size={16} /> : <IconAlert size={16} />}
      </span>
      <div className="wf-notice-text">
        <strong>{a.state === 'off' ? 'Workflow đang tắt trên Muse CLI' : a.state === 'unavailable' ? 'Workflow không khả dụng' : 'Một số thao tác workflow bị tắt'}</strong>
        <span className="small">{a.reason}</span>
      </div>
      {a.state === 'off' && (
        <button className="btn small" onClick={openCliSettings}>
          Mở Cấu hình Muse CLI
        </button>
      )}
    </div>
  );
}
