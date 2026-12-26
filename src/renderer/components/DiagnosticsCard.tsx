import React, { useMemo, useState } from 'react';
import { formatDateTime } from '../../i18n/intl';
import {
  Activity,
  CheckCircle2,
  HelpCircle,
  Loader2,
  XCircle,
} from 'lucide-react';
import type {
  ConnectionStatus,
  NetworkDiagnostics,
  NetworkFailureReason,
  ScAuthState,
} from '../../shared/types';
import { deriveDiagnosisRows, type DiagnosisState } from '../../shared/health';
import { t, type TranslationKey } from '../../i18n';
import { Tooltip } from './Tooltip';

interface DiagnosticsCardProps {
  connectionStatus: ConnectionStatus | null;
  authState: ScAuthState;
  /** Прогоняет реальную диагностику (сеть/прокси/client_id) и возвращает результат. */
  onRunDiagnostics: () => Promise<NetworkDiagnostics>;
  accent: string;
  /** Переход к режиму совместимости в настройках сети (для обрыва TLS). */
  onOpenCompatCard?: () => void;
}

const REASON_KEYS: Record<NetworkFailureReason, { title: TranslationKey; text: TranslationKey }> = {
  tls: { title: 'diagnostics.reason.tlsTitle', text: 'diagnostics.reason.tlsText' },
  timeout: { title: 'diagnostics.reason.timeoutTitle', text: 'diagnostics.reason.timeoutText' },
  reset: { title: 'diagnostics.reason.resetTitle', text: 'diagnostics.reason.resetText' },
  'proxy-refused': { title: 'diagnostics.reason.proxyRefusedTitle', text: 'diagnostics.reason.proxyRefusedText' },
  'no-route': { title: 'diagnostics.reason.noRouteTitle', text: 'diagnostics.reason.noRouteText' },
  dns: { title: 'diagnostics.reason.dnsTitle', text: 'diagnostics.reason.dnsText' },
  http: { title: 'diagnostics.reason.httpTitle', text: 'diagnostics.reason.httpText' },
  other: { title: 'diagnostics.reason.otherTitle', text: 'diagnostics.reason.otherText' },
};

const STATE_ICON: Record<DiagnosisState, { Icon: React.ComponentType<{ className?: string }>; className: string }> = {
  ok: { Icon: CheckCircle2, className: 'text-emerald-400' },
  fail: { Icon: XCircle, className: 'text-rose-400' },
  unknown: { Icon: HelpCircle, className: 'text-zinc-500' },
};

const STATE_LABEL: Record<DiagnosisState, string> = {
  ok: t('diagnostics.stateOk'),
  fail: t('diagnostics.stateFail'),
  unknown: t('diagnostics.stateUnknown'),
};

const formatLastCheck = (checkedAt: number | undefined): string => {
  if (!checkedAt) return t('diagnostics.notCheckedYet');
  try {
    return formatDateTime(new Date(checkedAt), {
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return t('diagnostics.recently');
  }
};

/**
 * Раздел «Диагностика» в «О приложении»: пять проверок
 * (интернет, DNS, прокси, сессия SoundCloud, доступ к API),
 * дата последней проверки и кнопка «Проверить сейчас».
 * Карточка оформлена как соседние Card из ImmersiveSettings.
 */
export const DiagnosticsCard: React.FC<DiagnosticsCardProps> = ({
  connectionStatus,
  authState,
  onRunDiagnostics,
  accent,
  onOpenCompatCard,
}) => {
  const [running, setRunning] = useState(false);
  const [lastRun, setLastRun] = useState<NetworkDiagnostics | null>(null);

  const effectiveDiagnostics = lastRun ?? connectionStatus?.diagnostics ?? null;

  const rows = useMemo(
    () =>
      deriveDiagnosisRows({
        diagnostics: effectiveDiagnostics,
        activeMode: connectionStatus?.activeMode ?? null,
        authState,
      }),
    [effectiveDiagnostics, connectionStatus?.activeMode, authState]
  );

  const lastCheckedAt = effectiveDiagnostics?.checkedAt;
  const failureReason = effectiveDiagnostics?.failureReason;
  const reasonKeys = failureReason ? REASON_KEYS[failureReason] : null;
  const anyFail = rows.some((row) => row.state === 'fail');

  const handleCheck = async () => {
    setRunning(true);
    try {
      const result = await onRunDiagnostics();
      setLastRun(result);
    } catch {
      // Сеть могла упасть прямо во время проверки — прежние результаты оставляем.
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="glass rounded-[var(--radius-panel)] overflow-hidden">
      <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/[0.06]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="glass-inset w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
            style={{ color: accent }}
          >
            <Activity className="w-4 h-4" aria-hidden="true" />
          </span>
          <Tooltip label={t('diagnostics.cardTitle')} className="w-full min-w-0"><h2 className="text-[15px] font-bold text-zinc-100 truncate">{t('diagnostics.cardTitle')}</h2></Tooltip>
        </div>
        <span className={`text-[11px] font-semibold ${anyFail ? 'text-rose-300' : 'text-zinc-400'}`}>
          {anyFail ? t('diagnostics.hasFail') : t('diagnostics.allOk')}
        </span>
      </div>

      <div className="px-5 pt-4 pb-2">
        <ul className="space-y-2" aria-label={t('diagnostics.statusChecksAria')}>
          {rows.map((row) => {
            const { Icon, className } = STATE_ICON[row.state];
            return (
              <li
                key={row.id}
                className="glass-inset flex items-center gap-3 rounded-xl px-3 py-2"
              >
                <Icon className={`w-4 h-4 shrink-0 ${className}`} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-semibold text-zinc-100 leading-snug">{row.label}</p>
                  {row.detail ? (
                    <p className="text-[10px] text-[#a2a2b0] leading-snug">{row.detail}</p>
                  ) : null}
                </div>
                <span className="text-[10px] uppercase tracking-wide text-[#a2a2b0] shrink-0">
                  {STATE_LABEL[row.state]}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      {reasonKeys && (
        <div className="mx-5 mb-3 px-3 py-2.5 rounded-xl border text-[11px] bg-amber-500/10 border-amber-500/30 text-amber-100">
          <p className="font-semibold">{t(reasonKeys.title)}</p>
          <p className="mt-1 text-amber-200/90 leading-relaxed">{t(reasonKeys.text)}</p>
          {failureReason === 'tls' && onOpenCompatCard && (
            <button
              type="button"
              onClick={onOpenCompatCard}
              className="mt-2 h-7 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-[11px] font-semibold cursor-pointer"
            >
              {t('diagnostics.reason.tlsOpenCompat')}
            </button>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <p className="text-[11px] text-[#a2a2b0]" aria-live="polite">
          {t('diagnostics.lastCheckTitle')} <span className="text-zinc-300">{formatLastCheck(lastCheckedAt)}</span>
        </p>
        <button
          type="button"
          onClick={() => void handleCheck()}
          disabled={running}
          className="h-8 px-4 rounded-xl text-[11px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
        >
          {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Activity className="w-3.5 h-3.5" aria-hidden="true" />}
          {running ? t('diagnostics.checking') : t('diagnostics.checkNow')}
        </button>
      </div>
      <div id="connection-help" className="border-t border-white/[0.06] px-5 py-4 scroll-mt-24">
        <h3 className="text-xs font-semibold text-zinc-100">{t('diagnostics.helpDpiTitle')}</h3>
        <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">{t('diagnostics.helpDpiIntro')}</p>
        <ol className="mt-2 list-decimal pl-4 space-y-1 text-[11px] text-zinc-300 leading-relaxed">
          <li>{t('diagnostics.helpDpiStep1')}</li>
          <li>{t('diagnostics.helpDpiStep2')}</li>
          <li>{t('diagnostics.helpDpiStep3')}</li>
          <li>{t('diagnostics.helpDpiStep4')}</li>
        </ol>
      </div>
    </section>
  );
};
