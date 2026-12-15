import { useState } from 'react';
import { accountStateLabel, profileName, untilTime, usageLevel, usageLimits } from '../format';
import { refreshUsage, setState, toast, updatePrefs, useStore } from '../store';
import { AccountSection } from './AccountSection';
import { Modal } from './Modals';
import { initials, StatusChip } from './ui';
import { IconRefresh } from './Icons';

/** Hồ sơ: account, plan, allowance and the Desktop display name in one place. */
export function Profile() {
  const prefs = useStore((s) => s.prefs);
  const account = useStore((s) => s.account);
  const usage = useStore((s) => s.usage);
  const tierName = useStore((s) => s.usageTierName);
  const busy = useStore((s) => s.usageBusy);
  const hostReady = useStore((s) => s.host.status === 'ready');
  const [name, setName] = useState(prefs?.displayName ?? '');
  const close = () => setState({ modal: null });
  const shown = profileName(prefs?.displayName, account?.label) || 'Hồ sơ';
  const limits = usageLimits(usage);
  const dirty = name.trim() !== (prefs?.displayName ?? '');

  const save = async () => {
    await updatePrefs({ displayName: name.trim() });
    toast('Đã lưu tên hiển thị.', 'ok');
  };

  return (
    <Modal title="Hồ sơ" onClose={close}>
      <div className="profile">
        <div className="profile-hero">
          <span className="avatar large" aria-hidden="true">
            {initials(shown)}
          </span>
          <div className="profile-hero-text">
            <div className="profile-hero-name">{shown}</div>
            <div className="row gap-sm wrap">
              <StatusChip tone={account && account.state !== 'loggedOut' ? 'ok' : 'warn'}>{account ? accountStateLabel(account.state) : 'đang kiểm tra…'}</StatusChip>
              {(tierName || usage?.tier) && <StatusChip tone="accent">{tierName || usage?.tier}</StatusChip>}
            </div>
            {account?.label && <div className="small muted">{account.label}</div>}
          </div>
        </div>

        <section className="profile-block">
          <label className="ui-field-label" htmlFor="profile-name">
            Tên hiển thị
          </label>
          <div className="row gap-sm">
            <input
              id="profile-name"
              className="input grow"
              value={name}
              maxLength={60}
              placeholder={profileName('', account?.label) || 'Ví dụ: Quang'}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && dirty && void save()}
            />
            <button className="btn primary" disabled={!dirty} onClick={() => void save()}>
              Lưu
            </button>
          </div>
          <p className="small muted">Chỉ đổi tên hiển thị trên Muse Desktop, không đổi tài khoản Meta.</p>
        </section>

        <section className="profile-block">
          <div className="row between">
            <h3>Hạn mức của tài khoản</h3>
            <button className="btn tiny ghost" disabled={!hostReady || busy} onClick={() => void refreshUsage()} title="usage/refresh: không gọi model, không cần session">
              <IconRefresh size={13} /> {busy ? 'Đang kiểm tra…' : 'Kiểm tra lại'}
            </button>
          </div>
          {limits.length === 0 && <p className="small muted">Chưa có số liệu hạn mức.</p>}
          {limits.map((l) => (
            <div key={l.key} className="limit-row">
              <div className="row between small">
                <span>{l.label}</span>
                <span className="muted">{l.stale ? '—' : `đã dùng ${l.usedPercent}% · còn ${Math.max(0, 100 - l.usedPercent)}%`}</span>
              </div>
              <div className={`bar ${usageLevel(l.usedPercent)}`} role="progressbar" aria-label={l.label} aria-valuenow={l.stale ? 0 : l.usedPercent} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${l.stale ? 0 : Math.min(100, l.usedPercent)}%` }} />
              </div>
              <div className="small muted">{l.stale ? 'Đã qua thời điểm đặt lại; số liệu mới có sau lượt chat kế tiếp.' : `Đặt lại sau ${untilTime(l.resetsAtMs)}`}</div>
            </div>
          ))}
        </section>

        <section className="profile-block">
          <h3>Đăng nhập</h3>
          <AccountSection />
        </section>
      </div>
    </Modal>
  );
}
