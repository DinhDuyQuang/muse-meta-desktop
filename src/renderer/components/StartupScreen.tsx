import { useEffect, useState } from 'react';
import { muse } from '../api';
import { setState, updatePrefs, useStore } from '../store';
import { Logo } from './Logo';

export function StartupScreen() {
  const host = useStore((s) => s.host);
  const dockerMode = useStore((s) => s.prefs?.runtime === 'docker');
  const [installCmd, setInstallCmd] = useState('');

  useEffect(() => {
    void muse.cli.installCommand().then(setInstallCmd);
  }, []);

  if (host.status === 'starting' || host.status === 'idle') {
    if (dockerMode) {
      return (
        <div className="startup">
          <div className="startup-card">
            <div className="startup-brand">
              <Logo size={56} />
              <div className="spinner" aria-hidden="true" />
            </div>
            <h2>Đang kết nối Muse CLI trên Docker…</h2>
            <p className="muted">
              Desktop kiểm tra Docker Desktop và container rồi chạy <code>docker exec -i … muse serve</code>, chỉ thực hiện bắt tay giao thức. Chưa có yêu cầu nào tới model.
            </p>
            {host.status === 'starting' && host.log.length > 0 && <pre className="log">{host.log.join('\n')}</pre>}
          </div>
        </div>
      );
    }
    return (
      <div className="startup">
        <div className="startup-card">
          <div className="startup-brand">
            <Logo size={56} />
            <div className="spinner" aria-hidden="true" />
          </div>
          <h2>Đang kết nối Muse Code CLI…</h2>
          <p className="muted">
            Desktop khởi chạy <code>muse serve</code> và chỉ thực hiện bắt tay giao thức. Chưa có session nào được nạp, không có yêu cầu nào tới model.
          </p>
          {host.status === 'starting' && host.log.length > 0 && <pre className="log">{host.log.join('\n')}</pre>}
        </div>
      </div>
    );
  }

  if (host.status === 'cli-missing') {
    return (
      <div className="startup">
        <div className="startup-card">
          <Logo size={56} />
          <h2>Chưa tìm thấy Muse Code CLI</h2>
          <p>Muse Desktop là giao diện cho Muse Code CLI, nên cần cài CLI trước. Theo hướng dẫn của Meta Dashboard, chạy lệnh sau trong PowerShell:</p>
          <div className="code-row">
            <code>{installCmd}</code>
            <button className="btn" onClick={() => void muse.shell.copy(installCmd)}>
              Copy
            </button>
          </div>
          <p className="muted small">
            Desktop không tự chạy lệnh này. Sau khi cài xong, bấm "Kiểm tra lại" (không cần khởi động lại máy; Desktop đọc PATH mới nhất từ registry).
          </p>
          {host.cli.notes.length > 0 && (
            <ul className="small muted">
              {host.cli.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          <div className="row gap">
            <button className="btn primary" onClick={() => void muse.host.start()}>
              Kiểm tra lại
            </button>
            <button className="btn" onClick={() => setState({ modal: { kind: 'settings', tab: 'runtime' } })}>
              Chỉ định đường dẫn CLI…
            </button>
          </div>
          {host.docker && (
            <section className="startup-alt" aria-labelledby="startup-docker-title">
              <h3 id="startup-docker-title">Dùng Muse CLI trên Docker Desktop</h3>
              <p className="muted small">
                {host.docker === 'engine-down'
                  ? 'Docker Desktop đã cài nhưng chưa chạy. Nếu bạn chạy Muse CLI trong Docker, mở Docker Desktop, chờ đến khi Engine running rồi bấm "Kiểm tra lại": Desktop tự chuyển sang CLI trên Docker khi thấy container Muse CLI.'
                  : 'Docker Desktop đang chạy nhưng chưa có container Muse CLI. Bấm nút bên dưới, rồi trong Cài đặt ▸ CLI/Runtime bấm "Cập nhật mount theo dự án đã ghim" để build và chạy container (lần đầu tải khoảng 470 MB).'}
              </p>
              <button className="btn" onClick={() => void updatePrefs({ runtime: 'docker' }).then(() => muse.host.restart())}>
                Dùng Muse CLI trên Docker
              </button>
            </section>
          )}
        </div>
      </div>
    );
  }

  if (host.status === 'error') {
    const docker = host.cli?.source === 'docker';
    return (
      <div className="startup">
        <div className="startup-card">
          <Logo size={56} />
          <h2>{docker ? 'Không kết nối được Muse CLI trên Docker' : 'Không kết nối được Muse Code CLI'}</h2>
          <p className="error-text" role="alert">
            {host.message}
          </p>
          {host.log.length > 0 && <pre className="log">{host.log.join('\n')}</pre>}
          <div className="row gap wrap">
            <button className="btn primary" onClick={() => void muse.host.restart()}>
              Thử lại
            </button>
            {docker ? (
              <button className="btn" onClick={() => void updatePrefs({ runtime: 'local' }).then(() => muse.host.restart())}>
                Chuyển về CLI trên máy tính
              </button>
            ) : (
              <button className="btn" onClick={() => void muse.cli.openTerminal({ args: [] })}>
                Mở muse trong terminal
              </button>
            )}
            <button className="btn" onClick={() => setState({ modal: { kind: 'settings', tab: 'runtime' } })}>
              {docker ? 'Cài đặt Docker' : 'Cài đặt Desktop'}
            </button>
          </div>
        </div>
      </div>
    );
  }
  return null;
}
