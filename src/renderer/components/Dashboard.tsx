import { useEffect, useRef, useState } from 'react';
import type { ReasoningEffort, Session } from '../../shared/msp/msp';
import { EFFORTS } from '../commands';
import { baseName, greeting, profileName, relTime, samePath, sessionTitle, untilTime } from '../format';
import { draftDefaults, openSession, pickProject, quickStart, showScreen, useStore } from '../store';
import { clockLabel, fmtPercent, userTimeZone, type UsageBlock } from '../usage-model';
import { collectWorkflows, type WorkflowRun } from '../workflows';
import { Dropdown } from './Menu';
import { IconArrowRight, IconCpu, IconFolder, IconSpark } from './Icons';
import { Kpi } from './ui';
import { useUsageModel } from './UsageRing';

const NO_IDS: string[] = [];

function QuickStart() {
  const workspaces = useStore((s) => s.prefs?.workspaces ?? NO_IDS);
  const project = useStore((s) => s.project);
  const models = useStore((s) => s.models);
  const prefsModel = useStore((s) => s.prefs?.defaultModel);
  const prefsEffort = useStore((s) => s.prefs?.defaultEffort);
  const [text, setText] = useState('');
  const [ws, setWs] = useState('');
  const [modelId, setModelId] = useState<string | undefined>(undefined);
  const [effort, setEffort] = useState<ReasoningEffort | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);

  const defaults = draftDefaults();
  const target = ws || (project && workspaces.some((w) => samePath(w, project)) ? project : workspaces[0] || project || '');
  const model = modelId ?? defaults.modelId ?? prefsModel;
  const row = models?.models.find((m) => m.modelId === model);
  // `variants` is an array, or an "unknown capability" object on some catalogs.
  const variants: ReasoningEffort[] = Array.isArray(row?.variants) ? (row!.variants as ReasoningEffort[]) : [...EFFORTS];
  const eff = effort ?? defaults.effort ?? (prefsEffort as ReasoningEffort | undefined);

  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(180, el.scrollHeight) + 'px';
  }, [text]);

  const start = async () => {
    if (busy) return;
    if (!target) return void pickProject();
    setBusy(true);
    try {
      if (await quickStart(text, target, modelId, effort)) setText('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="quick-start">
      <textarea
        ref={ta}
        rows={1}
        value={text}
        placeholder="Bạn muốn Muse làm gì hôm nay?"
        aria-label="Yêu cầu cho session mới"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void start();
          }
        }}
      />
      <div className="quick-start-bar">
        <Dropdown
          title="Dự án cho session mới"
          trigger={
            <span className="chip">
              <IconFolder size={13} /> {target ? baseName(target) : 'Chọn dự án'}
            </span>
          }
          items={[
            { header: 'Dự án' },
            ...workspaces.map((w) => ({ label: baseName(w), hint: w, checked: samePath(w, target), onClick: () => setWs(w) })),
            'sep' as const,
            { label: 'Thêm dự án…', onClick: () => void pickProject() },
          ]}
        />
        <Dropdown
          title="Model cho session mới"
          trigger={
            <span className="chip">
              <IconCpu size={13} /> {row?.displayLabel || model || 'model mặc định'}
            </span>
          }
          items={[{ header: 'Model' }, ...(models?.models ?? []).map((m) => ({ label: m.displayLabel, hint: m.isDefault ? 'mặc định' : m.releaseDate || undefined, checked: m.modelId === model, onClick: () => setModelId(m.modelId) }))]}
        />
        <Dropdown
          title="Mức suy luận"
          trigger={
            <span className="chip">
              <IconSpark size={13} /> {eff || 'effort mặc định'}
            </span>
          }
          items={[{ header: 'Mức suy luận' }, ...variants.map((v) => ({ label: v, checked: v === eff, onClick: () => setEffort(v) }))]}
        />
        <div className="grow" />
        <button className="btn primary" onClick={() => void start()} disabled={busy} title="Mở session mới trong dự án đã chọn và gửi yêu cầu (Enter)">
          Bắt đầu
        </button>
      </div>
    </div>
  );
}

function StepBars({ run }: { run: WorkflowRun }) {
  if (!run.total) return <div className="steps empty" aria-hidden="true" />;
  return (
    <div className="steps" role="img" aria-label={`${run.done}/${run.total} bước xong${run.failed ? `, ${run.failed} lỗi` : ''}`}>
      {run.steps.map((s) => (
        <i key={`${s.childId}-${s.attempt}`} className={s.state} title={`${s.label}: ${s.status}`} />
      ))}
    </div>
  );
}

function WorkflowsCard({ runs }: { runs: WorkflowRun[] }) {
  return (
    <section className="ui-card list-card">
      <header className="ui-card-head">
        <h3>Workflow đang chạy</h3>
        <button className="link-btn" onClick={() => showScreen('workflows')}>
          Xem tất cả <IconArrowRight size={13} />
        </button>
      </header>
      {runs.length === 0 ? (
        <p className="empty-text">Chưa có workflow nào đang chạy trong các session đang mở.</p>
      ) : (
        runs.slice(0, 5).map((r) => (
          <button key={r.key} className="list-row" onClick={() => void openSession(r.sessionId)} title="Mở session của workflow này">
            <div className="list-main">
              <div className="list-title">
                <strong>{r.entryId || r.scriptId || 'workflow'}</strong> · {r.sessionTitle}
              </div>
              <StepBars run={r} />
            </div>
            <span className={`pill ${r.paused ? '' : 'run'}`}>{r.paused ? 'tạm dừng' : r.total ? `bước ${Math.min(r.total, (r.current < 0 ? r.total : r.current + 1))}/${r.total}` : 'đang chạy'}</span>
          </button>
        ))
      )}
    </section>
  );
}

function RecentCard() {
  const ids = useStore((s) => s.recentIds);
  const sessions = useStore((s) => s.sessions);
  const hostReady = useStore((s) => s.host.status === 'ready');
  const rows = ids.map((id) => sessions.find((x) => x.sessionId === id)).filter((x): x is Session => !!x).slice(0, 6);
  return (
    <section className="ui-card list-card">
      <header className="ui-card-head">
        <h3>Session gần đây</h3>
        <span className="muted small">Tất cả dự án</span>
      </header>
      {rows.length === 0 ? (
        <p className="empty-text">{hostReady ? 'Chưa có session nào. Gõ yêu cầu ở trên để bắt đầu.' : 'Đang kết nối Muse CLI…'}</p>
      ) : (
        rows.map((s) => (
          <button key={s.sessionId} className="list-row" onClick={() => void openSession(s.sessionId)}>
            <div className="list-main">
              <div className="list-title">{sessionTitle(s)}</div>
              <div className="list-sub">
                {s.workspaceRoot ? baseName(s.workspaceRoot) : '—'} · {relTime(s.lastActivityAt || s.updatedAt)}
              </div>
            </div>
            {s.status === 'running' ? <span className="pill run">đang chạy</span> : s.turnCount ? <span className="pill">{s.turnCount} lượt</span> : null}
          </button>
        ))
      )}
    </section>
  );
}

export function Dashboard() {
  const displayName = useStore((s) => s.prefs?.displayName ?? '');
  const account = useStore((s) => s.account);
  const runsAll = useStore((s) => collectWorkflows(s.views, s.sessions));
  const tasks = useStore((s) => s.taskRows);
  const workspaces = useStore((s) => s.prefs?.workspaces ?? NO_IDS);
  // Same selector as the UsageRing; it also re-renders every 30 s (countdowns, greeting).
  const usage = useUsageModel();

  const name = profileName(displayName, account?.label) || 'bạn';
  const runs = runsAll.filter((r) => r.active);
  const tz = userTimeZone();
  const win = usage.window && !usage.window.rolledOver ? usage.window : null;
  const week = usage.weekly && !usage.weekly.rolledOver ? usage.weekly : null;
  const old = usage.oldReason ? ' · dữ liệu cũ' : '';
  const steps = runs.reduce((a, r) => ({ done: a.done + r.done, total: a.total + r.total }), { done: 0, total: 0 });
  const runProjects = new Set(runs.map((r) => (r.workspace || '').toLowerCase()).filter(Boolean)).size;
  const summary = [
    `${runs.length} workflow đang chạy`,
    `${tasks.length} tác vụ nền`,
    week ? `hạn mức tuần còn ${fmtPercent(week.remainingPercent)}` : 'hạn mức tuần: chưa có số liệu',
  ].join(' · ');
  const hint = (b: UsageBlock | null) =>
    b ? (b.rolledOver ? `Đã đặt lại lúc ${clockLabel(b.resetsAtMs, tz)}` : `Đặt lại ${clockLabel(b.resetsAtMs, tz)} (sau ${untilTime(b.resetsAtMs)})${old}`) : 'Chưa có số liệu hạn mức';

  return (
    <div className="screen dashboard">
      <div className="screen-inner">
        <div className="greet">
          <h1>
            {greeting()}, {name}
          </h1>
          <p className="sub">{summary}</p>
        </div>

        {workspaces.length === 0 ? (
          <div className="quick-start empty">
            <span className="muted">Thêm một thư mục dự án để bắt đầu session đầu tiên.</span>
            <div className="grow" />
            <button className="btn primary" onClick={() => void pickProject()}>
              Thêm dự án…
            </button>
          </div>
        ) : (
          <QuickStart />
        )}

        <div className="bento">
          <Kpi
            title={usage.window?.label || 'Cửa sổ 5 giờ'}
            percent={win ? win.usedPercent : null}
            ringLabel={win ? `${win.label}: đã dùng ${fmtPercent(win.usedPercent)}` : 'Cửa sổ 5 giờ: chưa có số liệu'}
            value={win ? `${fmtPercent(win.remainingPercent)} còn lại` : '—'}
            hint={hint(usage.window)}
          />
          <Kpi
            title="Hạn mức tuần"
            tone="yellow"
            percent={week ? week.usedPercent : null}
            ringLabel={week ? `Hạn mức tuần: đã dùng ${fmtPercent(week.usedPercent)}` : 'Hạn mức tuần: chưa có số liệu'}
            value={week ? `${fmtPercent(week.remainingPercent)} còn lại` : '—'}
            hint={hint(usage.weekly)}
          />
          <Kpi
            title="Workflow đang chạy"
            badge={runs.length}
            value={steps.total ? `${steps.done}/${steps.total} bước` : runs.length ? 'đang chạy' : 'Không có'}
            hint={runs.length ? `trên ${runProjects || 1} dự án` : 'Trong các session đang mở'}
          />
          <Kpi
            title="Tác vụ nền"
            tone="neutral"
            badge={tasks.length}
            value={tasks.length ? <span className="kpi-clip">{tasks.slice(0, 2).map((t) => t.detail || t.label).join(', ')}</span> : 'Không có'}
            hint={tasks.length && tasks[0].startedAt ? `bắt đầu ${relTime(tasks[0].startedAt)}` : 'Lệnh chạy nền, mọi session'}
          />
        </div>

        <div className="cols">
          <WorkflowsCard runs={runs} />
          <RecentCard />
        </div>
      </div>
    </div>
  );
}
