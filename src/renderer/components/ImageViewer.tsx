import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ImageChain, ImageNode, ImageVersion } from '../../shared/ipc';
import { editableImageType, imageEditSupport, MAX_EDIT_PROMPT } from '../../shared/image-edit';
import { muse } from '../api';
import { baseName } from '../format';
import { clampPan, fitScale, stepScale, zoomAt, type ZoomView } from '../image-zoom';
import { closeLightbox, confirmImageEdit, toast, useStore } from '../store';
import { Dialog } from './Dialog';
import { IconCopy, IconDownload, IconFit, IconInfo, IconMinus, IconPlus, IconRestore } from './Icons';

/**
 * The image viewer (CHAT-03): zoom (wheel, +/−), pan (drag, arrows), "Vừa
 * khung" (0) and actual size (1), copy and save, the versions of the image
 * (its original and every edit, from the app database) and "Chỉnh sửa", which
 * sends one turn with the image attached once the user confirmed. The
 * original is shown from Desktop's copy, so going back always shows it as it
 * was, whatever an edit turn wrote.
 */

const STATUS_LABEL: Record<ImageVersion['status'], string> = { running: 'Đang sửa…', done: 'Xong', noResult: 'Không có ảnh mới', failed: 'Lỗi' };
const PAN_STEP = 48;

/** 'original' or the id of a version. */
type Pick = string;

function pickFor(chain: ImageChain | null, path: string): Pick {
  const k = path.replace(/\\/g, '/').toLowerCase();
  const v = chain?.versions.find((e) => e.result && e.result.path.replace(/\\/g, '/').toLowerCase() === k);
  return v ? v.version.id : 'original';
}

export function ImageViewer() {
  const box = useStore((s) => s.lightbox);
  if (!box) return null;
  return <Viewer key={`${box.sessionId}|${box.file.path}`} sessionId={box.sessionId} path={box.file.path} url={box.file.url} />;
}

function Viewer({ sessionId, path, url }: { sessionId: string; path: string; url: string }) {
  const rev = useStore((s) => s.imageEditsRev);
  const caps = useStore((s) => s.caps);
  const busy = useStore((s) => !!s.views[sessionId]?.activeTurnId);
  const [chain, setChain] = useState<ImageChain | null>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const [request, setRequest] = useState('');
  const count = useRef(-1);

  useEffect(() => {
    let gone = false;
    void muse.imageVersions.chain(sessionId, path).then((c) => {
      if (gone) return;
      const n = c?.versions.length ?? 0;
      const added = count.current >= 0 && n > count.current;
      count.current = n;
      setChain(c);
      // First load: the image the user clicked. A new edit of this chain: show it (its status while it runs).
      setPick((cur) => (cur === null ? pickFor(c, path) : added && c ? c.versions[n - 1].version.id : cur));
      if (added) setRequest('');
    });
    return () => {
      gone = true;
    };
  }, [sessionId, path, rev]);

  const entry = pick && pick !== 'original' ? chain?.versions.find((e) => e.version.id === pick) : undefined;
  const node: ImageNode | null = entry ? entry.result : chain ? chain.original : { path, url, copyOf: null };
  const label = entry ? `Bản ${chain!.versions.indexOf(entry) + 1}` : chain ? 'Bản gốc' : '';
  const shownPath = node?.path ?? entry?.version.sourcePath ?? path;
  const name = baseName(shownPath);

  const copy = async () => {
    if (!node) return;
    const r = node.copyOf ? await muse.imageVersions.copySource(node.copyOf) : await muse.media.copyImage(sessionId, node.path);
    if (r.ok) toast('Đã sao chép ảnh vào clipboard.', 'ok');
    else toast(`Không sao chép được ảnh: ${r.error}`, 'error');
  };
  const save = async () => {
    if (!node) return;
    const r = node.copyOf ? await muse.imageVersions.saveSource(node.copyOf) : await muse.media.saveAs(sessionId, node.path);
    if (r.canceled) return;
    if (r.ok) toast(`Đã lưu: ${r.path}`, 'ok');
    else toast(`Không lưu được: ${r.error}`, 'error');
  };
  const decodable = !!node && /\.(png|jpe?g)$/i.test(node.path);

  const support = imageEditSupport(caps);
  const editing = chain?.versions.some((e) => e.version.status === 'running');
  const editable = !!node && !!editableImageType(node.path);
  const blocked = !support.ok
    ? null
    : !node
      ? 'Chọn một bản có ảnh để sửa.'
      : !editable
        ? 'Chỉ sửa được ảnh PNG, JPEG, GIF hoặc WebP.'
        : editing
          ? 'Đang có một lượt sửa ảnh này.'
          : busy
            ? 'Cuộc trò chuyện đang có lượt chạy, hãy chờ xong.'
            : null;

  return (
    <Dialog title={label ? `${name} · ${label}` : name} open onClose={closeLightbox} size="lg" className="lightbox">
      <div className="lb">
        <div className="lb-main">
          {node ? (
            <Stage key={node.url} node={node} name={name} onCopy={decodable ? copy : undefined} onSave={save} onOriginal={entry ? () => setPick('original') : undefined} />
          ) : (
            <div className="lb-stage lb-empty" role="status">
              <p>{entry?.version.status === 'running' ? 'Muse đang sửa ảnh…' : entry?.version.error || 'Bản này không có ảnh.'}</p>
              {entry && (
                <button type="button" className="btn small" onClick={() => setPick('original')}>
                  <IconRestore size={14} /> Về bản gốc
                </button>
              )}
            </div>
          )}
        </div>
        <aside className="lb-side" aria-label="Phiên bản và chỉnh sửa">
          {chain && (
            <section className="lb-section">
              <h3>Phiên bản</h3>
              <ol className="lb-versions">
                <li>
                  <VersionButton current={pick === 'original'} thumb={chain.original.url} title="Bản gốc" sub={baseName(chain.original.path)} onClick={() => setPick('original')} />
                </li>
                {chain.versions.map((e, i) => (
                  <li key={e.version.id}>
                    <VersionButton
                      current={pick === e.version.id}
                      thumb={e.result?.url ?? null}
                      title={`Bản ${i + 1}`}
                      status={e.version.status}
                      sub={e.version.prompt}
                      onClick={() => setPick(e.version.id)}
                    />
                  </li>
                ))}
              </ol>
              {entry?.version.sourceChanged && (
                <p className="lb-note warn small">File gốc trong thư mục làm việc đã đổi trong lượt sửa. "Bản gốc" vẫn là bản Desktop giữ lại lúc bắt đầu sửa.</p>
              )}
            </section>
          )}
          <section className="lb-section">
            <h3>Chỉnh sửa</h3>
            {support.ok ? (
              <form
                className="lb-edit"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (node && !blocked && request.trim()) confirmImageEdit(sessionId, node.path, request);
                }}
              >
                <label htmlFor="lb-request">Yêu cầu sửa</label>
                <textarea
                  id="lb-request"
                  className="input"
                  rows={3}
                  maxLength={MAX_EDIT_PROMPT}
                  value={request}
                  placeholder="Ví dụ: đổi nền thành màu trắng, giữ nguyên chủ thể"
                  onChange={(e) => setRequest(e.target.value)}
                />
                <p className="muted small">Muse Image 2 lưu ảnh đã sửa thành file mới trong thư mục làm việc; ảnh gốc không bị ghi đè. Lượt sửa dùng model.</p>
                <button type="submit" className="btn primary" disabled={!!blocked || !request.trim()} title={blocked ?? undefined}>
                  Sửa ảnh…
                </button>
                {blocked && <p className="muted small">{blocked}</p>}
              </form>
            ) : (
              <p className="lb-unsupported small" role="status">
                <IconInfo size={14} /> Chưa hỗ trợ sửa ảnh: {support.reason}
              </p>
            )}
          </section>
        </aside>
      </div>
    </Dialog>
  );
}

function VersionButton({ current, thumb, title, sub, status, onClick }: { current: boolean; thumb: string | null; title: string; sub: string; status?: ImageVersion['status']; onClick: () => void }) {
  return (
    <button type="button" className="lb-version" aria-current={current ? 'true' : undefined} onClick={onClick}>
      {thumb ? <img src={thumb} alt="" draggable={false} /> : <span className="lb-thumb-empty" aria-hidden="true" />}
      <span className="lb-version-text">
        <span className="lb-version-title">
          {title}
          {status && <span className={`pill lb-status ${status}`}>{STATUS_LABEL[status]}</span>}
        </span>
        <span className="muted small ellipsis" title={sub}>
          {sub}
        </span>
      </span>
    </button>
  );
}

/** The zoomable image: wheel and +/− zoom, drag and arrows pan, 0 fits, 1 is the actual size. */
function Stage({ node, name, onCopy, onSave, onOriginal }: { node: ImageNode; name: string; onCopy?: () => void; onSave: () => void; onOriginal?: () => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<ZoomView>({ scale: 1, x: 0, y: 0 });
  const [fit, setFit] = useState(true);
  const drag = useRef<{ id: number; x: number; y: number; vx: number; vy: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // "Vừa khung" follows the stage size.
  useEffect(() => {
    if (fit && natural) setView({ scale: fitScale(natural.w, natural.h, size.w, size.h), x: 0, y: 0 });
  }, [fit, natural, size.w, size.h]);

  const apply = useCallback(
    (next: ZoomView) => {
      setFit(false);
      setView(natural ? clampPan(next, natural.w, natural.h, size.w, size.h) : next);
    },
    [natural, size.w, size.h],
  );
  const zoom = (dir: 1 | -1) => apply(zoomAt(view, stepScale(view.scale, dir)));
  const actual = () => apply(zoomAt(view, 1));

  // Wheel zoom around the pointer (a native listener: React's wheel handler is passive and cannot preventDefault).
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left - r.width / 2;
      const py = e.clientY - r.top - r.height / 2;
      setFit(false);
      setView((v) => {
        const next = zoomAt(v, stepScale(v.scale, e.deltaY < 0 ? 1 : -1), px, py);
        return natural ? clampPan(next, natural.w, natural.h, r.width, r.height) : next;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [natural]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [PAN_STEP, 0], ArrowRight: [-PAN_STEP, 0], ArrowUp: [0, PAN_STEP], ArrowDown: [0, -PAN_STEP] };
    if (e.key === '+' || e.key === '=') zoom(1);
    else if (e.key === '-' || e.key === '_') zoom(-1);
    else if (e.key === '0') setFit(true);
    else if (e.key === '1') actual();
    else if (arrows[e.key] && e.currentTarget === e.target) apply({ ...view, x: view.x + arrows[e.key][0], y: view.y + arrows[e.key][1] });
    else return;
    e.preventDefault();
  };

  const pct = Math.round(view.scale * 100);
  return (
    <>
      <div className="lb-toolbar" role="toolbar" aria-label="Xem ảnh" onKeyDown={onKey}>
        <button type="button" className="icon-btn" aria-label="Thu nhỏ" title="Thu nhỏ (−)" onClick={() => zoom(-1)}>
          <IconMinus size={16} />
        </button>
        <span className="lb-zoom" aria-live="polite" aria-label={`Thu phóng ${pct}%`}>
          {pct}%
        </span>
        <button type="button" className="icon-btn" aria-label="Phóng to" title="Phóng to (+)" onClick={() => zoom(1)}>
          <IconPlus size={16} />
        </button>
        <button type="button" className="btn small" aria-pressed={fit} title="Vừa khung (0)" onClick={() => setFit(true)}>
          <IconFit size={14} /> Vừa khung
        </button>
        <button type="button" className="btn small" aria-pressed={!fit && view.scale === 1} title="Kích thước thật (1)" onClick={actual}>
          100%
        </button>
        <span className="lb-spacer" />
        {onOriginal && (
          <button type="button" className="btn small" onClick={onOriginal}>
            <IconRestore size={14} /> Về bản gốc
          </button>
        )}
        <button type="button" className="btn small" disabled={!onCopy} title={onCopy ? undefined : 'Chỉ chép được ảnh PNG hoặc JPEG vào clipboard; dùng "Tải về".'} onClick={onCopy}>
          <IconCopy size={14} /> Sao chép
        </button>
        <button type="button" className="btn small" onClick={onSave}>
          <IconDownload size={14} /> Tải về
        </button>
      </div>
      <div
        ref={stage}
        className={`lb-stage ${dragging ? 'dragging' : ''}`}
        tabIndex={0}
        role="img"
        aria-label={`${name}. Cuộn chuột hoặc + − để phóng to, kéo hoặc phím mũi tên để di chuyển, 0 vừa khung, 1 kích thước thật.`}
        onKeyDown={onKey}
        onDoubleClick={() => (fit ? actual() : setFit(true))}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
          setDragging(true);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          apply({ scale: view.scale, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y });
        }}
        onPointerUp={() => {
          drag.current = null;
          setDragging(false);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setDragging(false);
        }}
      >
        <img
          src={node.url}
          alt={name}
          draggable={false}
          style={natural ? { width: natural.w, height: natural.h, transform: `translate(-50%, -50%) translate(${view.x}px, ${view.y}px) scale(${view.scale})` } : { opacity: 0 }}
          onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          onError={() => toast(`Không mở được ảnh ${name}.`, 'error')}
        />
      </div>
      <p className="lb-hint muted small">
        {natural ? `${natural.w} × ${natural.h} px · ` : ''}Cuộn chuột để phóng to · kéo để di chuyển · 0 vừa khung · 1 kích thước thật · Esc đóng
      </p>
    </>
  );
}
