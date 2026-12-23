import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  groupGitChanges,
  sessionEditedFiles,
  type GitChangeGroup,
  type GitChangeItem,
  type GitGroupKey,
  type GitStatusResult,
} from '../../shared/git';
import { muse } from '../api';
import { samePath } from '../format';
import { addWorkspace, tagIntoChat, useStore } from '../store';

const NO_WS: string[] = [];

export interface ChangesPanelProps {
  root: string | null | undefined;
  refreshSignal: number;
  onCountChange?: (count: number) => void;
  onOpenDiff?: (item: GitChangeItem, groupKey: GitGroupKey, status: GitStatusResult) => void;
}

function splitPath(rel: string): { name: string; dir: string } {
  const i = rel.lastIndexOf('/');
  return i >= 0 ? { name: rel.slice(i + 1), dir: rel.slice(0, i) } : { name: rel, dir: '' };
}

export function ChangesPanel({ root, refreshSignal, onCountChange, onOpenDiff }: ChangesPanelProps) {
  const workspaces = useStore((s) => s.prefs?.workspaces ?? NO_WS);
  const activeId = useStore((s) => s.activeId);
  const view = useStore((s) => (s.activeId ? s.views[s.activeId] : undefined));
  const lastTurnId = view?.lastTurn?.turnId;
  const pinned = !!root && workspaces.some((w) => samePath(w, root));

  const [status, setStatus] = useState<GitStatusResult | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!root || !pinned) {
      setStatus(null);
      onCountChange?.(0);
      return;
    }
    setLoading(true);
    try {
      const res = await muse.git.status(root);
      setStatus(res);
      onCountChange?.(res.state === 'ok' ? res.entries.length : 0);
    } finally {
      setLoading(false);
    }
  }, [root, pinned, onCountChange]);

  useEffect(() => {
    void load();
  }, [load, refreshSignal, lastTurnId, activeId]);

  const groups: GitChangeGroup[] = useMemo(() => (status?.state === 'ok' ? groupGitChanges(status.entries) : []), [status]);

  const edited = useMemo(() => {
    if (!root || !view?.items) return new Set<string>();
    return sessionEditedFiles(view.items, root);
  }, [root, view?.items]);

  if (!root) {
    return <p className="small muted explorer-empty">Chọn một dự án hoặc mở một session để xem thay đổi.</p>;
  }

  if (!pinned) {
    return (
      <div className="explorer-empty">
        <p className="small muted">Thư mục của session này chưa được ghim, nên Desktop chưa đọc Git trong đó.</p>
        <button className="btn small" onClick={() => void addWorkspace(root, false)}>
          Ghim thư mục này
        </button>
      </div>
    );
  }

  if (loading && !status) {
    return <p className="small muted explorer-empty">Đang kiểm tra trạng thái Git…</p>;
  }

  if (!status) return null;

  if (status.state === 'no-git') {
    return <p className="small muted explorer-empty">Không tìm thấy Git trên máy.</p>;
  }

  if (status.state === 'not-repo') {
    return <p className="small muted explorer-empty">Thư mục này không phải kho Git.</p>;
  }

  if (status.state === 'error') {
    return <p className="error-text small explorer-empty">{status.error || 'Không đọc được trạng thái Git.'}</p>;
  }

  if (status.entries.length === 0) {
    return (
      <div className="explorer-empty">
        {status.branch && <div className="chg-branch small muted">Nhánh: {status.branch}</div>}
        <p className="small muted">Không có thay đổi nào so với Git.</p>
      </div>
    );
  }

  return (
    <div className="explorer-list chg-list" role="region" aria-label="Thay đổi Git">
      {status.branch && <div className="chg-branch small muted">Nhánh: {status.branch}</div>}
      {groups.map((g) => (
        <div key={g.key} className="chg-group">
          <div className="chg-group-head">
            <span>{g.label}</span>
            <span className="chg-count">{g.items.length}</span>
          </div>
          {g.items.map((item) => {
            const { name, dir } = splitPath(item.entry.path);
            const inSession = edited.has(item.entry.path.toLowerCase());
            const canTag = item.kind !== 'deleted';
            return (
              <div key={`${g.key}:${item.entry.path}`} className="fx-row chg-row">
                <button
                  type="button"
                  className="chg-open"
                  onClick={() => onOpenDiff?.(item, g.key, status)}
                  title={item.entry.origPath ? `${item.entry.origPath} → ${item.entry.path}` : item.entry.path}
                >
                  <span className={`chg-badge kind-${item.kind}`} aria-hidden="true">
                    {item.code}
                  </span>
                  <span className="fx-name ellipsis">
                    {name}
                    {dir && <span className="fx-dir"> {dir}</span>}
                    {item.entry.origPath && <span className="fx-dir"> ← {item.entry.origPath}</span>}
                  </span>
                  {inSession && (
                    <span className="chg-session-pill" title="Được sửa trong session hiện tại">
                      Session này
                    </span>
                  )}
                </button>
                {canTag && (
                  <button
                    type="button"
                    className="fx-tag"
                    title={`Tag @${item.entry.path} vào tin nhắn`}
                    aria-label={`Tag ${name} vào tin nhắn`}
                    onClick={() => tagIntoChat(root, [item.entry.path])}
                  >
                    @
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
