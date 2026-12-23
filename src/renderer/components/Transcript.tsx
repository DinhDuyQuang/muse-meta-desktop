import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { Item } from '../../shared/msp/msp';
import { baseName, relTime, samePath, sessionTitle, untilTime } from '../format';
import { forkSession, openSession, seedComposer, unqueue, updatePrefs, useStore, type AutoTurn } from '../store';
import { KIND_LABEL } from '../auto-model';
import { splitContextBlock } from '../../shared/context-composer';
import { INTERNAL_KINDS, ItemView } from './ItemView';
import { Markdown } from './Markdown';
import { ApprovalPanel, UserInputPanel } from './Pending';
import { Mascot } from './Mascot';
import { IconCpu, IconPaperclip } from './Icons';
import { StatusChip } from './ui';
import { messageMenuItems, selectionItems, selectionTouching, useChatMenu } from './ChatMenu';

function AutoChip({ pick }: { pick: AutoTurn }) {
  const target = pick.applied && pick.modelId ? pick.modelId : `giữ model hiện tại${pick.modelId ? ` (${pick.modelId})` : ''}`;
  return (
    <div className="auto-chip">
      <StatusChip tone="accent" icon={<IconCpu size={13} />} title="Chế độ Tự động chọn model và mức suy luận cho lượt này (Cài đặt ▸ Model)">
        Tự động · {KIND_LABEL[pick.kind]} → {target} · {pick.effort}
      </StatusChip>
    </div>
  );
}

function UserMessage({ item, prevTurnId, sessionId, autoPick }: { item: Item; prevTurnId: string | null; sessionId: string; autoPick?: AutoTurn }) {
  const menu = useChatMenu();
  const raw = item.displayText || item.text || '';
  const { context, body } = splitContextBlock(raw);
  return (
    <div className={`msg user ${item.retracted ? 'retracted' : ''}`}>
      {menu.node}
      <div className="bubble" onContextMenu={(e) => menu.open(e, 'Menu tin nhắn', messageMenuItems(e.currentTarget, raw))}>
        {item.steered && <span className="pill">chèn giữa lượt</span>}
        {context && (
          <details className="ctx-collapse">
            <summary>Ngữ cảnh đính kèm (Cá nhân hoá)</summary>
            <pre className="ctx-body">{context}</pre>
          </details>
        )}
        <Markdown text={body} />
        {item.attachments && item.attachments.length > 0 && (
          <div className="small muted att-note">
            <IconPaperclip size={13} /> {item.attachments.length} ảnh
          </div>
        )}
      </div>
      {autoPick && <AutoChip pick={autoPick} />}
      <div className="msg-actions">
        <button
          className="btn tiny ghost"
          title={prevTurnId ? 'Tạo nhánh mới chứa hội thoại trước tin nhắn này, rồi đưa nội dung vào khung soạn để sửa (như /rewind)' : 'Đưa nội dung vào khung soạn'}
          onClick={async () => {
            if (prevTurnId) await forkSession(sessionId, prevTurnId);
            seedComposer(item.text || '');
          }}
        >
          {prevTurnId ? 'Rẽ nhánh & sửa' : 'Dùng lại'}
        </button>
      </div>
    </div>
  );
}

function Welcome() {
  const project = useStore((s) => s.project);
  const generalDir = useStore((s) => s.generalDir);
  const all = useStore((s) => s.sessions);
  const model = useStore((s) => s.draft.modelId);
  const isGeneral = !project || samePath(project, generalDir);
  const sessions = all.filter((s) => (!s.kind || s.kind === 'root') && samePath(s.workspaceRoot, project)).sort((a, b) => (b.lastActivityAt || b.updatedAt).localeCompare(a.lastActivityAt || a.updatedAt));
  if (isGeneral) {
    return (
      <div className="welcome">
        <Mascot />
        <h2>Cuộc trò chuyện mới</h2>
        <p className="muted">
          Trò chuyện chung không gắn vào dự án nào. Gõ yêu cầu bên dưới, <code>/</code> để xem lệnh và skills.
          {model ? ` Model cho session mới: ${model}.` : ''}
        </p>
      </div>
    );
  }
  return (
    <div className="welcome">
      <Mascot />
      <h2>{`Session mới trong ${baseName(project)}`}</h2>
      <p className="muted">
        Muse Code CLI thực thi mọi thứ trong đúng thư mục bạn chọn. Gõ yêu cầu bên dưới, <code>/</code> để xem lệnh và skills, <code>!lệnh</code> để chạy shell.
        {model ? ` Model cho session mới: ${model}.` : ''}
      </p>
      {sessions.length > 0 && (
        <div className="welcome-recent">
          <div className="label">Gần đây</div>
          {sessions.slice(0, 5).map((s) => (
            <button key={s.sessionId} className="welcome-row" onClick={() => void openSession(s.sessionId)}>
              <span className="ellipsis">{sessionTitle(s)}</span>
              <span className="muted small">{relTime(s.lastActivityAt || s.updatedAt)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Transcript() {
  const activeId = useStore((s) => s.activeId);
  const view = useStore((s) => (s.activeId ? s.views[s.activeId] : undefined));
  const showInternal = useStore((s) => s.prefs?.showInternalItems ?? false);
  const ref = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const menu = useChatMenu();
  // Elsewhere in the transcript (tool output, notes): only "Sao chép phần đã chọn", and only with a selection.
  const onContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    const items = selectionItems(selectionTouching(e.currentTarget));
    if (items.length) menu.open(e, 'Menu chọn chữ', items);
  };

  const rows = useMemo(() => {
    if (!view) return [];
    const out: Array<{ item: Item; prevTurnId: string | null }> = [];
    let lastTurn: string | null = null;
    let prevTurn: string | null = null;
    for (const id of view.order) {
      const it = view.items[id];
      if (!it) continue;
      if (it.turnId && it.turnId !== lastTurn) {
        prevTurn = lastTurn;
        lastTurn = it.turnId;
      }
      if (!showInternal && INTERNAL_KINDS.has(it.kind) && it.status !== 'failed') continue;
      if (!showInternal && it.kind === 'reminderChild') continue;
      out.push({ item: it, prevTurnId: it.kind === 'userMessage' ? prevTurn : null });
    }
    return out;
  }, [view, showInternal]);

  useEffect(() => {
    stick.current = true;
  }, [activeId]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  });

  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  if (!activeId) {
    return (
      <div className="transcript" ref={ref}>
        <Welcome />
      </div>
    );
  }

  return (
    <div className="transcript" ref={ref} onScroll={onScroll} onContextMenu={onContextMenu}>
      {menu.node}
      <div className="transcript-inner">
        {view?.loading && <div className="muted pad">Đang tải lịch sử từ Muse CLI…</div>}
        {view?.error && <div className="error-text pad">{view.error}</div>}
        {view?.historyNote && <div className="warn small pad">{view.historyNote}</div>}
        {view?.goal && (
          <div className="goal">
            <strong>Mục tiêu:</strong> {view.goal.objective} <span className="muted">· {view.goal.status} · {view.goal.percentComplete}%</span>
          </div>
        )}
        {rows.map(({ item, prevTurnId }) =>
          item.kind === 'userMessage' ? (
            <UserMessage key={item.itemId} item={item} prevTurnId={prevTurnId} sessionId={activeId} autoPick={item.turnId ? view?.autoPicks?.[item.turnId] : undefined} />
          ) : (
            <ItemView key={item.itemId} item={item} sessionId={activeId} />
          ),
        )}
        {view?.activeTurnId && !rows.some((r) => r.item.status === 'inProgress' && r.item.kind === 'agentMessage') && <div className="thinking">Muse đang làm việc…</div>}
        {view?.turnError && (
          <div className="turn-error">
            <strong>Lượt chat thất bại</strong> ({view.turnError.kind}): {view.turnError.message}
            {view.turnError.quota && <div className="small">Hết hạn mức · đặt lại sau {untilTime(view.turnError.quota.resetsAtMs)}</div>}
          </div>
        )}
        {view && view.queued.length > 0 && (
          <div className="queued">
            <div className="label">Đang xếp hàng</div>
            {view.queued.map((q) => (
              <div key={q.turnId} className="queued-row">
                <span className="ellipsis">{q.displayText || q.turnId}</span>
                <button className="btn tiny ghost" onClick={() => void unqueue(q.turnId)}>
                  Rút lại
                </button>
              </div>
            ))}
          </div>
        )}
        {view && <UserInputPanel view={view} />}
        {view && <ApprovalPanel view={view} />}
        {view && !view.loading && view.order.length > 0 && (
          <div className="transcript-tools">
            <label className="small muted">
              <input type="checkbox" checked={showInternal} onChange={(e) => void updatePrefs({ showInternalItems: e.target.checked })} /> Hiện tác vụ nội bộ (reminder, hook)
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
