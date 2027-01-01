/**
 * Карточка проверки безопасности SoundCloud (DataDome) внутри главного окна.
 *
 * Сама проверка — нативная поверхность (WebContentsView в main) ровно в «дырке» карточки:
 * компонент измеряет прямоугольник дырки (getBoundingClientRect под CSS zoom uiScale
 * возвращает уже отмасштабированные px) и через мост отдаёт его вместе с uiScale;
 * main делит на uiScale и клампит по окну. Когда поверх карточки открыто другое окно
 * или тост (suppressed), rect не отправляется — поверхность скрыта, иначе она
 * перекрыла бы DOM. Отмена/Esc/клик по затемнению → onCancel (main отменяет предъявление).
 */
import React, { useCallback, useEffect, useRef } from 'react';
import { Globe, Loader2, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { t } from '../../i18n';
import { getBridge } from '../services/bridge';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { AppLogo } from './AppLogo';
import type { VerifySurfacePhase } from '../../shared/types';

export interface VerifyCardProps {
  /** Галерея компонентов: статичная реплика вместо fixed-оверлея (визуальная проверка). */
  inline?: boolean;
  open: boolean;
  phase: VerifySurfacePhase;
  uiScale: number;
  /** Поверх открыто другое окно/тост: поверхность не показываем (rect = null). */
  suppressed: boolean;
  onCancel: () => void;
  onRefresh: () => void;
  onChangeProxy: () => void;
}

function phaseLabel(phase: VerifySurfacePhase): string {
  switch (phase) {
    case 'loading':
      return t('main.verifyLoading');
    case 'waiting':
      return t('main.verifyWaiting');
    case 'passed':
      return t('main.verifyPassed');
    case 'error':
      return t('main.verifyError');
    case 'ip-blocked':
      return t('main.webBridgeIpBlocked', { host: '' });
    case 'timeout':
      return t('main.webBridgeVerifyTimeout');
    case 'cancelled':
      return t('main.webBridgeCaptchaCancelled');
    default:
      return t('main.verifyWaiting');
  }
}

const isErrorPhase = (phase: VerifySurfacePhase): boolean =>
  phase === 'error' || phase === 'ip-blocked' || phase === 'timeout';

export const VerifyCard: React.FC<VerifyCardProps> = ({
  inline = false,
  open,
  phase,
  uiScale,
  suppressed,
  onCancel,
  onRefresh,
  onChangeProxy,
}) => {
  const bridge = getBridge();
  const holeRef = useRef<HTMLDivElement | null>(null);

  useEscapeKey(onCancel, open);

  const measure = useCallback(() => {
    const el = holeRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 0 || rect.height < 0) return;
    void bridge
      .verifySetSurfaceRect({ rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, uiScale })
      .catch(() => undefined);
  }, [bridge, uiScale]);

  useEffect(() => {
    if (!open || suppressed) {
      void bridge.verifySetSurfaceRect(null).catch(() => undefined);
      return;
    }
    measure();
    const el = holeRef.current;
    const ro = el ? new ResizeObserver(() => measure()) : null;
    if (ro && el) ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [bridge, open, suppressed, measure]);

  // Уход карточки — поверхность скрыть (main уничтожит её при завершении предъявления).
  useEffect(() => {
    if (!open) return;
    return () => {
      void bridge.verifySetSurfaceRect(null).catch(() => undefined);
    };
  }, [bridge, open]);

  if (!open) return null;

  const busy = phase === 'loading' || phase === 'waiting';
  const buttonClass =
    'h-8 px-3 rounded-xl inline-flex items-center gap-1.5 text-[12px] font-semibold transition cursor-pointer disabled:opacity-40';

  return (
    <div
      className={
        inline
          ? 'relative flex items-center justify-center'
          : 'app-backdrop fixed inset-0 z-[190] flex items-center justify-center bg-black/70 wc-glass p-4'
      }
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="verify-card-title"
        className="w-full max-w-[560px] rounded-[var(--radius-panel)] border border-white/10 bg-[var(--bg-elevated)] shadow-2xl flex flex-col max-h-[calc(100vh-2rem)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 pt-4 pb-2">
          <AppLogo size={22} className="rounded-[5px] shrink-0" title="Driftune" />
          <ShieldCheck className="w-5 h-5 text-[color:var(--wc-accent)] shrink-0" aria-hidden="true" />
          <h2 id="verify-card-title" className="text-sm font-bold text-white truncate">
            {t('main.verifyTitle')}
          </h2>
        </div>
        <p className={`px-4 pb-3 text-xs leading-relaxed flex items-center gap-1.5 ${isErrorPhase(phase) ? 'text-amber-200' : 'text-zinc-400'}`}>
          {busy && <Loader2 className="w-3.5 h-3.5 shrink-0 motion-safe:animate-spin" aria-hidden="true" />}
          <span>{phaseLabel(phase)}</span>
        </p>
        <div
          ref={holeRef}
          className="relative mx-4 h-[420px] max-h-[52vh] rounded-xl bg-[#ececf1] overflow-hidden flex items-center justify-center shrink-0"
          aria-hidden="true"
        >
          <ShieldCheck className="w-10 h-10 text-zinc-400" />
        </div>
        <div className="flex items-center gap-2 px-4 py-3.5 flex-wrap">
          <button
            type="button"
            className={`${buttonClass} text-zinc-200 bg-white/[0.06] hover:bg-white/[0.1]`}
            onClick={onRefresh}
          >
            <RefreshCw className="w-4 h-4" />
            {t('main.verifyRefresh')}
          </button>
          <button
            type="button"
            className={`${buttonClass} text-zinc-200 bg-white/[0.06] hover:bg-white/[0.1]`}
            onClick={onChangeProxy}
          >
            <Globe className="w-4 h-4" />
            {t('main.verifyChangeProxy')}
          </button>
          <span className="flex-1" />
          <button
            type="button"
            className={`${buttonClass} text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_15%,transparent)]`}
            onClick={onCancel}
          >
            <X className="w-4 h-4" />
            {t('common.cancel')}
          </button>
        </div>
      </div>
    </div>
  );
};
