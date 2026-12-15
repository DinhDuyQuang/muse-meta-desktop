import { baseName, compact, dateTime, sessionTitle, untilTime, usageLevel, usageLimits } from '../format';
import { ensureLive, openInTerminal, setExplorerOpen, setState, useStore, type Panel } from '../store';
import { IconBranch, IconFiles, IconFolder, IconGauge, IconInfo, IconTasks, IconTerminal } from './Icons';
import { StatusChip } from './ui';

export function Header() {
  const activeId = useStore((s) => s.activeId);
  const row = useStore((s) => (s.activeId ? s.sessions.find((x) => x.sessionId === s.activeId) : undefined));
  const view = useStore((s) => (s.activeId ? s.views[s.activeId] : undefined));
  const project = useStore((s) => s.project);
  const projectBranch = useStore((s) => s.projectBranch);
  const usage = useStore((s) => s.usage);
  const panel = useStore((s) => s.panel);
  const explorerOpen = useStore((s) => s.prefs?.explorerOpen ?? true);

  const firstPrompt = view ? view.order.map((k) => view.items[k]).find((i) => i?.kind === 'userMessage')?.text : undefined;
  const workspace = row?.workspaceRoot || project;
  const branch = view?.branch ?? row?.branch ?? (activeId ? null : projectBranch);
  const ctx = view?.contextUsage;
  const ctxPct = ctx?.windowTokens ? Math.min(100, Math.round((ctx.usedTokens / ctx.windowTokens) * 100)) : null;
  const limits = usageLimits(usage);

  const toggle = (p: Panel) => setState((s) => ({ panel: s.panel === p ? null : p }));

  return (
    <header className="header">
      <div className="header-main">
        <div className="header-title">
          <h1 className="ellipsis">{activeId ? sessionTitle(row?.name || row?.title || row?.firstUserPrompt ? row : { firstUserPrompt: firstPrompt }) : 'Session mới'}</h1>
          {activeId && view && (
            <StatusChip tone={view.mode === 'live' ? (view.activeTurnId ? 'accent' : 'ok') : 'neutral'} title={view.mode === 'live' ? 'Session đang được nạp trên host của Desktop' : 'Đang xem chỉ đọc (session/read). Gửi tin nhắn để tiếp tục session.'}>
              {view.mode === 'live' ? (view.activeTurnId ? 'đang chạy' : 'đang mở') : 'chỉ đọc'}
            </StatusChip>
          )}
        </div>
        <div className="header-sub">
          {workspace ? (
            <span className="ellipsis header-ws" title={workspace}>
              <IconFolder size={13} /> {baseName(workspace)}
            </span>
          ) : (
            <span className="muted">Chưa chọn thư mục</span>
          )}
          {branch && (
            <span className="chip" title="Nhánh git">
              <IconBranch size={13} /> {branch}
            </span>
          )}
        </div>
      </div>
      <div className="header-actions">
        {ctx && (
          <button className="meter" title={`Ngữ cảnh: ${ctx.usedTokens.toLocaleString()} / ${ctx.windowTokens?.toLocaleString() ?? '∞'} tokens (${ctx.pressure})`} onClick={() => toggle('usage')}>
            <span className="meter-label">Ngữ cảnh</span>
            <span className={`meter-bar ${ctx.pressure}`}>
              <span style={{ width: `${ctxPct ?? 0}%` }} />
            </span>
            <span className="meter-val">{ctxPct !== null ? `${ctxPct}%` : compact(ctx.usedTokens)}</span>
          </button>
        )}
        {limits.length > 0 && (
          <button
            className="meter"
            title={
              'Mức dùng gói (lần quan sát gần nhất của Muse CLI)\n' +
              limits.map((l) => `${l.label}: đã dùng ${l.usedPercent}% · ${l.stale ? 'đã qua thời điểm đặt lại' : `đặt lại sau ${untilTime(l.resetsAtMs)} (${dateTime(l.resetsAtMs)})`}`).join('\n')
            }
            onClick={() => toggle('usage')}
          >
            {limits.map((l) => (
              <span key={l.key} className={`meter-seg ${l.stale ? 'stale' : ''}`}>
                <span className="meter-label">{l.short}</span>
                <span className={`meter-bar short ${usageLevel(l.usedPercent)}`}>
                  <span style={{ width: `${l.stale ? 0 : Math.min(100, l.usedPercent)}%` }} />
                </span>
                <span className="meter-val">{l.stale ? '—' : `${l.usedPercent}%`}</span>
              </span>
            ))}
          </button>
        )}
        <button className={`icon-btn ${panel === 'usage' ? 'on' : ''}`} title="Mức sử dụng (/usage)" aria-label="Mức sử dụng" onClick={() => toggle('usage')}>
          <IconGauge />
        </button>
        <button className={`icon-btn ${panel === 'status' ? 'on' : ''}`} title="Trạng thái (/status)" aria-label="Trạng thái" onClick={() => toggle('status')}>
          <IconInfo />
        </button>
        <button className={`icon-btn ${panel === 'tasks' ? 'on' : ''}`} title="Tác vụ nền (/tasks)" aria-label="Tác vụ nền" onClick={() => toggle('tasks')}>
          <IconTasks />
        </button>
        <button className="icon-btn" title="Mở session này trong terminal (muse resume)" aria-label="Mở trong terminal" onClick={() => void openInTerminal(activeId)}>
          <IconTerminal />
        </button>
        <button
          className={`icon-btn ${explorerOpen ? 'on' : ''}`}
          title={`${explorerOpen ? 'Ẩn' : 'Hiện'} File Explorer (Ctrl+Shift+E)`}
          aria-label="File Explorer"
          aria-pressed={explorerOpen}
          onClick={() => setExplorerOpen(!explorerOpen)}
        >
          <IconFiles />
        </button>
        {activeId && view?.mode === 'read' && (
          <button className="btn small" onClick={() => void ensureLive(activeId)} title="Nạp session trên host của Desktop (giống muse resume)">
            Tiếp tục session
          </button>
        )}
      </div>
    </header>
  );
}
