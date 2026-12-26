import { useEffect, useState } from 'react';
import { PenLine, X } from 'lucide-react';
import { changedProfileFields, normalizeProfileEdit, type ProfileEditFields, type ProfileEditKey } from '../../shared/profileEdit';
import type { ScUser } from '../../shared/types';
import { t } from '../../i18n';

const buildFields = (): Array<{ key: ProfileEditKey; label: string; hint?: string }> => [
  { key: 'username', label: t('main.profileEditUsername') },
  { key: 'first_name', label: t('main.profileEditFirstName') },
  { key: 'last_name', label: t('main.profileEditLastName') },
  { key: 'description', label: t('main.profileEditDescription') },
  { key: 'city', label: t('main.profileEditCity') },
  { key: 'country_code', label: t('main.profileEditCountryLabel'), hint: t('main.profileEditCountryHint') },
];

/** Ленивое построение для актуального языка — labels рендерим на лету. */
export function ProfileTextEditor({ user, onClose, onSave }: {
  user: ScUser;
  onClose: () => void;
  onSave: (userId: number, fields: ProfileEditFields) => Promise<void>;
}) {
  const [values, setValues] = useState<ProfileEditFields>(() => Object.fromEntries(buildFields().map(({ key }) => [key, user[key] ?? ''])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopImmediatePropagation(); if (!busy) onClose(); }
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [busy, onClose]);
  const save = async () => {
    if (busy) return;
    setError('');
    try {
      const changes = changedProfileFields(user, normalizeProfileEdit(values));
      if (!Object.keys(changes).length) { onClose(); return; }
      setBusy(true);
      await onSave(user.id, changes);
      onClose();
    } catch (err) { setError(err instanceof Error ? err.message : t('main.profileSaveFailed')); }
    finally { setBusy(false); }
  };
  const inputClass = 'wc-field';
  return <div className="app-backdrop fixed inset-0 z-[240] bg-black/70 wc-glass flex items-center justify-center p-4 sm:p-6" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="profile-text-title" className="app-dialog w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden text-sm text-white">
      <div className="wc-dialog-header">
        <div className="wc-dialog-title">
          <span className="wc-dialog-icon"><PenLine className="w-4 h-4" /></span>
          <div className="min-w-0">
            <h2 id="profile-text-title">{t('main.profileEditTitle')}</h2>
            <p>@{user.permalink || user.username} · ID {user.id}</p>
          </div>
        </div>
        <button type="button" className="wc-dialog-close" disabled={busy} onClick={onClose} aria-label={t('common.close')}><X className="w-4 h-4" /></button>
      </div>
      <form onSubmit={e => { e.preventDefault(); void save(); }} className="flex flex-col flex-1 min-h-0">
        <div className="wc-dialog-body flex-1 overflow-y-auto min-h-0">
          <div className="grid gap-3">{buildFields().map(({ key, label, hint }) => <label key={key} className="grid gap-1.5 text-xs text-zinc-300">
            <span className="font-medium text-zinc-400">{label}</span>
            {key === 'description' ? <textarea className={inputClass} rows={4} maxLength={10000} disabled={busy} value={values[key] ?? ''} onChange={e => setValues(prev => ({ ...prev, [key]: e.target.value }))} /> : <input className={inputClass} maxLength={key === 'country_code' ? 2 : 10000} disabled={busy} value={values[key] ?? ''} onChange={e => setValues(prev => ({ ...prev, [key]: e.target.value }))} />}
            {hint && <span className="text-[11px] text-[color:var(--text-muted)]">{hint}</span>}
          </label>)}</div>
          {error && <p role="alert" className="pic-error">{error}</p>}
        </div>
        <div className="wc-dialog-footer shrink-0">
          <button type="button" disabled={busy} onClick={onClose} className="wc-btn-ghost">{t('main.loginShellCancel')}</button>
          <button type="submit" disabled={busy} className="wc-btn-primary">{busy ? t('main.profileSaving') : t('main.profileImageSave')}</button>
        </div>
      </form>
    </section>
  </div>;
}
