import { useEffect, useState } from 'react';
import type { VercelDeployment, VercelDomain, VercelEnvVar, VercelProject, VercelStatus, VercelTeam } from '../../shared/vercel';
import { muse } from '../api';
import { confirmAction, toast } from '../store';

export function VercelPopup() {
  const [status, setStatus] = useState<VercelStatus | null>(null);
  const [teams, setTeams] = useState<VercelTeam[]>([]);
  const [teamId, setTeamId] = useState<string>('');
  const [projects, setProjects] = useState<VercelProject[]>([]);
  const [project, setProject] = useState<VercelProject | null>(null);
  const [tab, setTab] = useState<'deployments' | 'domains' | 'env'>('deployments');
  const [deployments, setDeployments] = useState<VercelDeployment[]>([]);
  const [domains, setDomains] = useState<VercelDomain[]>([]);
  const [envs, setEnvs] = useState<VercelEnvVar[]>([]);
  const [logs, setLogs] = useState<string[]>([]);

  const loadRoot = async () => {
    const st = await muse.vercel.status();
    setStatus(st);
    if (!st.connected) return;
    const [tm, pr] = await Promise.all([muse.vercel.teams(), muse.vercel.projects(teamId || undefined)]);
    if (tm.ok) setTeams(tm.teams);
    if (pr.ok) {
      setProjects(pr.projects);
      if (pr.projects[0]) setProject(pr.projects[0]);
    }
  };

  useEffect(() => {
    void loadRoot();
  }, [teamId]);

  useEffect(() => {
    if (!project || !status?.connected) return;
    const tid = teamId || undefined;
    if (tab === 'deployments') void muse.vercel.deployments(project.id, tid).then((r) => r.ok && setDeployments(r.deployments));
    if (tab === 'domains') void muse.vercel.domains(project.id, tid).then((r) => r.ok && setDomains(r.domains));
    if (tab === 'env') void muse.vercel.envVars(project.id, tid).then((r) => r.ok && setEnvs(r.envs));
  }, [project, tab, teamId, status?.connected]);

  const redeploy = (d: VercelDeployment) => {
    confirmAction({
      title: 'Redeploy Vercel',
      body: `Triển khai lại "${d.name}" (${d.uid})?`,
      confirmLabel: 'Redeploy',
      risk: 'deploy',
      onConfirm: async () => {
        const r = await muse.vercel.redeploy(d.uid, d.name, teamId || undefined);
        if (r.ok) toast('Đã gửi yêu cầu redeploy.', 'ok');
        else toast(r.error || 'Không redeploy được.', 'error');
      },
    });
  };

  const rollback = (d: VercelDeployment) => {
    if (!project) return;
    confirmAction({
      title: 'Rollback Vercel',
      body: `Quay lại deployment ${d.uid} cho dự án ${project.name}?`,
      confirmLabel: 'Rollback',
      danger: true,
      risk: 'deploy',
      onConfirm: async () => {
        const r = await muse.vercel.rollback(project.id, d.uid, teamId || undefined);
        if (r.ok) toast('Đã rollback deployment.', 'ok');
        else toast(r.error || 'Không rollback được.', 'error');
      },
    });
  };

  if (!status) return <p className="small muted">Đang kiểm tra kết nối Vercel…</p>;
  if (!status.connected) return <p className="small muted">{status.error || 'Chưa kết nối Vercel. Mở Cài đặt ▸ Kết nối để đăng nhập.'}</p>;

  return (
    <div className="mem-view">
      <div className="row between wrap gap-sm">
        <span className="small">
          Vercel: <strong>{status.username || status.email}</strong> {!status.restApiOk && <span className="error-text">({status.error})</span>}
        </span>
        <button type="button" className="btn tiny" onClick={() => void loadRoot()}>
          Làm mới
        </button>
      </div>
      <div className="row gap-sm wrap">
        <select className="input" aria-label="Chọn Team Vercel" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
          <option value="">Tài khoản cá nhân</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <select
          className="input grow"
          aria-label="Chọn Project Vercel"
          value={project?.id || ''}
          onChange={(e) => setProject(projects.find((p) => p.id === e.target.value) || null)}
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      <div className="diff-seg" role="tablist" aria-label="Thông tin dự án Vercel">
        {(
          [
            ['deployments', 'Deployments'],
            ['domains', 'Domains'],
            ['env', 'Biến môi trường'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`diff-seg-btn ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'deployments' && (
        <div className="mem-list">
          {deployments.map((d) => (
            <div key={d.uid} className="mem-card">
              <div className="row between gap-sm">
                <strong>{d.url}</strong>
                <span className="pill">{d.state}</span>
              </div>
              <div className="row gap-sm">
                <button type="button" className="btn tiny ghost" onClick={() => void muse.vercel.logs(d.uid, teamId || undefined).then((r) => r.ok && setLogs(r.lines))}>
                  Log
                </button>
                <button type="button" className="btn tiny" onClick={() => redeploy(d)}>
                  Redeploy
                </button>
                <button type="button" className="btn tiny danger" onClick={() => rollback(d)}>
                  Rollback
                </button>
              </div>
            </div>
          ))}
          {logs.length > 0 && <pre className="ctx-preview">{logs.join('\n')}</pre>}
        </div>
      )}

      {tab === 'domains' && (
        <div className="mem-list">
          {domains.map((d) => (
            <div key={d.name} className="mem-card">
              <div className="row between">
                <strong>{d.name}</strong>
                <span className="pill">{d.verified ? 'Đã xác minh' : 'Chờ xác minh'}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'env' && (
        <div className="mem-list">
          {envs.map((e) => (
            <div key={e.id} className="mem-card">
              <div className="row between">
                <code>{e.key}</code>
                <span className="pill">{e.maskedValue}</span>
              </div>
              <span className="small muted">{e.target.join(', ')}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
