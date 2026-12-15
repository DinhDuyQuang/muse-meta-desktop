import { useEffect, useState } from 'react';
import { act, read } from '../api';
import { compact as fmtCompact, dateTime, num, relTime, untilTime, usageLimits } from '../format';
import { compact as runCompact, refreshUsage, requestRecap, setState, stopAllTasks, toast, useStore, errorText } from '../store';
import { refreshTasks, taskSessionTitle, type TaskRow } from '../tasks';
import { uuidv7 } from '../../shared/uuid';
import { CliUpdateBox } from './CliUpdate';
import { IconCheck, IconChevron, IconCircle, IconRefresh, IconX } from './Icons';

function Bar({ pct, level }: { pct: number; level?: string }) {
  const lv = level || (pct >= 90 ? 'blocked' : pct >= 70 ? 'warning' : 'normal');
  return (
    <div className={`bar ${lv}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  );
}

function UsagePanel() {
  const usage = useStore((s) => s.usage);
  const fromCache = useStore((s) => s.usageFromCache);
  const view = useStore((s) => (s.activeId ? s.views[s.activeId] : undefined));
  const tu = view?.tokenUsage;
  const ctx = view?.contextUsage;

  const hostReady = useStore((s) => s.host.status === 'ready');
  const busy = useStore((s) => s.usageBusy);
  const tierName = useStore((s) => s.usageTierName);
  const noData = useStore((s) => s.usageNoData);
  const checkedAt = useStore((s) => s.usageCheckedAt);
  // Re-render every 30 s so the reset countdowns stay current.
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  const limits = usageLimits(usage);

  return (
    <>
      <section>
        <div className="row between">
          <h3>Hạn mức của tài khoản</h3>
          <button className="btn tiny ghost" onClick={() => void refreshUsage()} disabled={!hostReady || busy} title="Hỏi lại hạn mức hiện tại của tài khoản (usage/refresh, không gọi model, không cần session)">
            {busy ? 'Đang kiểm tra…' : 'Kiểm tra lại'}
          </button>
        </div>
        <p className="small muted">Tính chung cho mọi session và mọi đoạn chat của tài khoản (cả terminal), không theo từng session.</p>
        {usage ? (
          <>
            <div className="kv">
              <span>Gói</span>
              <strong>{tierName || usage.tier}</strong>
            </div>
            {limits.map((l) => (
              <div key={l.key} className={`usage-block limit ${l.stale ? 'stale' : ''}`}>
                <div className="row between">
                  <strong>{l.label}</strong>
                  <span>
                    {l.stale ? (
                      <span className="muted">—</span>
                    ) : (
                      <>
                        <strong>{l.usedPercent}%</strong> <span className="muted small">đã dùng · còn {Math.max(0, 100 - l.usedPercent)}%</span>
                      </>
                    )}
                  </span>
                </div>
                <Bar pct={l.stale ? 0 : l.usedPercent} />
                <div className="small muted">
                  {l.stale
                    ? `Đã qua thời điểm đặt lại (${dateTime(l.resetsAtMs)}). Số liệu mới sẽ có sau lượt chat kế tiếp.`
                    : `Đặt lại sau ${untilTime(l.resetsAtMs)} · ${dateTime(l.resetsAtMs)}`}
                </div>
              </div>
            ))}
            <div className="small muted">
              Số liệu lúc {dateTime(usage.observedAtMs)} ({relTime(usage.observedAtMs)}){fromCache ? ' · giá trị lưu từ lần chạy trước' : ''}
              {checkedAt ? ` · kiểm tra lần cuối ${relTime(checkedAt)}` : ''}.
            </div>
            {noData && <div className="small muted">Lần kiểm tra gần nhất máy chủ chưa gửi số liệu (thường gặp ở đầu một cửa sổ mới, trước lượt dùng đầu tiên).</div>}
          </>
        ) : (
          <p className="small muted">
            {noData
              ? 'Máy chủ chưa gửi số liệu cho gói của bạn. Điều này thường xảy ra ở đầu một cửa sổ mới, trước lượt dùng đầu tiên.'
              : 'Chưa có số liệu. Bấm Kiểm tra lại.'}
          </p>
        )}
        <p className="small muted note">
          Muse chỉ công bố hai hạn mức: cửa sổ 5 giờ và hạn mức tuần, theo phần trăm đã dùng của cả tài khoản. Desktop tự kiểm tra mỗi 5 phút qua <code>usage/refresh</code> (không gọi model).
        </p>
      </section>

      <section>
        <h3>Session hiện tại</h3>
        {view ? (
          <>
            <div className="kv">
              <span>Prompt tokens</span>
              <span>{num(tu?.promptTokens)}</span>
            </div>
            <div className="kv">
              <span>Output tokens</span>
              <span>{num(tu?.outputTokens)}</span>
            </div>
            <div className="kv">
              <span>Tổng tokens</span>
              <strong>{num(tu?.totalTokens)}</strong>
            </div>
            {(tu?.cacheReadTokens || tu?.cacheWriteTokens) && (
              <div className="kv">
                <span>Cache đọc / ghi</span>
                <span>
                  {num(tu?.cacheReadTokens ?? 0)} / {num(tu?.cacheWriteTokens ?? 0)}
                </span>
              </div>
            )}
            {tu?.cost && (
              <div className="kv">
                <span>Chi phí ước tính</span>
                <span>
                  ${tu.cost.usd.toFixed(4)}
                  {tu.cost.partial ? ' (một phần)' : ''}
                </span>
              </div>
            )}
            {ctx && (
              <div className="usage-block">
                <div className="row between">
                  <span>Ngữ cảnh</span>
                  <span>
                    {fmtCompact(ctx.usedTokens)} / {ctx.windowTokens ? fmtCompact(ctx.windowTokens) : '∞'}
                  </span>
                </div>
                {ctx.windowTokens ? <Bar pct={Math.round((ctx.usedTokens / ctx.windowTokens) * 100)} level={ctx.pressure} /> : null}
              </div>
            )}
            {!tu && (
              <p className="small muted">
                {view.mode === 'read'
                  ? 'Chế độ chỉ đọc (session/read) không kèm số liệu token. Số liệu hiển thị khi session được tiếp tục trên Desktop.'
                  : 'Chưa có số liệu token cho session này.'}
              </p>
            )}
            {view.mode === 'live' && (
              <button
                className="btn small"
                onClick={() =>
                  setState({
                    modal: { kind: 'confirm', title: 'Nén ngữ cảnh', body: 'Muse CLI sẽ dùng model để tóm tắt hội thoại (/compact). Thao tác này có tính vào mức sử dụng.', confirmLabel: 'Nén', onConfirm: () => runCompact() },
                  })
                }
              >
                Nén ngữ cảnh…
              </button>
            )}
          </>
        ) : (
          <p className="small muted">Chọn một session để xem số liệu.</p>
        )}
      </section>
    </>
  );
}

function StatusPanel() {
  const host = useStore((s) => s.host);
  const activeId = useStore((s) => s.activeId);
  const row = useStore((s) => (s.activeId ? s.sessions.find((x) => x.sessionId === s.activeId) : undefined));
  const view = useStore((s) => (s.activeId ? s.views[s.activeId] : undefined));
  const items = view ? view.order.map((k) => view.items[k]).filter(Boolean) : [];
  const subagents = items.filter((i) => i.kind === 'subagent');
  const workflows = items.filter((i) => i.kind === 'workflow');

  return (
    <>
      <section>
        <h3>Session</h3>
        {activeId ? (
          <>
            <div className="kv">
              <span>ID</span>
              <code className="small">{activeId}</code>
            </div>
            <div className="kv">
              <span>Trạng thái</span>
              <span>{view?.mode === 'live' ? (view.activeTurnId ? 'đang chạy' : 'đang mở trên Desktop') : row?.status === 'notLoaded' ? 'chưa nạp (chỉ đọc)' : row?.status}</span>
            </div>
            <div className="kv">
              <span>Workspace</span>
              <span className="ellipsis" title={row?.workspaceRoot || ''}>
                {row?.workspaceRoot || '—'}
              </span>
            </div>
            <div className="kv">
              <span>Model</span>
              <span>{view?.modelId || row?.modelId || 'mặc định'}</span>
            </div>
            <div className="kv">
              <span>Effort</span>
              <span>{view?.effort || 'mặc định'}</span>
            </div>
            <div className="kv">
              <span>Phê duyệt</span>
              <span>{view?.approvalMode || '—'}</span>
            </div>
            <div className="kv">
              <span>Quyền</span>
              <span>{view?.permissionProfileId || '—'}</span>
            </div>
            <div className="kv">
              <span>Số lượt</span>
              <span>{row?.turnCount ?? '—'}</span>
            </div>
            <div className="kv">
              <span>Tạo lúc</span>
              <span>{dateTime(row?.createdAt)}</span>
            </div>
            {view?.lastTurn && (
              <div className="kv">
                <span>Lượt cuối</span>
                <span>{view.lastTurn.terminal}</span>
              </div>
            )}
            {view?.mode === 'live' && (
              <button
                className="btn small"
                onClick={() =>
                  setState({
                    modal: { kind: 'confirm', title: 'Tạo recap', body: 'Muse CLI sẽ gọi model để tóm tắt hoạt động gần đây (/recap). Thao tác này có tính vào mức sử dụng.', confirmLabel: 'Tạo recap', onConfirm: () => requestRecap() },
                  })
                }
              >
                Recap…
              </button>
            )}
          </>
        ) : (
          <p className="small muted">Chưa chọn session.</p>
        )}
      </section>
      {view?.todo && view.todo.length > 0 && (
        <section>
          <h3>Việc cần làm</h3>
          <ul className="todo">
            {view.todo.map((t, i) => (
              <li key={i} className={t.status}>
                <span className="todo-mark" aria-label={t.status === 'completed' ? 'xong' : t.status === 'inProgress' ? 'đang làm' : t.status === 'cancelled' ? 'đã huỷ' : 'chưa làm'}>
                  {t.status === 'completed' ? <IconCheck size={14} /> : t.status === 'inProgress' ? <IconChevron size={14} /> : t.status === 'cancelled' ? <IconX size={14} /> : <IconCircle size={12} />}
                </span>
                {t.status === 'inProgress' && t.activeForm ? t.activeForm : t.text}
              </li>
            ))}
          </ul>
        </section>
      )}
      {(subagents.length > 0 || workflows.length > 0) && (
        <section>
          <h3>Subagents & workflows</h3>
          <ul className="plain small">
            {subagents.map((s) => (
              <li key={s.itemId}>
                Subagent {s.role || ''} · {s.status}
              </li>
            ))}
            {workflows.map((w) => (
              <li key={w.itemId}>
                Workflow {w.entryId || ''} · {w.status}
              </li>
            ))}
          </ul>
        </section>
      )}
      {host.status === 'ready' && (
        <section>
          <h3>Muse CLI</h3>
          <div className="kv">
            <span>Phiên bản</span>
            <span>{host.init.serverInfo.version}</span>
          </div>
          <div className="kv">
            <span>Sandbox</span>
            <span>{host.init.sandboxAvailability || 'không rõ'}</span>
          </div>
          <div className="kv">
            <span>Lưu session</span>
            <span>{host.init.sessionDurability || 'durable'}</span>
          </div>
          <CliUpdateBox compact />
        </section>
      )}
    </>
  );
}

/**
 * Background work across every session open in Desktop (rows kept by the
 * store-level poller in tasks.ts: `task/list` of live views plus
 * backgrounded `toolCall` items of any view).
 */
export function TasksPanel() {
  const rows = useStore((s) => s.taskRows);
  const err = useStore((s) => s.taskError);
  const sessions = useStore((s) => s.sessions);
  const [tail, setTail] = useState<Record<string, string>>({});

  useEffect(() => {
    void refreshTasks();
  }, []);

  const peek = async (r: TaskRow) => {
    const res = await read<{ tail?: string }>('task/readTail', { sessionId: r.sessionId, taskId: r.taskId });
    setTail((x) => ({ ...x, [r.taskId]: res.ok ? res.result.tail || '(chưa có output)' : errorText(res.error) }));
  };

  return (
    <section className="tasks-panel">
      <div className="row between">
        <h3>Tác vụ nền</h3>
        <button className="btn tiny ghost" onClick={() => void refreshTasks()}>
          <IconRefresh size={13} /> Làm mới
        </button>
      </div>
      <p className="small muted">Tất cả session đang mở trên Desktop. Tự làm mới mỗi 5 giây.</p>
      {err && <div className="error-text small">{err}</div>}
      {rows.length === 0 && <p className="small muted">Không có tác vụ nền nào đang chạy.</p>}
      {rows.map((r) => (
        <div key={`${r.sessionId}|${r.taskId}`} className="task-card">
          <div className="task-row">
            <span className="ellipsis">
              <strong>{r.label}</strong> <span className="muted small">{r.startedAt ? relTime(r.startedAt) : ''}</span>
            </span>
            <span className="row gap-sm">
              {r.stoppable && (
                <button className="btn tiny ghost" onClick={() => void peek(r)}>
                  Output
                </button>
              )}
              {r.stoppable && (
                <button
                  className="btn tiny danger"
                  onClick={async () => {
                    const res = await act('task/stop', { commandId: uuidv7(), sessionId: r.sessionId, taskId: r.taskId });
                    if (!res.ok) toast(errorText(res.error), 'error');
                    void refreshTasks();
                  }}
                >
                  Dừng
                </button>
              )}
            </span>
          </div>
          {r.detail && <div className="small mono ellipsis">{r.detail}</div>}
          <div className="small muted ellipsis">{taskSessionTitle(sessions, r.sessionId)}</div>
          {tail[r.taskId] && <pre className="output">{tail[r.taskId]}</pre>}
        </div>
      ))}
      {rows.some((r) => r.stoppable) && (
        <button className="btn small danger" onClick={() => void stopAllTasks().then(refreshTasks)}>
          Dừng tất cả của session hiện tại (/stop)
        </button>
      )}
    </section>
  );
}

export function SidePanel() {
  const panel = useStore((s) => s.panel);
  const title = panel === 'usage' ? 'Mức sử dụng' : panel === 'status' ? 'Trạng thái' : 'Tác vụ nền';
  return (
    <aside className="sidepanel" aria-label={title}>
      <div className="sidepanel-head">
        <h2>{title}</h2>
        <button className="icon-btn" aria-label="Đóng" onClick={() => setState({ panel: null })}>
          <IconX />
        </button>
      </div>
      <div className="sidepanel-body">
        {panel === 'usage' && <UsagePanel />}
        {panel === 'status' && <StatusPanel />}
        {panel === 'tasks' && <TasksPanel />}
      </div>
    </aside>
  );
}
