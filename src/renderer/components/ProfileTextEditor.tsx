import { useEffect, useState } from 'react';
import { changedProfileFields, normalizeProfileEdit, type ProfileEditFields, type ProfileEditKey } from '../../shared/profileEdit';
import type { ScUser } from '../../shared/types';

const fields: Array<{ key: ProfileEditKey; label: string; hint?: string }> = [
  { key: 'username', label: 'Имя пользователя' },
  { key: 'first_name', label: 'Имя' },
  { key: 'last_name', label: 'Фамилия' },
  { key: 'description', label: 'О себе' },
  { key: 'city', label: 'Город' },
  { key: 'country_code', label: 'Страна', hint: 'Двухбуквенный код страны, например DE. Оставьте пустым, чтобы очистить.' },
];

export function ProfileTextEditor({ user, onClose, onSave }: {
  user: ScUser;
  onClose: () => void;
  onSave: (userId: number, fields: ProfileEditFields) => Promise<void>;
}) {
  const [values, setValues] = useState<ProfileEditFields>(() => Object.fromEntries(fields.map(({ key }) => [key, user[key] ?? ''])));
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
    } catch (err) { setError(err instanceof Error ? err.message : 'Не удалось сохранить профиль'); }
    finally { setBusy(false); }
  };
  const inputClass = 'w-full rounded-xl bg-white/[0.07] border border-white/10 px-3 py-2 text-white focus:outline-none focus:border-orange-400 disabled:opacity-50';
  return <div className="fixed inset-0 z-[240] bg-black/75 backdrop-blur-md flex items-center justify-center p-6" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="profile-text-title" className="app-dialog w-full max-w-lg max-h-[90vh] overflow-auto bg-zinc-950 border border-white/15 rounded-3xl p-6 shadow-2xl text-sm text-white">
      <h2 id="profile-text-title" className="text-lg font-semibold">Редактирование профиля</h2>
      <p className="text-zinc-400 mt-1 mb-4">Аккаунт SoundCloud: @{user.permalink || user.username} · ID {user.id}</p>
      <form onSubmit={e => { e.preventDefault(); void save(); }}>
        <div className="grid gap-3">{fields.map(({ key, label, hint }) => <label key={key} className="grid gap-1 text-zinc-300">
          <span>{label}</span>
          {key === 'description' ? <textarea className={inputClass} rows={4} maxLength={10000} disabled={busy} value={values[key] ?? ''} onChange={e => setValues(prev => ({ ...prev, [key]: e.target.value }))} /> : <input className={inputClass} maxLength={key === 'country_code' ? 2 : 10000} disabled={busy} value={values[key] ?? ''} onChange={e => setValues(prev => ({ ...prev, [key]: e.target.value }))} />}
          {hint && <span className="text-xs text-zinc-500">{hint}</span>}
        </label>)}</div>
        {error && <p role="alert" className="text-rose-300 mt-4 break-words">{error}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-40">Отмена</button>
          <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl bg-orange-500/20 text-orange-200 hover:bg-orange-500/30 disabled:opacity-40">{busy ? 'Сохранение и проверка…' : 'Сохранить в SoundCloud'}</button>
        </div>
      </form>
    </section>
  </div>;
}
