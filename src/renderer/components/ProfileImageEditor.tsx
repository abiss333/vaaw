import { useEffect, useRef, useState } from 'react';

export function ProfileImageEditor({ onClose, onUpload, accountName }: {
  accountName: string;
  onClose: () => void;
  onUpload: (kind: 'avatar' | 'banner', dataUrl: string) => Promise<void>;
}) {
  const [kind, setKind] = useState<'avatar' | 'banner'>('avatar');
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [x, setX] = useState(50);
  const [y, setY] = useState(50);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const sequence = useRef(0);
  useEffect(() => () => { sequence.current++; }, []);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopImmediatePropagation(); if (!busy) onClose(); } };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [busy, onClose]);
  useEffect(() => {
    const target = canvas.current;
    if (!target || !image) return;
    const ctx = target.getContext('2d');
    if (!ctx) return;
    const w = kind === 'avatar' ? 1000 : 2480;
    const h = kind === 'avatar' ? 1000 : 520;
    target.width = w; target.height = h;
    const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight) * zoom;
    const sw = w / scale, sh = h / scale;
    ctx.fillStyle = '#18181b'; ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, (image.naturalWidth - sw) * x / 100, (image.naturalHeight - sh) * y / 100, sw, sh, 0, 0, w, h);
  }, [image, kind, zoom, x, y]);
  const select = async (file?: File) => {
    if (!file) return;
    const request = ++sequence.current;
    setError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) { setError('Выберите JPG, PNG или WebP до 20 МБ'); return; }
    const url = URL.createObjectURL(file);
    const next = new Image();
    try {
      next.src = url; await next.decode();
      if (next.naturalWidth > 16000 || next.naturalHeight > 16000 || next.naturalWidth * next.naturalHeight > 64000000) throw new Error('Слишком большое разрешение изображения');
      if (request === sequence.current) { setImage(next); setZoom(1); setX(50); setY(50); }
    } catch (err) { if (request === sequence.current) setError(err instanceof Error ? err.message : 'Не удалось открыть файл'); }
    finally { URL.revokeObjectURL(url); }
  };
  const save = async () => {
    if (!image || !canvas.current || busy) return;
    setBusy(true); setError('');
    try {
      let data = canvas.current.toDataURL('image/jpeg', 0.92);
      if (data.length > 2_790_000) data = canvas.current.toDataURL('image/jpeg', 0.78);
      if (data.length > 2_790_000) throw new Error('Кадр превышает 2 МБ. Уменьшите детализацию изображения');
      await onUpload(kind, data); onClose();
    } catch (err) { setError(err instanceof Error ? err.message : 'Не удалось загрузить изображение'); }
    finally { setBusy(false); }
  };
  const button = 'px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-40 disabled:cursor-not-allowed';
  return <div className="fixed inset-0 z-[240] bg-black/75 backdrop-blur-md flex items-center justify-center p-6" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-label="Изображения профиля" className="app-dialog w-full max-w-3xl max-h-[90vh] overflow-auto bg-zinc-950 border border-white/15 rounded-3xl p-6 shadow-2xl text-sm text-white">
      <div className="flex items-center justify-between mb-5"><h2 className="text-lg font-semibold">Изображения профиля</h2><button className={button} disabled={busy} onClick={onClose}>Закрыть</button></div>
      <p className="text-zinc-400 mb-4">Аккаунт SoundCloud: {accountName}</p>
      <div className="flex gap-2 mb-4">{(['avatar', 'banner'] as const).map(value => <button key={value} aria-pressed={kind === value} disabled={busy} className={`${button} ${kind === value ? 'ring-1 ring-orange-400 text-orange-300' : ''}`} onClick={() => { setKind(value); setZoom(1); setX(50); setY(50); setError(''); }}>{value === 'avatar' ? 'Аватарка' : 'Баннер'}</button>)}</div>
      <p className="text-zinc-400 mb-4">Кадр будет сохранён в SoundCloud. Обработка на сервере может занять некоторое время. {kind === 'avatar' ? 'Квадратный кадр; в профиле отображается кругом.' : '2480 × 520, JPEG до 2 МБ.'}</p>
      <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={busy} onChange={e => { void select(e.target.files?.[0]); e.target.value = ''; }} />
      <button className={button} disabled={busy} onClick={() => picker.current?.click()}>{image ? 'Другой файл' : 'Выбрать изображение'}</button>
      {image && <>
        <div className="my-5 flex justify-center bg-zinc-900 rounded-2xl p-3 overflow-hidden"><canvas ref={canvas} aria-label="Предпросмотр кадра" style={{ display: 'block', width: kind === 'avatar' ? 'min(100%, 300px)' : '100%', aspectRatio: kind === 'avatar' ? '1' : '2480 / 520', borderRadius: kind === 'avatar' ? '50%' : 8 }} /></div>
        <div className="grid gap-3">{[
          { label: 'Масштаб', value: zoom, min: 1, max: 4, step: 0.01, change: setZoom },
          { label: 'По горизонтали', value: x, min: 0, max: 100, step: 1, change: setX },
          { label: 'По вертикали', value: y, min: 0, max: 100, step: 1, change: setY },
        ].map(item => <label key={item.label} className="grid grid-cols-[140px_1fr] gap-4 items-center text-zinc-400">{item.label}<input aria-label={item.label} type="range" disabled={busy} min={item.min} max={item.max} step={item.step} value={item.value} onChange={e => item.change(Number(e.target.value))} /></label>)}</div>
      </>}
      {error && <p role="alert" className="text-rose-300 mt-4 break-words">{error}</p>}
      <div className="mt-6 flex justify-end"><button disabled={!image || busy} className={`${button} bg-orange-500/20 text-orange-200`} onClick={() => void save()}>{busy ? 'Загрузка и проверка профиля…' : 'Сохранить в SoundCloud'}</button></div>
    </section>
  </div>;
}
