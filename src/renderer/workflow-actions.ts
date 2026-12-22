/**
 * Workflow run controls for the Workflows screen. Every call comes from a
 * click (directly or through a confirm modal), loads the session on this host
 * first (`ensureLive`), and sends an admission-only command; the run's state
 * changes arrive later as `workflow` item view events.
 */
import type { RpcErrorShape } from '../shared/ipc';
import { uuidv7 } from '../shared/uuid';
import { act } from './api';
import { confirmAction, ensureLive, errorText, toast } from './store';
import type { WorkflowRun, WorkflowStep } from './workflows';

function isStale(e: RpcErrorShape): boolean {
  const reason = e.data?.reason;
  return reason === 'stale_attempt' || e.data?.kind === 'stale_attempt' || /stale_attempt/.test(e.message || '');
}

async function control(method: string, run: WorkflowRun, extra: Record<string, unknown> = {}, okText?: string): Promise<void> {
  if (!(await ensureLive(run.sessionId))) return;
  const r = await act(method, { commandId: uuidv7(), sessionId: run.sessionId, workflowRunId: run.workflowRunId, ...extra });
  if (r.ok) {
    if (okText) toast(okText, 'ok');
    return;
  }
  // The attempt changed since the item was read: never guess a new one.
  if (isStale(r.error)) toast('Bước này vừa thay đổi, hãy thử lại.', 'error');
  else toast(`Không thực hiện được: ${errorText(r.error)}`, 'error');
}

const confirm = (title: string, body: string, confirmLabel: string, onConfirm: () => Promise<void>, danger = false, usesModel = false) =>
  confirmAction({ title, body, confirmLabel, danger, usesModel, onConfirm });

export function pauseWorkflow(run: WorkflowRun): Promise<void> {
  return control('workflow/pause', run, {}, 'Đã gửi lệnh tạm dừng workflow.');
}

export function resumeWorkflow(run: WorkflowRun): void {
  confirm('Tiếp tục workflow', 'Tiếp tục workflow sẽ dùng model (có tính vào mức sử dụng).', 'Tiếp tục', () => control('workflow/resume', run, {}, 'Đã gửi lệnh tiếp tục workflow.'), false, true);
}

export function cancelWorkflow(run: WorkflowRun): void {
  confirm('Huỷ workflow', 'Workflow sẽ dừng hẳn; các bước chưa chạy sẽ không chạy nữa.', 'Huỷ workflow', () => control('workflow/cancel', run, {}, 'Đã gửi lệnh huỷ workflow.'), true);
}

export function childControl(run: WorkflowRun, step: WorkflowStep, action: 'skip' | 'retry'): void {
  const body =
    action === 'retry'
      ? `Chạy lại bước "${step.label}" (lần ${step.attempt}) sẽ dùng model (có tính vào mức sử dụng).`
      : `Bỏ qua bước "${step.label}" (lần ${step.attempt}); workflow chạy tiếp các bước sau và có thể dùng model.`;
  confirm(action === 'retry' ? 'Chạy lại bước' : 'Bỏ qua bước', body, action === 'retry' ? 'Chạy lại' : 'Bỏ qua', () =>
    control('workflow/childControl', run, { childId: step.childId, attempt: step.attempt, action }, action === 'retry' ? 'Đã gửi lệnh chạy lại bước.' : 'Đã gửi lệnh bỏ qua bước.'),
    false,
    true,
  );
}
