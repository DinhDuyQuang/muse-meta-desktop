import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DirEntry } from '../../shared/ipc';
import { muse } from '../api';
import { baseName, samePath } from '../format';
import { addWorkspace, setExplorerOpen, tagIntoChat, updatePrefs, useStore } from '../store';
import { IconChevron, IconFile, IconFiles, IconFolder, IconRefresh, IconSearch, IconSend, IconX } from './Icons';
import { ChangesPanel } from './ChangesPanel';
import { DiffViewer } from './DiffViewer';
import type { DiffBase } from '../../shared/diff';
import type { GitChangeEntry } from '../../shared/git';

/**
 * File Explorer as a sidebar on the right of the chat. It always shows the
 * project of the active tab (a new session in project X shows X), with its
 * own search box for file names and paths, and tags files/folders into the
 * composer as `@path` mentions: one click on "@" for a single item, or
 * select several and press "Tag".
 */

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

/** Tree state kept per project, so switching tabs and back restores it. */
interface ProjectView {
  dirs: Record<string, DirState>;
  expanded: Set<string>;
  selected: Set<string>;
  query: string;
}
const views = new Map<string, ProjectView>();
const viewKey = (root: string) => root.replace(/[\\/]+$/, '').toLowerCase();

/** Selection/mention key: folders keep a trailing `/` (that is how they are mentioned). */
const keyOf = (e: DirEntry) => (e.dir ? `${e.rel}/` : e.rel);

function size(n?: number): string {
  if (n === undefined) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}

/** Splits `src/main/files.ts` into a dim folder part and the name. */
function PathLabel({ rel, query }: { rel: string; query: string }) {
  const i = rel.lastIndexOf('/');
  const dir = i >= 0 ? rel.slice(0, i + 1) : '';
  const name = i >= 0 ? rel.slice(i + 1) : rel;
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const mark = (s: string) => {
    if (!terms.length) return s;
    const lower = s.toLowerCase();
    const t = terms.find((x) => lower.includes(x));
    if (!t) return s;
    const at = lower.indexOf(t);
    return (
      <>
        {s.slice(0, at)}
        <mark>{s.slice(at, at + t.length)}</mark>
        {s.slice(at + t.length)}
      </>
    );
  };
  return (
    <span className="fx-name ellipsis" title={rel}>
      {mark(name)}
      {dir && <span className="fx-dir"> {mark(dir.replace(/\/$/, ''))}</span>}
    </span>
  );
}

export function ExplorerPanel() {
  const root = useStore((s) => s.project);
  const workspaces = useStore((s) => s.prefs?.workspaces ?? NO_WS);
  const width = useStore((s) => s.prefs?.explorerWidth ?? 300);
  const pinned = !!root && workspaces.some((w) => samePath(w, root));

  const saved = root ? views.get(viewKey(root)) : undefined;
  const [dirs, setDirs] = useState<Record<string, DirState>>(saved?.dirs ?? {});
  const [expanded, setExpanded] = useState<Set<string>>(saved?.expanded ?? new Set());
  const [selected, setSelected] = useState<Set<string>>(saved?.selected ?? new Set());
  const [query, setQuery] = useState(saved?.query ?? '');
  const [results, setResults] = useState<{ q: string; items: DirEntry[]; total: number; capped?: boolean; error?: string } | null>(null);
  const [searching, setSearching] = useState(false);
  const [focusKey, setFocusKey] = useState('');
  const [liveWidth, setLiveWidth] = useState(width);
  const [tab, setTab] = useState<'tree' | 'changes'>('tree');
  const [changesCount, setChangesCount] = useState(0);
  const [changesRefresh, setChangesRefresh] = useState(0);
  const [diffTarget, setDiffTarget] = useState<{ entries: GitChangeEntry[]; index: number; base: DiffBase } | null>(null);
  const anchor = useRef('');
  const list = useRef<HTMLDivElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);

  useEffect(() => setLiveWidth(width), [width]);

  // Remember this project's tree when the panel switches to another project.
  useEffect(() => {
    if (root) views.set(viewKey(root), { dirs, expanded, selected, query });
  }, [root, dirs, expanded, selected, query]);

  const load = useCallback(
    async (rel: string) => {
      if (!root || !pinned) return;
      setDirs((d) => ({ ...d, [rel]: { ...d[rel], loading: true } }));
      const r = await muse.fs.listDir(root, rel);
      setDirs((d) => ({ ...d, [rel]: r.ok ? { entries: r.entries, loading: false, truncated: r.truncated } : { loading: false, error: r.error } }));
    },
    [root, pinned],
  );

  // Switching project: restore its saved tree or read its top folder.
  useEffect(() => {
    const v = root ? views.get(viewKey(root)) : undefined;
    setDirs(v?.dirs ?? {});
    setExpanded(v?.expanded ?? new Set());
    setSelected(v?.selected ?? new Set());
    setQuery(v?.query ?? '');
    setResults(null);
    setFocusKey('');
    if (!v?.dirs['']?.entries) void load('');
  }, [root, load]);

  // Search across the whole project (debounced; the index lives in main).
  const runSearch = useCallback(
    async (q: string, force = false) => {
      if (!root || !pinned || !q.trim()) {
        setResults(null);
        return;
      }
      setSearching(true);
      try {
        const r = await muse.fs.searchFiles(root, q, force);
        setResults({ q, items: r.results, total: r.total, capped: r.capped, error: r.ok ? undefined : r.error });
      } finally {
        setSearching(false);
      }
    },
    [root, pinned],
  );
  useEffect(() => {
    const t = setTimeout(() => void runSearch(query), 160);
    return () => clearTimeout(t);
  }, [query, runSearch]);

  const searchMode = !!query.trim();
  const rows = useMemo(() => {
    const out: Row[] = [];
    if (searchMode) {
      for (const e of results?.items || []) out.push({ key: keyOf(e), entry: e, depth: 0, parent: '' });
      return out;
    }
    const walk = (rel: string, depth: number) => {
      for (const e of dirs[rel]?.entries || []) {
        out.push({ key: keyOf(e), entry: e, depth, parent: rel });
        if (e.dir && expanded.has(e.rel)) walk(e.rel, depth + 1);
      }
    };
    walk('', 0);
    return out;
  }, [dirs, expanded, results, searchMode]);

  const focusRow = (key: string) => {
    setFocusKey(key);
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus());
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

  /** Search result folder: leave search and open it in the tree (with its parents). */
  const revealInTree = async (rel: string) => {
    const parts = rel.split('/');
    const chain = parts.map((_, i) => parts.slice(0, i + 1).join('/'));
    setQuery('');
    setExpanded((s) => new Set([...s, ...chain]));
    for (const c of ['', ...chain]) if (!dirs[c]?.entries) await load(c);
    focusRow(`${rel}/`);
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

  const tag = (keys: string[]) => {
    if (!root || !keys.length) return;
    tagIntoChat(root, keys);
  };

  const onRowClick = (ev: React.MouseEvent, r: Row) => {
    setFocusKey(r.key);
    if (ev.shiftKey) return selectRange(r.key);
    if (ev.ctrlKey || ev.metaKey || !r.entry.dir) return toggleSelect(r.key);
    if (searchMode) return void revealInTree(r.entry.rel);
    toggleExpand(r.entry);
  };

  const onKey = (ev: React.KeyboardEvent) => {
    const i = rows.findIndex((r) => r.key === focusKey);
    const r = rows[i];
    if (!r) return;
    const go = (j: number) => {
      if (j < 0 && searchMode) return searchBox.current?.focus();
      if (rows[j]) focusRow(rows[j].key);
    };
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
        if (searchMode) break;
        if (r.entry.dir && !expanded.has(r.entry.rel)) toggleExpand(r.entry, true);
        else if (r.entry.dir && rows[i + 1]?.parent === r.entry.rel) go(i + 1);
        break;
      case 'ArrowLeft':
        if (searchMode) break;
        if (r.entry.dir && expanded.has(r.entry.rel)) toggleExpand(r.entry, false);
        else if (r.parent) focusRow(`${r.parent}/`);
        break;
      case ' ':
        if (ev.shiftKey) selectRange(r.key);
        else toggleSelect(r.key);
        break;
      case 'Enter':
        // Enter tags the focused item (or the selection, when it holds the focused item).
        tag(selected.has(r.key) ? ordered() : [r.key]);
        break;
      default:
        return;
    }
    ev.preventDefault();
  };

  // Tag in display order, so the mentions read like the folder.
  const ordered = () => {
    const inView = rows.filter((r) => selected.has(r.key)).map((r) => r.key);
    return [...inView, ...[...selected].filter((k) => !inView.includes(k))];
  };

  const refresh = () => {
    if (tab === 'changes') {
      setChangesRefresh((n) => n + 1);
      return;
    }
    void load('');
    for (const rel of expanded) void load(rel);
    if (searchMode) void runSearch(query, true);
  };

  // Drag the left edge to resize; the width is saved when the drag ends.
  const startResize = (ev: React.PointerEvent) => {
    ev.preventDefault();
    const startX = ev.clientX;
    const start = liveWidth;
    let w = start;
    const move = (e: PointerEvent) => {
      w = Math.round(Math.min(560, Math.max(220, start + (startX - e.clientX))));
      setLiveWidth(w);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (w !== start) void updatePrefs({ explorerWidth: w });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const top = dirs[''];

  return (
    <aside className="explorer" style={{ width: liveWidth }} aria-label="File Explorer">
      <div
        className="explorer-resize"
        role="separator"
        aria-orientation="vertical"
        aria-label="Kéo để đổi độ rộng"
        tabIndex={0}
        onPointerDown={startResize}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          const w = Math.min(560, Math.max(220, liveWidth + (e.key === 'ArrowLeft' ? 20 : -20)));
          setLiveWidth(w);
          void updatePrefs({ explorerWidth: w });
        }}
      />
      <div className="explorer-head">
        <IconFiles size={15} />
        <span className="explorer-title ellipsis" title={root}>
          {root ? baseName(root) : 'File Explorer'}
        </span>
        <div className="grow" />
        <button className="icon-btn tiny" title="Tải lại" aria-label="Tải lại" onClick={refresh} disabled={!pinned}>
          <IconRefresh size={14} />
        </button>
        {tab === 'tree' && (
          <button className="icon-btn tiny" title="Thu gọn tất cả thư mục" aria-label="Thu gọn tất cả" onClick={() => setExpanded(new Set())} disabled={!pinned || !expanded.size}>
            <IconChevron size={14} className="fx-collapse" />
          </button>
        )}
        <button className="icon-btn tiny" title="Ẩn File Explorer (Ctrl+Shift+E)" aria-label="Ẩn File Explorer" onClick={() => setExplorerOpen(false)}>
          <IconX size={14} />
        </button>
      </div>

      {root && (
        <div className="explorer-tabs" role="tablist" aria-label="Chế độ xem dự án">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'tree'}
            className={`explorer-tab ${tab === 'tree' ? 'active' : ''}`}
            onClick={() => setTab('tree')}
          >
            Cây thư mục
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'changes'}
            className={`explorer-tab ${tab === 'changes' ? 'active' : ''}`}
            onClick={() => setTab('changes')}
          >
            Thay đổi
            {changesCount > 0 && <span className="explorer-tab-count">{changesCount}</span>}
          </button>
        </div>
      )}

      {tab === 'changes' && root ? (
        <>
          <ChangesPanel
            root={root}
            refreshSignal={changesRefresh}
            onCountChange={setChangesCount}
            onOpenDiff={(item, groupKey, status) => {
              const idx = status.entries.findIndex((e) => e.path === item.entry.path);
              const base: DiffBase = groupKey === 'staged' ? 'index' : 'working';
              setDiffTarget({ entries: status.entries, index: Math.max(0, idx), base });
            }}
          />
          {diffTarget && (
            <DiffViewer
              root={root}
              entries={diffTarget.entries}
              initialIndex={diffTarget.index}
              initialBase={diffTarget.base}
              open={true}
              onClose={() => setDiffTarget(null)}
            />
          )}
        </>
      ) : !root ? (
        <p className="small muted explorer-empty">Chọn một dự án hoặc mở một session để xem file.</p>
      ) : !pinned ? (
        <div className="explorer-empty">
          <p className="small muted">Thư mục của session này chưa được ghim, nên Desktop chưa đọc file trong đó.</p>
          <button className="btn small" onClick={() => void addWorkspace(root, false)}>
            Ghim thư mục này
          </button>
        </div>
      ) : (
        <>
          <div className="search explorer-search" role="search">
            <IconSearch size={14} />
            <input
              ref={searchBox}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && query) {
                  e.stopPropagation();
                  setQuery('');
                } else if (e.key === 'ArrowDown' && rows[0]) {
                  e.preventDefault();
                  focusRow(rows[0].key);
                } else if (e.key === 'Enter' && rows[0]) {
                  e.preventDefault();
                  tag([rows[0].key]);
                }
              }}
              placeholder="Tìm file hoặc đường dẫn (vd. main/index)"
              aria-label="Tìm file hoặc đường dẫn trong dự án"
              spellCheck={false}
            />
            {query && (
              <button className="icon-btn tiny" aria-label="Xoá tìm kiếm" onClick={() => setQuery('')}>
                <IconX size={12} />
              </button>
            )}
          </div>
          {searchMode && (
            <div className="small muted explorer-meta" aria-live="polite">
              {searching && !results ? 'Đang tìm…' : results?.error ? results.error : results ? (results.total ? `${results.total > results.items.length ? `${results.items.length}/${results.total}` : results.total} kết quả` : 'Không có file nào khớp.') : ''}
              {results?.capped ? ' · dự án quá lớn, chỉ tìm trong 60 000 file đầu' : ''}
            </div>
          )}
          {!searchMode && top?.error && <p className="error-text small explorer-empty">{top.error}</p>}
          {!searchMode && top?.loading && !top.entries && <p className="small muted explorer-empty">Đang đọc thư mục…</p>}
          {!searchMode && top?.entries && top.entries.length === 0 && <p className="small muted explorer-empty">Thư mục trống.</p>}

          <div className="explorer-list" role="tree" aria-label={`File của ${baseName(root)}`} aria-multiselectable="true" ref={list} onKeyDown={onKey}>
            {rows.map((r) => {
              const isSel = selected.has(r.key);
              const isOpen = !searchMode && r.entry.dir && expanded.has(r.entry.rel);
              const sub = isOpen ? dirs[r.entry.rel] : undefined;
              const pad = 6 + r.depth * 14;
              return (
                <div key={r.key} className="fx-item">
                  <div
                    role="treeitem"
                    data-key={r.key}
                    aria-level={r.depth + 1}
                    aria-selected={isSel}
                    aria-expanded={!searchMode && r.entry.dir ? isOpen : undefined}
                    tabIndex={r.key === focusKey ? 0 : -1}
                    className={`fx-row ${isSel ? 'sel' : ''}`}
                    style={{ paddingLeft: pad }}
                    onClick={(ev) => onRowClick(ev, r)}
                    onDoubleClick={() => !r.entry.dir && tag([r.key])}
                    onFocus={() => setFocusKey(r.key)}
                    title={r.entry.rel}
                  >
                    <span className={`fx-twisty ${isOpen ? 'open' : ''}`} aria-hidden="true">
                      {r.entry.dir && !searchMode && <IconChevron size={12} />}
                    </span>
                    <input type="checkbox" tabIndex={-1} checked={isSel} aria-label={`Chọn ${r.entry.name}`} onClick={(ev) => ev.stopPropagation()} onChange={() => toggleSelect(r.key)} />
                    <span className={`fx-icon ${r.entry.dir ? 'dir' : ''}`} aria-hidden="true">
                      {r.entry.dir ? <IconFolder size={14} /> : <IconFile size={14} />}
                    </span>
                    {searchMode ? <PathLabel rel={r.entry.rel} query={query} /> : <span className="fx-name ellipsis">{r.entry.name}</span>}
                    {!searchMode && !r.entry.dir && <span className="fx-size">{size(r.entry.size)}</span>}
                    <button
                      className="fx-tag"
                      tabIndex={-1}
                      title={`Tag @${r.key} vào tin nhắn`}
                      aria-label={`Tag ${r.entry.name} vào tin nhắn`}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        tag([r.key]);
                      }}
                    >
                      @
                    </button>
                  </div>
                  {sub?.loading && !sub.entries && (
                    <div className="fx-note small muted" style={{ paddingLeft: pad + 40 }}>
                      Đang đọc…
                    </div>
                  )}
                  {sub?.error && (
                    <div className="fx-note small error-text" style={{ paddingLeft: pad + 40 }}>
                      {sub.error}
                    </div>
                  )}
                  {sub?.entries && sub.entries.length === 0 && (
                    <div className="fx-note small muted" style={{ paddingLeft: pad + 40 }}>
                      Trống
                    </div>
                  )}
                  {sub?.truncated && (
                    <div className="fx-note small muted" style={{ paddingLeft: pad + 40 }}>
                      Chỉ hiện 2000 mục đầu.
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className={`explorer-foot ${selected.size ? 'has-sel' : ''}`}>
            {selected.size ? (
              <>
                <span className="small" aria-live="polite">
                  Đã chọn {selected.size}
                </span>
                <button className="btn tiny ghost" onClick={() => setSelected(new Set())}>
                  Bỏ chọn
                </button>
                <div className="grow" />
                <button className="btn small primary" onClick={() => tag(ordered())} title="Thêm các mục đã chọn vào khung soạn dưới dạng @đường-dẫn">
                  <IconSend size={13} /> Tag ({selected.size})
                </button>
              </>
            ) : (
              <span className="small muted">Bấm @ để tag nhanh · Ctrl/Shift + bấm để chọn nhiều · Enter để tag</span>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
