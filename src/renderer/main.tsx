import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { LanguageProvider } from './i18n';
import { initI18n } from '../i18n';
import { getBridge } from './services/bridge';
import './styles.css';
import { t } from '../i18n';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || String(error),
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[Driftune UI ErrorBoundary]', error, info.componentStack);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="h-screen w-screen bg-[var(--bg-base)] text-zinc-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-3xl bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))] border border-white/10 p-6 shadow-2xl space-y-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-rose-400">
              {t('main.fatalRestoreTitle')}
            </div>
            <h1 className="text-lg font-bold text-white">{t('main.fatalHeading')}</h1>
            <p className="text-xs text-zinc-400 break-words leading-relaxed">
              {this.state.errorMessage || t('main.fatalMessageFallback')}
            </p>
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                className="h-9 px-4 rounded-xl wc-accent-btn hover:brightness-110 text-xs font-semibold text-white cursor-pointer"
              >
                {t('main.fatalRecover')}
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="h-9 px-4 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_28%,transparent)] text-xs font-medium text-zinc-200 cursor-pointer"
              >
                {t('main.errorBoundaryReloadWindow')}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

/**
 * One-time migration for the pre-rename era: localStorage keys starting with
 * "wavecloud" (e.g. wavecloud_volume_v1, wavecloud-design-v2) are copied to the
 * "driftune" counterpart. Existing driftune_* values win; legacy keys are removed.
 */
function migrateLegacyStorage(): void {
  try {
    const legacyKeys: string[] = [];
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key && /^wavecloud[_-]/.test(key)) legacyKeys.push(key);
    }
    for (const legacyKey of legacyKeys) {
      const migratedKey = legacyKey.replace(/^wavecloud/, 'driftune');
      try {
        const value = window.localStorage.getItem(legacyKey);
        if (value !== null && window.localStorage.getItem(migratedKey) === null) {
          window.localStorage.setItem(migratedKey, value);
        }
        window.localStorage.removeItem(legacyKey);
      } catch {
        // ignore individual key failures; a later start will retry
      }
    }
  } catch {
    // storage unavailable (private mode) — skip migration
  }
}

migrateLegacyStorage();

// Галерея компонентов: только dev-режим (vite dev) и тестовая демо-сборка (VITE_UI_GALLERY=1,
// так собирает `npm run ui:shots`). В релизной сборке флаг не задан, DEV=false — ветка вырезается
// на этапе бандлинга, чанк галереи в dist не попадает и маршрут /#/ui-gallery не существует.
// Дополнительная страховка: даже в тестовой сборке страница не рендерится под window.driftune
// (Windows-приложение). Сами тесты гоняют галерею в браузере без пресловутого моста.
const loadUiGallery =
  import.meta.env.DEV || import.meta.env.VITE_UI_GALLERY === '1'
    ? () => import('./components/UiGallery').then((m) => ({ default: m.UiGallery }))
    : null;
const UiGalleryLazy = loadUiGallery ? React.lazy(loadUiGallery) : null;

const isUiGalleryRoute = (): boolean => {
  if (!UiGalleryLazy) return false;
  if (typeof window !== 'undefined' && window.driftune) return false;
  return window.location.hash.startsWith('#/ui-gallery');
};

const galleryRequested = isUiGalleryRoute();

async function readStoredLanguage(): Promise<string | undefined> {
  try {
    const bridge = getBridge();
    const settings = (await bridge.getSettings?.()) as { language?: string } | undefined;
    const value = settings?.language;
    return typeof value === 'string' && value && value !== 'auto' ? value : undefined;
  } catch {
    return undefined;
  }
}

async function bootstrap(): Promise<void> {
  const storedLanguage = await readStoredLanguage();
  const systemLocale = typeof navigator !== 'undefined' ? navigator.language : undefined;
  try {
    await initI18n({ storedLanguage, systemLocale });
  } catch {
    // Вёрстка не должна страдать от сбоя локализации: рендерим как есть (русский — исходный).
    await initI18n({ systemLocale: 'ru-RU' });
  }
  renderRoot();
}

function renderRoot(): void {
  // Статический скелетон из index.html больше не нужен: снимаем его синхронно перед рендером,
  // чтобы кадр со скелетоном сменился интерфейсом без дублей и «прыжка».
  document.querySelector('.boot-shell')?.remove();
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <LanguageProvider>
        <AppErrorBoundary>
      {galleryRequested && UiGalleryLazy ? (
        <React.Suspense
          fallback={
            <div className="h-screen w-screen bg-[var(--bg-base)] text-zinc-400 flex items-center justify-center text-xs">
              {t('main.fatalGalleryLoading')}
            </div>
          }
        >
          <UiGalleryLazy />
        </React.Suspense>
      ) : (
        <App />
      )}
        </AppErrorBoundary>
      </LanguageProvider>
    </React.StrictMode>
  );
}

void bootstrap();
