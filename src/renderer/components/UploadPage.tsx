/**
 * Раздел «Загрузить трек»: официальная страница SoundCloud во встроенном виде (main).
 *
 * Панель инструментов — обычные кнопки приложения; сама страница — WebContentsView
 * поверх области под панелью. Границы области меряются ResizeObserver'ом и уходят
 * в main, поэтому вид корректен при любом режиме панели и масштабе интерфейса.
 * При уходе из раздела вид прячется, но не уничтожается (загрузка не прерывается).
 * Когда поверх интерфейса открыты окна или меню, вид скрывается: нативный вид
 * рисуется поверх DOM и перекрывал бы их.
 */
import React, { useCallback, useEffect, useRef } from 'react';
import { ArrowLeft, ListMusic, RefreshCw, Upload } from 'lucide-react';
import { t } from '../../i18n';
import { getBridge } from '../services/bridge';
import {
  UPLOAD_PAGE_URL,
  UPLOAD_VIEW_OVERLAY_SELECTOR,
  buildMyTracksUrl,
  type UploadViewBounds,
} from '../../shared/uploadView';

export interface UploadPageProps {
  /** Permalink владельца (для кнопки «Мои треки»); без него кнопка недоступна. */
  userPermalink?: string | null;
  /** Целевой URL при открытии (редактирование трека); null — страница загрузки. */
  targetUrl?: string | null;
  /** Полноэкранный плеер открыт: вид прячем. */
  nowPlayingOpen: boolean;
  /** Плавающая панель открыта поверх контента: вид прячем. */
  floatingOpen: boolean;
}

export const UploadPage: React.FC<UploadPageProps> = ({ userPermalink, targetUrl, nowPlayingOpen, floatingOpen }) => {
  const bridge = getBridge();
  const areaRef = useRef<HTMLDivElement | null>(null);
  const boundsRef = useRef<UploadViewBounds | null>(null);
  const shownRef = useRef(false);
  const visibleRef = useRef(false);

  const measure = useCallback((): UploadViewBounds | null => {
    const el = areaRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width < 0 || rect.height < 0) return null;
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  }, []);

  // Первый замер показывает вид, дальше — только двигаем границы.
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const bounds = measure();
      if (!bounds) return;
      boundsRef.current = bounds;
      if (!shownRef.current) {
        shownRef.current = true;
        void bridge.uploadViewShow({ url: targetUrl ?? UPLOAD_PAGE_URL, bounds }).catch(() => undefined);
      } else {
        void bridge.uploadViewSetBounds(bounds).catch(() => undefined);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
    // targetUrl на первую загрузку читается из замыкания намеренно: смена URL — отдельный эффект ниже.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge, measure]);

  // Открытие редактирования трека уже в разделе: догрузить новый адрес в тот же вид.
  useEffect(() => {
    if (!shownRef.current || !targetUrl) return;
    const bounds = measure() ?? boundsRef.current;
    if (!bounds) return;
    void bridge.uploadViewShow({ url: targetUrl, bounds }).catch(() => undefined);
  }, [bridge, measure, targetUrl]);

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
    void bridge.uploadViewSetVisible(effectiveVisible).catch(() => undefined);
  }, [bridge, effectiveVisible]);

  // Уход из раздела: вид прячем, но не уничтожаем — загрузка продолжается.
  useEffect(() => {
    return () => {
      visibleRef.current = false;
      void bridge.uploadViewSetVisible(false).catch(() => undefined);
    };
  }, [bridge]);

  const myTracksUrl = buildMyTracksUrl(userPermalink ?? '');
  const toolButtonClass =
    'h-8 px-3 rounded-xl inline-flex items-center gap-1.5 text-[12px] font-semibold text-zinc-200 bg-white/[0.06] hover:bg-white/[0.1] transition cursor-pointer disabled:opacity-40 disabled:cursor-default';

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center gap-2 px-4 py-2.5 shrink-0 flex-wrap">
        <button
          type="button"
          className={toolButtonClass}
          onClick={() => void bridge.uploadViewNav('back').catch(() => undefined)}
        >
          <ArrowLeft className="w-4 h-4" />
          {t('common.backButton')}
        </button>
        <button
          type="button"
          className={toolButtonClass}
          onClick={() => void bridge.uploadViewNav('upload').catch(() => undefined)}
        >
          <Upload className="w-4 h-4" />
          {t('library.uploadTrack')}
        </button>
        <button
          type="button"
          className={toolButtonClass}
          disabled={!myTracksUrl}
          onClick={() => {
            if (myTracksUrl) void bridge.uploadViewNav('mytracks', myTracksUrl).catch(() => undefined);
          }}
        >
          <ListMusic className="w-4 h-4" />
          {t('library.uploadMyTracks')}
        </button>
        <button
          type="button"
          className={toolButtonClass}
          onClick={() => void bridge.uploadViewNav('reload').catch(() => undefined)}
        >
          <RefreshCw className="w-4 h-4" />
          {t('library.uploadReload')}
        </button>
      </div>
      <div ref={areaRef} className="relative flex-1 min-h-0 mx-4 mb-4 rounded-[var(--radius-panel)] bg-white/[0.03] flex items-center justify-center">
        <p className="text-sm text-[color:var(--text-muted)] px-6 text-center">{t('library.uploadLoading')}</p>
      </div>
    </div>
  );
};
