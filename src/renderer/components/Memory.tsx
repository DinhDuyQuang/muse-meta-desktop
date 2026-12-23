import { useCallback, useEffect, useState } from 'react';
import type { MemoryItem, MemoryScope } from '../../shared/memory';
import { muse } from '../api';
import { baseName, relTime } from '../format';
import { confirmAction, toast, useStore } from '../store';

const NO_WS: string[] = [];

const SCOPE_LABEL: Record<MemoryScope, string> = {
  global: 'Toàn cục',
  project: 'Dự án',
  general: 'Chat chung',
};

export function MemoryView() {
  const workspaces = useStore((s) => s.prefs?.workspaces ?? NO_WS);
  const currentProject = useStore((s) => s.project);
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
    void load();
  }, [load]);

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
    </div>
  );
}
