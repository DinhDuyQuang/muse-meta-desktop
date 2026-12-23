import { useEffect, useState, type ReactNode } from 'react';
import type { CacheScopeRow, DbStatus, StorageGroup, StorageRow, StorageSummary } from '../../shared/ipc';
import { muse } from '../api';
import { bytes, dateTime } from '../format';
import { confirmAction, loadTrash, openPopup, setState, toast } from '../store';
import { Field, StatusChip } from './ui';
import { IconDatabase, IconFile, IconFolder, IconLibrary, IconRefresh, IconSpark, IconTrash } from './Icons';

/** How each group is presented (STORE-02). */
const GROUP_INFO: Record<StorageGroup, { label: string; desc: string; icon: ReactNode }> = {
  library: { label: 'Thư viện', desc: 'File bạn thêm vào Thư viện và ảnh thu nhỏ. Xoá từng file trong Thư viện.', icon: <IconLibrary size={16} /> },
  memory: { label: 'Memory', desc: 'Ghi nhớ dài hạn do bạn quản lý. Chưa có thao tác dọn.', icon: <IconSpark size={16} /> },
  rag: { label: 'RAG', desc: 'Chỉ mục tìm kiếm nội dung chat; xoá thì được tạo lại khi cần.', icon: <IconFile size={16} /> },
  cache: { label: 'Cache', desc: 'Dữ liệu đệm tạo lại được (tóm tắt, kết quả tạm). Không chứa file Thư viện, chat hay Memory.', icon: <IconFolder size={16} /> },
  trash: { label: 'Thùng rác', desc: 'Cuộc trò chuyện đã xoá, tự xoá vĩnh viễn sau 7 ngày.', icon: <IconTrash size={16} /> },
  temp: { label: 'File tạm', desc: 'File trung gian của các tác vụ; file đang dùng không bị xoá.', icon: <IconFolder size={16} /> },
  db: { label: 'Cơ sở dữ liệu', desc: 'Metadata của Muse Desktop và các bản sao lưu tự động.', icon: <IconDatabase size={16} /> },
};

const KIND_LABEL: Record<StorageRow['kind'], string> = { original: 'dữ liệu gốc', rebuildable: 'tái tạo được' };

/** The confirmation lists the first 50 items, then the rest as a count. */
const SHOWN = 50;

/** Opens a Thư viện / Thùng rác popup on top of the app (Settings closes). */
function openFromSettings(kind: 'library' | 'trash'): void {
  setState({ modal: null });
  openPopup(kind);
}

/** "Dọn…": reads the exact plan, confirms it item by item, then clears only those ids. */
async function confirmClear(row: StorageRow, after: () => void): Promise<void> {
  const label = GROUP_INFO[row.group].label;
  const plan = await muse.storage.plan(row.group);
  if (!plan.ok) {
    toast(plan.error || `Không dọn được ${label}.`, 'error');
    return;
  }
  if (!plan.items.length) {
    toast(`${label}: không có gì để dọn.`, 'info');
    return;
  }
  const details = plan.items.slice(0, SHOWN).map((i) => `${i.name} · ${bytes(i.bytes)}`);
  if (plan.items.length > SHOWN) details.push(`… và ${plan.items.length - SHOWN} mục khác`);
  const extra =
    row.group === 'trash'
      ? ' Các cuộc trò chuyện này bị xoá vĩnh viễn, không khôi phục được.'
      : row.group === 'temp'
        ? ' Tác vụ đang dùng không có trong danh sách và được giữ lại.'
        : ' Dữ liệu này được tạo lại khi cần.';
  confirmAction({
    title: `Dọn ${label}`,
    risk: 'write',
    danger: true,
    body: `Xoá ${plan.items.length} mục (${bytes(plan.bytes)}) trong ${row.path}.${extra} Chỉ các mục trong danh sách bị xoá; Thư viện, cuộc trò chuyện, Memory và cơ sở dữ liệu không bị đụng tới.`,
    details,
    confirmLabel: `Dọn ${label}`,
    onConfirm: async () => {
      const r = await muse.storage.clear(row.group, plan.items.map((i) => i.id));
      if (r.error) toast(r.error, 'error');
      else if (r.failed.length) toast(`Đã xoá ${r.removed.length} mục (${bytes(r.bytes)}); ${r.failed.length} mục không xoá được: ${r.failed[0].error}`, 'error');
      else toast(`Đã dọn ${label}: ${r.removed.length} mục, ${bytes(r.bytes)}.`, 'ok');
      if (row.group === 'trash') void loadTrash();
      after();
    },
  });
}

function GroupCard({ row, onChanged }: { row: StorageRow; onChanged: () => void }) {
  const info = GROUP_INFO[row.group];
  const head = `storage-${row.group}`;
  return (
    <section className={`storage-card kind-${row.kind}`} aria-labelledby={head} data-group={row.group}>
      <header className="storage-card-head">
        <span className="storage-card-icon" aria-hidden="true">
          {info.icon}
        </span>
        <h4 id={head}>{info.label}</h4>
        <span className={`pill storage-kind ${row.kind}`}>{KIND_LABEL[row.kind]}</span>
      </header>
      <div className="storage-size">
        <strong data-testid={`storage-bytes-${row.group}`}>{bytes(row.bytes)}</strong>
        <span className="muted small">{row.files === 1 ? '1 file' : `${row.files} file`}</span>
      </div>
      <p className="small muted storage-desc">{info.desc}</p>
      <code className="small path-code storage-path" title={row.path}>
        {row.path}
      </code>
      {!row.exists && <span className="small muted">Chưa có dữ liệu.</span>}
      <div className="storage-actions">
        {row.clearable && (
          <button type="button" className="btn tiny" disabled={!row.files} title={!row.files ? 'Không có gì để dọn' : undefined} onClick={() => void confirmClear(row, onChanged)}>
            Dọn…
          </button>
        )}
        {row.group === 'library' && (
          <button type="button" className="btn tiny ghost" onClick={() => openFromSettings('library')}>
            Mở Thư viện
          </button>
        )}
        {row.group === 'trash' && (
          <button type="button" className="btn tiny ghost" onClick={() => openFromSettings('trash')}>
            Mở Thùng rác
          </button>
        )}
      </div>
    </section>
  );
}

/** DB card: schema version, integrity, backups; backup now, export a copy, run integrity_check. */
function DbCard({ row, db, onStatus }: { row?: StorageRow; db: DbStatus; onStatus: (d: DbStatus) => void }) {
  const [busy, setBusy] = useState<null | 'backup' | 'export' | 'integrity'>(null);
  const run = async (kind: 'backup' | 'export' | 'integrity') => {
    setBusy(kind);
    try {
      if (kind === 'backup') {
        const r = await muse.db.backupNow();
        onStatus(r.status);
        setState({ db: r.status });
        toast(r.ok ? 'Đã sao lưu cơ sở dữ liệu.' : r.error || 'Không sao lưu được.', r.ok ? 'ok' : 'error');
      } else if (kind === 'export') {
        const r = await muse.storage.exportDb();
        if (!r.canceled) toast(r.ok ? `Đã xuất bản sao lưu: ${r.details?.[0] ?? ''}` : r.error || 'Không xuất được.', r.ok ? 'ok' : 'error');
      } else {
        const d = await muse.storage.integrity();
        onStatus(d);
        setState({ db: d });
        toast(d.integrity === 'ok' ? 'Kiểm tra toàn vẹn: ok.' : `Kiểm tra toàn vẹn: ${d.integrity ?? 'không chạy được'}`, d.integrity === 'ok' ? 'ok' : 'error');
      }
    } finally {
      setBusy(null);
    }
  };
  const newest = db.backups[0];
  const ok = db.state === 'ok';
  return (
    <section className="storage-card storage-db kind-original" aria-labelledby="storage-db" data-group="db">
      <header className="storage-card-head">
        <span className="storage-card-icon" aria-hidden="true">
          <IconDatabase size={16} />
        </span>
        <h4 id="storage-db">{GROUP_INFO.db.label}</h4>
        <span className="pill storage-kind original">{KIND_LABEL.original}</span>
      </header>
      <div className="storage-size">
        <strong data-testid="storage-bytes-db">{bytes(row?.bytes ?? db.sizeBytes)}</strong>
        <span className="muted small">{row ? `${row.files} file, gồm ${db.backups.length} bản sao lưu` : `${db.backups.length} bản sao lưu`}</span>
      </div>
      <p className="small muted storage-desc">{GROUP_INFO.db.desc} Không dọn được ở đây.</p>
      <code className="small path-code storage-path" title={db.path}>
        {db.path}
      </code>
      <div className="storage-db-facts">
        <Field label="Trạng thái">
          <StatusChip tone={ok ? 'ok' : 'warn'}>{ok ? 'Đang hoạt động' : 'Lỗi'}</StatusChip>
        </Field>
        <Field label="Phiên bản schema">
          <span className="small">
            {db.version} / {db.latest}
          </span>
        </Field>
        <Field label="Toàn vẹn (integrity_check)">
          <span role="status" aria-atomic="true">
            <StatusChip tone={db.integrity === 'ok' ? 'ok' : db.integrity ? 'warn' : 'neutral'}>
              <span data-testid="storage-integrity">{db.integrity ?? 'chưa kiểm tra'}</span>
            </StatusChip>
          </span>
        </Field>
        <Field label="Bản sao lưu mới nhất">
          <span className="small">{newest ? `${dateTime(newest.at)} · ${bytes(newest.bytes)}` : 'Chưa có'}</span>
        </Field>
      </div>
      {db.message && (
        <p className="small error-text" role="alert">
          {db.message}
        </p>
      )}
      <div className="storage-actions">
        <button type="button" className="btn tiny" disabled={!!busy || !ok} aria-busy={busy === 'backup'} onClick={() => void run('backup')}>
          Sao lưu ngay
        </button>
        <button type="button" className="btn tiny" disabled={!!busy || !ok} aria-busy={busy === 'export'} onClick={() => void run('export')}>
          Xuất bản sao lưu…
        </button>
        <button type="button" className="btn tiny" disabled={!!busy} aria-busy={busy === 'integrity'} onClick={() => void run('integrity')}>
          Kiểm tra toàn vẹn
        </button>
      </div>
    </section>
  );
}

/**
 * Settings ▸ Lưu trữ (STORE-02): one card per group of Muse Desktop's own
 * data, with its size, whether it is the user's data or can be rebuilt, and
 * cleanup that always lists exactly what goes before confirming.
 */
/** Per-project & general-chat cache scopes (CACHE-01). */
function CacheScopesSection({ scopes, onChanged }: { scopes: CacheScopeRow[]; onChanged: () => void }) {
  if (!scopes.length) return null;
  const refresh = async (s: CacheScopeRow) => {
    const r = await muse.cache.refreshSummary(s.root, s.label);
    if (r.ok) {
      toast(`Đã cập nhật tóm tắt cho ${s.label}.`, 'ok');
      onChanged();
    } else toast(r.error || 'Không tạo được tóm tắt.', 'error');
  };
  const clear = (s: CacheScopeRow) => {
    confirmAction({
      title: `Dọn cache: ${s.label}`,
      body: `Xoá ${bytes(s.bytes)} cache tóm tắt của "${s.label}". Không ảnh hưởng tới dự án khác, Thư viện, Memory hay lịch sử chat.`,
      confirmLabel: 'Dọn cache này',
      danger: true,
      risk: 'write',
      onConfirm: async () => {
        const r = await muse.cache.clearScope(s.scopeId);
        if (r.ok) {
          toast(`Đã dọn cache của ${s.label}.`, 'ok');
          onChanged();
        } else toast(r.error || 'Không dọn được cache.', 'error');
      },
    });
  };
  return (
    <div className="storage-cache-scopes" data-testid="cache-scopes">
      <h4 className="settings-sub">Cache theo dự án &amp; Chat chung (tóm tắt tất định, không tốn quota)</h4>
      <div className="mem-list">
        {scopes.map((s) => (
          <div key={s.scopeId} className="mem-card" data-scope-id={s.scopeId}>
            <div className="row between gap-sm">
              <div className="row gap-sm">
                <strong>{s.label}</strong>
                <span className="pill">{bytes(s.bytes)}</span>
                {s.stale && <span className="pill">Cũ</span>}
              </div>
              <span className="small muted">{s.summary ? `Tạo lúc ${dateTime(s.summary.generatedAt)}` : 'Chưa có tóm tắt'}</span>
            </div>
            <div className="row gap-sm">
              <button type="button" className="btn tiny" onClick={() => void refresh(s)}>
                {s.summary ? 'Cập nhật tóm tắt' : 'Tạo tóm tắt'}
              </button>
              <button type="button" className="btn tiny ghost" disabled={!s.files} onClick={() => clear(s)}>
                Dọn cache này
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function StorageTab() {
  const [snap, setSnap] = useState<StorageSummary | null>(null);
  const [scopes, setScopes] = useState<CacheScopeRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const load = async () => {
    setLoading(true);
    setFailed(null);
    try {
      const [s, sc] = await Promise.all([muse.storage.summary(), muse.cache.list()]);
      setSnap(s);
      setScopes(sc);
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const rows = snap?.rows ?? [];
  const total = rows.reduce((n, r) => n + r.bytes, 0);
  const dbRow = rows.find((r) => r.group === 'db');
  return (
    <>
      <div className="row between">
        <p className="small muted storage-total" role="status" aria-atomic="true">
          {loading && !snap ? 'Đang đo dung lượng…' : snap ? `Tổng cộng ${bytes(total)} trong thư mục dữ liệu của Muse Desktop, không nằm trong dự án nào.` : ''}
        </p>
        <button type="button" className="btn tiny ghost" disabled={loading} aria-busy={loading} onClick={() => void load()}>
          <IconRefresh size={13} /> Làm mới
        </button>
      </div>
      {(failed || snap?.error) && (
        <div className="error-text small" role="alert">
          Không đọc được dung lượng: {failed || snap?.error}{' '}
          <button type="button" className="btn tiny" onClick={() => void load()}>
            Thử lại
          </button>
        </div>
      )}
      {snap && (
        <div className="storage-grid">
          {rows
            .filter((r) => r.group !== 'db')
            .map((r) => (
              <GroupCard key={r.group} row={r} onChanged={() => void load()} />
            ))}
          <DbCard row={dbRow} db={snap.db} onStatus={(db) => setSnap((s) => (s ? { ...s, db } : s))} />
        </div>
      )}
      {snap && <CacheScopesSection scopes={scopes} onChanged={() => void load()} />}
    </>
  );
}
