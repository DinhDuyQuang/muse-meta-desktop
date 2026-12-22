import { useEffect, useRef, useState, type ReactNode } from 'react';
import { act } from '../api';
import { CLI_SUBCOMMANDS, SLASH_COMMANDS, type CommandInfo } from '../commands';
import { renameSession, setState, toast, useStore, errorText, type ConfirmSpec, type ModalState } from '../store';
import { RISK_LABEL, type Risk } from '../../shared/audit';
import { Markdown } from './Markdown';
import { Settings } from './Settings';
import { Profile } from './Profile';
import { Segmented } from './ui';
import { IconAlert, IconEdit, IconInfo, IconSearch, IconSpark, IconTerminal, IconX } from './Icons';
import { matchesAll } from '../format';
import { useCapability } from '../capabilities';

export function Modal({ title, children, onClose, wide, footer, className = '' }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean; footer?: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    // Only the topmost dialog (a confirmation above Settings) closes on Escape.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const all = document.querySelectorAll('.modal');
      if (all[all.length - 1] === ref.current) closeRef.current();
    };
    document.addEventListener('keydown', onKey);
    // Focus the dialog once on open (not on every render, which would steal focus from inputs).
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Đóng" onClick={onClose}>
            <IconX />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

const close = () => setState({ modal: null });
const closeConfirm = () => setState({ confirm: null });

const RISK_ICON: Record<Risk, ReactNode> = {
  read: <IconInfo size={14} />,
  write: <IconEdit size={14} />,
  execute: <IconTerminal size={14} />,
  deploy: <IconAlert size={14} />,
};

/**
 * confirmAction(spec): the one confirmation dialog for risky actions. Shows
 * the risk (icon + text), what the action may do, warnings, provenance and
 * the config diff; focus starts on Huỷ; an `acknowledge` box must be ticked
 * before the confirm button turns on. Rendered above any open dialog.
 */
function ConfirmDialog({ spec }: { spec: ConfirmSpec }) {
  const [busy, setBusy] = useState(false);
  const [ack, setAck] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => cancelRef.current?.focus(), []);
  const blocked = busy || (!!spec.acknowledge && !ack);
  return (
    <Modal
      title={spec.title}
      onClose={closeConfirm}
      className="confirm-modal"
      footer={
        <>
          <button className="btn" ref={cancelRef} onClick={closeConfirm} disabled={busy}>
            Huỷ
          </button>
          <button
            className={`btn ${spec.danger ? 'danger' : 'primary'}`}
            disabled={blocked}
            onClick={async () => {
              setBusy(true);
              try {
                closeConfirm();
                await spec.onConfirm();
              } finally {
                setBusy(false);
              }
            }}
          >
            {spec.confirmLabel}
          </button>
        </>
      }
    >
      {(spec.risk || spec.usesModel) && (
        <div className="confirm-badges">
          {spec.risk && (
            <span className={`risk-badge risk-${spec.risk}`}>
              {RISK_ICON[spec.risk]} {RISK_LABEL[spec.risk]}
            </span>
          )}
          {spec.usesModel && (
            <span className="risk-badge risk-model">
              <IconSpark size={14} /> Dùng model, tính vào mức sử dụng
            </span>
          )}
        </div>
      )}
      <p>{spec.body}</p>
      {spec.warnings && spec.warnings.length > 0 && (
        <ul className="confirm-warnings" aria-label="Cảnh báo">
          {spec.warnings.map((w, i) => (
            <li key={i}>
              <IconAlert size={14} />
              <span>{w}</span>
            </li>
          ))}
        </ul>
      )}
      {spec.permissions && spec.permissions.length > 0 && (
        <section className="confirm-section">
          <h3>Sau khi áp dụng</h3>
          <ul className="detail-list">
            {spec.permissions.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </section>
      )}
      {spec.provenance && spec.provenance.length > 0 && (
        <section className="confirm-section">
          <h3>Nguồn gốc</h3>
          <dl className="confirm-kv small">
            {spec.provenance.map(([k, v]) => (
              <div key={k} className="confirm-kv-row">
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {spec.details && spec.details.length > 0 && (
        <ul className="detail-list">
          {spec.details.map((d, i) => (
            <li key={i}>
              <code>{d}</code>
            </li>
          ))}
        </ul>
      )}
      {spec.diff && spec.diff.some((l) => l.op !== ' ') && (
        <section className="confirm-section">
          <h3>Thay đổi</h3>
          <pre className="confirm-diff" aria-label="Thay đổi cấu hình">
            {spec.diff.map((l, i) => (
              <div key={i} className={l.op === '+' ? 'add' : l.op === '-' ? 'del' : 'ctx'}>
                {l.op} {l.text}
              </div>
            ))}
          </pre>
        </section>
      )}
      {spec.acknowledge && (
        <label className="check confirm-ack">
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> {spec.acknowledge}
        </label>
      )}
    </Modal>
  );
}

function Rename() {
  const m = useStore((s) => s.modal);
  const [name, setName] = useState(m && m.kind === 'rename' ? m.current : '');
  if (!m || m.kind !== 'rename') return null;
  const submit = async () => {
    if (!name.trim()) return;
    if (await renameSession(m.sessionId, name.trim())) close();
  };
  return (
    <Modal
      title="Đổi tên session"
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            Huỷ
          </button>
          <button className="btn primary" onClick={() => void submit()} disabled={!name.trim()}>
            Lưu tên
          </button>
        </>
      }
    >
      <p className="small muted">Ghi tên vào log session thông qua Muse CLI (session/rename), giống /rename trong TUI.</p>
      <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void submit()} />
    </Modal>
  );
}

function Recap() {
  const m = useStore((s) => s.modal);
  const recaps = useStore((s) => s.recaps);
  if (!m || m.kind !== 'recap') return null;
  const r = recaps[m.commandId];
  return (
    <Modal
      title={r?.title || 'Recap'}
      onClose={close}
      footer={
        !r ? (
          <button
            className="btn"
            onClick={async () => {
              await act('recap/cancel', { commandId: m.commandId, sessionId: m.sessionId });
              close();
            }}
          >
            Huỷ recap
          </button>
        ) : undefined
      }
    >
      {!r && <p className="muted">Đang tạo recap…</p>}
      {r?.outcome === 'completed' && r.text && <Markdown text={r.text} />}
      {r && r.outcome !== 'completed' && <p className="error-text">Recap không hoàn tất: {r.outcome}{r.reason ? ` (${r.reason})` : ''}</p>}
    </Modal>
  );
}

function Feedback() {
  const m = useStore((s) => s.modal);
  const activeId = useStore((s) => s.activeId);
  const hostReady = useStore((s) => s.host.status === 'ready');
  const support = useCapability('feedback/submit');
  const blocked = !hostReady ? 'Muse CLI chưa sẵn sàng.' : support.available ? '' : support.reason;
  const [cls, setCls] = useState<'bug' | 'badResult' | 'goodResult' | 'other'>(m && m.kind === 'feedback' ? m.classification || 'other' : 'other');
  const [note, setNote] = useState('');
  const [withFiles, setWithFiles] = useState(false);
  const [attach, setAttach] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!m || m.kind !== 'feedback') return null;
  const canAttach = (cls === 'bug' || cls === 'badResult') && !!activeId && withFiles;
  const submit = async () => {
    setBusy(true);
    const r = await act<{ outcome: string; bundlePath: string; cause?: string }>('feedback/submit', {
      classification: cls,
      note,
      withFiles,
      ...(activeId ? { sessionId: activeId } : {}),
      ...(canAttach && attach ? { attachSessionRecord: true } : {}),
    });
    setBusy(false);
    if (!r.ok) return toast(errorText(r.error), 'error');
    toast(`Phản hồi: ${r.result.outcome}${r.result.cause ? ' — ' + r.result.cause : ''}`, r.result.outcome === 'uploaded' || r.result.outcome === 'recorded' ? 'ok' : 'info');
    close();
  };
  return (
    <Modal
      title="Gửi phản hồi cho đội Muse"
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            Huỷ
          </button>
          <button className="btn primary" disabled={busy || !note.trim() || !!blocked} title={blocked || undefined} onClick={() => void submit()}>
            Gửi
          </button>
        </>
      }
    >
      {blocked && (
        <p className="error-text small" role="status">
          {blocked}
        </p>
      )}
      <p className="small muted">Gửi qua Muse CLI (feedback/submit), dùng cùng cơ chế đồng ý và ẩn dữ liệu như /feedback trong TUI. Không dùng model.</p>
      <div className="field">
        <span>Loại</span>
        <Segmented
          label="Loại phản hồi"
          value={cls}
          onChange={setCls}
          options={[
            { value: 'bug', label: 'Lỗi' },
            { value: 'badResult', label: 'Kết quả chưa tốt' },
            { value: 'goodResult', label: 'Kết quả tốt' },
            { value: 'other', label: 'Khác' },
          ]}
        />
      </div>
      <label className="field">
        <span>Nội dung</span>
        <textarea className="input" rows={5} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <label className="check">
        <input type="checkbox" checked={withFiles} onChange={(e) => setWithFiles(e.target.checked)} /> Đồng ý đính kèm file chẩn đoán
      </label>
      <label className="check">
        <input type="checkbox" checked={attach} disabled={!canAttach} onChange={(e) => setAttach(e.target.checked)} /> Đính kèm bản ghi session hiện tại (chỉ cho Lỗi / Kết quả chưa tốt)
      </label>
    </Modal>
  );
}

const COVERAGE_LABEL: Record<string, string> = { ui: 'Trên Desktop', prompt: 'Gửi như prompt', terminal: 'Qua terminal', na: 'Riêng TUI' };

/** Text a help search matches against for one command row. */
function commandText(c: CommandInfo): string {
  const name = c.name.startsWith('muse') ? c.name : '/' + c.name;
  return [name, c.name, ...(c.aliases || []).map((a) => '/' + a), c.args || '', c.desc, c.where, COVERAGE_LABEL[c.coverage], c.usesModel ? 'dùng model' : ''].join(' ');
}

interface Shortcut {
  /** Plain text used for search. */
  text: string;
  node: ReactNode;
}

const SHORTCUTS: Shortcut[] = [
  { text: 'Enter gửi', node: <><kbd>Enter</kbd> gửi tin nhắn</> },
  { text: 'Shift Enter xuống dòng', node: <><kbd>Shift</kbd>+<kbd>Enter</kbd> xuống dòng</> },
  { text: 'Esc dừng lượt đang chạy', node: <><kbd>Esc</kbd> dừng lượt đang chạy</> },
  { text: 'Ctrl T tab mới session mới', node: <><kbd>Ctrl</kbd>+<kbd>T</kbd> tab mới</> },
  { text: 'Ctrl W đóng tab', node: <><kbd>Ctrl</kbd>+<kbd>W</kbd> đóng tab · chuột giữa trên tab cũng đóng tab</> },
  { text: 'Ctrl Tab chuyển tab Ctrl 1 9 tới tab', node: <><kbd>Ctrl</kbd>+<kbd>Tab</kbd> chuyển tab · <kbd>Ctrl</kbd>+<kbd>1</kbd>…<kbd>9</kbd> tới tab</> },
  { text: 'chuột phải trên tab thêm lựa chọn', node: <>Chuột phải trên tab để có thêm lựa chọn</> },
  { text: 'Delete xoá session thùng rác chọn nhiều để xoá', node: <>Chọn session trong sidebar rồi bấm <kbd>Delete</kbd> để xoá (vào Thùng rác) · menu <kbd>⋯</kbd> của dự án ▸ "Chọn nhiều để xoá"</> },
  { text: '/ gợi ý lệnh skills mũi tên Tab', node: <><kbd>/</kbd> gợi ý lệnh và skills (<kbd>↑</kbd>/<kbd>↓</kbd>, <kbd>Tab</kbd>)</> },
  { text: '!lệnh chạy shell trong workspace', node: <><kbd>!lệnh</kbd> chạy shell trong workspace</> },
  { text: 'Ctrl V dán ảnh kéo thả ảnh đính kèm', node: <><kbd>Ctrl</kbd>+<kbd>V</kbd> hoặc kéo thả để đính kèm ảnh vào khung chat</> },
];

function CommandTable({ rows }: { rows: CommandInfo[] }) {
  return (
    <table className="table">
      <thead>
        <tr>
          <th>Lệnh</th>
          <th>Chức năng</th>
          <th>Trên Desktop</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((c) => (
          <tr key={c.name}>
            <td>
              <code>{c.name.startsWith('muse') ? c.name : '/' + c.name}</code>
              {c.aliases && <div className="small muted">{c.aliases.map((a) => '/' + a).join(' ')}</div>}
            </td>
            <td>
              {c.desc}
              {c.usesModel && <span className="pill">dùng model</span>}
            </td>
            <td>
              <span className={`pill cov-${c.coverage}`}>{COVERAGE_LABEL[c.coverage]}</span> <span className="small">{c.where}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Help() {
  const m = useStore((s) => s.modal);
  const [q, setQ] = useState('');
  if (!m || m.kind !== 'help') return null;
  const keys = SHORTCUTS.filter((k) => matchesAll(k.text, q));
  const slash = SLASH_COMMANDS.filter((c) => matchesAll(commandText(c), q));
  const cli = CLI_SUBCOMMANDS.filter((c) => matchesAll(commandText(c), q));
  const total = keys.length + slash.length + cli.length;
  return (
    <Modal title="Trợ giúp" onClose={close} wide className="help-modal">
      <div className="search help-search" role="search">
        <IconSearch />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && q) {
              e.stopPropagation();
              setQ('');
            }
          }}
          placeholder="Tìm lệnh, phím tắt hoặc chức năng (vd. fork, đổi tên, model, xoá)"
          aria-label="Tìm trong trợ giúp"
        />
        {q && (
          <button className="icon-btn tiny" aria-label="Xoá tìm kiếm" onClick={() => setQ('')}>
            <IconX size={12} />
          </button>
        )}
      </div>
      {q.trim() && (
        <p className="small muted" aria-live="polite">
          {total ? `${total} kết quả` : 'Không tìm thấy mục nào. Thử từ khác, ví dụ "tab", "skill" hoặc "terminal".'}
        </p>
      )}
      {keys.length > 0 && (
        <>
          <h3>Phím tắt</h3>
          <ul className="plain small help-keys">
            {keys.map((k) => (
              <li key={k.text}>{k.node}</li>
            ))}
          </ul>
        </>
      )}
      {slash.length > 0 && (
        <>
          <h3>Lệnh trong TUI và vị trí trên Desktop</h3>
          <CommandTable rows={slash} />
        </>
      )}
      {cli.length > 0 && (
        <>
          <h3>Lệnh CLI</h3>
          <CommandTable rows={cli} />
        </>
      )}
      <p className="small muted">Bạn luôn có thể chạy muse trực tiếp trong CMD/PowerShell. Desktop dùng chung cấu hình và session với CLI.</p>
      <button className="btn" onClick={() => setState({ modal: { kind: 'feedback' } })}>
        Gửi phản hồi…
      </button>
    </Modal>
  );
}

function MainModal({ kind }: { kind: NonNullable<ModalState>['kind'] }) {
  // Exactly one dialog mounted at a time, so each starts from fresh state.
  switch (kind) {
    case 'settings':
      return <Settings />;
    case 'profile':
      return <Profile />;
    case 'rename':
      return <Rename />;
    case 'recap':
      return <Recap />;
    case 'feedback':
      return <Feedback />;
    case 'help':
      return <Help />;
    default:
      return null;
  }
}

export function Modals() {
  const kind = useStore((s) => s.modal?.kind);
  const confirm = useStore((s) => s.confirm);
  return (
    <>
      {kind && <MainModal kind={kind} />}
      {/* Keyed by spec so a new confirmation starts unticked. */}
      {confirm && <ConfirmDialog key={confirmKey(confirm)} spec={confirm} />}
    </>
  );
}

const specKeys = new WeakMap<ConfirmSpec, number>();
let nextSpecKey = 0;
function confirmKey(spec: ConfirmSpec): number {
  let k = specKeys.get(spec);
  if (k === undefined) specKeys.set(spec, (k = ++nextSpecKey));
  return k;
}
