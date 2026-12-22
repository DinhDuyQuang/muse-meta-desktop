import type { ReactNode } from 'react';
import type { Session } from '../../shared/msp/msp';
import { baseName, greeting, profileName, relTime, sessionTitle, untilTime } from '../format';
import { newDraft, openPopup, openSession, pickProject, setState, useStore } from '../store';
import { clockLabel, fmtPercent, userTimeZone, type UsageBlock } from '../usage-model';
import { collectWorkflows, type WorkflowRun } from '../workflows';
import { IconArrowRight, IconContainer, IconMonitor, IconPlus, IconTaskList, IconWorkflow } from './Icons';
import { Kpi } from './ui';
import { useUsageModel } from './UsageRing';

const NO_IDS: string[] = [];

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
        <button className="link-btn" onClick={() => openPopup('workflows')}>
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
        <h3>Cuộc trò chuyện gần đây</h3>
        <span className="muted small">Tất cả dự án</span>
      </header>
      {rows.length === 0 ? (
        <p className="empty-text">{hostReady ? 'Chưa có cuộc trò chuyện nào. Bấm "Cuộc trò chuyện mới" để bắt đầu.' : 'Đang kết nối Muse CLI…'}</p>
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

/** A Home shortcut that opens a popup (Workflows, Tác vụ nền). */
function ShortcutCard({ title, count, value, hint, icon, onOpen }: { title: string; count: number; value: ReactNode; hint: string; icon: ReactNode; onOpen: () => void }) {
  return (
    <button className="ui-card kpi shortcut" onClick={onOpen} aria-haspopup="dialog" title={`Mở ${title}`}>
      <div className={`ring badge ${count ? '' : 'tone-neutral'}`} aria-hidden="true">
        <span>{count ? count : icon}</span>
      </div>
      <div className="kpi-text">
        <div className="kpi-title">{title}</div>
        <div className="kpi-value">{value}</div>
        <div className="kpi-hint">{hint}</div>
      </div>
      <IconArrowRight size={16} className="shortcut-go" />
    </button>
  );
}

/** What Muse CLI runs with right now; changes go through Settings. */
function RuntimeCard() {
  const host = useStore((s) => s.host);
  const flags = useStore((s) => s.prefs?.hostFlags);
  const auto = useStore((s) => !!s.prefs?.autoApprove);
  const ready = host.status === 'ready';
  const docker = ready && host.cli.source === 'docker';
  const rows: Array<[string, string, 'ok' | 'warn' | '']> = [
    ['Muse CLI', ready ? host.init.serverInfo.version : host.status === 'reconnecting' ? 'đang kết nối lại…' : 'chưa sẵn sàng', ready ? 'ok' : 'warn'],
    ['Chạy ở', docker ? `Docker (${host.cli.container || 'container'})` : 'máy này', ''],
    ['Sandbox', flags?.disableSandbox ? 'tắt' : 'bật', flags?.disableSandbox ? 'warn' : 'ok'],
    ['Tự động cho phép', auto ? 'bật' : 'tắt', auto ? 'warn' : ''],
  ];
  return (
    <section className="ui-card runtime-card" aria-labelledby="home-runtime">
      <header className="ui-card-head">
        <h3 id="home-runtime">
          {docker ? <IconContainer size={15} /> : <IconMonitor size={15} />} Trạng thái runtime
        </h3>
        <button className="link-btn" onClick={() => setState({ modal: { kind: 'settings', tab: 'runtime' } })}>
          Cài đặt <IconArrowRight size={13} />
        </button>
      </header>
      <dl className="runtime-list">
        {rows.map(([k, v, tone]) => (
          <div key={k} className="runtime-row">
            <dt>{k}</dt>
            <dd className={tone ? `tone-${tone}` : undefined}>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Home (NAV-01): what the app opens on. Not a tab, no chat input. */
export function Home() {
  const displayName = useStore((s) => s.prefs?.displayName ?? '');
  const account = useStore((s) => s.account);
  const runsAll = useStore((s) => collectWorkflows(s.views, s.sessions));
  const tasks = useStore((s) => s.taskRows);
  const workspaces = useStore((s) => s.prefs?.workspaces ?? NO_IDS);
  const hostReady = useStore((s) => s.host.status === 'ready');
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
    <div className="screen home">
      <div className="screen-inner">
        <div className="home-hero">
          <div className="greet">
            <h1>
              {greeting()}, {name}
            </h1>
            <p className="sub">{summary}</p>
          </div>
          {workspaces.length === 0 ? (
            <button className="btn primary home-new" onClick={() => void pickProject()}>
              <IconPlus /> Thêm dự án…
            </button>
          ) : (
            <button className="btn primary home-new" onClick={() => newDraft()} disabled={!hostReady} title="Mở một cuộc trò chuyện mới (Ctrl+T)">
              <IconPlus /> Cuộc trò chuyện mới
            </button>
          )}
        </div>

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
          <ShortcutCard
            title="Workflows"
            count={runs.length}
            icon={<IconWorkflow size={22} />}
            value={steps.total ? `${steps.done}/${steps.total} bước` : runs.length ? 'đang chạy' : 'Không có'}
            hint={runs.length ? `trên ${runProjects || 1} dự án` : 'Trong các session đang mở'}
            onOpen={() => openPopup('workflows')}
          />
          <ShortcutCard
            title="Tác vụ nền"
            count={tasks.length}
            icon={<IconTaskList size={22} />}
            value={tasks.length ? <span className="kpi-clip">{tasks.slice(0, 2).map((t) => t.detail || t.label).join(', ')}</span> : 'Không có'}
            hint={tasks.length && tasks[0].startedAt ? `bắt đầu ${relTime(tasks[0].startedAt)}` : 'Lệnh chạy nền, mọi session'}
            onOpen={() => openPopup('tasks')}
          />
        </div>

        <div className="cols">
          <RecentCard />
          <div className="home-side">
            <RuntimeCard />
            <WorkflowsCard runs={runs} />
          </div>
        </div>
      </div>
    </div>
  );
}
