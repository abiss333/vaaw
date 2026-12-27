/**
 * Карточка «Last.fm» для «Настройки → Воспроизведение».
 *
 * Видна только когда приложение собрано с ключами Last.fm (configured):
 * без build-ключа и секрета карточка не рендерится вовсе.
 * Вход: main открывает страницу авторизации Last.fm в браузере; пока идёт
 * ожидание (authPending), опрашиваем статус каждые 2 секунды.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Music2 } from 'lucide-react';
import { t } from '../../i18n';
import type { LastfmStatus } from '../../shared/lastfm';
import { getBridge } from '../services/bridge';
import { Card, Row } from './SectionCard';

export interface LastfmSettingsCardProps {
  accent: string;
}

const errorTextKey = (authError: string | undefined): string => {
  if (authError === 'auth_timeout') return 'settings.lastfmAuthErrorTimeout';
  if (authError === 'network') return 'settings.lastfmAuthErrorNetwork';
  return 'settings.lastfmAuthErrorGeneric';
};

export const LastfmSettingsCard: React.FC<LastfmSettingsCardProps> = ({ accent }) => {
  const [status, setStatus] = useState<LastfmStatus | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    try {
      const next = await getBridge().lastfmGetStatus();
      if (aliveRef.current) setStatus(next);
    } catch {
      if (aliveRef.current) setStatus({ configured: false, connected: false, authPending: false });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const pending = status?.authPending === true;
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => void refresh(), 2000);
    return () => clearInterval(timer);
  }, [pending, refresh]);

  if (!status || !status.configured) return null;

  const handleConnect = () => {
    void getBridge()
      .lastfmConnect()
      .then((next) => aliveRef.current && setStatus(next))
      .catch(() => void refresh());
  };

  const handleDisconnect = () => {
    void getBridge()
      .lastfmDisconnect()
      .then((next) => aliveRef.current && setStatus(next))
      .catch(() => void refresh());
  };

  const buttonClass =
    'h-8 px-3.5 rounded-xl text-[12px] font-semibold transition cursor-pointer disabled:opacity-50 disabled:cursor-default';

  return (
    <Card title={t('settings.lastfmTitle')} Icon={Music2} accent={accent}>
      <Row title={t('settings.lastfmTitle')} sub={t('settings.lastfmSub')}>
        {status.connected ? (
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium" style={{ color: accent }}>
            <CheckCircle2 className="w-4 h-4" />
            {status.username ? t('settings.lastfmConnectedAs', { username: status.username }) : t('settings.lastfmConnected')}
          </span>
        ) : (
          <button
            type="button"
            onClick={handleConnect}
            disabled={pending}
            className={buttonClass}
            style={{ backgroundColor: accent, color: 'var(--on-accent)' }}
          >
            {pending ? t('settings.lastfmAuthPending') : t('settings.lastfmConnect')}
          </button>
        )}
      </Row>
      {status.connected && (
        <Row title={t('settings.lastfmDisconnectTitle')} sub={t('settings.lastfmPrivacyNote')}>
          <button
            type="button"
            onClick={handleDisconnect}
            className={`${buttonClass} hover:bg-white/[0.08]`}
            style={{ backgroundColor: 'rgba(255,255,255,0.06)', color: 'var(--text-secondary)' }}
          >
            {t('settings.lastfmDisconnect')}
          </button>
        </Row>
      )}
      {!status.connected && status.authError && !pending && (
        <div className="px-4 py-3">
          <p className="text-[11px] leading-snug text-red-300">{t(errorTextKey(status.authError))}</p>
        </div>
      )}
      {pending && (
        <div className="px-4 py-3">
          <p className="text-[11px] leading-snug text-[color:var(--text-muted)]">{t('settings.lastfmAuthPendingHint')}</p>
        </div>
      )}
    </Card>
  );
};
