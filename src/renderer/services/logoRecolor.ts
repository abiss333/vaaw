import { useEffect, useState } from 'react';
import brandLogo from '../assets/driftune-logo.png';
import { recolorLogoPixels } from '../../shared/logoRecolor';

const cache = new Map<string, Promise<string | null>>();

/** PNG-логотип, перекрашенный под акцент (data URL). null — если canvas недоступен. */
export function getRecoloredLogoUrl(accentHex: string): Promise<string | null> {
  const key = accentHex.trim().toLowerCase();
  let pending = cache.get(key);
  if (!pending) {
    pending = (async () => {
      try {
        const img = new Image();
        img.src = brandLogo;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return null;
        ctx.drawImage(img, 0, 0);
        const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
        recolorLogoPixels(frame.data, canvas.width, canvas.height, key);
        ctx.putImageData(frame, 0, 0);
        return canvas.toDataURL('image/png');
      } catch {
        return null;
      }
    })();
    cache.set(key, pending);
  }
  return pending;
}

export type RecoloredLogo = { status: 'idle' | 'loading' | 'ready' | 'failed'; url: string | null };

/** Для hex-акцента готовит перекрашенный PNG; для остального возвращает idle. */
export function useRecoloredLogo(accentHex: string | null): RecoloredLogo {
  const [state, setState] = useState<RecoloredLogo>({ status: accentHex ? 'loading' : 'idle', url: null });
  useEffect(() => {
    if (!accentHex) {
      setState({ status: 'idle', url: null });
      return;
    }
    let cancelled = false;
    setState((prev) => (prev.status === 'ready' ? prev : { status: 'loading', url: null }));
    void getRecoloredLogoUrl(accentHex).then((url) => {
      if (!cancelled) setState(url ? { status: 'ready', url } : { status: 'failed', url: null });
    });
    return () => {
      cancelled = true;
    };
  }, [accentHex]);
  return state;
}
