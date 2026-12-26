import React from 'react';
import { WifiOff } from 'lucide-react';
import { t } from '../../i18n';

interface NetworkDownBannerProps {
  /** Повторно применить выбранный профиль сети (без обхода прокси и без ослабления fail-closed). */
  onReconnect: () => void;
  busy?: boolean;
}

/**
 * Заметная плашка «нет соединения»: пока сеть в error, обложки и списки не загрузятся.
 * Кнопка повторно применяет сохранённые сетевые настройки как есть — маршрут не меняется.
 */
export const NetworkDownBanner: React.FC<NetworkDownBannerProps> = ({ onReconnect, busy = false }) => (
  <div
    role="alert"
    className="wc-anim-rise mb-3 rounded-2xl border border-rose-500/40 bg-rose-500/[0.10] px-4 py-3 shadow-lg"
  >
    <div className="flex items-center gap-3">
      <WifiOff className="w-5 h-5 shrink-0 text-rose-400" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-[13px] font-bold leading-snug text-rose-100">
        {t('main.networkDownTitle')}
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={onReconnect}
        className="h-8 px-3.5 rounded-xl text-[11px] font-bold text-[#1a0d00] transition cursor-pointer hover:brightness-110 disabled:opacity-60 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
        style={{ background: 'var(--wc-accent, #ff5500)' }}
      >
        {busy ? t('main.networkReconnecting') : t('main.networkReconnect')}
      </button>
    </div>
  </div>
);
