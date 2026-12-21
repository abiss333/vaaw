import { useCallback, useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Upload, X } from 'lucide-react';
import { t } from '../../i18n';

export function ProfileImageEditor({ onClose, onUpload, accountName }: {
  accountName: string;
  onClose: () => void;
  onUpload: (kind: 'avatar' | 'banner', dataUrl: string) => Promise<void>;
}) {
  const [kind, setKind] = useState<'avatar' | 'banner'>('avatar');
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  // Pan offset in canvas pixels (clamped so the image always covers the frame).
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [error, setError] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const dragState = useRef<{ pointerId: number; startX: number; startY: number; panX: number; panY: number; scale: number } | null>(null);
  const sequence = useRef(0);
  useEffect(() => () => { sequence.current++; }, []);

  const frameSize = kind === 'avatar' ? { w: 1000, h: 1000 } : { w: 2480, h: 520 };

  const metrics = useCallback(() => {
    if (!image) return null;
    const base = Math.max(frameSize.w / image.naturalWidth, frameSize.h / image.naturalHeight);
    const scale = base * zoom;
    const scaledW = image.naturalWidth * scale;
    const scaledH = image.naturalHeight * scale;
    return {
      scale,
      scaledW,
      scaledH,
      maxX: Math.max(0, (scaledW - frameSize.w) / 2),
      maxY: Math.max(0, (scaledH - frameSize.h) / 2),
    };
  }, [image, zoom, frameSize.w, frameSize.h]);

  useEffect(() => {
    const m = metrics();
    if (!m) return;
    setPan((prev) => ({
      x: Math.max(-m.maxX, Math.min(m.maxX, prev.x)),
      y: Math.max(-m.maxY, Math.min(m.maxY, prev.y)),
    }));
  }, [metrics]);

  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopImmediatePropagation(); if (!busy) onClose(); } };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [busy, onClose]);

  // Redraw the crop whenever the image, zoom or pan changes.
  useEffect(() => {
    const target = canvas.current;
    const m = metrics();
    if (!target || !image || !m) return;
    const ctx = target.getContext('2d');
    if (!ctx) return;
    target.width = frameSize.w;
    target.height = frameSize.h;
    const dx = (frameSize.w - m.scaledW) / 2 + pan.x;
    const dy = (frameSize.h - m.scaledH) / 2 + pan.y;
    ctx.fillStyle = '#0c0c12';
    ctx.fillRect(0, 0, frameSize.w, frameSize.h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, dx, dy, m.scaledW, m.scaledH);
  }, [image, metrics, pan, frameSize.w, frameSize.h]);

  // Wheel zoom (native listener so we can prevent page scroll).
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const onWheel = (event: WheelEvent) => {
      if (!image) return;
      event.preventDefault();
      const factor = Math.pow(1.0015, -event.deltaY);
      setZoom((prev) => Math.min(4, Math.max(1, prev * factor)));
    };
    frame.addEventListener('wheel', onWheel, { passive: false });
    return () => frame.removeEventListener('wheel', onWheel);
  }, [image]);

  const loadFile = useCallback(async (file: File | undefined) => {
    if (!file) return;
    const request = ++sequence.current;
    setError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) {
      setError(t('main.profileImagePickInvalid'));
      return;
    }
    const url = URL.createObjectURL(file);
    const next = new Image();
    try {
      next.src = url;
      await next.decode();
      if (next.naturalWidth > 16000 || next.naturalHeight > 16000 || next.naturalWidth * next.naturalHeight > 64_000_000) {
        throw new Error(t('main.profileImageTooLargeResolution'));
      }
      if (request === sequence.current) {
        setImage(next);
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
    } catch (err) {
      if (request === sequence.current) setError(err instanceof Error ? err.message : t('main.profileImageOpenFailed'));
    } finally {
      URL.revokeObjectURL(url);
    }
  }, []);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!image || busy) return;
    const m = metrics();
    if (!m) return;
    const rect = frameRef.current!.getBoundingClientRect();
    const scale = frameSize.w / rect.width;
    dragState.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      panX: pan.x,
      panY: pan.y,
      scale,
    };
    frameRef.current!.setPointerCapture(event.pointerId);
    setDragging(true);
    event.preventDefault();
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragState.current;
    const m = metrics();
    if (!drag || drag.pointerId !== event.pointerId || !m) return;
    setPan({
      x: Math.max(-m.maxX, Math.min(m.maxX, drag.panX + (event.clientX - drag.startX) * drag.scale)),
      y: Math.max(-m.maxY, Math.min(m.maxY, drag.panY + (event.clientY - drag.startY) * drag.scale)),
    });
  };
  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragState.current?.pointerId !== event.pointerId) return;
    dragState.current = null;
    setDragging(false);
    frameRef.current?.releasePointerCapture(event.pointerId);
  };

  const save = async () => {
    if (!image || !canvas.current || busy) return;
    setBusy(true);
    setError('');
    try {
      let data = canvas.current.toDataURL('image/jpeg', 0.92);
      if (data.length > 2_790_000) data = canvas.current.toDataURL('image/jpeg', 0.78);
      if (data.length > 2_790_000) throw new Error(t('main.profileImageTooLargeFrame'));
      await onUpload(kind, data);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('main.profileImageUploadFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app-backdrop fixed inset-0 z-[240] bg-black/70 wc-glass flex items-center justify-center p-4 sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-label={t('main.profileImageTitle')} className="app-dialog w-full max-w-2xl max-h-[94vh] overflow-auto text-white">
        <div className="wc-dialog-header">
          <div className="wc-dialog-title">
            <span className="wc-dialog-icon"><ImageIcon className="w-4 h-4" /></span>
            <div className="min-w-0">
              <h2>{t('main.profileImageTitle')}</h2>
              <p>{t('main.profileImageSubtitle', { account: accountName })}</p>
            </div>
          </div>
          <button type="button" className="wc-dialog-close" disabled={busy} onClick={onClose} aria-label={t('common.close')}><X className="w-4 h-4" /></button>
        </div>

        <div className="wc-dialog-body">
          <div className="pic-tabs" role="tablist" aria-label={t('main.profileImageTypeAria')}>
            {(['avatar', 'banner'] as const).map((value) => (
              <button
                key={value}
                role="tab"
                aria-selected={kind === value}
                disabled={busy}
                className={`pic-tab ${kind === value ? 'is-active' : ''}`}
                onClick={() => { setKind(value); setZoom(1); setPan({ x: 0, y: 0 }); setError(''); }}
              >
                {value === 'avatar' ? t('main.profileImageAvatar') : t('main.profileImageBanner')}
              </button>
            ))}
          </div>

          <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={busy}
            onChange={(e) => { void loadFile(e.target.files?.[0]); e.target.value = ''; }} />

          {!image ? (
            <button
              type="button"
              className={`pic-dropzone ${dropActive ? 'is-drop' : ''}`}
              onClick={() => picker.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDropActive(true); }}
              onDragLeave={() => setDropActive(false)}
              onDrop={(e) => { e.preventDefault(); setDropActive(false); void loadFile(e.dataTransfer.files?.[0]); }}
            >
              <Upload className="w-6 h-6" />
              <strong>{t('main.profileImageDropzoneTitle')}</strong>
              <span>{t('main.profileImageDropzoneSub')}</span>
            </button>
          ) : (
            <>
              <div
                ref={frameRef}
                className={`pic-frame ${dragging ? 'is-dragging' : ''} ${kind === 'avatar' ? 'is-avatar' : 'is-banner'}`}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                role="application"
                aria-label={t('main.profileImageFrameAria')}
              >
                <canvas ref={canvas} />
              </div>
              <div className="pic-frame-footer">
                <span className="pic-hint">{t('main.profileImageDragHint')}</span>
                <button type="button" className="wc-btn-ghost pic-change" disabled={busy} onClick={() => picker.current?.click()}>{t('main.profileImageChange')}</button>
              </div>
            </>
          )}

          {error && <p role="alert" className="pic-error">{error}</p>}
        </div>

        <div className="wc-dialog-footer">
          <button type="button" className="wc-btn-ghost" disabled={busy} onClick={onClose}>{t('main.loginShellCancel')}</button>
          <button type="button" className="wc-btn-primary" disabled={!image || busy} onClick={() => void save()}>
            {busy ? t('player.loadingShort') : t('main.profileImageSave')}
          </button>
        </div>
      </section>
    </div>
  );
}
