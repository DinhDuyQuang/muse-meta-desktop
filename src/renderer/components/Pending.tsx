import { useState } from 'react';
import type { ApprovalRequestParams, UserInputRequestParams } from '../../shared/msp/msp';
import { answerInput, cancelInput, clarifyInput, decideApproval, type SessionView } from '../store';
import { IconShield } from './Icons';

function subjectText(a: ApprovalRequestParams): string {
  const s = a.subject;
  switch (s.kind) {
    case 'shell':
      return s.command || '';
    case 'fileAccess':
      return `${s.access || 'truy cập'} ${s.path || ''}`;
    case 'network':
      return `${s.protocol || ''} ${s.host || ''}${s.port ? ':' + s.port : ''}`.trim();
    default:
      return s.command || s.path || s.target || s.toolName || a.toolName;
  }
}

const KIND_LABEL: Record<string, string> = {
  shell: 'Chạy lệnh',
  fileAccess: 'Truy cập file',
  network: 'Truy cập mạng',
  unixSocket: 'Unix socket',
  process: 'Tiến trình',
  tool: 'Dùng công cụ',
};

function ApprovalCard({ a }: { a: ApprovalRequestParams }) {
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const needsFeedback = a.availableChoices.some((c) => c.acceptsFeedback);
  const decide = async (choiceId: string, withFeedback: boolean) => {
    setBusy(true);
    await decideApproval(a, choiceId, withFeedback && feedback.trim() ? feedback.trim() : undefined);
    setBusy(false);
  };
  return (
    <div className="approval" role="alertdialog" aria-label="Yêu cầu phê duyệt">
      <div className="approval-head">
        <IconShield />
        <strong>{KIND_LABEL[a.subject.kind] || a.subject.kind}</strong>
        <span className="muted small">· {a.toolName}</span>
        {a.protectedWrite && <span className="pill failed">ghi vùng bảo vệ</span>}
        {a.subagentOrigin && <span className="pill">từ subagent</span>}
      </div>
      <pre className="output">{subjectText(a)}</pre>
      {a.subject.workspaceRoot && <div className="small muted">Workspace: {a.subject.workspaceRoot}</div>}
      {a.subject.stages && a.subject.stages.length > 1 && (
        <div className="small muted">
          Bước {a.subject.stages.findIndex((s) => s.requirementId.sourceIndex === a.currentRequirementId.sourceIndex) + 1}/{a.subject.stages.length}
        </div>
      )}
      {needsFeedback && <input className="input" placeholder="Hướng dẫn cho model khi từ chối (tuỳ chọn)" value={feedback} onChange={(e) => setFeedback(e.target.value)} />}
      <div className="row gap wrap">
        {a.availableChoices.map((c) => (
          <button
            key={c.choiceId}
            className={`btn small ${c.decision.startsWith('approved') ? 'primary' : c.decision === 'denied' || c.decision.startsWith('denied') ? 'danger' : ''}`}
            disabled={busy}
            title={c.rulePreview || c.scope}
            onClick={() => void decide(c.choiceId, !!c.acceptsFeedback)}
          >
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ApprovalPanel({ view }: { view: SessionView }) {
  const list = Object.values(view.approvals);
  if (!list.length) return null;
  return (
    <div className="pending">
      {list.map((a) => (
        <ApprovalCard key={a.approvalId + ':' + a.currentRequirementId.sourceIndex} a={a} />
      ))}
    </div>
  );
}

function InputCard({ u }: { u: UserInputRequestParams }) {
  const [sel, setSel] = useState<Record<string, string[]>>({});
  const [free, setFree] = useState<Record<string, string>>({});
  const [clar, setClar] = useState('');
  const [busy, setBusy] = useState(false);

  const toggle = (qid: string, label: string, multiple: boolean) =>
    setSel((s) => {
      const cur = s[qid] || [];
      if (!multiple) return { ...s, [qid]: [label] };
      return { ...s, [qid]: cur.includes(label) ? cur.filter((x) => x !== label) : [...cur, label] };
    });

  const submit = async () => {
    setBusy(true);
    await answerInput(
      u,
      u.questions.map((q) => {
        const chosen = sel[q.id] || [];
        const ft = (free[q.id] || '').trim();
        const base: { questionId: string; selectedLabel?: string; selectedLabels?: string[]; freeText?: string } = { questionId: q.id };
        if (q.selection.mode === 'multiple') base.selectedLabels = chosen;
        else if (chosen[0]) base.selectedLabel = chosen[0];
        if (ft) base.freeText = ft;
        return base;
      }),
    );
    setBusy(false);
  };

  return (
    <div className="question" role="dialog" aria-label="Câu hỏi từ Muse">
      {u.questions.map((q) => (
        <fieldset key={q.id} className="q">
          <legend>
            <span className="muted small">{q.header}</span>
            <div>{q.question}</div>
          </legend>
          <div className="options">
            {q.options.map((o) => {
              const on = (sel[q.id] || []).includes(o.label);
              return (
                <button key={o.label} className={`option ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => toggle(q.id, o.label, q.selection.mode === 'multiple')}>
                  <strong>{o.label}</strong>
                  {o.description && <span className="small muted">{o.description}</span>}
                </button>
              );
            })}
          </div>
          <input className="input" placeholder="Câu trả lời khác (tuỳ chọn)" value={free[q.id] || ''} onChange={(e) => setFree((f) => ({ ...f, [q.id]: e.target.value }))} />
        </fieldset>
      ))}
      <div className="row gap wrap">
        <button className="btn primary small" disabled={busy} onClick={() => void submit()}>
          Gửi trả lời
        </button>
        <button className="btn small" disabled={busy} onClick={() => void cancelInput(u)}>
          Bỏ qua
        </button>
        <input className="input grow" placeholder="Hoặc giải thích thêm (tối đa 500 ký tự)" maxLength={500} value={clar} onChange={(e) => setClar(e.target.value)} />
        <button className="btn small" disabled={busy || !clar.trim()} onClick={() => void clarifyInput(u, clar.trim())}>
          Gửi giải thích
        </button>
      </div>
    </div>
  );
}

export function UserInputPanel({ view }: { view: SessionView }) {
  const list = Object.values(view.inputs);
  if (!list.length) return null;
  return (
    <div className="pending">
      {list.map((u) => (
        <InputCard key={u.userInputId} u={u} />
      ))}
    </div>
  );
}
