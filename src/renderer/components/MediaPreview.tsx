import { useEffect, useState } from 'react';
import type { MediaFile } from '../../shared/ipc';
import { muse } from '../api';
import { baseName } from '../format';
import { extractMediaPaths } from '../media-paths';
import { toast } from '../store';
import { IconDownload } from './Icons';

/**
 * Inline previews of image/video files a session produced (agent text or
 * tool output naming them). Main checks every path against the session's
 * workspace and serves it through `muse-media:`.
 */
export function MediaPreview({ sessionId, text }: { sessionId: string; text: string }) {
  const [files, setFiles] = useState<MediaFile[]>([]);
  useEffect(() => {
    const candidates = extractMediaPaths(text);
    if (!candidates.length) {
      setFiles([]);
      return;
    }
    let gone = false;
    const t = setTimeout(() => {
      void muse.media.resolve(sessionId, candidates).then((r) => !gone && setFiles(r));
    }, 300);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [sessionId, text]);

  if (!files.length) return null;
  const save = async (f: MediaFile) => {
    const r = await muse.media.saveAs(sessionId, f.path);
    if (r.canceled) return;
    if (r.ok) toast(`Đã lưu: ${r.path}`, 'ok');
    else toast(`Không lưu được: ${r.error}`, 'error');
  };
  return (
    <div className="media-previews">
      {files.map((f) => (
        <figure key={f.path} className={`media-preview ${f.kind}`}>
          {f.kind === 'image' ? <img src={f.url} alt={baseName(f.path)} loading="lazy" /> : <video src={f.url} controls preload="metadata" aria-label={baseName(f.path)} />}
          <figcaption>
            <span className="ellipsis" title={f.path}>
              {baseName(f.path)}
            </span>
            <span className="muted small">{f.size >= 1048576 ? `${(f.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1024))} KB`}</span>
            <button className="btn tiny" onClick={() => void save(f)} aria-label={`Tải về ${baseName(f.path)}`}>
              <IconDownload size={13} /> Tải về
            </button>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
