/**
 * Раздел «Загрузить трек»: официальная страница SoundCloud во встроенном виде (main).
 *
 * Состояния раздела всегда видимые (пустого экрана не бывает):
 * загрузка (скелетон/спиннер, таймаут 15 с) → готово (нативный вид на всю область) /
 * ошибка с причиной и повтором / нужна проверка безопасности / нет входа / нет Electron.
 * Ход загрузки присылает main событиями uploadView:stateChanged; отказы моста
 * не глушатся — уходят в состояние и в лог (без токенов и содержимого страниц).
 *
 * Границы: область меряется getBoundingClientRect() и переводится в DIP делением
 * на uiScale (оболочка под CSS zoom; devicePixelRatio не нужен — rect в CSS px).
 * Перемер — ResizeObserver области, resize окна, scroll и мутации прямой вёрстки
 * <main> (баннеры над разделом), сведение через requestAnimationFrame.
 * Покидание раздела прячет вид, но не уничтожает его (загрузка не прерывается).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  Globe,
  ListMusic,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import { t } from '../../i18n';
import { getBridge } from '../services/bridge';
import { Tooltip } from './Tooltip';
import { StudioUploadPage } from './StudioUploadPage';
import {
  UPLOAD_PAGE_URL,
  UPLOAD_VIEW_OVERLAY_SELECTOR,
  buildMyTracksUrl,
  cssRectToDip,
  intersectUploadBounds,
  type UploadViewBounds,
  type UploadViewErrorKind,
} from '../../shared/uploadView';

type UploadUiPhase = 'loading' | 'ready' | 'error' | 'captcha' | 'unauthorized' | 'nobridge';

/** Таймаут ожидания did-finish-load от встроенной страницы. */
const LOAD_TIMEOUT_MS = 15_000;

export interface UploadPageProps {
  /** Permalink владельца (для кнопки «Мои треки»); без него кнопка недоступна. */
  userPermalink?: string | null;
  /** Целевой URL при открытии (редактирование трека); null — страница загрузки. */
  targetUrl?: string | null;
  /** Выполнен вход в SoundCloud: без него раздел показывает состояние «нужен вход». */
  signedIn?: boolean;
  /** Открыть окно входа (AuthModal). */
  onSignIn?: () => void;
  /** Масштаб интерфейса оболочки (CSS zoom): rect области делится на него (→ DIP). */
  uiScale?: number;
  /** Полноэкранный плеер открыт: вид прячем. */
  nowPlayingOpen: boolean;
  /** Плавающая панель открыта поверх контента: вид прячем. */
  floatingOpen: boolean;
}

function errorText(kind: UploadViewErrorKind): string {
  switch (kind) {
    case 'network':
      return t('library.uploadErrorNetwork');
    case 'proxy':
      return t('library.uploadErrorProxy');
    case 'timeout':
      return t('library.uploadErrorTimeout');
    case 'bridge':
      return t('library.uploadErrorBridge');
    default:
      return t('library.uploadErrorUnknown');
  }
}

function displayUrl(full: string): string {
  try {
    const u = new URL(full);
    return `${u.hostname}${u.pathname}`;
  } catch {
    return 'soundcloud.com/upload';
  }
}

const EmbeddedUploadPage: React.FC<UploadPageProps> = ({
  userPermalink,
  targetUrl,
  signedIn = true,
  onSignIn,
  uiScale = 1,
  nowPlayingOpen,
  floatingOpen,
}) => {
  const bridge = getBridge();
  const isElectron = bridge.isElectron === true;
  const areaRef = useRef<HTMLDivElement | null>(null);
  const shownRef = useRef(false);
  const visibleRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const targetUrlRef = useRef<string | null>(targetUrl ?? null);
  targetUrlRef.current = targetUrl ?? null;

  const [phase, setPhase] = useState<UploadUiPhase>('loading');
  const [errorKind, setErrorKind] = useState<UploadViewErrorKind>('unknown');
  const [currentUrl, setCurrentUrl] = useState<string>(UPLOAD_PAGE_URL);
  const [canGoBack, setCanGoBack] = useState(false);

  const renderPhase: UploadUiPhase = !isElectron ? 'nobridge' : !signedIn ? 'unauthorized' : phase;

  // Единая точка вызовов моста: ошибки не глотаем — лог + false вызывающему.
  const bridgeCall = useCallback(async (fn: () => Promise<boolean>, label: string): Promise<boolean> => {
    try {
      return await fn();
    } catch (error) {
      console.warn(`[driftune] UploadPage: вызов моста не удался (${label})`, error instanceof Error ? error.message : 'error');
      return false;
    }
  }, []);

  const failWith = useCallback((kind: UploadViewErrorKind) => {
    setErrorKind(kind);
    setPhase('error');
  }, []);

  // Подписка на ход загрузки из main.
  useEffect(() => {
    return bridge.onUploadViewStateChange((state) => {
      if (state.url) setCurrentUrl(state.url);
      if (typeof state.canGoBack === 'boolean') setCanGoBack(state.canGoBack);
      if (state.phase === 'error') {
        setErrorKind(state.errorKind ?? 'unknown');
        setPhase('error');
      } else {
        setPhase(state.phase);
      }
    });
  }, [bridge]);

  // Таймаут загрузки: страница не отдала did-finish-load за 15 с — видимая ошибка.
  useEffect(() => {
    if (phase !== 'loading') return;
    const timer = setTimeout(() => {
      setErrorKind('timeout');
      setPhase('error');
    }, LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  const measureDip = useCallback((): UploadViewBounds | null => {
    const el = areaRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const dip = cssRectToDip({ x: rect.x, y: rect.y, width: rect.width, height: rect.height }, uiScale);
    if (!dip) return null;
    const mainEl = el.closest('main');
    if (mainEl) {
      const mainRect = mainEl.getBoundingClientRect();
      const mainDip = cssRectToDip(
        { x: mainRect.x, y: mainRect.y, width: mainRect.width, height: mainRect.height },
        uiScale,
      );
      if (mainDip) {
        // Вид не должен накрывать крошки/баннеры/плеер: режем по контентной области.
        return intersectUploadBounds(dip, mainDip);
      }
    }
    return dip;
  }, [uiScale]);

  const startShow = useCallback(
    async (url: string | null | undefined) => {
      const bounds = measureDip();
      if (!bounds) {
        // Области ещё нет в раскладке (нулевая высота) — честная ошибка вместо полоски.
        failWith('bridge');
        return;
      }
      setPhase('loading');
      const ok = await bridgeCall(() => bridge.uploadViewShow({ url: url ?? UPLOAD_PAGE_URL, bounds }), 'uploadViewShow');
      if (!ok) {
        failWith('bridge');
        return;
      }
      shownRef.current = true;
    },
    [bridge, bridgeCall, failWith, measureDip],
  );

  const scheduleMeasure = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      void (async () => {
        const bounds = measureDip();
        if (!bounds) return;
        if (!shownRef.current) {
          await startShow(targetUrlRef.current);
          return;
        }
        const ok = await bridgeCall(() => bridge.uploadViewSetBounds(bounds), 'uploadViewSetBounds');
        if (!ok) {
          console.warn('[driftune] UploadPage: main отклонил границы вида');
        }
      })();
    });
  }, [bridge, bridgeCall, measureDip, startShow]);

  // Первоначальный показ + триггеры перемера: размер области (RO), resize окна,
  // scroll <main>, появление/уход баннеров и крошек (мутации прямых детей <main>).
  useEffect(() => {
    const el = areaRef.current;
    if (!el || !isElectron || !signedIn) return;
    scheduleMeasure();
    const ro = new ResizeObserver(() => scheduleMeasure());
    ro.observe(el);
    const mainEl = el.closest('main');
    const mo = mainEl
      ? new MutationObserver(() => scheduleMeasure())
      : null;
    if (mainEl && mo) mo.observe(mainEl, { childList: true });
    const onScroll = () => scheduleMeasure();
    if (mainEl) mainEl.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', scheduleMeasure);
    return () => {
      ro.disconnect();
      mo?.disconnect();
      if (mainEl) mainEl.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', scheduleMeasure);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isElectron, signedIn, scheduleMeasure]);

  // Открытие редактирования трека уже в разделе: догрузить новый адрес в тот же вид.
  useEffect(() => {
    if (!targetUrl || !shownRef.current || !isElectron || !signedIn) return;
    void startShow(targetUrl);
  }, [isElectron, signedIn, startShow, targetUrl]);

  // Оверлеи поверх интерфейса (диалоги, меню, полноэкранный плеер, плавающая панель) прячут вид.
  const [overlayOpen, setOverlayOpen] = React.useState(false);
  useEffect(() => {
    const check = () => setOverlayOpen(document.querySelector(UPLOAD_VIEW_OVERLAY_SELECTOR) !== null);
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  const effectiveVisible = !overlayOpen && !nowPlayingOpen && !floatingOpen;
  useEffect(() => {
    if (!shownRef.current) return;
    if (visibleRef.current === effectiveVisible) return;
    visibleRef.current = effectiveVisible;
    void bridgeCall(() => bridge.uploadViewSetVisible(effectiveVisible), 'uploadViewSetVisible');
    // Возврат из оверлея: раскладка могла поменяться под окном — перемеряем границы.
    if (effectiveVisible) scheduleMeasure();
  }, [bridgeCall, bridge, effectiveVisible, scheduleMeasure]);

  // Уход из раздела: вид прячем, но не уничтожаем — загрузка продолжается.
  useEffect(() => {
    return () => {
      visibleRef.current = false;
      void bridgeCall(() => bridge.uploadViewSetVisible(false), 'uploadViewSetVisible');
    };
  }, [bridgeCall]);

  const handleBack = useCallback(() => {
    if (!canGoBack) return;
    void (async () => {
      const ok = await bridgeCall(() => bridge.uploadViewNav('back'), 'uploadViewNav:back');
      if (!ok) setCanGoBack(false);
    })();
  }, [bridge, bridgeCall, canGoBack]);

  const handleUpload = useCallback(() => {
    void (async () => {
      const ok = await bridgeCall(() => bridge.uploadViewNav('upload'), 'uploadViewNav:upload');
      if (!ok) failWith('bridge');
    })();
  }, [bridge, bridgeCall, failWith]);

  const handleRetry = useCallback(() => {
    void (async () => {
      setPhase('loading');
      const reloaded = await bridgeCall(() => bridge.uploadViewNav('reload'), 'uploadViewNav:reload');
      if (!reloaded) {
        shownRef.current = false;
        await startShow(targetUrlRef.current);
        return;
      }
      const bounds = measureDip();
      if (bounds) {
        await bridgeCall(() => bridge.uploadViewSetBounds(bounds), 'uploadViewSetBounds');
      }
    })();
  }, [bridge, bridgeCall, measureDip, startShow]);

  const myTracksUrl = buildMyTracksUrl(userPermalink ?? '');
  const handleMyTracks = useCallback(() => {
    if (!myTracksUrl) return;
    void (async () => {
      const ok = await bridgeCall(() => bridge.uploadViewNav('mytracks', myTracksUrl), 'uploadViewNav:mytracks');
      if (!ok) failWith('bridge');
    })();
  }, [bridge, bridgeCall, failWith, myTracksUrl]);

  const handleOpenExternal = useCallback(() => {
    void bridgeCall(() => bridge.openExternalUrl(currentUrl), 'openExternalUrl');
  }, [bridge, bridgeCall, currentUrl]);

  const navDisabled = renderPhase === 'nobridge' || renderPhase === 'unauthorized';
  const busy = phase === 'loading' && !navDisabled;
  const toolButtonClass =
    'h-8 px-3 rounded-xl inline-flex items-center gap-1.5 text-[12px] font-semibold text-zinc-200 bg-white/[0.06] hover:bg-white/[0.1] transition cursor-pointer disabled:opacity-40 disabled:cursor-default';
  const stateButtonClass =
    'h-8 px-3.5 rounded-xl inline-flex items-center gap-1.5 text-[12px] font-semibold text-white transition cursor-pointer';

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex items-center gap-2 px-4 py-2.5 shrink-0 flex-wrap">
        <Tooltip label={t('common.backButton')}>
          <button
            type="button"
            className={toolButtonClass}
            disabled={navDisabled || !canGoBack}
            onClick={handleBack}
          >
            <ArrowLeft className="w-4 h-4" />
            {t('common.back')}
          </button>
        </Tooltip>
        <button type="button" className={toolButtonClass} disabled={navDisabled} onClick={handleUpload}>
          <Upload className="w-4 h-4" />
          {t('library.uploadTrack')}
        </button>
        <Tooltip label={myTracksUrl ? t('library.uploadMyTracks') : t('library.uploadMyTracksUnavailable')}>
          <button
            type="button"
            className={toolButtonClass}
            disabled={navDisabled || !myTracksUrl}
            title={myTracksUrl ? undefined : t('library.uploadMyTracksUnavailable')}
            onClick={handleMyTracks}
          >
            <ListMusic className="w-4 h-4" />
            {t('library.uploadMyTracks')}
          </button>
        </Tooltip>
        <button type="button" className={toolButtonClass} disabled={navDisabled || busy} onClick={handleRetry}>
          {busy ? <Loader2 className="w-4 h-4 motion-safe:animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          {t('library.uploadReload')}
        </button>
      </div>

      <div className="flex items-center gap-2 px-4 pb-2 shrink-0 min-w-0">
        <span className="font-mono text-[11px] text-[color:var(--text-muted)] truncate" aria-live="polite">
          {displayUrl(currentUrl)}
        </span>
        <span className="flex-1" />
        <button
          type="button"
          className="text-[11px] font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
          onClick={handleOpenExternal}
        >
          <ExternalLink className="w-3.5 h-3.5" />
          {t('library.openInBrowser')}
        </button>
      </div>

      {renderPhase === 'captcha' && (
        <div className="mx-4 mb-2 shrink-0 rounded-xl border border-amber-400/25 bg-amber-400/10 px-3 py-2 flex items-center gap-2 text-xs text-amber-100">
          <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t('library.uploadCaptchaNotice')}</span>
        </div>
      )}

      <div
        ref={areaRef}
        className="relative flex-1 min-h-[220px] mx-4 mb-4 rounded-[var(--radius-panel)] bg-white/[0.03] flex items-center justify-center"
      >
        {renderPhase === 'loading' && (
          <div className="flex flex-col items-center gap-3 px-6 text-center" role="status">
            <Loader2 className="w-7 h-7 text-[color:var(--wc-accent)] motion-safe:animate-spin" aria-hidden="true" />
            <p className="text-sm text-zinc-300">{t('library.uploadLoading')}</p>
          </div>
        )}

        {renderPhase === 'error' && (
          <div className="flex flex-col items-center gap-2.5 px-6 text-center max-w-md" role="alert">
            <TriangleAlert className="w-7 h-7 text-amber-300" aria-hidden="true" />
            <p className="text-sm font-bold text-white">{t('library.uploadErrorTitle')}</p>
            <p className="text-xs leading-relaxed text-zinc-400">{errorText(errorKind)}</p>
            <div className="flex items-center gap-2 pt-1.5 flex-wrap justify-center">
              <button
                type="button"
                className={`${stateButtonClass} bg-[color-mix(in_srgb,var(--wc-accent)_22%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_32%,transparent)]`}
                onClick={handleRetry}
              >
                <RefreshCw className="w-4 h-4" />
                {t('common.retry')}
              </button>
              <button
                type="button"
                className={`${stateButtonClass} text-zinc-200 bg-white/[0.06] hover:bg-white/[0.1]`}
                onClick={handleOpenExternal}
              >
                <ExternalLink className="w-4 h-4" />
                {t('library.openInBrowser')}
              </button>
            </div>
          </div>
        )}

        {renderPhase === 'unauthorized' && (
          <div className="flex flex-col items-center gap-2.5 px-6 text-center max-w-md" role="status">
            <Lock className="w-7 h-7 text-zinc-400" aria-hidden="true" />
            <p className="text-sm font-bold text-white">{t('library.uploadSignInTitle')}</p>
            <p className="text-xs leading-relaxed text-zinc-400">{t('library.uploadSignInBody')}</p>
            {onSignIn && (
              <button
                type="button"
                className={`${stateButtonClass} bg-[color-mix(in_srgb,var(--wc-accent)_22%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_32%,transparent)] mt-1`}
                onClick={onSignIn}
              >
                {t('common.signIn')}
              </button>
            )}
          </div>
        )}

        {renderPhase === 'nobridge' && (
          <div className="flex flex-col items-center gap-2.5 px-6 text-center max-w-md" role="status">
            <Globe className="w-7 h-7 text-zinc-400" aria-hidden="true" />
            <p className="text-sm font-bold text-white">{t('library.uploadNoBridgeTitle')}</p>
            <p className="text-xs leading-relaxed text-zinc-400">{t('library.uploadNoBridgeBody')}</p>
            <button
              type="button"
              className={`${stateButtonClass} text-zinc-200 bg-white/[0.06] hover:bg-white/[0.1] mt-1`}
              onClick={handleOpenExternal}
            >
              <ExternalLink className="w-4 h-4" />
              {t('library.openInBrowser')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * Точка входа раздела «Загрузить трек». Тестовая сборка показывает локальную
 * Студию подготовки файла (StudioUploadPage, без сети до разведки запросов
 * официальной страницы); обычная сборка — встроенную страницу SoundCloud.
 */
export function UploadPage(props: UploadPageProps) {
  if (getBridge().isTestBuild) {
    return <StudioUploadPage signedIn={props.signedIn ?? false} onSignIn={props.onSignIn} />;
  }
  return <EmbeddedUploadPage {...props} />;
}
