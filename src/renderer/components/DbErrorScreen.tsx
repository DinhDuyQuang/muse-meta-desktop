import { useEffect, useState } from 'react';
import type { DbStatus, OpResult } from '../../shared/ipc';
import { muse } from '../api';
import { bytes, dateTime } from '../format';
import { confirmAction, setState, toast } from '../store';
import { IconAlert, IconFolder, IconRefresh, IconRetry } from './Icons';

/** Applies a DB action result: new status into the store, toast on failure. */
function applied(r: OpResult & { status: DbStatus }, done: string): void {
  setState({ db: r.status });
  if (r.ok) toast(done, 'ok');
  else toast(r.error || 'Thao tác với cơ sở dữ liệu không thành công.', 'error');
}

export function confirmRestoreDb(name: string, at: string): void {
  confirmAction({
    title: 'Khôi phục cơ sở dữ liệu từ bản sao lưu',
    risk: 'write',
    body: 'Desktop thay file app.db bằng bản sao lưu đã chọn. File hiện tại không bị xoá: nó được giữ lại cạnh app.db với đuôi .before-restore-<thời điểm>. Dữ liệu ghi sau thời điểm sao lưu sẽ không có trong bản khôi phục.',
    details: [`Bản sao lưu: ${name}`, `Thời điểm: ${dateTime(at)}`],
    confirmLabel: 'Khôi phục',
    onConfirm: async () => applied(await muse.db.restoreBackup(name), 'Đã khôi phục cơ sở dữ liệu từ bản sao lưu.'),
  });
}

export function confirmResetDb(path: string): void {
  confirmAction({
    title: 'Tạo cơ sở dữ liệu mới',
    risk: 'write',
    danger: true,
    body: 'Desktop đổi tên file đang lỗi thành app.db.broken-<thời điểm> (không xoá) và tạo một cơ sở dữ liệu trống. Session của Muse CLI không nằm trong file này nên không bị ảnh hưởng.',
    details: [`File: ${path}`],
    confirmLabel: 'Tạo cơ sở dữ liệu mới',
    onConfirm: async () => applied(await muse.db.resetBroken(), 'Đã tạo cơ sở dữ liệu mới. File lỗi được giữ lại để kiểm tra.'),
  });
}

export function openDbFolder(): void {
  void muse.db.openFolder().then((r) => !r.ok && toast(r.error || 'Không mở được thư mục.', 'error'));
}

/**
 * Shown in the main area while the app database cannot be used (STORE-01):
 * what went wrong, where the file is, and the ways out. Every action that
 * replaces a file goes through confirmAction.
 */
export function DbErrorScreen({ db }: { db: DbStatus }) {
  const [pick, setPick] = useState(db.backups[0]?.name ?? '');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!db.backups.some((b) => b.name === pick)) setPick(db.backups[0]?.name ?? '');
  }, [db.backups, pick]);
  const chosen = db.backups.find((b) => b.name === pick);
  const retry = async () => {
    setBusy(true);
    try {
      const s = await muse.db.reopen();
      setState({ db: s });
      if (s.state === 'error') toast('Cơ sở dữ liệu vẫn chưa mở được.', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="startup db-error">
      <section className="startup-card" aria-labelledby="db-error-title">
        <div className="db-error-head">
          <span className="db-error-icon" aria-hidden="true">
            <IconAlert size={22} />
          </span>
          <h2 id="db-error-title">Không mở được dữ liệu của Muse Desktop</h2>
        </div>
        <p className="error-text" role="alert">
          {db.message || 'Cơ sở dữ liệu đang lỗi.'}
        </p>
        <p className="muted small">
          File này chỉ chứa dữ liệu riêng của Desktop (bộ nhớ đệm, thư viện, cài đặt nâng cao). Session và cài đặt của Muse CLI nằm ở chỗ khác và không bị ảnh hưởng.
        </p>
        <dl className="db-error-facts">
          <dt>File</dt>
          <dd>
            <code className="path-code">{db.path}</code>
          </dd>
          <dt>Phiên bản schema</dt>
          <dd>
            {db.version} / {db.latest}
          </dd>
        </dl>
        <div className="db-error-restore">
          {db.backups.length > 0 ? (
            <label className="db-error-pick">
              <span className="small">Bản sao lưu</span>
              <select className="input" value={pick} onChange={(e) => setPick(e.target.value)}>
                {db.backups.map((b) => (
                  <option key={b.name} value={b.name}>
                    {dateTime(b.at)} · {bytes(b.bytes)} · {b.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="small muted" id="db-no-backup">
              Chưa có bản sao lưu nào trong thư mục backups, nên chưa khôi phục được.
            </p>
          )}
        </div>
        <div className="row gap wrap">
          <button className="btn primary" disabled={!chosen || busy} aria-describedby={chosen ? undefined : 'db-no-backup'} onClick={() => chosen && confirmRestoreDb(chosen.name, chosen.at)}>
            <IconRetry size={14} /> Khôi phục từ backup
          </button>
          <button className="btn danger" disabled={busy} onClick={() => confirmResetDb(db.path)}>
            Tạo cơ sở dữ liệu mới
          </button>
          <button className="btn" onClick={openDbFolder}>
            <IconFolder size={14} /> Mở thư mục dữ liệu
          </button>
          <button className="btn ghost" disabled={busy} aria-busy={busy} onClick={() => void retry()}>
            <IconRefresh size={14} /> Thử lại
          </button>
        </div>
      </section>
    </div>
  );
}
