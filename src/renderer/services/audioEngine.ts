import Hls from 'hls.js';
import {
  clampEqualizerBands,
  createDefaultEqualizerSettings,
  EQUALIZER_BANDS,
} from '../../shared/equalizer';
import type { EqualizerSettings, ScTrack, StreamResolveResult } from '../../shared/types';
import { computeFadeSec, normalizeCrossfadeSec } from '../../shared/crossfade';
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
  private shadowAudio: HTMLAudioElement;
  private hls: Hls | null = null;
  private hlsShadow: Hls | null = null;
  private demoPlayer: DemoSynthPlayer;
  private mode: 'html' | 'demo' = 'html';
  private loadGeneration = 0;
  private wantsPlayback = false;
  private volume = 0.85;
  private callbacks: AudioStateCallbacks;
  /** Длительность кроссфейда в секундах (0 — выключен). */
  private crossfadeSec = 0;
  private crossfadeActive = false;
  private crossfadeTimer: number | null = null;

  private htmlCtx: AudioContext | null = null;
  private htmlSource: MediaElementAudioSourceNode | null = null;
  private htmlSourceShadow: MediaElementAudioSourceNode | null = null;
  private htmlEqBank: EqFilterBank | null = null;
  /** Gain-ветка текущего элемента (this.audio) во вход EQ-банка. */
  private gainForCurrent: GainNode | null = null;
  /** Gain-ветка теневого элемента (this.shadowAudio) во вход EQ-банка. */
  private gainForShadow: GainNode | null = null;
  private eqSettings: EqualizerSettings = createDefaultEqualizerSettings();

  constructor(callbacks: AudioStateCallbacks) {
    this.callbacks = callbacks;
    this.audio = this.createMediaElement();
    this.shadowAudio = this.createMediaElement();
    this.demoPlayer = new DemoSynthPlayer(callbacks);
    this.attachMediaListeners(this.audio);
    this.attachMediaListeners(this.shadowAudio);
  }

  private createMediaElement(): HTMLAudioElement {
    const el = new Audio();
    el.crossOrigin = 'anonymous';
    el.preload = 'auto';
    el.volume = this.volume;
    return el;
  }

  private attachMediaListeners(el: HTMLAudioElement): void {
    el.addEventListener('timeupdate', () => {
      // События уходящего трека не должны перетирать прогресс входящего во время fade.
      if (this.mode !== 'html' || el !== this.audio) return;
      const currentMs = (el.currentTime || 0) * 1000;
      const durationMs = Number.isFinite(el.duration) ? el.duration * 1000 : 0;
      let bufferedRatio = 0;
      if (el.buffered.length > 0 && durationMs > 0) {
        const endSec = el.buffered.end(el.buffered.length - 1);
        bufferedRatio = Math.min(1, (endSec * 1000) / durationMs);
      }
      this.callbacks.onTimeUpdate(currentMs, durationMs, bufferedRatio);
      this.syncMediaPosition(currentMs, durationMs);
    });

    el.addEventListener('play', () => {
      if (this.mode === 'html' && el === this.audio) {
        this.setMediaPlaybackState('playing');
        this.callbacks.onPlayStateChange(true);
      }
    });

    el.addEventListener('pause', () => {
      if (this.mode === 'html' && el === this.audio) {
        this.setMediaPlaybackState('paused');
        this.callbacks.onPlayStateChange(false);
      }
    });

    el.addEventListener('ended', () => {
      if (this.mode === 'html' && el === this.audio) this.callbacks.onEnded();
    });

    el.addEventListener('error', () => {
      if (this.mode === 'html' && el === this.audio) {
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
        this.gainForCurrent = this.htmlCtx.createGain();
        this.gainForCurrent.gain.value = 1;
        this.gainForShadow = this.htmlCtx.createGain();
        this.gainForShadow.gain.value = 0;
        this.htmlSource = this.htmlCtx.createMediaElementSource(this.audio);
        this.htmlSourceShadow = this.htmlCtx.createMediaElementSource(this.shadowAudio);
        this.htmlEqBank = new EqFilterBank(this.htmlCtx, this.eqSettings);
        this.htmlSource.connect(this.gainForCurrent);
        this.gainForCurrent.connect(this.htmlEqBank.input);
        this.htmlSourceShadow.connect(this.gainForShadow);
        this.gainForShadow.connect(this.htmlEqBank.input);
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

  private destroyShadowHls(): void {
    if (this.hlsShadow) {
      this.hlsShadow.destroy();
      this.hlsShadow = null;
    }
  }

  /** Обрывает теневой пайплайн: останавливает уходящий трек и обнуляет его gain. */
  private cancelShadowPipeline(): void {
    if (this.crossfadeTimer !== null) {
      window.clearTimeout(this.crossfadeTimer);
      this.crossfadeTimer = null;
    }
    this.crossfadeActive = false;
    this.destroyShadowHls();
    const shadow = this.shadowAudio;
    shadow.pause();
    shadow.removeAttribute('src');
    try {
      shadow.load();
    } catch {
      // Ignore reset failures on detached elements
    }
    if (this.gainForShadow) {
      const now = this.htmlCtx?.currentTime ?? 0;
      this.gainForShadow.gain.cancelScheduledValues(now);
      this.gainForShadow.gain.value = 0;
    }
  }

  /** Завершает fade и снимает со сцены уходящий трек. */
  private finishCrossfade(): void {
    this.crossfadeTimer = null;
    this.crossfadeActive = false;
    const outgoing = this.shadowAudio;
    outgoing.pause();
    outgoing.removeAttribute('src');
    try {
      outgoing.load();
    } catch {
      // Ignore reset failures
    }
    this.destroyShadowHls();
    if (this.gainForShadow) {
      const now = this.htmlCtx?.currentTime ?? 0;
      this.gainForShadow.gain.cancelScheduledValues(now);
      this.gainForShadow.gain.value = 0;
    }
  }

  setCrossfadeSeconds(sec: number): void {
    this.crossfadeSec = normalizeCrossfadeSec(sec);
  }

  /** true, если движок должен играть (пользователь не ставил паузу/стоп). */
  isPlaybackWanted(): boolean {
    return this.wantsPlayback;
  }

  /**
   * Кроссфейд в следующий трек: текущий играющий трек остаётся на месте,
   * теневой элемент загружает stream, затем роли меняются местами и gain'ы
   * линейно перекрёстно уходят (уходящий → 0, входящий → 1).
   *
   * @returns true — входящий трек загружается/играет и fade пойдет или идёт;
   *          false — кроссфейд невозможен (демо, нет Web Audio, выключен),
   *                  вызывающий код должен откатиться на обычный loadAndPlay.
   */
  async crossfadeTo(track: ScTrack, stream: StreamResolveResult): Promise<boolean> {
    if (this.mode !== 'html') return false;
    const ctx = this.htmlCtx;
    if (!ctx || !this.htmlEqBank || !this.gainForCurrent || !this.gainForShadow) return false;
    if (this.crossfadeActive) return false;
    if (!stream || !stream.url || stream.url.startsWith('demo://')) return false;
    const xf = this.crossfadeSec;
    if (xf <= 0) return false;

    const remainingMs =
      Number.isFinite(this.audio.duration) && this.audio.duration > 0
        ? this.audio.duration * 1000 - this.audio.currentTime * 1000
        : xf * 1000;
    const fadeSec = computeFadeSec(remainingMs, xf);

    const generation = ++this.loadGeneration;
    this.wantsPlayback = true;
    this.demoPlayer.stop();
    this.cancelShadowPipeline();

    const shadow = this.shadowAudio;
    shadow.volume = this.volume;

    if (stream.protocol === 'hls' && Hls.isSupported()) {
      // Ждём разбора манифеста и старта входящего трека, прежде чем отдавать управление:
      // так вызывающий код понимает, получилось ли вообще. Уходящий трек играет как есть.
      return new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve(ok);
        };
        const fail = () => {
          if (generation !== this.loadGeneration) {
            // Страница уже на другом треке — тихо отпускаем без шума.
            finish(true);
            return;
          }
          this.cancelShadowPipeline();
          finish(false);
        };
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
        });
        this.hlsShadow = hls;
        const timer = window.setTimeout(fail, 12000);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (generation !== this.loadGeneration || this.hlsShadow !== hls) {
            finish(true);
            return;
          }
          if (!this.wantsPlayback) {
            // Пользователь поставил паузу, пока грузился HLS — не стартуем сами.
            fail();
            return;
          }
          if (ctx.state === 'suspended') {
            void ctx.resume();
          }
          shadow.play().then(
            () => {
              this.beginFade(track, fadeSec, generation);
              finish(true);
            },
            () => fail()
          );
        });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (generation === this.loadGeneration && this.hlsShadow === hls && data.fatal) {
            this.cancelShadowPipeline();
            this.callbacks.onError(`Ошибка HLS-потока (${data.details})`);
            finish(false);
          }
        });
        hls.loadSource(stream.url);
        hls.attachMedia(shadow);
      });
    }

    shadow.src = stream.url;
    if (!this.wantsPlayback) {
      // Пауза/стоп успели нажать до старта входящего трека.
      this.cancelShadowPipeline();
      return false;
    }
    try {
      await shadow.play();
    } catch {
      if (generation === this.loadGeneration) this.cancelShadowPipeline();
      return false;
    }
    this.beginFade(track, fadeSec, generation);
    return true;
  }

  private beginFade(track: ScTrack, fadeSec: number, generation: number): void {
    if (generation !== this.loadGeneration || !this.htmlCtx || !this.htmlEqBank) return;
    if (!this.gainForCurrent || !this.gainForShadow) return;
    // Входящий трек сразу становится основным: контролы, события, Media Session.
    const outgoingAudio = this.audio;
    this.audio = this.shadowAudio;
    this.shadowAudio = outgoingAudio;
    const incomingGain = this.gainForShadow;
    this.gainForShadow = this.gainForCurrent;
    this.gainForCurrent = incomingGain;
    const outgoingHls = this.hls;
    this.hls = this.hlsShadow;
    this.hlsShadow = outgoingHls;

    const now = this.htmlCtx.currentTime;
    if (this.htmlCtx.state === 'suspended') {
      void this.htmlCtx.resume();
    }
    const from = this.gainForShadow;
    const to = this.gainForCurrent;
    from.gain.cancelScheduledValues(now);
    from.gain.setValueAtTime(Math.max(0, Math.min(1, from.gain.value)), now);
    from.gain.linearRampToValueAtTime(0, now + fadeSec);
    to.gain.cancelScheduledValues(now);
    to.gain.setValueAtTime(Math.max(0, Math.min(1, to.gain.value)), now);
    to.gain.linearRampToValueAtTime(1, now + fadeSec);

    this.crossfadeActive = true;
    this.updateMediaSession(track);
    this.crossfadeTimer = window.setTimeout(() => this.finishCrossfade(), fadeSec * 1000 + 150);
  }

  async loadAndPlay(track: ScTrack, stream: StreamResolveResult): Promise<void> {
    const generation = ++this.loadGeneration;
    this.wantsPlayback = true;
    this.destroyHls();
    this.cancelShadowPipeline();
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
      // Уходящий трек во время fade тоже должен замолчать.
      this.shadowAudio.pause();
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
    this.shadowAudio.volume = this.volume;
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
    this.cancelShadowPipeline();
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
      album: track.genre || 'Driftune',
      artwork: art ? [{ src: art, sizes: '500x500', type: 'image/png' }] : [],
    });
    this.setMediaPlaybackState('playing');
  }

  destroy(): void {
    ++this.loadGeneration;
    this.wantsPlayback = false;
    this.cancelShadowPipeline();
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
