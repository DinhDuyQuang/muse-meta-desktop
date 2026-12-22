import { useEffect, useState } from 'react';
import type { MediaFile } from '../../shared/ipc';
import { muse } from '../api';
import { baseName } from '../format';
import { extractMediaPaths } from '../media-paths';
import { openLightbox, toast } from '../store';
import { IconCube, IconDownload } from './Icons';
import { useChatMenu } from './ChatMenu';
import type { MenuEntry } from './Menu';

/** An image a tool returned to the model (`modelVisibleContent` with an available `outputRef`, cli-compat §8). */
export interface ToolImage {
  itemId: string;
  ref: string;
  /** The path the tool recorded (may be outside the workspace, or gone). */
  path: string;
}

/** Served by main from `item/readOutput` (src/main/media.ts `readToolImage`). */
const toolImageUrl = (sessionId: string, t: ToolImage) => `muse-media://toolimg/${sessionId}/${t.itemId}/${encodeURIComponent(t.ref)}`;

const sizeText = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const extOf = (p: string) => (/\.([a-z0-9]+)$/i.exec(p)?.[1] || '').toUpperCase();
const sameName = (a: string, b: string) => baseName(a).toLowerCase() === baseName(b).toLowerCase();

/**
 * Inline previews of files a session produced (CHAT-05): images and videos
 * the agent text or tool output names (main checks every path against the
 * session's workspace and serves it through `muse-media:`), 3D files as a card
 * with Mở/Tải về, and images a tool returned that are not a workspace file.
 */
export function MediaPreview({ sessionId, text, toolImages = [] }: { sessionId: string; text: string; toolImages?: ToolImage[] }) {
  const [files, setFiles] = useState<MediaFile[]>([]);
  const [resolved, setResolved] = useState(false);
  const menu = useChatMenu();
  useEffect(() => {
    const candidates = extractMediaPaths(text, 12);
    if (!candidates.length) {
      setFiles([]);
      setResolved(true);
      return;
    }
    let gone = false;
    const t = setTimeout(() => {
      void muse.media.resolve(sessionId, candidates).then((r) => {
        if (gone) return;
        setFiles(r);
        setResolved(true);
      });
    }, 300);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [sessionId, text]);

  // A tool image that is also a workspace file shows once, as the file (viewer, edit, menu).
  const tools = resolved ? toolImages.filter((t) => !files.some((f) => f.kind === 'image' && sameName(f.path, t.path))) : [];
  if (!files.length && !tools.length) return null;
  const save = async (f: MediaFile) => {
    const r = await muse.media.saveAs(sessionId, f.path);
    if (r.canceled) return;
    if (r.ok) toast(`Đã lưu: ${r.path}`, 'ok');
    else toast(`Không lưu được: ${r.error}`, 'error');
  };
  const saveTool = async (t: ToolImage) => {
    const r = await muse.media.saveToolImage(sessionId, t.itemId, t.ref, t.path);
    if (r.canceled) return;
    if (r.ok) toast(`Đã lưu: ${r.path}`, 'ok');
    else toast(`Không lưu được: ${r.error}`, 'error');
  };
  const open = async (f: MediaFile) => {
    const r = await muse.media.openArtifact(sessionId, f.path);
    if (!r.ok) toast(`Không mở được ${baseName(f.path)}: ${r.error}`, 'error');
  };
  const copyImage = async (f: MediaFile) => {
    const r = await muse.media.copyImage(sessionId, f.path);
    if (r.ok) toast('Đã sao chép ảnh vào clipboard.', 'ok');
    else toast(`Không sao chép được ảnh: ${r.error}`, 'error');
  };
  // CHAT-01: main decodes PNG/JPEG for the clipboard; GIF/WebP can still be saved.
  const imageMenu = (f: MediaFile): MenuEntry[] => {
    const decodable = /\.(png|jpe?g)$/i.test(f.path);
    return [
      { label: 'Xem ảnh', onClick: () => openLightbox(sessionId, f) },
      'sep',
      { label: 'Sao chép ảnh', disabled: !decodable, title: decodable ? undefined : 'Chỉ chép được ảnh PNG hoặc JPEG vào clipboard; dùng "Lưu ảnh…"', onClick: () => void copyImage(f) },
      { label: 'Lưu ảnh…', onClick: () => void save(f) },
    ];
  };
  return (
    <div className="media-previews">
      {menu.node}
      {files.map((f) =>
        f.kind === 'model' ? (
          <figure key={f.path} className="media-preview model">
            <span className="media-file-icon" aria-hidden="true">
              <IconCube size={22} />
            </span>
            <figcaption>
              <span className="media-file-text">
                <span className="ellipsis" title={f.path}>
                  {baseName(f.path)}
                </span>
                <span className="muted small">
                  Mô hình 3D · {extOf(f.path)} · {sizeText(f.size)}
                </span>
              </span>
              <button className="btn tiny" onClick={() => void open(f)} aria-label={`Mở ${baseName(f.path)}`} title="Mở bằng ứng dụng Windows gắn với loại file này">
                Mở
              </button>
              <button className="btn tiny" onClick={() => void save(f)} aria-label={`Tải về ${baseName(f.path)}`}>
                <IconDownload size={13} /> Tải về
              </button>
            </figcaption>
          </figure>
        ) : (
          <figure key={f.path} className={`media-preview ${f.kind}`}>
            {f.kind === 'image' ? (
              <button type="button" className="media-open" aria-label={`Xem ảnh ${baseName(f.path)}`} title="Xem ảnh" onClick={() => openLightbox(sessionId, f)}>
                <img src={f.url} alt={baseName(f.path)} loading="lazy" onContextMenu={(e) => menu.open(e, 'Menu ảnh', imageMenu(f))} />
              </button>
            ) : (
              <video src={f.url} controls preload="metadata" aria-label={baseName(f.path)} />
            )}
            <figcaption>
              <span className="ellipsis" title={f.path}>
                {baseName(f.path)}
              </span>
              <span className="muted small">{sizeText(f.size)}</span>
              <button className="btn tiny" onClick={() => void save(f)} aria-label={`Tải về ${baseName(f.path)}`}>
                <IconDownload size={13} /> Tải về
              </button>
            </figcaption>
          </figure>
        ),
      )}
      {tools.map((t) => (
        <figure key={`${t.itemId}/${t.ref}`} className="media-preview image tool-image">
          <img
            src={toolImageUrl(sessionId, t)}
            alt={baseName(t.path) || 'Ảnh do công cụ trả về'}
            loading="lazy"
            onContextMenu={(e) => menu.open(e, 'Menu ảnh', [{ label: 'Lưu ảnh…', onClick: () => void saveTool(t) }])}
          />
          <figcaption>
            <span className="ellipsis" title={t.path}>
              {baseName(t.path) || 'Ảnh do công cụ trả về'}
            </span>
            <span className="muted small">từ công cụ</span>
            <button className="btn tiny" onClick={() => void saveTool(t)} aria-label={`Tải về ${baseName(t.path) || 'ảnh do công cụ trả về'}`}>
              <IconDownload size={13} /> Tải về
            </button>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
