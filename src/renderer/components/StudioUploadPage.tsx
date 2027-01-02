/**
 * Студия загрузки трека (только тестовая сборка; в обычной — встроенная страница).
 *
 * Этот экран готовит файл локально: выбор/перетаскивание аудио, проверка формата
 * по сигнатуре, прослушивание до отправки, обложка с квадратным кадрированием,
 * форма метаданных и её черновик. Отправки на SoundCloud здесь пока нет:
 * она появится после того, как владелец снимет реальные запросы официальной
 * страницы в DevTools (эндпоинты не угадываем). Поэтому кнопок «Загрузить»
 * и вкладки «Мои треки» на экране нет.
 *
 * Аудиофайл и картинку держим только Blob-объектами в памяти; в localStorage
 * уходит лишь черновик формы (без файла и обложки — их браузер не восстанавливает).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileAudio, Globe, ImagePlus, Lock, Pause, Play, Upload, X } from 'lucide-react';
import { getIntlLocale, t } from '../../i18n';
import { formatDuration } from '../utils/format';
import {
  addTags,
  clampCoverPan,
  computeCoverMetrics,
  detectAudioSignature,
  formatUploadFileSize,
  parseUploadDraft,
  serializeUploadDraft,
  UPLOAD_DRAFT_STORAGE_KEY,
  EMPTY_UPLOAD_DRAFT,
  type DetectedAudioKind,
  type UploadDraft,
} from '../../shared/studioUpload';

export interface StudioUploadPageProps {
  /** Выполнен вход в SoundCloud: без него показываем приглашение войти. */
  signedIn: boolean;
  /** Открыть окно входа (AuthModal). */
  onSignIn?: () => void;
}

const AUDIO_ACCEPT = 'audio/*,.mp3,.wav,.aiff,.aif,.m4a,.ogg,.flac,.aac';
const COVER_ACCEPT_TYPES = ['image/jpeg', 'image/png'];
const COVER_FRAME = 1000;

function isEmptyDraft(draft: UploadDraft): boolean {
  return (
    draft.title === '' &&
    draft.artist === '' &&
    draft.genre === '' &&
    draft.description === '' &&
    draft.tags.length === 0 &&
    draft.access === 'private'
  );
}

function loadInitialDraft(): { draft: UploadDraft; restored: boolean } {
  try {
    const parsed = parseUploadDraft(window.localStorage.getItem(UPLOAD_DRAFT_STORAGE_KEY));
    if (parsed && !isEmptyDraft(parsed)) return { draft: parsed, restored: true };
    if (parsed) return { draft: parsed, restored: false };
  } catch {
    // localStorage недоступен (приватный режим) — начинаем с пустой формы.
  }
  return { draft: { ...EMPTY_UPLOAD_DRAFT, tags: [] }, restored: false };
}

function createObjectUrl(blob: Blob): string | null {
  return typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : null;
}

async function readFileHead(file: File, length: number): Promise<Uint8Array> {
  const slice = file.slice(0, length);
  if (typeof slice.arrayBuffer === 'function') return new Uint8Array(await slice.arrayBuffer());
  // Запасной путь для сред без Blob.arrayBuffer (старый WebView, тестовое окружение).
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsArrayBuffer(slice);
  });
}

function revokeObjectUrl(url: string | null): void {
  if (url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
}

const inputCls =
  'w-full h-10 px-3 rounded-xl bg-black/45 border border-white/10 text-sm text-white placeholder:text-[color:var(--text-muted)] wc-accent-focus outline-none';
const inputErrCls = 'border-rose-400/60';
const labelCls = 'text-[11px] font-semibold uppercase tracking-wider text-[color:var(--text-muted)]';
const errorCls = 'text-xs text-rose-300';

/* ------------------------------------------------------------------ */
/* Обложка: пустая зона / кадрирование / готовая картинка              */
/* ------------------------------------------------------------------ */

function CoverField({
  coverUrl,
  onUse,
  onRemove,
}: {
  coverUrl: string | null;
  onUse: (blob: Blob) => void;
  onRemove: () => void;
}) {
  const pickerRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; panX: number; panY: number; scale: number } | null>(null);
  const sequence = useRef(0);
  const [crop, setCrop] = useState<{ img: HTMLImageElement; url: string } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [error, setError] = useState<'notImage' | 'open' | null>(null);

  useEffect(
    () => () => {
      sequence.current += 1;
    },
    [],
  );

  useEffect(
    () => () => {
      if (crop) revokeObjectUrl(crop.url);
    },
    [crop],
  );

  const metrics = useMemo(
    () => (crop ? computeCoverMetrics(crop.img.naturalWidth, crop.img.naturalHeight, COVER_FRAME, COVER_FRAME, zoom) : null),
    [crop, zoom],
  );

  useEffect(() => {
    if (metrics) setPan((prev) => clampCoverPan(prev, metrics));
  }, [metrics]);

  // Перерисовка кадра при изменении картинки, масштаба или панорамы.
  useEffect(() => {
    const target = canvasRef.current;
    if (!target || !crop || !metrics) return;
    const ctx = target.getContext('2d');
    if (!ctx) return;
    target.width = COVER_FRAME;
    target.height = COVER_FRAME;
    const dx = (COVER_FRAME - metrics.scaledW) / 2 + pan.x;
    const dy = (COVER_FRAME - metrics.scaledH) / 2 + pan.y;
    ctx.fillStyle = '#0c0c12';
    ctx.fillRect(0, 0, COVER_FRAME, COVER_FRAME);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(crop.img, dx, dy, metrics.scaledW, metrics.scaledH);
  }, [crop, metrics, pan]);

  // Колесо мыши — масштаб (нативный слушатель: нужен preventDefault против прокрутки).
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || !crop) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = Math.pow(1.0015, -event.deltaY);
      setZoom((prev) => Math.min(4, Math.max(1, prev * factor)));
    };
    frame.addEventListener('wheel', onWheel, { passive: false });
    return () => frame.removeEventListener('wheel', onWheel);
  }, [crop]);

  const loadFile = useCallback(async (file: File | undefined) => {
    if (!file) return;
    if (!COVER_ACCEPT_TYPES.includes(file.type)) {
      setError('notImage');
      return;
    }
    const url = createObjectUrl(file);
    if (!url) {
      setError('open');
      return;
    }
    const request = (sequence.current += 1);
    setError(null);
    const img = new Image();
    try {
      img.src = url;
      await img.decode();
      if (img.naturalWidth > 16000 || img.naturalHeight > 16000 || img.naturalWidth * img.naturalHeight > 64_000_000) {
        throw new Error('too large');
      }
      if (request !== sequence.current) {
        revokeObjectUrl(url);
        return;
      }
      setCrop({ img, url });
      setZoom(1);
      setPan({ x: 0, y: 0 });
    } catch {
      if (request === sequence.current) setError('open');
      revokeObjectUrl(url);
    }
  }, []);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!crop || !metrics || !frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    if (!(rect.width > 0)) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      panX: pan.x,
      panY: pan.y,
      scale: COVER_FRAME / rect.width,
    };
    frameRef.current.setPointerCapture(event.pointerId);
    setDragging(true);
    event.preventDefault();
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !metrics) return;
    setPan(
      clampCoverPan(
        { x: drag.panX + (event.clientX - drag.startX) * drag.scale, y: drag.panY + (event.clientY - drag.startY) * drag.scale },
        metrics,
      ),
    );
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    frameRef.current?.releasePointerCapture(event.pointerId);
  };

  const useCrop = () => {
    const canvas = canvasRef.current;
    if (!canvas || !crop) return;
    canvas.toBlob((blob) => {
      if (!blob) {
        setError('open');
        return;
      }
      onUse(blob);
      setCrop(null);
    }, 'image/jpeg', 0.92);
  };

  const iconBtnCls =
    'flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur transition hover:bg-black/80';

  return (
    <div className="flex w-full max-w-[260px] shrink-0 flex-col gap-2">
      <input
        ref={pickerRef}
        type="file"
        accept="image/jpeg,image/png"
        className="hidden"
        onChange={(e) => {
          void loadFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {crop ? (
        <>
          <div
            ref={frameRef}
            className={`relative aspect-square w-full touch-none overflow-hidden rounded-2xl border border-white/10 bg-black/40 ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            role="application"
            aria-label={t('library.uploadCoverHint')}
          >
            <canvas ref={canvasRef} className="h-full w-full" />
          </div>
          <input
            type="range"
            min={1}
            max={4}
            step={0.01}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="w-full accent-[var(--wc-accent)]"
            aria-label={t('library.uploadCoverHint')}
          />
          <p className="text-[11px] leading-snug text-[color:var(--text-muted)]">{t('library.uploadCoverHint')}</p>
          <div className="flex gap-2">
            <button type="button" className="wc-btn-primary h-9 px-4 text-xs font-semibold" onClick={useCrop}>
              {t('library.uploadCoverUse')}
            </button>
            <button type="button" className="wc-btn-ghost h-9 px-4 text-xs font-semibold" onClick={() => setCrop(null)}>
              {t('common.cancel')}
            </button>
          </div>
        </>
      ) : coverUrl ? (
        <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-white/10">
          <img src={coverUrl} alt="" className="h-full w-full object-cover" draggable={false} />
          <div className="absolute right-2 top-2 flex gap-1.5">
            <button type="button" className={iconBtnCls} aria-label={t('library.uploadCoverReplace')} onClick={() => pickerRef.current?.click()}>
              <ImagePlus className="h-4 w-4" />
            </button>
            <button type="button" className={iconBtnCls} aria-label={t('library.uploadRemoveFile')} onClick={onRemove}>
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => pickerRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDropActive(true);
          }}
          onDragLeave={() => setDropActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDropActive(false);
            void loadFile(e.dataTransfer.files?.[0]);
          }}
          className={`flex aspect-square w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 text-center transition-colors ${
            dropActive ? 'border-[var(--wc-accent)] bg-white/[0.04]' : 'border-white/15 hover:border-white/30'
          }`}
        >
          <ImagePlus className="h-8 w-8 text-[color:var(--text-muted)]" />
          <span className="text-sm font-medium text-white">{t('library.uploadCoverAdd')}</span>
          <span className="text-[11px] text-[color:var(--text-muted)]">JPG · PNG</span>
        </button>
      )}

      {error && (
        <p role="alert" className={errorCls}>
          {error === 'notImage' ? t('library.uploadCoverErrNotImage') : t('library.uploadCoverErrOpen')}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Страница Студии                                                     */
/* ------------------------------------------------------------------ */

interface SelectedAudio {
  file: File;
  kind: DetectedAudioKind;
  url: string | null;
}

export function StudioUploadPage({ signedIn, onSignIn }: StudioUploadPageProps) {
  const [initial] = useState(loadInitialDraft);
  const [draft, setDraft] = useState<UploadDraft>(initial.draft);
  const [draftRestored, setDraftRestored] = useState(initial.restored);
  const [audio, setAudio] = useState<SelectedAudio | null>(null);
  const [audioError, setAudioError] = useState<'empty' | 'notAudio' | null>(null);
  const [titleTouched, setTitleTouched] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [cover, setCover] = useState<{ blob: Blob; url: string | null } | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);

  const audioPickerRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  // Черновик формы сохраняется при каждом изменении; пустой черновик удаляем из хранилища.
  useEffect(() => {
    try {
      if (isEmptyDraft(draft)) window.localStorage.removeItem(UPLOAD_DRAFT_STORAGE_KEY);
      else window.localStorage.setItem(UPLOAD_DRAFT_STORAGE_KEY, serializeUploadDraft(draft));
    } catch {
      // localStorage недоступен — черновик просто не сохранится.
    }
  }, [draft]);

  // Объект-URL выбранного аудио живёт до смены файла или размонтирования.
  useEffect(
    () => () => {
      if (audio) revokeObjectUrl(audio.url);
    },
    [audio],
  );

  useEffect(
    () => () => {
      if (cover) revokeObjectUrl(cover.url);
    },
    [cover],
  );

  const patchDraft = useCallback((patch: Partial<UploadDraft>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  }, []);

  const acceptAudio = useCallback(async (file: File | undefined) => {
    if (!file) return;
    if (file.size === 0) {
      setAudioError('empty');
      return;
    }
    let kind: DetectedAudioKind | null = null;
    try {
      kind = detectAudioSignature(await readFileHead(file, 64));
    } catch {
      kind = null;
    }
    if (!kind) {
      setAudioError('notAudio');
      return;
    }
    setAudioError(null);
    setAudio({ file, kind, url: createObjectUrl(file) });
    setCurrentSec(0);
    setDurationSec(0);
    setPlaying(false);
    setDraftRestored(false);
    // Пустое название подсказываем именем файла — черновик пользователя не затираем.
    setDraft((prev) =>
      prev.title.trim() ? prev : { ...prev, title: file.name.replace(/\.[^.]*$/, '') },
    );
  }, []);

  const removeAudio = useCallback(() => {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    setAudio(null);
    setPlaying(false);
    setCurrentSec(0);
    setDurationSec(0);
    setCover(null);
  }, []);

  const resetAll = useCallback(() => {
    removeAudio();
    setDraft({ ...EMPTY_UPLOAD_DRAFT, tags: [] });
    setTagInput('');
    setAudioError(null);
    setTitleTouched(false);
    setDraftRestored(false);
  }, [removeAudio]);

  const commitTagInput = useCallback(() => {
    if (!tagInput.trim()) return;
    setDraft((prev) => ({ ...prev, tags: addTags(prev.tags, tagInput) }));
    setTagInput('');
  }, [tagInput]);

  const togglePlay = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => undefined);
    } else {
      el.pause();
    }
  }, []);

  if (!signedIn) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="flex max-w-sm flex-col items-center gap-3 text-center">
          <Upload className="h-8 w-8 text-[color:var(--text-muted)]" />
          <h2 className="text-base font-semibold text-white">{t('library.uploadSignInTitle')}</h2>
          <p className="text-sm leading-snug text-[color:var(--text-muted)]">{t('library.uploadSignInBody')}</p>
          {onSignIn && (
            <button type="button" className="wc-btn-primary mt-1 h-9 px-4 text-xs font-semibold" onClick={onSignIn}>
              {t('common.signIn')}
            </button>
          )}
        </div>
      </div>
    );
  }

  const titleError = titleTouched && !draft.title.trim();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-5 p-4 sm:p-6">
        <input
          ref={audioPickerRef}
          type="file"
          accept={AUDIO_ACCEPT}
          className="hidden"
          onChange={(e) => {
            void acceptAudio(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        {!audio ? (
          <>
            <div
              role="button"
              tabIndex={0}
              onClick={() => audioPickerRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  audioPickerRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDropActive(true);
              }}
              onDragLeave={() => setDropActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDropActive(false);
                void acceptAudio(e.dataTransfer.files?.[0]);
              }}
              className={`flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-dashed px-6 py-16 text-center transition-colors ${
                dropActive ? 'border-[var(--wc-accent)] bg-white/[0.04]' : 'border-white/15 hover:border-white/30'
              }`}
            >
              <Upload className="h-10 w-10 text-[color:var(--text-muted)]" />
              <p className="text-lg font-semibold text-white">{t('library.uploadDropTitle')}</p>
              <p className="text-xs text-[color:var(--text-muted)]">{t('library.uploadDropFormats')}</p>
              <button
                type="button"
                className="wc-btn-primary mt-1 h-9 px-4 text-xs font-semibold"
                onClick={(e) => {
                  e.stopPropagation();
                  audioPickerRef.current?.click();
                }}
              >
                {t('library.uploadChooseFile')}
              </button>
            </div>
            {draftRestored && <p className="text-center text-xs text-[color:var(--text-muted)]">{t('library.uploadDraftRestored')}</p>}
            {audioError && (
              <p role="alert" className="text-center text-sm text-rose-300">
                {audioError === 'empty' ? t('library.uploadErrEmptyFile') : t('library.uploadErrNotAudio')}
              </p>
            )}
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-start gap-6">
              <CoverField
                coverUrl={cover?.url ?? null}
                onUse={(blob) => setCover({ blob, url: createObjectUrl(blob) })}
                onRemove={() => setCover(null)}
              />

              <form
                className="flex min-w-[240px] flex-1 flex-col gap-4"
                onSubmit={(e) => e.preventDefault()}
              >
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="studio-upload-title" className={labelCls}>
                    {t('library.uploadFieldTitle')} <span aria-hidden="true" className="text-rose-300">*</span>
                  </label>
                  <input
                    id="studio-upload-title"
                    type="text"
                    required
                    aria-required="true"
                    aria-invalid={titleError}
                    value={draft.title}
                    onChange={(e) => patchDraft({ title: e.target.value })}
                    onBlur={() => setTitleTouched(true)}
                    className={`${inputCls} ${titleError ? inputErrCls : ''}`}
                  />
                  {titleError && (
                    <p role="alert" className={errorCls}>
                      {t('library.uploadErrTitleRequired')}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="studio-upload-artist" className={labelCls}>
                    {t('library.uploadFieldArtist')}
                  </label>
                  <input
                    id="studio-upload-artist"
                    type="text"
                    value={draft.artist}
                    onChange={(e) => patchDraft({ artist: e.target.value })}
                    className={inputCls}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="studio-upload-genre" className={labelCls}>
                    {t('library.uploadFieldGenre')}
                  </label>
                  <input
                    id="studio-upload-genre"
                    type="text"
                    value={draft.genre}
                    onChange={(e) => patchDraft({ genre: e.target.value })}
                    className={inputCls}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className={labelCls} id="studio-upload-tags-label">
                    {t('library.uploadFieldTags')}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-black/45 px-2.5 py-2">
                    {draft.tags.map((tag) => (
                      <span
                        key={tag}
                        className="flex items-center gap-1 rounded-full bg-white/10 py-1 pl-2.5 pr-1.5 text-xs text-white"
                      >
                        {tag}
                        <button
                          type="button"
                          aria-label={t('library.uploadRemoveFile')}
                          className="flex h-4 w-4 items-center justify-center rounded-full text-zinc-300 transition hover:text-white"
                          onClick={() => patchDraft({ tags: draft.tags.filter((item) => item !== tag) })}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                    <input
                      type="text"
                      aria-labelledby="studio-upload-tags-label"
                      placeholder={draft.tags.length === 0 ? t('library.uploadTagsHint') : ''}
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ',') {
                          e.preventDefault();
                          commitTagInput();
                        } else if (e.key === 'Backspace' && tagInput === '' && draft.tags.length > 0) {
                          patchDraft({ tags: draft.tags.slice(0, -1) });
                        }
                      }}
                      onBlur={commitTagInput}
                      className="h-7 min-w-[140px] flex-1 bg-transparent text-sm text-white outline-none placeholder:text-[color:var(--text-muted)]"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="studio-upload-description" className={labelCls}>
                    {t('library.uploadFieldDescription')}
                  </label>
                  <textarea
                    id="studio-upload-description"
                    rows={4}
                    value={draft.description}
                    onChange={(e) => patchDraft({ description: e.target.value })}
                    className={`${inputCls} h-auto min-h-[96px] resize-y py-2.5 leading-snug`}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className={labelCls} id="studio-upload-access-label">
                    {t('library.uploadFieldAccess')}
                  </span>
                  <div
                    role="radiogroup"
                    aria-labelledby="studio-upload-access-label"
                    className="flex gap-1 rounded-xl border border-white/10 bg-black/45 p-1"
                  >
                    {(
                      [
                        { value: 'private', label: t('library.uploadAccessPrivate'), icon: <Lock className="h-3.5 w-3.5" /> },
                        { value: 'public', label: t('library.uploadAccessPublic'), icon: <Globe className="h-3.5 w-3.5" /> },
                      ] as const
                    ).map((option) => {
                      const active = draft.access === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => patchDraft({ access: option.value })}
                          className={`flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition ${
                            active
                              ? 'bg-[color-mix(in_srgb,var(--wc-accent)_25%,transparent)] text-white'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {option.icon}
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </form>
            </div>

            <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex min-w-0 items-center gap-3">
                <FileAudio className="h-5 w-5 shrink-0 text-[color:var(--text-muted)]" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-white">{audio.file.name}</p>
                  <p className="text-xs text-[color:var(--text-muted)]">
                    {formatUploadFileSize(audio.file.size, getIntlLocale())} · {audio.kind.toUpperCase()} ·{' '}
                    {formatDuration(durationSec * 1000)}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={t('library.uploadRemoveFile')}
                  onClick={removeAudio}
                  className="wc-btn-ghost flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label={playing ? t('library.uploadPreviewPause') : t('library.uploadPreviewPlay')}
                  onClick={togglePlay}
                  className="wc-btn-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                >
                  {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={durationSec || 0}
                  step={0.1}
                  value={currentSec}
                  disabled={!(durationSec > 0)}
                  onChange={(e) => {
                    const value = Number(e.target.value);
                    setCurrentSec(value);
                    const el = audioRef.current;
                    if (el) el.currentTime = value;
                  }}
                  className="min-w-0 flex-1 accent-[var(--wc-accent)] disabled:opacity-40"
                  aria-label={t('library.uploadPreviewPlay')}
                />
                <span className="shrink-0 font-mono text-xs tabular-nums text-[color:var(--text-muted)]">
                  {formatDuration(currentSec * 1000)} / {formatDuration(durationSec * 1000)}
                </span>
              </div>
              {audio.url && (
                <audio
                  ref={audioRef}
                  src={audio.url}
                  preload="metadata"
                  className="hidden"
                  onLoadedMetadata={(e) => {
                    const d = e.currentTarget.duration;
                    setDurationSec(Number.isFinite(d) ? d : 0);
                  }}
                  onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
                  onPlay={() => setPlaying(true)}
                  onPause={() => setPlaying(false)}
                  onEnded={() => setPlaying(false)}
                />
              )}
            </div>

            <div className="flex items-center justify-end">
              <button type="button" className="wc-btn-ghost h-9 px-4 text-xs font-semibold" onClick={resetAll}>
                {t('common.cancel')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
