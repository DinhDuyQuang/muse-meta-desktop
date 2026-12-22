import { useEffect, useMemo, useState } from 'react';
import type { AnalysisVersion, LibraryFilter, LibraryItem, LibraryKind, LibrarySize, LibrarySource } from '../../shared/ipc';
import { bytes, relTime } from '../format';
import { partFor } from '../../shared/attachments';
import {
  addLibraryFiles,
  addLibraryFromDialog,
  closePopup,
  confirmAnalyze,
  confirmRemoveLibraryItem,
  confirmReplaceLibraryContent,
  loadAnalysis,
  loadLibrary,
  pickFromLibrary,
  renameLibraryItem,
  setLibraryTags,
  useStore,
} from '../store';
import { IconAudio, IconCheck, IconFile, IconImage, IconLibrary, IconPlus, IconRefresh, IconSearch, IconSpark, IconTag, IconTrash, IconVideo, IconX } from './Icons';

/** Blob of a Library item served by main (images/videos only). */
export const libraryUrl = (id: string) => `muse-media://library/${id}`;
/** PNG thumbnail of a Library image. */
export const thumbUrl = (id: string) => `muse-media://thumb/${id}`;

/** Types the muse-media://library route serves for preview (src/main/media.ts LIBRARY_TYPES). */
const PREVIEW_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/bmp', 'video/mp4', 'video/webm', 'video/quicktime']);
export const canPreview = (item: LibraryItem) => PREVIEW_TYPES.has(item.mime);

export const KIND_LABEL: Record<LibraryKind, string> = { image: 'Ảnh', video: 'Video', audio: 'Âm thanh', document: 'Tài liệu', other: 'Loại khác' };
const SOURCE_LABEL: Record<LibrarySource, string> = { import: 'Thêm từ máy', drop: 'Kéo thả', paste: 'Dán', attach: 'Đính kèm trong chat' };
const SIZE_LABEL: Record<LibrarySize, string> = { small: 'Dưới 1 MB', medium: '1–10 MB', large: 'Trên 10 MB' };
const SINCE: Array<{ id: string; label: string; days: number }> = [
  { id: 'day', label: '24 giờ qua', days: 1 },
  { id: 'week', label: '7 ngày qua', days: 7 },
  { id: 'month', label: '30 ngày qua', days: 30 },
];

export function KindIcon({ kind, size = 16 }: { kind: LibraryKind; size?: number }) {
  if (kind === 'image') return <IconImage size={size} />;
  if (kind === 'video') return <IconVideo size={size} />;
  if (kind === 'audio') return <IconAudio size={size} />;
  return <IconFile size={size} />;
}

/** Thumbnail of a card: the PNG thumbnail, else the image itself, else the kind icon. */
export function LibraryThumb({ item }: { item: LibraryItem }) {
  const [broken, setBroken] = useState(false);
  const src = item.hasThumb ? thumbUrl(item.id) : item.kind === 'image' && canPreview(item) ? libraryUrl(item.id) : null;
  if (!src || broken)
    return (
      <span className={`lib-thumb kind-${item.kind}`} aria-hidden="true">
        <KindIcon kind={item.kind} size={28} />
      </span>
    );
  return (
    <span className="lib-thumb">
      <img src={src} alt={item.name} loading="lazy" decoding="async" draggable={false} onError={() => setBroken(true)} />
    </span>
  );
}

function TagsEditor({ item }: { item: LibraryItem }) {
  const [draft, setDraft] = useState('');
  const add = async () => {
    const t = draft.trim();
    if (!t) return;
    if (item.tags.some((x) => x.toLowerCase() === t.toLowerCase())) {
      setDraft('');
      return;
    }
    if (await setLibraryTags(item, [...item.tags, t])) setDraft('');
  };
  return (
    <div className="lib-tags">
      <span className="lib-label">Tag</span>
      <ul className="lib-tag-list" aria-label="Tag của file">
        {item.tags.map((t) => (
          <li key={t} className="chip lib-tag">
            <IconTag size={12} />
            <span>{t}</span>
            <button type="button" className="icon-btn tiny" aria-label={`Bỏ tag ${t}`} onClick={() => void setLibraryTags(item, item.tags.filter((x) => x !== t))}>
              <IconX size={11} />
            </button>
          </li>
        ))}
        {!item.tags.length && <li className="muted small">Chưa có tag</li>}
      </ul>
      <form
        className="lib-inline"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input className="input small" value={draft} maxLength={32} onChange={(e) => setDraft(e.target.value)} placeholder="Thêm tag…" aria-label="Thêm tag" />
        <button type="submit" className="btn small" disabled={!draft.trim()}>
          Thêm
        </button>
      </form>
    </div>
  );
}

const STATUS_LABEL: Record<AnalysisVersion['status'], string> = { running: 'Đang chạy', done: 'Xong', failed: 'Lỗi' };
const STATUS_PILL: Record<AnalysisVersion['status'], string> = { running: 'running', done: 'completed', failed: 'failed' };

function versionFacts(v: AnalysisVersion): string {
  return [v.modelId, v.cliVersion && `CLI ${v.cliVersion}`, relTime(v.completedAt || v.createdAt)].filter(Boolean).join(' · ');
}

/**
 * Analysis of a Library file (LIB-03): the current version, "Đang phân tích…",
 * a stale badge once the content changed, and every older version. Running
 * an analysis always goes through the model confirmation (confirmAnalyze).
 */
function AnalysisPanel({ item }: { item: LibraryItem }) {
  const h = useStore((s) => s.analyses[item.id]);
  const hostReady = useStore((s) => s.host.status === 'ready');
  useEffect(() => {
    void loadAnalysis(item.id);
  }, [item.id, item.sha256]);
  const part = partFor(item);
  const running = h?.running ?? null;
  const cur = h?.current ?? null;
  const again = !!h?.versions.length;
  const why = !part.ok ? part.reason : !hostReady ? 'Muse CLI chưa sẵn sàng.' : running ? 'Đang phân tích file này.' : undefined;
  return (
    <section className="lib-analysis" aria-labelledby={`lib-analysis-${item.id}`} aria-busy={!!running}>
      <div className="lib-analysis-head">
        <h3 id={`lib-analysis-${item.id}`} className="lib-label">
          Phân tích
        </h3>
        {cur && <span className="pill">Phiên bản {cur.version}</span>}
        {cur?.stale && (
          <span className="pill stale" title="Nội dung file đã đổi sau khi phân tích bản này.">
            Cũ: file đã đổi
          </span>
        )}
        <div className="grow" />
        <button type="button" className="btn small" disabled={!!why} title={why} onClick={() => confirmAnalyze(item)}>
          <IconSpark size={14} /> {again ? 'Phân tích lại' : 'Phân tích'}
        </button>
      </div>
      {!part.ok && <p className="muted small">{part.reason}</p>}
      {running && (
        <p className="lib-analysis-running small" role="status" aria-atomic="true">
          <span className="pill-spin" aria-hidden="true" /> Đang phân tích… (phiên bản {running.version})
        </p>
      )}
      {h?.error && (
        <p className="error-text small" role="alert">
          Không đọc được lịch sử phân tích: {h.error}
        </p>
      )}
      {cur ? (
        <>
          <div className="lib-analysis-body" aria-label={`Bản phân tích hiện hành, phiên bản ${cur.version}`}>
            {cur.content}
          </div>
          <p className="muted small">{versionFacts(cur)}</p>
        </>
      ) : (
        !running && part.ok && <p className="muted small">Chưa có bản phân tích nào. Phân tích chỉ chạy khi bạn bấm nút và xác nhận.</p>
      )}
      {!!h?.versions.length && (
        <details className="lib-analysis-history">
          <summary>Lịch sử phân tích ({h.versions.length})</summary>
          <ol aria-label="Các phiên bản phân tích">
            {h.versions.map((v) => (
              <li key={v.id} data-version={v.version} data-status={v.status}>
                <div className="lib-analysis-row">
                  <strong>Phiên bản {v.version}</strong>
                  <span className={`pill ${STATUS_PILL[v.status]}`}>{STATUS_LABEL[v.status]}</span>
                  {v.stale && <span className="pill stale">Cũ</span>}
                  {v.id === cur?.id && <span className="pill">Hiện hành</span>}
                  <span className="muted small">{versionFacts(v)}</span>
                </div>
                {v.error && <p className="error-text small">{v.error}</p>}
                {v.status === 'done' && v.id !== cur?.id && v.content && (
                  <details className="lib-analysis-old">
                    <summary>Xem nội dung</summary>
                    <div className="lib-analysis-body">{v.content}</div>
                  </details>
                )}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

function Preview({ item, onRemoved }: { item: LibraryItem; onRemoved: () => void }) {
  const [name, setName] = useState(item.name);
  useEffect(() => setName(item.name), [item.id, item.name]);
  const added = new Date(item.createdAt);
  return (
    <aside className="lib-preview" aria-label={`Xem trước: ${item.name}`}>
      <div className="lib-media">
        {item.kind === 'image' && canPreview(item) ? (
          <img src={libraryUrl(item.id)} alt={item.name} />
        ) : item.kind === 'video' && canPreview(item) ? (
          <video src={libraryUrl(item.id)} controls preload="metadata" aria-label={`Video ${item.name}`} />
        ) : (
          <span className={`lib-media-icon kind-${item.kind}`} aria-hidden="true">
            <KindIcon kind={item.kind} size={40} />
          </span>
        )}
      </div>
      <form
        className="lib-inline"
        onSubmit={(e) => {
          e.preventDefault();
          void renameLibraryItem(item, name);
        }}
      >
        <input className="input small lib-name-input" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} aria-label="Tên file" />
        <button type="submit" className="btn small" disabled={!name.trim() || name.trim() === item.name}>
          Đổi tên
        </button>
      </form>
      <dl className="lib-meta">
        <dt>Loại</dt>
        <dd>
          {KIND_LABEL[item.kind]} · <span className="mono">{item.mime}</span>
        </dd>
        <dt>Dung lượng</dt>
        <dd>{bytes(item.size)}</dd>
        <dt>Ngày thêm</dt>
        <dd>
          <time dateTime={item.createdAt} title={added.toLocaleString('vi-VN')}>
            {relTime(item.createdAt)}
          </time>
        </dd>
        <dt>Nguồn</dt>
        <dd>{SOURCE_LABEL[item.source]}</dd>
        <dt>SHA-256</dt>
        <dd className="mono" title={item.sha256}>
          {item.sha256.slice(0, 16)}…
        </dd>
        <dt>Đang dùng</dt>
        <dd>{item.refs ? `${item.refs} lượt chat` : 'Chưa gửi trong chat nào'}</dd>
      </dl>
      <TagsEditor item={item} />
      <AnalysisPanel item={item} />
      <div className="lib-actions">
        <button type="button" className="btn small" onClick={() => confirmReplaceLibraryContent(item)}>
          <IconRefresh size={14} /> Thay file…
        </button>
        <button
          type="button"
          className="btn small danger"
          disabled={item.refs > 0}
          title={item.refs > 0 ? `File đang được ${item.refs} lượt chat dùng nên không xoá được.` : undefined}
          onClick={() => confirmRemoveLibraryItem(item, onRemoved)}
        >
          <IconTrash size={14} /> Xoá
        </button>
        {item.refs > 0 && <span className="muted small">Đang được {item.refs} lượt chat dùng, không xoá được.</span>}
      </div>
    </aside>
  );
}

/**
 * "Thư viện" popup body (LIB-01): files kept in Muse Desktop's data folder,
 * outside every project. Thêm file… (dialog in main) or drop files here; the
 * same content is stored once. Search by name, filter by kind, date, tag and
 * size; preview images and videos; rename, tag, delete (refused while a chat
 * references the file).
 */
export function LibraryView({ picker = false }: { picker?: boolean }) {
  const open = useStore((s) => s.popup === (picker ? 'libraryPick' : 'library'));
  const lib = useStore((s) => s.library);
  // Picker mode ("Từ Thư viện…" of the composer): several items, only what the CLI can take.
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => {
    if (open && picker) setPicked([]);
  }, [open, picker]);
  const togglePick = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const selectAdded = (items: LibraryItem[]) => {
    if (picker) {
      const ok = items.filter((i) => partFor(i).ok).map((i) => i.id);
      setPicked((p) => [...p, ...ok.filter((id) => !p.includes(id))]);
    } else if (items[0]) setSelected(items[0].id);
  };
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<LibraryKind | ''>('');
  const [since, setSince] = useState('');
  const [tag, setTag] = useState('');
  const [size, setSize] = useState<LibrarySize | ''>('');
  const [selected, setSelected] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);

  const filtered = !!(q.trim() || kind || since || tag || size);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      const days = SINCE.find((s) => s.id === since)?.days;
      const f: LibraryFilter = {
        ...(q.trim() ? { q: q.trim() } : {}),
        ...(kind ? { kind } : {}),
        ...(days ? { since: new Date(Date.now() - days * 86_400_000).toISOString() } : {}),
        ...(tag ? { tag } : {}),
        ...(size ? { size } : {}),
      };
      void loadLibrary(f);
    }, 150);
    return () => clearTimeout(t);
  }, [open, q, kind, since, tag, size]);

  const item = useMemo(() => lib.items.find((i) => i.id === selected) ?? null, [lib.items, selected]);
  const clear = () => {
    setQ('');
    setKind('');
    setSince('');
    setTag('');
    setSize('');
  };
  const pick = async () => {
    setBusy(true);
    try {
      selectAdded(await addLibraryFromDialog());
    } finally {
      setBusy(false);
    }
  };
  const onDrop = async (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (!files.length) return;
    setBusy(true);
    try {
      selectAdded(await addLibraryFiles(files));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`library ${dragging ? 'dragging' : ''}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => void onDrop(e)}
    >
      <div className="lib-bar" role="search">
        <label className="search lib-search">
          <IconSearch size={15} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo tên…" aria-label="Tìm trong Thư viện" />
        </label>
        <select className="input small" value={kind} onChange={(e) => setKind(e.target.value as LibraryKind | '')} aria-label="Loại file">
          <option value="">Mọi loại</option>
          {(Object.keys(KIND_LABEL) as LibraryKind[]).map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
        <select className="input small" value={since} onChange={(e) => setSince(e.target.value)} aria-label="Ngày thêm">
          <option value="">Mọi lúc</option>
          {SINCE.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <select className="input small" value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Tag" disabled={!lib.tags.length && !tag}>
          <option value="">Mọi tag</option>
          {lib.tags.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select className="input small" value={size} onChange={(e) => setSize(e.target.value as LibrarySize | '')} aria-label="Dung lượng">
          <option value="">Mọi dung lượng</option>
          {(Object.keys(SIZE_LABEL) as LibrarySize[]).map((k) => (
            <option key={k} value={k}>
              {SIZE_LABEL[k]}
            </option>
          ))}
        </select>
        <button type="button" className="icon-btn" aria-label="Làm mới Thư viện" title="Làm mới" disabled={lib.loading} onClick={() => void loadLibrary()}>
          <IconRefresh size={15} />
        </button>
        <button type="button" className="btn small primary" disabled={busy} onClick={() => void pick()}>
          <IconPlus size={14} /> Thêm file…
        </button>
      </div>
      <p className="muted small lib-note" role="status" aria-atomic="true">
        {busy
          ? 'Đang thêm file…'
          : lib.loaded
            ? `${lib.items.length} file${filtered ? ' khớp bộ lọc' : ''} · lưu trong thư mục dữ liệu của Muse Desktop, không nằm trong dự án nào`
            : 'Đang tải…'}
      </p>

      {lib.error && (
        <div className="error-text small history-error" role="alert">
          Không đọc được Thư viện: {lib.error}{' '}
          <button type="button" className="btn small" onClick={() => void loadLibrary()}>
            Thử lại
          </button>
        </div>
      )}

      <div className={`lib-body ${picker ? 'picker' : ''}`}>
        <div className="lib-grid-wrap">
          {lib.loaded && !lib.items.length && !lib.error && (
            <div className="trash-empty lib-empty">
              <span className="trash-empty-icon" aria-hidden="true">
                <IconLibrary size={22} />
              </span>
              {filtered ? (
                <>
                  <strong>Không có file nào khớp bộ lọc</strong>
                  <button type="button" className="btn small" onClick={clear}>
                    Xoá bộ lọc
                  </button>
                </>
              ) : (
                <>
                  <strong>Thư viện trống</strong>
                  <span className="muted small">Bấm "Thêm file…" hoặc kéo thả file vào đây. Cùng một nội dung chỉ được lưu một lần.</span>
                </>
              )}
            </div>
          )}
          {lib.items.length > 0 && (
            <ul className="lib-grid" aria-label={picker ? 'Chọn file để đính kèm' : 'File trong Thư viện'}>
              {lib.items.map((i) => {
                const sendable = picker ? partFor(i) : null;
                const on = picker ? picked.includes(i.id) : i.id === selected;
                return (
                  <li key={i.id}>
                    <button
                      type="button"
                      className={`lib-card ${on ? 'on' : ''}`}
                      aria-pressed={on}
                      data-item={i.id}
                      disabled={!!sendable && !sendable.ok}
                      title={sendable && !sendable.ok ? sendable.reason : undefined}
                      onClick={() => (picker ? togglePick(i.id) : setSelected(i.id))}
                    >
                      <LibraryThumb item={i} />
                      <span className="lib-card-name" title={i.name}>
                        {i.name}
                      </span>
                      <span className="lib-card-sub">{sendable && !sendable.ok ? 'Không gửi được trong chat' : `${bytes(i.size)} · ${relTime(i.createdAt)}`}</span>
                      {on && picker && (
                        <span className="lib-check" aria-hidden="true">
                          <IconCheck size={13} />
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {picker ? null : item ? (
          <Preview item={item} onRemoved={() => setSelected(null)} />
        ) : (
          <aside className="lib-preview empty" aria-label="Xem trước">
            <span className="muted small">Chọn một file để xem trước, đổi tên, gắn tag hoặc xoá.</span>
          </aside>
        )}
      </div>
      {picker && (
        <div className="lib-pick-bar">
          <span className="muted small" role="status">
            {picked.length ? `Đã chọn ${picked.length} file` : 'Chọn ảnh hoặc video để đính kèm; file đã ở Thư viện không phải tải lại.'}
          </span>
          <div className="grow" />
          <button type="button" className="btn small" onClick={closePopup}>
            Huỷ
          </button>
          <button
            type="button"
            className="btn small primary"
            disabled={!picked.length}
            onClick={() => pickFromLibrary(picked.map((id) => lib.items.find((i) => i.id === id)).filter((i): i is LibraryItem => !!i))}
          >
            Đính kèm ({picked.length})
          </button>
        </div>
      )}
      {dragging && (
        <div className="lib-drop" aria-hidden="true">
          <IconPlus size={22} />
          Thả file để thêm vào Thư viện
        </div>
      )}
    </div>
  );
}
