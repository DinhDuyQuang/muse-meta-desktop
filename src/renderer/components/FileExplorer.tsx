import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DirEntry } from '../../shared/ipc';
import { muse } from '../api';
import { baseName, samePath } from '../format';
import { pickProject, tagIntoChat, useStore } from '../store';
import { IconChevron, IconFile, IconFiles, IconFolder, IconRefresh, IconSend } from './Icons';

const NO_WS: string[] = [];

interface DirState {
  entries?: DirEntry[];
  loading: boolean;
  error?: string;
  truncated?: boolean;
}

interface Row {
  key: string;
  entry: DirEntry;
  depth: number;
  parent: string;
}

/** Selection key: folders keep a trailing `/` (that is how they are mentioned). */
const keyOf = (e: DirEntry) => (e.dir ? `${e.rel}/` : e.rel);

function size(n?: number): string {
  if (n === undefined) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}

export function FilesScreen() {
  const workspaces = useStore((s) => s.prefs?.workspaces ?? NO_WS);
  const active = useStore((s) => s.project);
  const [project, setProject] = useState('');
  const root = project || workspaces.find((w) => samePath(w, active)) || workspaces[0] || '';
  const [dirs, setDirs] = useState<Record<string, DirState>>({});
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [focusKey, setFocusKey] = useState('');
  const anchor = useRef('');
  const tree = useRef<HTMLDivElement>(null);

  const load = useCallback(
    async (rel: string) => {
      if (!root) return;
      setDirs((d) => ({ ...d, [rel]: { ...d[rel], loading: true } }));
      const r = await muse.fs.listDir(root, rel);
      setDirs((d) => ({ ...d, [rel]: r.ok ? { entries: r.entries, loading: false, truncated: r.truncated } : { loading: false, error: r.error } }));
    },
    [root],
  );

  useEffect(() => {
    setDirs({});
    setExpanded(new Set());
    setSelected(new Set());
    setFocusKey('');
    void load('');
  }, [root, load]);

  const rows = useMemo(() => {
    const out: Row[] = [];
    const walk = (rel: string, depth: number) => {
      for (const e of dirs[rel]?.entries || []) {
        out.push({ key: keyOf(e), entry: e, depth, parent: rel });
        if (e.dir && expanded.has(e.rel)) walk(e.rel, depth + 1);
      }
    };
    walk('', 0);
    return out;
  }, [dirs, expanded]);

  useEffect(() => {
    if (!focusKey && rows.length) setFocusKey(rows[0].key);
  }, [rows, focusKey]);

  const focusRow = (key: string) => {
    setFocusKey(key);
    requestAnimationFrame(() => tree.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus());
  };

  const toggleExpand = (e: DirEntry, open?: boolean) => {
    const isOpen = expanded.has(e.rel);
    const next = open ?? !isOpen;
    if (next === isOpen) return;
    setExpanded((s) => {
      const n = new Set(s);
      if (next) n.add(e.rel);
      else n.delete(e.rel);
      return n;
    });
    if (next && !dirs[e.rel]?.entries) void load(e.rel);
  };

  const toggleSelect = (key: string) => {
    anchor.current = key;
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  };

  const selectRange = (key: string) => {
    const a = rows.findIndex((r) => r.key === (anchor.current || key));
    const b = rows.findIndex((r) => r.key === key);
    if (a < 0 || b < 0) return toggleSelect(key);
    const [from, to] = a < b ? [a, b] : [b, a];
    setSelected((s) => {
      const n = new Set(s);
      for (let i = from; i <= to; i++) n.add(rows[i].key);
      return n;
    });
  };

  const onRowClick = (ev: React.MouseEvent, r: Row) => {
    setFocusKey(r.key);
    if (ev.shiftKey) return selectRange(r.key);
    if (ev.ctrlKey || ev.metaKey || !r.entry.dir) return toggleSelect(r.key);
    toggleExpand(r.entry);
  };

  const onKey = (ev: React.KeyboardEvent) => {
    const i = rows.findIndex((r) => r.key === focusKey);
    const r = rows[i];
    if (!r) return;
    const go = (j: number) => rows[j] && focusRow(rows[j].key);
    switch (ev.key) {
      case 'ArrowDown':
        go(i + 1);
        break;
      case 'ArrowUp':
        go(i - 1);
        break;
      case 'Home':
        go(0);
        break;
      case 'End':
        go(rows.length - 1);
        break;
      case 'ArrowRight':
        if (r.entry.dir && !expanded.has(r.entry.rel)) toggleExpand(r.entry, true);
        else if (r.entry.dir && rows[i + 1]?.parent === r.entry.rel) go(i + 1);
        break;
      case 'ArrowLeft':
        if (r.entry.dir && expanded.has(r.entry.rel)) toggleExpand(r.entry, false);
        else if (r.parent) focusRow(`${r.parent}/`);
        break;
      case ' ':
        if (ev.shiftKey) selectRange(r.key);
        else toggleSelect(r.key);
        break;
      case 'Enter':
        if (r.entry.dir) toggleExpand(r.entry);
        else toggleSelect(r.key);
        break;
      default:
        return;
    }
    ev.preventDefault();
  };

  const refresh = () => {
    void load('');
    for (const rel of expanded) void load(rel);
  };

  // Tag in tree order, so the mentions read like the folder.
  const picked = rows.filter((r) => selected.has(r.key)).map((r) => r.key);
  const extra = [...selected].filter((k) => !picked.includes(k));
  const tagged = [...picked, ...extra];
  const top = dirs[''];

  return (
    <div className="screen files">
      <div className="screen-inner narrow">
        <div className="screen-head">
          <span className="screen-icon" aria-hidden="true">
            <IconFiles size={20} />
          </span>
          <h1>File Explorer</h1>
          <div className="grow" />
          {workspaces.length > 0 && (
            <label className="field inline">
              <span>Dự án</span>
              <select className="input" value={root} onChange={(e) => setProject(e.target.value)} aria-label="Dự án">
                {workspaces.map((w) => (
                  <option key={w} value={w}>
                    {baseName(w)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {!root ? (
          <div className="ui-card empty-state">
            <span className="placeholder-icon" aria-hidden="true">
              <IconFolder size={28} />
            </span>
            <h2>Chưa có dự án</h2>
            <p className="muted">Thêm một thư mục dự án để xem file và tag chúng vào khung chat.</p>
            <button className="btn primary" onClick={() => void pickProject()}>
              Thêm dự án…
            </button>
          </div>
        ) : (
          <section className="ui-card fx">
            <div className="fx-toolbar">
              <code className="small muted ellipsis" title={root}>
                {root}
              </code>
              <div className="grow" />
              <span className="small muted" aria-live="polite">
                {selected.size ? `Đã chọn ${selected.size}` : 'Chưa chọn mục nào'}
              </span>
              <button className="btn small ghost" onClick={() => setSelected(new Set())} disabled={!selected.size}>
                Bỏ chọn
              </button>
              <button className="icon-btn" title="Tải lại" aria-label="Tải lại" onClick={refresh}>
                <IconRefresh size={15} />
              </button>
              <button className="btn small primary" disabled={!selected.size} onClick={() => tagIntoChat(root, tagged)} title="Đưa các mục đã chọn vào khung soạn dưới dạng @đường-dẫn">
                <IconSend size={14} /> Tag vào chat ({selected.size})
              </button>
            </div>
            <p className="small muted fx-hint">Chọn nhiều file và thư mục (Ctrl/Shift + bấm, hoặc phím cách), rồi bấm Tag vào chat. Ẩn .git, node_modules và các mục .gitignore bỏ qua.</p>
            {top?.error && <p className="error-text small">{top.error}</p>}
            {top?.loading && !top.entries && <p className="small muted">Đang đọc thư mục…</p>}
            {top?.entries && top.entries.length === 0 && <p className="small muted">Thư mục trống.</p>}
            <div className="fx-tree" role="tree" aria-label={`File của ${baseName(root)}`} aria-multiselectable="true" ref={tree} onKeyDown={onKey}>
              {rows.map((r) => {
                const isSel = selected.has(r.key);
                const isOpen = r.entry.dir && expanded.has(r.entry.rel);
                const sub = r.entry.dir && isOpen ? dirs[r.entry.rel] : undefined;
                return (
                  <div key={r.key} className="fx-item">
                    <div
                      role="treeitem"
                      data-key={r.key}
                      aria-level={r.depth + 1}
                      aria-selected={isSel}
                      aria-expanded={r.entry.dir ? isOpen : undefined}
                      tabIndex={r.key === focusKey ? 0 : -1}
                      className={`fx-row ${isSel ? 'sel' : ''}`}
                      style={{ paddingLeft: 8 + r.depth * 18 }}
                      onClick={(ev) => onRowClick(ev, r)}
                      onFocus={() => setFocusKey(r.key)}
                    >
                      <span className={`fx-twisty ${isOpen ? 'open' : ''}`} aria-hidden="true">
                        {r.entry.dir && <IconChevron size={13} />}
                      </span>
                      <input
                        type="checkbox"
                        tabIndex={-1}
                        checked={isSel}
                        aria-label={`Chọn ${r.entry.name}`}
                        onClick={(ev) => ev.stopPropagation()}
                        onChange={() => toggleSelect(r.key)}
                      />
                      <span className={`fx-icon ${r.entry.dir ? 'dir' : ''}`} aria-hidden="true">
                        {r.entry.dir ? <IconFolder size={15} /> : <IconFile size={15} />}
                      </span>
                      <span className="fx-name ellipsis">{r.entry.name}</span>
                      {!r.entry.dir && <span className="fx-size">{size(r.entry.size)}</span>}
                    </div>
                    {sub?.loading && !sub.entries && (
                      <div className="fx-note small muted" style={{ paddingLeft: 44 + (r.depth + 1) * 18 }}>
                        Đang đọc…
                      </div>
                    )}
                    {sub?.error && (
                      <div className="fx-note small error-text" style={{ paddingLeft: 44 + (r.depth + 1) * 18 }}>
                        {sub.error}
                      </div>
                    )}
                    {sub?.entries && sub.entries.length === 0 && (
                      <div className="fx-note small muted" style={{ paddingLeft: 44 + (r.depth + 1) * 18 }}>
                        Trống
                      </div>
                    )}
                    {sub?.truncated && (
                      <div className="fx-note small muted" style={{ paddingLeft: 44 + (r.depth + 1) * 18 }}>
                        Chỉ hiện 2000 mục đầu.
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {top?.truncated && <p className="small muted">Chỉ hiện 2000 mục đầu.</p>}
          </section>
        )}
      </div>
    </div>
  );
}
