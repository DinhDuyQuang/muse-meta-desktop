import { useEffect, useState } from 'react';
import type { PipelineJob } from '../../shared/pipeline';
import { muse } from '../api';
import { baseName } from '../format';
import { toast, useStore } from '../store';
import { StatusChip, type Tone } from './ui';

const STATUS_TONE: Record<PipelineJob['status'], Tone> = {
  queued: 'neutral',
  running: 'warn',
  gating: 'warn',
  passed: 'ok',
  failed: 'error',
  canceled: 'neutral',
};

const STATUS_LABEL: Record<PipelineJob['status'], string> = {
  queued: 'Đang chờ',
  running: 'Đang chạy',
  gating: 'Đang kiểm tra gate',
  passed: 'Đạt',
  failed: 'Thất bại',
  canceled: 'Đã huỷ',
};

export function PipelinePopup() {
  const workspaces = useStore((s) => s.prefs?.workspaces ?? []);
  const activeProject = useStore((s) => s.project);
  const [jobs, setJobs] = useState<PipelineJob[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [prompt, setPrompt] = useState('');
  const [workspace, setWorkspace] = useState(activeProject || workspaces[0] || '');
  const [gateCommand, setGateCommand] = useState('npm test');
  const [maxSteps, setMaxSteps] = useState('30');
  const [timeoutSec, setTimeoutSec] = useState('600');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const list = await muse.pipeline.list();
    setJobs(list);
    if (!selectedId && list[0]) setSelectedId(list[0].spec.id);
  };

  useEffect(() => {
    void load();
    return muse.pipeline.onUpdate((updated) => {
      setJobs((prev) => {
        const idx = prev.findIndex((j) => j.spec.id === updated.spec.id);
        if (idx < 0) return [updated, ...prev];
        const next = [...prev];
        next[idx] = updated;
        return next;
      });
    });
  }, []);

  const startJob = async () => {
    if (!prompt.trim() || !workspace) {
      toast('Nhập prompt và chọn dự án.', 'error');
      return;
    }
    setBusy(true);
    try {
      const r = await muse.pipeline.start({
        prompt: prompt.trim(),
        workspace,
        gateCommand: gateCommand.trim() || undefined,
        maxModelSteps: Number(maxSteps) || 30,
        timeoutSec: Number(timeoutSec) || 600,
      });
      if (!r.ok || !r.job) {
        toast(r.error || 'Không chạy được pipeline.', 'error');
      } else {
        setPrompt('');
        setSelectedId(r.job.spec.id);
        setJobs((prev) => [r.job!, ...prev]);
      }
    } finally {
      setBusy(false);
    }
  };

  const selected = jobs.find((j) => j.spec.id === selectedId) ?? jobs[0] ?? null;

  return (
    <div className="ext-tab">
      <div className="card install-card">
        <div className="card-head">
          <strong>Chạy Pipeline tự động (muse exec --json + Gate)</strong>
        </div>
        <div className="row gap wrap">
          <select className="input" aria-label="Dự án pipeline" value={workspace} onChange={(e) => setWorkspace(e.target.value)}>
            <option value="">-- Chọn dự án --</option>
            {workspaces.map((w) => (
              <option key={w} value={w}>
                {baseName(w)} — {w}
              </option>
            ))}
          </select>
          <input className="input" style={{ width: 140 }} aria-label="Gate command" placeholder="Gate (vd. npm test)" value={gateCommand} onChange={(e) => setGateCommand(e.target.value)} />
          <input className="input" style={{ width: 80 }} aria-label="Max steps" placeholder="Steps" value={maxSteps} onChange={(e) => setMaxSteps(e.target.value)} />
          <input className="input" style={{ width: 90 }} aria-label="Timeout (s)" placeholder="Timeout" value={timeoutSec} onChange={(e) => setTimeoutSec(e.target.value)} />
        </div>
        <div className="row gap">
          <input
            className="input grow"
            placeholder="Nhập yêu cầu cho pipeline (không mở tab chat)…"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void startJob()}
          />
          <button type="button" className="btn primary" disabled={busy || !prompt.trim() || !workspace} onClick={() => void startJob()}>
            Chạy Pipeline
          </button>
        </div>
      </div>

      <h4>Danh sách Job ({jobs.length})</h4>
      <div className="ext-list">
        {jobs.length === 0 && <p className="small muted">Chưa có pipeline job nào.</p>}
        {jobs.map((j) => (
          <div key={j.spec.id} className="ext-row">
            <div className="ext-main" onClick={() => setSelectedId(j.spec.id)} style={{ cursor: 'pointer' }}>
              <div className="row gap">
                <strong>{j.spec.name}</strong>
                <StatusChip tone={STATUS_TONE[j.status]}>{STATUS_LABEL[j.status]}</StatusChip>
                {j.spec.gateCommand && <span className="pill">{j.spec.gateCommand}</span>}
              </div>
              <div className="small muted ellipsis">{j.spec.workspace}</div>
            </div>
            <div className="ext-actions">
              {(j.status === 'running' || j.status === 'gating' || j.status === 'queued') && (
                <button type="button" className="btn tiny danger" onClick={() => void muse.pipeline.cancel(j.spec.id)}>
                  Huỷ
                </button>
              )}
              <button type="button" className="btn tiny" onClick={() => setSelectedId(j.spec.id)}>
                Log
              </button>
            </div>
          </div>
        ))}
      </div>

      {selected && (
        <div className="card">
          <div className="row between">
            <strong>Log: {selected.spec.name}</strong>
            <StatusChip tone={STATUS_TONE[selected.status]}>{STATUS_LABEL[selected.status]}</StatusChip>
          </div>
          <pre className="output small" style={{ maxHeight: 240, overflow: 'auto' }}>
            {selected.logs.length ? selected.logs.join('\n') : '(Chưa có log)'}
          </pre>
        </div>
      )}
    </div>
  );
}
