import { useEffect, useState } from 'react';
import type { Item } from '../../shared/msp/msp';
import { muse, read } from '../api';
import { duration, prettyJson } from '../format';
import { speak, speakingIdNow, stopSpeaking, useSpeakingId } from '../speech';
import { errorText, toast } from '../store';
import { stepState } from '../workflows';
import { Markdown } from './Markdown';
import { MediaPreview } from './MediaPreview';
import { messageMenuItems, useChatMenu } from './ChatMenu';
import { IconCheck, IconChevron, IconCopy, IconGlobe, IconSpeaker, IconStop, IconWorkflow, IconX } from './Icons';

const STATUS_LABEL: Record<string, string> = {
  inProgress: 'đang chạy',
  completed: 'xong',
  failed: 'lỗi',
  cancelled: 'đã huỷ',
  rejected: 'bị từ chối',
  timedOut: 'hết giờ',
  succeeded: 'xong',
  running: 'đang chạy',
  skipped: 'bỏ qua',
  pending: 'chờ',
};

function StatusPill({ status }: { status: string }) {
  const icon =
    status === 'completed' || status === 'succeeded' ? <IconCheck size={11} /> : status === 'inProgress' || status === 'running' ? <span className="pill-spin" aria-hidden="true" /> : status === 'failed' || status === 'rejected' || status === 'timedOut' ? <IconX size={11} /> : null;
  return (
    <span className={`pill ${status}`}>
      {icon}
      {STATUS_LABEL[status] || status}
    </span>
  );
}

function Collapsible({ head, children, defaultOpen = false, className = '' }: { head: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean; className?: string }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={`collapsible ${open ? 'open' : ''} ${className}`}>
      <button className="collapsible-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <IconChevron size={14} className="chev" />
        {head}
      </button>
      {open && <div className="collapsible-body">{children}</div>}
    </div>
  );
}

function FullOutput({ item, sessionId }: { item: Item; sessionId: string }) {
  const [text, setText] = useState<string | null>(null);
  const ref = item.outputRef;
  if (!ref || ref.availability !== 'available') return null;
  if (text !== null) return <pre className="output">{text}</pre>;
  return (
    <button
      className="btn tiny ghost"
      onClick={async () => {
        const r = await read<{ content: string; encoding: string; eof: boolean }>('item/readOutput', { sessionId, itemId: item.itemId, outputRef: ref.id, lengthBytes: 512 * 1024 });
        if (!r.ok) return toast(errorText(r.error), 'error');
        setText(r.result.encoding === 'utf8' ? r.result.content + (r.result.eof ? '' : '\n… (còn nữa)') : '[dữ liệu nhị phân]');
      }}
    >
      Xem toàn bộ output ({Math.round(ref.byteLen / 1024)} KB)
    </button>
  );
}

/** "Đọc to" / "Dừng đọc" with the Windows voices (Vietnamese when installed). */
function ReadAloud({ id, text }: { id: string; text: string }) {
  const speaking = useSpeakingId() === id;
  // Leaving the reply (tab change, unmount) stops reading it.
  useEffect(() => () => {
    if (speakingIdNow() === id) stopSpeaking();
  }, [id]);
  const label = speaking ? 'Dừng đọc' : 'Đọc to';
  return (
    <button
      className={`icon-btn tiny ${speaking ? 'on' : ''}`}
      title={label}
      aria-label={label}
      aria-pressed={speaking}
      onClick={async () => {
        if (speaking) return stopSpeaking();
        if (!(await speak(id, text))) toast('Windows chưa có giọng đọc; cài trong Settings ▸ Time & language ▸ Speech.', 'error');
      }}
    >
      {speaking ? <IconStop size={13} /> : <IconSpeaker size={13} />}
    </button>
  );
}

function toolTitle(item: Item): string {
  const l = item.displayLabel;
  if (l) return item.status === 'inProgress' ? l.active : item.status === 'completed' ? l.done : l.neutral;
  return item.tool || 'tool';
}

function toolArgSummary(item: Item): string {
  if (!item.args) return '';
  try {
    const a = JSON.parse(item.args);
    const v = a.command ?? a.path ?? a.file_path ?? a.query ?? a.url ?? a.pattern;
    if (typeof v === 'string') return v.replace(/\s+/g, ' ').slice(0, 140);
  } catch {
    /* model may emit almost-JSON */
  }
  return '';
}

function AgentMessage({ item, sessionId }: { item: Item; sessionId: string }) {
  const menu = useChatMenu();
  return (
    <div className={`msg agent ${item.messagePhase === 'commentary' ? 'commentary' : ''}`} onContextMenu={(e) => menu.open(e, 'Menu tin nhắn', messageMenuItems(e.currentTarget, item.text || ''))}>
      {menu.node}
      <Markdown text={item.text || ''} streaming={item.status === 'inProgress'} />
      {item.status === 'inProgress' && <span className="cursor-blink" aria-hidden="true" />}
      {item.cutOff && <div className="warn small">Phản hồi bị ngắt giữa chừng.</div>}
      {item.status !== 'inProgress' && item.text && <MediaPreview sessionId={sessionId} text={item.text} />}
      {item.status !== 'inProgress' && item.text && (
        <div className="msg-actions">
          <button className="icon-btn tiny" title="Copy" aria-label="Copy" onClick={() => void muse.shell.copy(item.text || '')}>
            <IconCopy size={13} />
          </button>
          <ReadAloud id={`${sessionId}|${item.itemId}`} text={item.text} />
        </div>
      )}
    </div>
  );
}

export function ItemView({ item, sessionId }: { item: Item; sessionId: string }) {
  switch (item.kind) {
    case 'userMessage':
      // Rendered by Transcript (needs turn context for rewind).
      return null;
    case 'agentMessage':
      return <AgentMessage item={item} sessionId={sessionId} />;
    case 'reasoning': {
      const summary = (item.summary || []).filter(Boolean).join('\n\n') || item.text || '';
      if (!summary) return item.status === 'inProgress' ? <div className="thinking">Đang suy luận…</div> : null;
      return (
        <Collapsible className="reasoning" head={<span className="muted">{item.status === 'inProgress' ? 'Đang suy luận…' : 'Suy luận'}</span>}>
          <Markdown text={summary} streaming={item.status === 'inProgress'} />
        </Collapsible>
      );
    }
    case 'toolCall': {
      const summary = toolArgSummary(item);
      // CHAT-05: paths in the arguments and result, plus the images the tool returned to the model.
      const visible = item.status === 'completed' && Array.isArray(item.modelVisibleContent) ? item.modelVisibleContent : [];
      const toolImages = visible.filter((c) => c.type === 'image' && c.outputRef?.availability === 'available' && c.outputRef.id).map((c) => ({ itemId: item.itemId, ref: c.outputRef!.id, path: c.path || '' }));
      const mediaText = item.status === 'completed' ? [item.args || '', item.visibleOutput || '', ...visible.map((c) => (c.path ? `"${c.path}"` : ''))].join('\n') : '';
      return (
        <>
        <Collapsible
          className={`tool ${item.status}`}
          head={
            <>
              <span className="tool-name">{toolTitle(item)}</span>
              {summary && <span className="tool-arg ellipsis">{summary}</span>}
              {item.patchSummary && (
                <span className="diffstat">
                  <span className="add">+{item.patchSummary.added}</span> <span className="del">-{item.patchSummary.removed}</span>
                </span>
              )}
              {item.background && <span className="pill">nền</span>}
              <StatusPill status={item.status} />
            </>
          }
        >
          {item.statusLine && <div className="small muted">{item.statusLine}</div>}
          {item.args && (
            <>
              <div className="label">Tham số</div>
              <pre className="output">{prettyJson(item.args)}</pre>
            </>
          )}
          {item.visibleOutput && (
            <>
              <div className="label">Kết quả</div>
              <pre className="output">{item.visibleOutput}</pre>
            </>
          )}
          {item.truncated && <FullOutput item={item} sessionId={sessionId} />}
          {item.failureReason && <div className="error-text small">{item.failureReason}</div>}
        </Collapsible>
        {(mediaText || toolImages.length > 0) && <MediaPreview sessionId={sessionId} text={mediaText} toolImages={toolImages} />}
        </>
      );
    }
    case 'userShell':
      return (
        <Collapsible
          defaultOpen
          className={`tool shell ${item.status}`}
          head={
            <>
              <span className="tool-name">$ {item.commandText}</span>
              {typeof item.exitCode === 'number' && <span className="pill">exit {item.exitCode}</span>}
              <StatusPill status={item.status} />
            </>
          }
        >
          {item.visibleOutput && <pre className="output">{item.visibleOutput}</pre>}
          {item.truncated && <FullOutput item={item} sessionId={sessionId} />}
        </Collapsible>
      );
    case 'subagent':
      return (
        <div className={`card subagent ${item.status}`}>
          <div className="card-head">
            <strong>Subagent{item.role ? ` · ${item.role}` : ''}</strong>
            <StatusPill status={item.status} />
            {item.durationMs ? <span className="muted small">{duration(item.durationMs)}</span> : null}
          </div>
          {item.objective && <div className="small">{item.objective}</div>}
          {item.result?.summary && (
            <Collapsible head={<span className="muted small">Kết quả</span>}>
              <Markdown text={item.result.text || item.result.summary} />
            </Collapsible>
          )}
          {item.failureReason && <div className="error-text small">{item.failureReason}</div>}
        </div>
      );
    case 'workflow': {
      const children = Array.isArray(item.children) ? item.children : [];
      const states = children.map(stepState);
      const done = states.filter((s) => s === 'done' || s === 'failed').length;
      return (
        <div className={`card workflow ${item.status}`}>
          <div className="card-head">
            <IconWorkflow size={15} />
            <strong>Workflow{item.entryId ? ` · ${item.entryId}` : ''}</strong>
            {item.paused && <span className="pill">tạm dừng</span>}
            <StatusPill status={item.status} />
            {children.length > 0 && <span className="muted small">{done}/{children.length} bước</span>}
          </div>
          {children.length > 0 && (
            <>
              <div className="steps" role="img" aria-label={`${done}/${children.length} bước xong`}>
                {children.map((c, i) => (
                  <i key={`${c.childId}-${c.attempt}`} className={states[i]} title={`${c.label || c.childId}: ${c.status}`} />
                ))}
              </div>
              <ul className="small plain step-list">
                {children.map((c, i) => (
                  <li key={`${c.childId}-${c.attempt}`} className={states[i]}>
                    <StatusPill status={states[i] === 'failed' ? 'failed' : c.status} /> {c.label || c.childId}
                    {c.durationMs ? <span className="muted"> · {duration(c.durationMs)}</span> : null}
                  </li>
                ))}
              </ul>
            </>
          )}
          {item.finalSummary && <Markdown text={item.finalSummary} />}
          {item.message && <div className="small muted">{item.message}</div>}
        </div>
      );
    }
    case 'compaction':
      return (
        <div className="divider">
          <span>
            Nén ngữ cảnh{item.outcome ? `: ${item.outcome}` : item.status === 'inProgress' ? '…' : ''}
            {item.tokensBefore && item.tokensAfter ? ` (${item.tokensBefore.toLocaleString()} → ${item.tokensAfter.toLocaleString()} tokens)` : ''}
          </span>
        </div>
      );
    case 'sideChat':
      return <div className="internal small">Side chat đã mở{item.sideSessionId ? ` (${item.sideSessionId.slice(0, 8)})` : ''}</div>;
    case 'webSearch':
      return (
        <div className="internal small">
          <IconGlobe size={13} /> {item.fallbackText || 'Tìm kiếm web'} · {STATUS_LABEL[item.status] || item.status}
        </div>
      );
    case 'reminderChild':
    case 'hookRun':
    case 'monitorFeed':
      return (
        <div className={`internal small ${item.status === 'failed' ? 'failed' : ''}`} title={item.failureReason || ''}>
          {item.kind === 'hookRun' ? `Hook ${item.event || ''} ${item.label || ''}` : item.kind === 'reminderChild' ? `Reminder: ${item.reminderAgentId || ''}` : item.monitorDescription || item.fallbackText}
          {' · '}
          {STATUS_LABEL[item.status] || item.status}
        </div>
      );
    default:
      // Unknown kinds: MSP requires generic rendering (kind + status + fallbackText).
      return (
        <div className="internal small">
          [{item.kind}] {item.fallbackText || ''} · {STATUS_LABEL[item.status] || item.status}
        </div>
      );
  }
}

export const INTERNAL_KINDS = new Set(['reminderChild', 'hookRun', 'monitorFeed']);
