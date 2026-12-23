import { useEffect, useState } from 'react';
import type { GitHubBranch, GitHubCheckRun, GitHubCommit, GitHubIssue, GitHubPull, GitHubRepo, GitHubStatus } from '../../shared/github';
import { muse } from '../api';
import { relTime } from '../format';
import { addWorkspace, confirmAction, toast } from '../store';

export function GitHubPopup() {
  const [status, setStatus] = useState<GitHubStatus | null>(null);
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [selected, setSelected] = useState<GitHubRepo | null>(null);
  const [tab, setTab] = useState<'branches' | 'commits' | 'pulls' | 'issues' | 'checks'>('pulls');
  const [branches, setBranches] = useState<GitHubBranch[]>([]);
  const [commits, setCommits] = useState<GitHubCommit[]>([]);
  const [pulls, setPulls] = useState<GitHubPull[]>([]);
  const [issues, setIssues] = useState<GitHubIssue[]>([]);
  const [checks, setChecks] = useState<GitHubCheckRun[]>([]);
  const [loading, setLoading] = useState(false);

  const loadRoot = async () => {
    setLoading(true);
    try {
      const st = await muse.github.status();
      setStatus(st);
      if (st.connected) {
        const r = await muse.github.repos();
        if (r.ok) {
          setRepos(r.repos);
          if (!selected && r.repos[0]) setSelected(r.repos[0]);
        } else toast(r.error || 'Không tải được repo GitHub.', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRoot();
  }, []);

  useEffect(() => {
    if (!selected || !status?.connected) return;
    const { owner, name, defaultBranch } = selected;
    if (tab === 'branches') void muse.github.branches(owner, name).then((r) => r.ok && setBranches(r.branches));
    if (tab === 'commits') void muse.github.commits(owner, name, defaultBranch).then((r) => r.ok && setCommits(r.commits));
    if (tab === 'pulls') void muse.github.pulls(owner, name).then((r) => r.ok && setPulls(r.pulls));
    if (tab === 'issues') void muse.github.issues(owner, name).then((r) => r.ok && setIssues(r.issues));
    if (tab === 'checks') void muse.github.checks(owner, name, defaultBranch).then((r) => r.ok && setChecks(r.checks));
  }, [selected, tab, status?.connected]);

  const cloneRepo = async (repo: GitHubRepo) => {
    const r = await muse.github.clone(repo.cloneUrl, repo.name);
    if (r.canceled) return;
    if (!r.ok || !r.path) {
      toast(r.error || 'Không clone được repo.', 'error');
      return;
    }
    toast(`Đã clone vào ${r.path}`, 'ok');
    await addWorkspace(r.path, false);
  };

  const mergePr = (p: GitHubPull) => {
    if (!selected) return;
    confirmAction({
      title: `Merge PR #${p.number}`,
      body: `Gộp "${p.title}" (${p.headRef} → ${p.baseRef}) trên ${selected.fullName}?`,
      confirmLabel: 'Merge PR',
      risk: 'write',
      onConfirm: async () => {
        const r = await muse.github.mergePull(selected.owner, selected.name, p.number);
        if (r.ok) {
          toast(`Đã merge PR #${p.number}.`, 'ok');
          void muse.github.pulls(selected.owner, selected.name).then((x) => x.ok && setPulls(x.pulls));
        } else toast(r.error || 'Không merge được PR.', 'error');
      },
    });
  };

  const closeIss = (i: GitHubIssue) => {
    if (!selected) return;
    confirmAction({
      title: `Đóng Issue #${i.number}`,
      body: `Đóng issue "${i.title}" trên ${selected.fullName}?`,
      confirmLabel: 'Đóng issue',
      risk: 'write',
      onConfirm: async () => {
        const r = await muse.github.closeIssue(selected.owner, selected.name, i.number);
        if (r.ok) {
          toast(`Đã đóng Issue #${i.number}.`, 'ok');
          void muse.github.issues(selected.owner, selected.name).then((x) => x.ok && setIssues(x.issues));
        } else toast(r.error || 'Không đóng được issue.', 'error');
      },
    });
  };

  if (loading && !status) return <p className="small muted">Đang kiểm tra kết nối GitHub…</p>;
  if (!status?.connected) {
    return (
      <div className="mem-view">
        <p className="small muted">{status?.error || 'Chưa kết nối GitHub. Mở Cài đặt ▸ Kết nối để đăng nhập.'}</p>
      </div>
    );
  }

  return (
    <div className="mem-view">
      <div className="row between wrap gap-sm">
        <span className="small">
          Đăng nhập: <strong>@{status.login}</strong> {status.readOnly ? '(chỉ đọc)' : '(đọc & ghi)'}
        </span>
        <button type="button" className="btn tiny" onClick={() => void loadRoot()}>
          Làm mới
        </button>
      </div>
      <div className="row gap-sm wrap">
        <select
          className="input grow"
          aria-label="Chọn repository GitHub"
          value={selected?.fullName || ''}
          onChange={(e) => setSelected(repos.find((r) => r.fullName === e.target.value) || null)}
        >
          {repos.map((r) => (
            <option key={r.id} value={r.fullName}>
              {r.fullName} {r.private ? '(riêng tư)' : ''}
            </option>
          ))}
        </select>
        {selected && (
          <button type="button" className="btn small" onClick={() => void cloneRepo(selected)}>
            Clone &amp; mở dự án…
          </button>
        )}
      </div>

      <div className="diff-seg" role="tablist" aria-label="Thông tin repository">
        {(
          [
            ['pulls', 'Pull Requests'],
            ['issues', 'Issues'],
            ['commits', 'Commits'],
            ['branches', 'Branches'],
            ['checks', 'Checks'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`diff-seg-btn ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'pulls' && (
        <div className="mem-list">
          {pulls.length === 0 ? (
            <p className="small muted">Không có PR đang mở.</p>
          ) : (
            pulls.map((p) => (
              <div key={p.number} className="mem-card">
                <div className="row between gap-sm">
                  <strong>
                    #{p.number} · {p.title}
                  </strong>
                  <span className="small muted">{relTime(p.updatedAt)}</span>
                </div>
                <div className="row between gap-sm">
                  <span className="small muted">
                    {p.headRef} → {p.baseRef} · @{p.user}
                  </span>
                  {!status.readOnly && (
                    <button type="button" className="btn tiny" onClick={() => mergePr(p)}>
                      Merge PR
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'issues' && (
        <div className="mem-list">
          {issues.length === 0 ? (
            <p className="small muted">Không có Issue đang mở.</p>
          ) : (
            issues.map((i) => (
              <div key={i.number} className="mem-card">
                <div className="row between gap-sm">
                  <strong>
                    #{i.number} · {i.title}
                  </strong>
                  {!status.readOnly && (
                    <button type="button" className="btn tiny" onClick={() => closeIss(i)}>
                      Đóng issue
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'commits' && (
        <div className="mem-list">
          {commits.map((c) => (
            <div key={c.sha} className="mem-card">
              <div className="row between gap-sm">
                <span>
                  <code>{c.sha}</code> {c.message}
                </span>
                <span className="small muted">{c.author}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'branches' && (
        <div className="mem-list">
          {branches.map((b) => (
            <div key={b.name} className="mem-card">
              <div className="row between">
                <strong>{b.name}</strong>
                <code className="small muted">{b.sha.slice(0, 7)}</code>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'checks' && (
        <div className="mem-list">
          {checks.length === 0 ? (
            <p className="small muted">Chưa có check run nào.</p>
          ) : (
            checks.map((c) => (
              <div key={c.id} className="mem-card">
                <div className="row between">
                  <strong>{c.name}</strong>
                  <span className="pill">{c.conclusion || c.status}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
