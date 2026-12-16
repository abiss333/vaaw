import Hls from 'hls.js';
import {
  clampEqualizerBands,
  createDefaultEqualizerSettings,
  EQUALIZER_BANDS,
} from '../../shared/equalizer';
import type { EqualizerSettings, ScTrack, StreamResolveResult } from '../../shared/types';
import { getHighResArtwork } from '../utils/format';

export interface AudioStateCallbacks {
  onTimeUpdate: (currentMs: number, durationMs: number, bufferedRatio: number) => void;
  onPlayStateChange: (playing: boolean) => void;
  onEnded: () => void;
  onError: (message: string) => void;
}

class EqFilterBank {
  readonly input: GainNode;
  readonly output: AudioNode;
  private filters: BiquadFilterNode[] = [];
  private limiter: DynamicsCompressorNode;

  constructor(private ctx: AudioContext, initialEq: EqualizerSettings) {
    this.input = ctx.createGain();
    this.input.gain.value = 1;

    let prev: AudioNode = this.input;
    for (let i = 0; i < EQUALIZER_BANDS.length; i++) {
      const meta = EQUALIZER_BANDS[i];
      const filter = ctx.createBiquadFilter();
      filter.type = meta.type;
      filter.frequency.value = meta.freq;
      filter.Q.value = meta.type === 'peaking' ? 1.15 : 0.7;
      filter.gain.value = initialEq.enabled ? initialEq.bands[i] ?? 0 : 0;
      prev.connect(filter);
      prev = filter;
      this.filters.push(filter);
    }

    // Soft limiter to prevent clipping on bass/treble boosts
    const compressor = ctx.createDynamicsCompressor();
    this.limiter = compressor;
    compressor.threshold.value = -3;
    compressor.knee.value = 12;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.12;
    prev.connect(compressor);
    this.output = compressor;
    this.apply(initialEq);
  }

  apply(eq: EqualizerSettings): void {
    const now = this.ctx.currentTime;
    this.limiter.threshold.setTargetAtTime(eq.enabled ? -3 : 0, now, 0.025);
    this.limiter.ratio.setTargetAtTime(eq.enabled ? 4 : 1, now, 0.025);
    const bands = clampEqualizerBands(eq.bands);
    // Headroom before boosting prevents overload inside the filters.
    const boost = eq.enabled ? Math.max(0, ...bands) : 0;
    this.input.gain.cancelScheduledValues(now);
    this.input.gain.setTargetAtTime(Math.pow(10, -boost / 20), now, 0.025);
    for (let i = 0; i < this.filters.length; i++) {
      const target = eq.enabled ? bands[i] ?? 0 : 0;
      this.filters[i].gain.cancelScheduledValues(now);
      this.filters[i].gain.setTargetAtTime(target, now, 0.025);
    }
  }
}

class DemoSynthPlayer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private eqBank: EqFilterBank | null = null;
  private timer: number | null = null;
  private tickTimer: number | null = null;
  private playing = false;
  private currentMs = 0;
  private durationMs = 180000;
  private volume = 0.85;
  private step = 0;
  private track: ScTrack | null = null;
  private eqSettings: EqualizerSettings = createDefaultEqualizerSettings();
  private callbacks: AudioStateCallbacks;

  constructor(callbacks: AudioStateCallbacks) {
    this.callbacks = callbacks;
  }

  setEqualizer(eq: EqualizerSettings): void {
    this.eqSettings = {
      ...eq,
      bands: clampEqualizerBands(eq.bands),
    };
    this.eqBank?.apply(this.eqSettings);
  }

  start(track: ScTrack, volume: number): void {
    this.stop();
    this.track = track;
    this.durationMs = track.duration || 180000;
    this.currentMs = 0;
    this.volume = volume;
    this.step = 0;
    this.playing = true;

    this.initAudio();
    this.startLoop();
    this.callbacks.onPlayStateChange(true);
    this.callbacks.onTimeUpdate(0, this.durationMs, 1);
  }

  private initAudio(): void {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.volume * 0.14;
        this.eqBank = new EqFilterBank(this.ctx, this.eqSettings);
        this.eqBank.output.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
      }
      this.eqBank?.apply(this.eqSettings);
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // Ignore if audio context is unavailable
    }
  }

  private playNote(): void {
    if (!this.ctx || !this.eqBank || !this.playing || this.ctx.state !== 'running') return;
    const synth = this.track?.demoSynth || {
      bpm: 120,
      rootHz: 110,
      chord: [220, 261.63, 329.63, 392],
    };

    const now = this.ctx.currentTime;
    const noteFreq = synth.chord[this.step % synth.chord.length];

    // Warm pad pluck
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(noteFreq, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.45);

    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.35, now + 0.03);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.eqBank.input);
    osc.start(now);
    osc.stop(now + 0.5);

    // Subtle sub pulse every 2 steps
    if (this.step % 2 === 0) {
      const sub = this.ctx.createOscillator();
      const subEnv = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(synth.rootHz, now);
      subEnv.gain.setValueAtTime(0.001, now);
      subEnv.gain.linearRampToValueAtTime(0.28, now + 0.015);
      subEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      sub.connect(subEnv);
      subEnv.connect(this.eqBank.input);
      sub.start(now);
      sub.stop(now + 0.28);
    }

    this.step++;
  }

  private startLoop(): void {
    this.clearTimers();
    let last = performance.now();
    this.tickTimer = window.setInterval(() => {
      const now = performance.now();
      const delta = now - last;
      last = now;
      if (!this.playing) return;
      this.currentMs += delta;
      if (this.currentMs >= this.durationMs) {
        this.currentMs = this.durationMs;
        this.callbacks.onTimeUpdate(this.currentMs, this.durationMs, 1);
        this.pause();
        this.callbacks.onEnded();
        return;
      }
      this.callbacks.onTimeUpdate(this.currentMs, this.durationMs, 1);
    }, 150);

    const bpm = this.track?.demoSynth?.bpm || 120;
    const stepMs = Math.max(220, Math.round(60000 / bpm / 2));
    this.playNote();
    this.timer = window.setInterval(() => {
      this.playNote();
    }, stepMs);
  }

  private clearTimers(): void {
    if (this.tickTimer !== null) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  pause(): void {
    this.playing = false;
    this.clearTimers();
    this.callbacks.onPlayStateChange(false);
  }

  resume(): void {
    if (!this.track) return;
    this.playing = true;
    this.initAudio();
    this.startLoop();
    this.callbacks.onPlayStateChange(true);
  }

  seek(ms: number): void {
    this.currentMs = Math.max(0, Math.min(ms, this.durationMs));
    this.callbacks.onTimeUpdate(this.currentMs, this.durationMs, 1);
  }

  setVolume(vol: number): void {
    this.volume = vol;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(vol * 0.14, this.ctx.currentTime, 0.03);
    }
  }

  stop(): void {
    this.playing = false;
    this.clearTimers();
  }
}

export class AudioEngine {
  private audio: HTMLAudioElement;
  private hls: Hls | null = null;
  private demoPlayer: DemoSynthPlayer;
  private mode: 'html' | 'demo' = 'html';
  private loadGeneration = 0;
  private wantsPlayback = false;
  private volume = 0.85;
  private callbacks: AudioStateCallbacks;

  private htmlCtx: AudioContext | null = null;
  private htmlSource: MediaElementAudioSourceNode | null = null;
  private htmlEqBank: EqFilterBank | null = null;
  private eqSettings: EqualizerSettings = createDefaultEqualizerSettings();

  constructor(callbacks: AudioStateCallbacks) {
    this.callbacks = callbacks;
    this.audio = new Audio();
    this.audio.crossOrigin = 'anonymous';
    this.audio.preload = 'auto';
    this.audio.volume = this.volume;
    this.demoPlayer = new DemoSynthPlayer(callbacks);

    this.audio.addEventListener('timeupdate', () => {
      if (this.mode !== 'html') return;
      const currentMs = (this.audio.currentTime || 0) * 1000;
      const durationMs = Number.isFinite(this.audio.duration) ? this.audio.duration * 1000 : 0;
      let bufferedRatio = 0;
      if (this.audio.buffered.length > 0 && durationMs > 0) {
        const endSec = this.audio.buffered.end(this.audio.buffered.length - 1);
        bufferedRatio = Math.min(1, (endSec * 1000) / durationMs);
      }
      this.callbacks.onTimeUpdate(currentMs, durationMs, bufferedRatio);
      this.syncMediaPosition(currentMs, durationMs);
    });

    this.audio.addEventListener('play', () => {
      if (this.mode === 'html') {
        this.setMediaPlaybackState('playing');
        this.callbacks.onPlayStateChange(true);
      }
    });

    this.audio.addEventListener('pause', () => {
      if (this.mode === 'html') {
        this.setMediaPlaybackState('paused');
        this.callbacks.onPlayStateChange(false);
      }
    });

    this.audio.addEventListener('ended', () => {
      if (this.mode === 'html') this.callbacks.onEnded();
    });

    this.audio.addEventListener('error', () => {
      if (this.mode === 'html') {
        this.callbacks.onError('Не удалось воспроизвести аудиопоток (проверьте прокси для CDN)');
      }
    });
  }

  private ensureHtmlEqGraph(): void {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      if (!this.htmlCtx) {
        this.htmlCtx = new AudioCtx();
        this.htmlSource = this.htmlCtx.createMediaElementSource(this.audio);
        this.htmlEqBank = new EqFilterBank(this.htmlCtx, this.eqSettings);
        this.htmlSource.connect(this.htmlEqBank.input);
        this.htmlEqBank.output.connect(this.htmlCtx.destination);
      }

      this.htmlEqBank?.apply(this.eqSettings);
      if (this.htmlCtx.state === 'suspended') {
        void this.htmlCtx.resume();
      }
    } catch {
      // Keep native <audio> playback working if Web Audio setup fails
    }
  }

  setEqualizer(eq: EqualizerSettings): void {
    this.eqSettings = {
      enabled: Boolean(eq.enabled),
      presetId: eq.presetId || 'flat',
      bands: clampEqualizerBands(eq.bands),
    };
    this.htmlEqBank?.apply(this.eqSettings);
    if (this.htmlCtx?.state === 'suspended' && !this.audio.paused) void this.htmlCtx.resume().catch(() => undefined);
    this.demoPlayer.setEqualizer(this.eqSettings);
  }

  private destroyHls(): void {
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
  }

  async loadAndPlay(track: ScTrack, stream: StreamResolveResult): Promise<void> {
    const generation = ++this.loadGeneration;
    this.wantsPlayback = true;
    this.destroyHls();
    this.audio.pause();
    this.demoPlayer.stop();

    if (stream.url.startsWith('demo://')) {
      this.mode = 'demo';
      this.demoPlayer.setEqualizer(this.eqSettings);
      this.demoPlayer.start(track, this.volume);
      this.updateMediaSession(track);
      return;
    }

    this.mode = 'html';
    this.audio.volume = this.volume;
    this.ensureHtmlEqGraph();

    if (stream.protocol === 'hls' && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
      });
      this.hls = hls;
      hls.loadSource(stream.url);
      hls.attachMedia(this.audio);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (generation !== this.loadGeneration || !this.wantsPlayback || this.hls !== hls) return;
        if (this.htmlCtx?.state === 'suspended') {
          void this.htmlCtx.resume();
        }
        void this.audio.play().catch((err) => {
          if (generation !== this.loadGeneration || !this.wantsPlayback || (err instanceof DOMException && err.name === 'AbortError')) return;
          this.callbacks.onError(`Ошибка запуска потока: ${String(err)}`);
        });
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (generation === this.loadGeneration && this.hls === hls && this.wantsPlayback && data.fatal) {
          this.callbacks.onError(`Ошибка HLS-потока (${data.details})`);
        }
      });
    } else {
      this.audio.src = stream.url;
      try {
        await this.audio.play();
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        throw error;
      }
    }

    if (generation === this.loadGeneration && this.wantsPlayback) this.updateMediaSession(track);
  }

  pause(): void {
    this.wantsPlayback = false;
    if (this.mode === 'demo') {
      this.demoPlayer.pause();
      this.setMediaPlaybackState('paused');
    } else {
      this.audio.pause();
    }
  }

  async resume(): Promise<void> {
    this.wantsPlayback = true;
    if (this.mode === 'demo') {
      this.demoPlayer.resume();
      this.setMediaPlaybackState('playing');
    } else {
      if (this.htmlCtx?.state === 'suspended') {
        await this.htmlCtx.resume();
      }
      await this.audio.play();
    }
  }

  seek(ms: number): void {
    if (this.mode === 'demo') {
      this.demoPlayer.seek(ms);
    } else if (Number.isFinite(this.audio.duration)) {
      this.audio.currentTime = Math.max(0, Math.min(ms / 1000, this.audio.duration));
    }
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.audio.volume = this.volume;
    this.demoPlayer.setVolume(this.volume);
  }

  private lastPositionSyncAt = 0;

  private setMediaPlaybackState(state: 'none' | 'paused' | 'playing'): void {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = state;
    } catch {
      // Ignore on browsers where playbackState is read-only
    }
  }

  private syncMediaPosition(currentMs: number, durationMs: number): void {
    if (!('mediaSession' in navigator) || !('setPositionState' in navigator.mediaSession)) return;
    if (!Number.isFinite(durationMs) || durationMs <= 0) return;
    const now = performance.now();
    if (now - this.lastPositionSyncAt < 900) return;
    this.lastPositionSyncAt = now;
    try {
      const duration = durationMs / 1000;
      const position = Math.max(0, Math.min(duration, currentMs / 1000));
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: 1,
        position,
      });
    } catch {
      // Ignore invalid duration/position
    }
  }

  stop(): void {
    this.wantsPlayback = false;
    if (this.mode === 'demo') {
      this.demoPlayer.pause();
      this.demoPlayer.seek(0);
    } else {
      this.audio.pause();
      try {
        this.audio.currentTime = 0;
      } catch {
        // Ignore seek before ready
      }
    }
    this.setMediaPlaybackState('paused');
    this.callbacks.onPlayStateChange(false);
  }

  setMediaSessionHandlers(handlers: {
    onPlay: () => void;
    onPause: () => void;
    onStop?: () => void;
    onNext: () => void;
    onPrev: () => void;
    onSeekBy?: (deltaMs: number) => void;
    onSeekTo?: (targetMs: number) => void;
  }): void {
    if (!('mediaSession' in navigator)) return;
    const safeSet = (
      action: MediaSessionAction,
      fn: MediaSessionActionHandler | null
    ) => {
      try {
        navigator.mediaSession.setActionHandler(action, fn);
      } catch {
        // Ignore unsupported actions
      }
    };
    safeSet('play', handlers.onPlay);
    safeSet('pause', handlers.onPause);
    safeSet('stop', handlers.onStop ?? handlers.onPause);
    safeSet('nexttrack', handlers.onNext);
    safeSet('previoustrack', handlers.onPrev);
    safeSet('seekbackward', (details) => {
      const offsetMs = ((details?.seekOffset as number | undefined) ?? 10) * 1000;
      handlers.onSeekBy?.(-offsetMs);
    });
    safeSet('seekforward', (details) => {
      const offsetMs = ((details?.seekOffset as number | undefined) ?? 10) * 1000;
      handlers.onSeekBy?.(offsetMs);
    });
    safeSet('seekto', (details) => {
      if (typeof details?.seekTime === 'number') {
        handlers.onSeekTo?.(details.seekTime * 1000);
      }
    });
  }

  private updateMediaSession(track: ScTrack): void {
    if (!('mediaSession' in navigator)) return;
    const art = getHighResArtwork(track.artwork_url, track.user?.avatar_url);
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.user?.username || 'SoundCloud',
      album: track.genre || 'WaveCloud',
      artwork: art ? [{ src: art, sizes: '500x500', type: 'image/png' }] : [],
    });
    this.setMediaPlaybackState('playing');
  }

  destroy(): void {
    ++this.loadGeneration;
    this.wantsPlayback = false;
    this.destroyHls();
    this.demoPlayer.stop();
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    if (this.htmlCtx && this.htmlCtx.state !== 'closed') {
      void this.htmlCtx.close();
    }
  }
}
