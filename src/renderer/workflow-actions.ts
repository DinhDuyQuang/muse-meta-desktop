/**
 * Workflow run controls for the Workflows screen. Every call comes from a
 * click (directly or through a confirm modal), loads the session on this host
 * first (`ensureLive`), and sends an admission-only command; the run's state
 * changes arrive later as `workflow` item view events.
 *
 * Never guesses: a run without its own `workflowRunId` is not controlled, a
 * skip/retry is re-keyed against the latest item right before it is sent and
 * refused when the attempt moved on, and a `stale_attempt`/`stale_revision`
 * refusal re-reads the session so the card shows the current attempt.
 */
import { uuidv7 } from '../shared/uuid';
import { act } from './api';
import { confirmAction, ensureLive, errorText, getState, resyncView, toast } from './store';
import { checkAttempt, collectWorkflows, isStaleControl, type AttemptCheck, type WorkflowRun, type WorkflowStep } from './workflows';

export const NOT_CONTROLLABLE = 'Muse CLI không gửi mã lần chạy (workflowRunId) cho workflow này, nên Desktop không điều khiển được nó.';

async function control(method: string, run: WorkflowRun, extra: Record<string, unknown> = {}, okText?: string, autoRecover?: false): Promise<void> {
  if (!run.controllable) {
    toast(NOT_CONTROLLABLE, 'error');
    return;
  }
  if (!(await ensureLive(run.sessionId, autoRecover === false ? { autoRecover } : {}))) return;
  const r = await act(method, { commandId: uuidv7(), sessionId: run.sessionId, workflowRunId: run.workflowRunId, ...extra });
  if (r.ok) {
    if (okText) toast(okText, 'ok');
    return;
  }
  // The attempt or revision changed since the item was read: re-read it, never guess a new one.
  if (isStaleControl(r.error)) {
    toast('Workflow vừa thay đổi nên lệnh không được nhận. Desktop đã tải lại trạng thái, hãy xem lại rồi thử lại.', 'error');
    void resyncView(run.sessionId);
  } else toast(`Không thực hiện được: ${errorText(r.error)}`, 'error');
}

const confirm = (title: string, body: string, confirmLabel: string, onConfirm: () => Promise<void>, danger = false, usesModel = false) =>
  confirmAction({ title, body, confirmLabel, danger, usesModel, onConfirm });

// Pause and cancel are promised not to use the model: a crashed session is loaded without auto-recovery.
export function pauseWorkflow(run: WorkflowRun): Promise<void> {
  return control('workflow/pause', run, {}, 'Đã gửi lệnh tạm dừng workflow.', false);
}

export function resumeWorkflow(run: WorkflowRun): void {
  confirm('Tiếp tục workflow', 'Tiếp tục workflow sẽ dùng model (có tính vào mức sử dụng).', 'Tiếp tục', () => control('workflow/resume', run, {}, 'Đã gửi lệnh tiếp tục workflow.'), false, true);
}

export function cancelWorkflow(run: WorkflowRun): void {
  confirm('Huỷ workflow', 'Workflow sẽ dừng hẳn; các bước chưa chạy sẽ không chạy nữa.', 'Huỷ workflow', () => control('workflow/cancel', run, {}, 'Đã gửi lệnh huỷ workflow.', false), true);
}

const ATTEMPT_TEXT: Record<Exclude<AttemptCheck, { ok: true }>['reason'], string> = {
  runGone: 'Không còn thấy workflow này trong các session đang mở.',
  runFinished: 'Workflow đã kết thúc, không cần bỏ qua hay chạy lại bước nữa.',
  stepGone: 'Bước này không còn trong workflow.',
  attemptChanged: 'Bước này vừa chuyển sang lần chạy khác.',
};

export function childControl(run: WorkflowRun, step: WorkflowStep, action: 'skip' | 'retry'): void {
  const body =
    action === 'retry'
      ? `Chạy lại bước "${step.label}" (lần ${step.attempt}) sẽ dùng model (có tính vào mức sử dụng).`
      : `Bỏ qua bước "${step.label}" (lần ${step.attempt}); workflow chạy tiếp các bước sau và có thể dùng model.`;
  confirm(
    action === 'retry' ? 'Chạy lại bước' : 'Bỏ qua bước',
    body,
    action === 'retry' ? 'Chạy lại' : 'Bỏ qua',
    async () => {
      // The dialog may have been open while the run moved on: check the attempt the user saw is still current.
      const s = getState();
      const check = checkAttempt(collectWorkflows(s.views, s.sessions), run.key, step.childId, step.attempt);
      if (!check.ok) {
        const now = check.current ? ` (hiện là lần ${check.current})` : '';
        toast(`${ATTEMPT_TEXT[check.reason]}${now} Lệnh chưa được gửi; hãy xem lại rồi chọn lại.`, 'error');
        return;
      }
      await control('workflow/childControl', run, { childId: step.childId, attempt: step.attempt, action }, action === 'retry' ? 'Đã gửi lệnh chạy lại bước.' : 'Đã gửi lệnh bỏ qua bước.');
    },
    false,
    true,
  );
}
