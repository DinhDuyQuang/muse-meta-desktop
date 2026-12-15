import { useState } from 'react';
import { act, muse } from '../api';
import { accountStateLabel } from '../format';
import { errorText, refreshAccount, setState, toast, useStore } from '../store';
import { IconKey, IconLogout, IconTerminal, IconUser } from './Icons';

/**
 * Login, API key and logout. Every action is done by the Muse CLI
 * (`account/*`); the credential file itself is never read. Shared by
 * Settings ▸ Tài khoản and the Hồ sơ dialog.
 */
export function AccountSection() {
  const account = useStore((s) => s.account);
  const login = useStore((s) => s.login);
  const files = useStore((s) => s.cliFiles);
  const [apiKey, setApiKey] = useState('');
  const [confirmLogout, setConfirmLogout] = useState(false);

  const start = async (type: 'deviceCode' | 'apiKey') => {
    const r = await act<{ verificationUrl?: string; userCode?: string }>('account/loginStart', type === 'apiKey' ? { type, apiKey } : { type });
    if (!r.ok) return toast(errorText(r.error), 'error');
    setApiKey('');
    if (type === 'deviceCode') {
      setState({ login: { verificationUrl: r.result.verificationUrl, userCode: r.result.userCode } });
      if (r.result.verificationUrl) void muse.shell.openExternal(r.result.verificationUrl);
    } else {
      toast('Đã lưu API key qua Muse CLI.', 'ok');
      void refreshAccount();
    }
  };

  return (
    <div className="account-section">
      <div className="kv">
        <span>Trạng thái</span>
        <strong>{account ? accountStateLabel(account.state) : '—'}</strong>
      </div>
      {account?.label && (
        <div className="kv">
          <span>Tài khoản</span>
          <span>{account.label}</span>
        </div>
      )}
      {files && (
        <div className="kv">
          <span>File thông tin đăng nhập</span>
          <code className="small">{files.authPath}</code>
        </div>
      )}
      <p className="small muted">Desktop không đọc nội dung file thông tin đăng nhập. Mọi thao tác đăng nhập/đăng xuất đều do Muse CLI thực hiện.</p>
      {login?.verificationUrl && !login.outcome && (
        <div className="confirm-inline">
          <div>Mở trang sau để đăng nhập và xác nhận mã:</div>
          <div className="code-row">
            <code>{login.verificationUrl}</code>
            <button className="btn small" onClick={() => void muse.shell.openExternal(login.verificationUrl!)}>
              Mở
            </button>
          </div>
          <div>
            Mã: <strong className="usercode">{login.userCode}</strong>
          </div>
          <button className="btn small" onClick={() => void act('account/loginCancel').then(() => setState({ login: null }))}>
            Huỷ đăng nhập
          </button>
        </div>
      )}
      <div className="row gap wrap">
        <button className="btn primary" onClick={() => void start('deviceCode')}>
          <IconUser size={15} /> Đăng nhập tài khoản Meta
        </button>
        <button className="btn" onClick={() => void muse.cli.openTerminal({ args: ['login'] })}>
          <IconTerminal size={15} /> muse login trong terminal
        </button>
      </div>
      <div className="row gap">
        <input className="input grow" type="password" placeholder="Hoặc nhập API key" aria-label="API key" value={apiKey} onChange={(e) => setApiKey(e.target.value)} autoComplete="off" />
        <button className="btn" disabled={!apiKey.trim()} onClick={() => void start('apiKey')}>
          <IconKey size={15} /> Lưu API key
        </button>
      </div>
      {account && account.state !== 'loggedOut' && (
        <div className="row gap wrap">
          {confirmLogout ? (
            <>
              <span className="small">Muse CLI sẽ xoá thông tin đăng nhập đã lưu. Tiếp tục?</span>
              <button className="btn" onClick={() => setConfirmLogout(false)}>
                Huỷ
              </button>
              <button
                className="btn danger"
                onClick={async () => {
                  const r = await act('account/logout');
                  setConfirmLogout(false);
                  if (!r.ok) toast(errorText(r.error), 'error');
                  else void refreshAccount();
                }}
              >
                Đăng xuất
              </button>
            </>
          ) : (
            <button className="btn danger" onClick={() => setConfirmLogout(true)}>
              <IconLogout size={15} /> Đăng xuất…
            </button>
          )}
        </div>
      )}
    </div>
  );
}
