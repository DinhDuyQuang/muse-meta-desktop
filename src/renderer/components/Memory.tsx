import { useCallback, useEffect, useState } from 'react';
import type { MemoryItem, MemoryScope } from '../../shared/memory';
import type { RagSessionRow, RagStats } from '../../shared/rag';
import { muse } from '../api';
import { baseName, relTime } from '../format';
import { confirmAction, openSession, toast, useStore } from '../store';

const NO_WS: string[] = [];

const SCOPE_LABEL: Record<MemoryScope, string> = {
  global: 'Toàn cục',
  project: 'Dự án',
  general: 'Chat chung',
};

function RagTab() {
  const [stats, setStats] = useState<RagStats>({ sessions: 0, chunks: 0, excludedSessions: 0 });
  const [sessions, setSessions] = useState<RagSessionRow[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [st, rows] = await Promise.all([muse.rag.stats(), muse.rag.listSessions()]);
      setStats(st);
      setSessions(rows);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleExclude = async (r: RagSessionRow) => {
    await muse.rag.setExcluded(r.sessionId, !r.excluded);
    void load();
  };

  const remove = async (r: RagSessionRow) => {
    await muse.rag.deleteSession(r.sessionId);
    void load();
  };

  const clearAll = () => {
    confirmAction({
      title: 'Xoá toàn bộ chỉ mục RAG',
      body: 'Xoá tất cả đoạn hội thoại đã lập chỉ mục cục bộ. Lịch sử chat gốc không bị ảnh hưởng; các cuộc trò chuyện sẽ được lập chỉ mục lại khi mở.',
      confirmLabel: 'Xoá chỉ mục',
      danger: true,
      risk: 'write',
      onConfirm: async () => {
        await muse.rag.clearAll();
        toast('Đã xoá toàn bộ chỉ mục RAG.', 'ok');
        void load();
      },
    });
  };

  return (
    <div className="mem-view">
      <p className="small muted">
        Chỉ mục tìm kiếm toàn văn (FTS5) trên lịch sử chat trong AppData, tách biệt theo không gian (Chat chung / từng Dự án), không gọi model.
      </p>
      <div className="row between wrap gap-sm">
        <span className="small">
          Đã lập chỉ mục: <strong>{stats.sessions}</strong> cuộc trò chuyện · <strong>{stats.chunks}</strong> đoạn
          {stats.excludedSessions > 0 ? ` (${stats.excludedSessions} đã loại trừ)` : ''}
        </span>
        <div className="row gap-sm">
          <button type="button" className="btn small" onClick={() => void load()}>
            Làm mới
          </button>
          <button type="button" className="btn small danger" disabled={stats.chunks === 0} onClick={clearAll}>
            Xoá chỉ mục RAG
          </button>
        </div>
      </div>
      {loading && !sessions.length ? (
        <p className="small muted">Đang tải…</p>
      ) : sessions.length === 0 ? (
        <p className="small muted">Chưa có cuộc trò chuyện nào được lập chỉ mục. Mở hoặc gửi tin nhắn trong một cuộc trò chuyện để lập chỉ mục tự động.</p>
      ) : (
        <div className="mem-list">
          {sessions.map((r) => (
            <div key={r.sessionId} className={`mem-card ${r.excluded ? 'dim' : ''}`}>
              <div className="row between gap-sm">
                <div className="row gap-sm">
                  <button type="button" className="link-btn" onClick={() => void openSession(r.sessionId)}>
                    <strong>{r.sessionTitle}</strong>
                  </button>
                  <span className="pill">{r.namespace === 'global' ? 'Chat chung' : baseName(r.namespace.replace(/^project:/, ''))}</span>
                  <span className="pill">{r.chunks} đoạn</span>
                  {r.excluded && <span className="pill">Loại trừ</span>}
                </div>
                <span className="small muted">{relTime(r.indexedAt)}</span>
              </div>
              <div className="row gap-sm">
                <button type="button" className="btn tiny ghost" onClick={() => void toggleExclude(r)}>
                  {r.excluded ? 'Bỏ loại trừ' : 'Loại trừ'}
                </button>
                <button type="button" className="btn tiny danger" onClick={() => void remove(r)}>
                  Xoá khỏi chỉ mục
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function MemoryView() {
  const workspaces = useStore((s) => s.prefs?.workspaces ?? NO_WS);
  const currentProject = useStore((s) => s.project);
  const [subTab, setSubTab] = useState<'memory' | 'rag'>('memory');
  const [filterScope, setFilterScope] = useState<MemoryScope | 'all'>('all');
  const [q, setQ] = useState('');
  const [items, setItems] = useState<MemoryItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Create form state
  const [scope, setScope] = useState<MemoryScope>('global');
  const [proj, setProj] = useState<string>(currentProject || workspaces[0] || '');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    if (!proj && (currentProject || workspaces[0])) setProj(currentProject || workspaces[0] || '');
  }, [currentProject, workspaces, proj]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await muse.memory.list({ scope: filterScope, q: q.trim() || undefined });
      setItems(list);
    } finally {
      setLoading(false);
    }
  }, [filterScope, q]);

  useEffect(() => {
    if (subTab === 'memory') void load();
  }, [load, subTab]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await muse.memory.create({
      scope,
      projectPath: scope === 'project' ? proj : null,
      title,
      content,
      pinned,
    });
    if (!res.ok) {
      toast(res.error || 'Không lưu được Memory.', 'error');
      return;
    }
    setTitle('');
    setContent('');
    setPinned(false);
    toast('Đã lưu Memory.', 'ok');
    void load();
  };

  const toggle = async (item: MemoryItem, patch: { pinned?: boolean; enabled?: boolean; excluded?: boolean }) => {
    const res = await muse.memory.update(item.id, patch);
    if (!res.ok) toast(res.error || 'Không cập nhật được Memory.', 'error');
    else void load();
  };

  const remove = (item: MemoryItem) => {
    confirmAction({
      title: 'Xoá Memory',
      body: `Xoá vĩnh viễn mục "${item.title}" khỏi cơ sở dữ liệu của Desktop? Không ảnh hưởng file trong dự án.`,
      confirmLabel: 'Xoá',
      danger: true,
      risk: 'write',
      onConfirm: async () => {
        const res = await muse.memory.remove(item.id);
        if (!res.ok) toast(res.error || 'Không xoá được Memory.', 'error');
        else void load();
      },
    });
  };

  return (
    <div className="mem-view">
      <div className="diff-seg" role="tablist" aria-label="Quản lý Memory và RAG">
        <button type="button" role="tab" aria-selected={subTab === 'memory'} className={`diff-seg-btn ${subTab === 'memory' ? 'active' : ''}`} onClick={() => setSubTab('memory')}>
          Memory dài hạn
        </button>
        <button type="button" role="tab" aria-selected={subTab === 'rag'} className={`diff-seg-btn ${subTab === 'rag' ? 'active' : ''}`} onClick={() => setSubTab('rag')}>
          RAG (Chỉ mục hội thoại)
        </button>
      </div>

      {subTab === 'rag' ? (
        <RagTab />
      ) : (
        <>
          <p className="small muted">
            Lưu ghi chú dài hạn ngoài thư mục dự án, tách biệt theo phạm vi (Toàn cục, từng Dự án, Chat chung). Chỉ mục đang bật và không bị loại trừ mới được đưa vào ngữ cảnh.
          </p>

          <form className="mem-form" onSubmit={(e) => void create(e)}>
            <div className="row gap-sm wrap">
              <select className="input" aria-label="Phạm vi Memory" value={scope} onChange={(e) => setScope(e.target.value as MemoryScope)}>
                <option value="global">Toàn cục</option>
                <option value="project">Dự án</option>
                <option value="general">Chat chung</option>
              </select>
              {scope === 'project' && (
                <select className="input" aria-label="Chọn dự án cho Memory" value={proj} onChange={(e) => setProj(e.target.value)}>
                  {workspaces.length === 0 ? (
                    <option value="">(Chưa ghim dự án nào)</option>
                  ) : (
                    workspaces.map((w) => (
                      <option key={w} value={w}>
                        {baseName(w)}
                      </option>
                    ))
                  )}
                </select>
              )}
              <input
                className="input grow"
                aria-label="Tiêu đề Memory"
                placeholder="Tiêu đề ngắn (vd. Quy ước code)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <textarea
              className="input"
              rows={2}
              aria-label="Nội dung Memory"
              placeholder="Nội dung ghi nhớ..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
            <div className="row between">
              <label className="small row gap-sm">
                <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} /> Ghim ưu tiên
              </label>
              <button type="submit" className="btn small primary">
                Thêm Memory
              </button>
            </div>
          </form>

          <div className="row gap-sm mem-toolbar">
            <div className="diff-seg" role="group" aria-label="Lọc theo phạm vi">
              {(['all', 'global', 'project', 'general'] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  className={`diff-seg-btn ${filterScope === sc ? 'active' : ''}`}
                  aria-pressed={filterScope === sc}
                  onClick={() => setFilterScope(sc)}
                >
                  {sc === 'all' ? 'Tất cả' : SCOPE_LABEL[sc]}
                </button>
              ))}
            </div>
            <input className="input grow" aria-label="Tìm Memory" placeholder="Tìm trong Memory…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>

          {loading && !items.length ? (
            <p className="small muted">Đang tải Memory…</p>
          ) : items.length === 0 ? (
            <p className="small muted">Chưa có mục Memory nào.</p>
          ) : (
            <div className="mem-list">
              {items.map((it) => (
                <div key={it.id} className={`mem-card ${!it.enabled || it.excluded ? 'dim' : ''}`}>
                  <div className="row between gap-sm">
                    <div className="row gap-sm">
                      <strong>{it.title}</strong>
                      <span className="pill">
                        {SCOPE_LABEL[it.scope]}
                        {it.scope === 'project' && it.projectPath ? ` · ${baseName(it.projectPath)}` : ''}
                      </span>
                      {it.pinned && <span className="pill cls-read">Đã ghim</span>}
                      {it.excluded && <span className="pill">Loại trừ</span>}
                    </div>
                    <span className="small muted">{relTime(it.updatedAt)}</span>
                  </div>
                  <p className="small mem-content">{it.content}</p>
                  <div className="row gap-sm">
                    <button type="button" className="btn tiny ghost" onClick={() => void toggle(it, { pinned: !it.pinned })}>
                      {it.pinned ? 'Bỏ ghim' : 'Ghim'}
                    </button>
                    <button type="button" className="btn tiny ghost" onClick={() => void toggle(it, { enabled: !it.enabled })}>
                      {it.enabled ? 'Tắt' : 'Bật'}
                    </button>
                    <button type="button" className="btn tiny ghost" onClick={() => void toggle(it, { excluded: !it.excluded })}>
                      {it.excluded ? 'Bỏ loại trừ' : 'Loại trừ'}
                    </button>
                    <button type="button" className="btn tiny danger" onClick={() => remove(it)}>
                      Xoá
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
