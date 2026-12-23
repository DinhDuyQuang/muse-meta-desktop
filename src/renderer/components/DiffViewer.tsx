import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { common, createLowlight } from 'lowlight';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import powershell from 'highlight.js/lib/languages/powershell';
import { buildSideBySide, langForPath, parseUnifiedDiff, type DiffBase, type DiffLineItem, type GitDiffResult } from '../../shared/diff';
import type { GitChangeEntry } from '../../shared/git';
import { muse } from '../api';
import { Dialog } from './Dialog';

const lowlight = createLowlight({ ...common, dockerfile, powershell });

interface HastLike {
  type: string;
  value?: string;
  properties?: { className?: unknown };
  children?: HastLike[];
}

function renderHast(node: HastLike, key: string): ReactNode {
  if (node.type === 'text') return node.value ?? '';
  const cls = Array.isArray(node.properties?.className) ? node.properties.className.join(' ') : undefined;
  const kids = (node.children || []).map((c, idx) => renderHast(c, `${key}-${idx}`));
  return (
    <span key={key} className={cls}>
      {kids}
    </span>
  );
}

function HighlightedLine({ text, lang }: { text: string; lang: string | null }) {
  const rendered = useMemo(() => {
    if (!lang || !text) return text || ' ';
    try {
      const tree = lowlight.highlight(lang, text) as unknown as HastLike;
      return (tree.children || []).map((c, i) => renderHast(c, `h-${i}`));
    } catch {
      return text;
    }
  }, [text, lang]);
  return <span className="diff-code">{rendered}</span>;
}

function fmtSize(bytes?: number): string {
  if (bytes === undefined) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

export interface DiffViewerProps {
  root: string;
  entries: GitChangeEntry[];
  initialIndex: number;
  initialBase: DiffBase;
  open: boolean;
  onClose: () => void;
}

export function DiffViewer({ root, entries, initialIndex, initialBase, open, onClose }: DiffViewerProps) {
  const [index, setIndex] = useState(initialIndex);
  const [base, setBase] = useState<DiffBase>(initialBase);
  const [mode, setMode] = useState<'unified' | 'side'>('unified');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<GitDiffResult | null>(null);

  useEffect(() => {
    if (open) {
      setIndex(Math.max(0, Math.min(initialIndex, Math.max(0, entries.length - 1))));
      setBase(initialBase);
    }
  }, [open, initialIndex, initialBase, entries.length]);

  const entry = entries[index];
  const isUntracked = !!entry?.untracked;

  useEffect(() => {
    if (!open || !entry) return;
    let gone = false;
    setLoading(true);
    setResult(null);
    void muse.git
      .diff(root, {
        path: entry.path,
        origPath: entry.origPath,
        base: isUntracked ? 'working' : base,
        untracked: isUntracked,
      })
      .then((res) => {
        if (!gone) setResult(res);
      })
      .finally(() => {
        if (!gone) setLoading(false);
      });
    return () => {
      gone = true;
    };
  }, [open, root, entry?.path, entry?.origPath, isUntracked, base]);

  const parsed = useMemo(() => {
    if (!result?.ok || result.binary) return null;
    return parseUnifiedDiff(result.raw || '');
  }, [result]);

  const sideHunks = useMemo(() => (parsed && mode === 'side' ? buildSideBySide(parsed.hunks) : []), [parsed, mode]);
  const lang = entry ? langForPath(entry.path) : null;

  const linePrefix = (line: DiffLineItem) => (line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : line.kind === 'meta' ? '\\' : ' ');

  const title = entry ? `So sánh: ${entry.path}` : 'So sánh thay đổi';

  return (
    <Dialog title={title} open={open} onClose={onClose} size="lg" className="diff-viewer">
      {!entry ? (
        <p className="muted small">Không có file nào để so sánh.</p>
      ) : (
        <div className="diff-wrap">
          <div className="diff-toolbar">
            <div className="diff-nav">
              <button type="button" className="btn small" disabled={index <= 0} onClick={() => setIndex((i) => Math.max(0, i - 1))}>
                File trước
              </button>
              <select
                className="diff-file-select"
                aria-label="Chọn file thay đổi"
                value={String(index)}
                onChange={(e) => setIndex(Number(e.target.value))}
              >
                {entries.map((e, i) => (
                  <option key={`${e.path}:${i}`} value={String(i)}>
                    {i + 1}/{entries.length} · {e.path}
                  </option>
                ))}
              </select>
              <button type="button" className="btn small" disabled={index >= entries.length - 1} onClick={() => setIndex((i) => Math.min(entries.length - 1, i + 1))}>
                File sau
              </button>
            </div>

            <div className="diff-controls">
              {isUntracked ? (
                <span className="pill">Chưa theo dõi</span>
              ) : (
                <div className="diff-seg" role="group" aria-label="Mốc so sánh">
                  <button type="button" className={`diff-seg-btn ${base === 'working' ? 'active' : ''}`} aria-pressed={base === 'working'} onClick={() => setBase('working')}>
                    Working tree
                  </button>
                  <button type="button" className={`diff-seg-btn ${base === 'index' ? 'active' : ''}`} aria-pressed={base === 'index'} onClick={() => setBase('index')}>
                    Index
                  </button>
                  <button type="button" className={`diff-seg-btn ${base === 'head' ? 'active' : ''}`} aria-pressed={base === 'head'} onClick={() => setBase('head')}>
                    HEAD
                  </button>
                </div>
              )}

              <div className="diff-seg" role="group" aria-label="Kiểu hiển thị diff">
                <button type="button" className={`diff-seg-btn ${mode === 'unified' ? 'active' : ''}`} aria-pressed={mode === 'unified'} onClick={() => setMode('unified')}>
                  Gộp
                </button>
                <button type="button" className={`diff-seg-btn ${mode === 'side' ? 'active' : ''}`} aria-pressed={mode === 'side'} onClick={() => setMode('side')}>
                  Song song
                </button>
              </div>
            </div>
          </div>

          <div className="diff-meta-bar">
            <span className="small muted ellipsis">
              {entry.origPath ? `${entry.origPath} → ${entry.path}` : entry.path}
            </span>
            {parsed && !parsed.empty && (
              <span className="diff-stats" aria-label="Tổng số dòng thêm và xoá">
                <span className="diff-stat-add">+{parsed.additions}</span>
                <span className="diff-stat-del">-{parsed.deletions}</span>
              </span>
            )}
          </div>

          {result?.truncated && <div className="warn small">Diff quá lớn, chỉ hiển thị 2 MB đầu tiên.</div>}

          {loading ? (
            <p className="muted small diff-state">Đang tải diff…</p>
          ) : result && !result.ok ? (
            <p className="error-text small diff-state">{result.error || 'Không tạo được diff.'}</p>
          ) : result?.binary ? (
            <div className="diff-binary">
              <strong>File nhị phân — không hiển thị diff văn bản.</strong>
              <span className="small muted">
                {entry.path}
                {result.size !== undefined ? ` · ${fmtSize(result.size)}` : ''}
              </span>
            </div>
          ) : parsed?.empty ? (
            <p className="muted small diff-state">Không có thay đổi ở chế độ so sánh này.</p>
          ) : parsed && mode === 'unified' ? (
            <div className="diff-scroll" role="region" aria-label="Nội dung diff dạng gộp">
              {parsed.hunks.map((h, hi) => (
                <div key={hi} className="diff-hunk">
                  <div className="diff-hunk-head">{h.header}</div>
                  <table className="diff-table">
                    <tbody>
                      {h.lines.map((line, li) => (
                        <tr key={li} className={`diff-row kind-${line.kind}`}>
                          <td className="diff-ln">{line.oldLine ?? ''}</td>
                          <td className="diff-ln">{line.newLine ?? ''}</td>
                          <td className="diff-sign">{linePrefix(line)}</td>
                          <td className="diff-text">
                            <HighlightedLine text={line.text} lang={lang} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          ) : parsed && mode === 'side' ? (
            <div className="diff-scroll" role="region" aria-label="Nội dung diff song song">
              {sideHunks.map((h, hi) => (
                <div key={hi} className="diff-hunk">
                  <div className="diff-hunk-head">{h.header}</div>
                  <table className="diff-table diff-table-side">
                    <tbody>
                      {h.rows.map((row, ri) => (
                        <tr key={ri} className="diff-side-row">
                          <td className={`diff-ln ${row.left ? `kind-${row.left.kind}` : 'kind-empty'}`}>{row.left?.oldLine ?? ''}</td>
                          <td className={`diff-text diff-side-cell ${row.left ? `kind-${row.left.kind}` : 'kind-empty'}`}>
                            {row.left ? <HighlightedLine text={row.left.text} lang={lang} /> : null}
                          </td>
                          <td className={`diff-ln ${row.right ? `kind-${row.right.kind}` : 'kind-empty'}`}>{row.right?.newLine ?? ''}</td>
                          <td className={`diff-text diff-side-cell ${row.right ? `kind-${row.right.kind}` : 'kind-empty'}`}>
                            {row.right ? <HighlightedLine text={row.right.text} lang={lang} /> : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </Dialog>
  );
}
