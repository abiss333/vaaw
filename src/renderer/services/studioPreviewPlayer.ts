/**
 * «Живой» предпросмотр в Студии кастомизации — синтезатор-демо-плеер на Web Audio.
 *
 * Панель предпросмотра раньше была статичной картинкой с мёртвыми иконками.
 * Теперь кнопки по-настоящему управляют демо: play/pause включает/ставит на паузу
 * синтезированный synthwave-цикл (без внешних файлов и сети), полосы волны
 * анимируются в темпе живого звука, prev/next переключают демо-треки, repeat/shuffle
 * управляют переходом по окончании, heart — временное состояние «нравится».
 *
 * Аудио-граф: step-секвенсор (16ths, lookahead 0.12с) → компрессор → analyser → выход.
 * Пауза делается через AudioContext.suspend(), поэтому недоигранные ноты «замирают»
 * ровно там, где остановились, и возобновляются без клика.
 *
 * В файле намеренно лежат и чистые функции (mulberry32, nextDemoIndex, midiToFreq) —
 * они покрыты юнит-тестами без Web Audio.
 */

import { t } from '../../i18n';

export interface StudioDemoTrack {
  id: string;
  title: string;
  artistLine: string;
  durationSec: number;
  bpm: number;
  /** MIDI-нота тоники (A4 = 69). */
  rootMidi: number;
  /** Детерминированное зерно арпеджио. */
  seed: number;
}

export const STUDIO_DEMO_TRACKS: readonly StudioDemoTrack[] = [
  { id: 'midnight-drift', title: 'Midnight Drift — Lena', get artistLine() { return t('settings.previewArtistLineMidnightDrift'); }, durationSec: 222, bpm: 92, rootMidi: 45 /* A2 */, seed: 1299709 },
  { id: 'kyoto-rain', title: 'Kyoto Rain — Ren', get artistLine() { return t('settings.previewArtistLineKyotoRain'); }, durationSec: 245, bpm: 84, rootMidi: 41 /* F2 */, seed: 677 },
  { id: 'neon-coastline', title: 'Neon Coastline — Volta', get artistLine() { return t('settings.previewArtistLineNeonCoastline'); }, durationSec: 198, bpm: 100, rootMidi: 48 /* C3 */, seed: 97 },
  { id: 'paper-skies', title: 'Paper Skies — Hale & Pine', get artistLine() { return t('settings.previewArtistLinePaperSkies'); }, durationSec: 201, bpm: 88, rootMidi: 43 /* G2 */, seed: 4243 },
  { id: 'low-tide-radio', title: 'Low Tide Radio — Mirai', get artistLine() { return t('settings.previewArtistLineLowTideRadio'); }, durationSec: 302, bpm: 76, rootMidi: 40 /* E2 */, seed: 7331 },
] as const;

export type StudioRepeatMode = 'off' | 'all' | 'one';

export interface StudioPreviewState {
  status: 'stopped' | 'playing' | 'paused';
  /** Индекс трека в STUDIO_DEMO_TRACKS. */
  trackIndex: number;
  /** Прошедшее время демо-трека в секундах. */
  elapsedSec: number;
  liked: boolean;
  shuffle: boolean;
  repeat: StudioRepeatMode;
}

/* ---------- Чистые helpers (юнит-тесты) ---------- */

/** Детерминированный ГПСЧ (mulberry32): арпеджио одинаково на каждой сессии. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** MIDI → частота (A4=440). */
export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export const formatClock = (totalSeconds: number): string => {
  const safe = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
};

/**
 * Какой трек включить после окончания текущего.
 * repeat=one → тот же; shuffle → любой другой по `random`; иначе — следующий (или null на последнем).
 */
export function nextDemoIndex(current: number, count: number, shuffle: boolean, repeat: StudioRepeatMode, random: number): number | null {
  if (count <= 0) return null;
  if (repeat === 'one') return current;
  if (shuffle && count > 1) {
    const offset = 1 + Math.floor(random * (count - 1)) % (count - 1);
    return (current + offset) % count;
  }
  const next = current + 1;
  if (next < count) return next;
  return repeat === 'all' ? 0 : null;
}

/* ---------- Плеер ---------- */

export const STUDIO_BAR_COUNT = 46;

/** Достаточно ли изменились полосы с прошлого кадра, чтобы дёргать setLevels (иначе — холостой рендер 60 fps). */
export function levelsDifferEnough(previous: ArrayLike<number>, next: ArrayLike<number>, epsilon = 0.002): boolean {
  const prevLen = previous.length;
  const nextLen = next.length;
  if (prevLen !== nextLen) return true;
  for (let i = 0; i < nextLen; i += 1) {
    if (Math.abs(previous[i] - next[i]) >= epsilon) return true;
  }
  return false;
}

/**
 * Статичная «волна» для покоя (демо не играет / на паузе): детерминированная
 * огибающая из трёх синусов — полоски «как в настоящем плеере», а не плоская
 * пунктирная линия из нулевых баров. Значения в [0.2, 0.95], без генератора —
 * стабильна между кадрами и перезапусками.
 */
export function idleBarLevels(count: number): Float32Array {
  const out = new Float32Array(Math.max(0, Math.floor(count)));
  if (out.length === 0) return out;
  const last = out.length - 1;
  for (let i = 0; i < out.length; i += 1) {
    const t = last === 0 ? 0.5 : i / last;
    const a = Math.sin(t * Math.PI * 3.1 + 0.6) * 0.5 + 0.5;
    const b = Math.sin(t * Math.PI * 7.7 + 1.9) * 0.5 + 0.5;
    const c = Math.sin(t * Math.PI * 13.3 + 4.2) * 0.5 + 0.5;
    const envelope = 0.72 + 0.28 * Math.sin(Math.PI * t); // приглушить края — как у настоящей волны
    out[i] = 0.2 + 0.73 * (a * 0.55 + b * 0.3 + c * 0.15) * envelope;
  }
  return out;
}

const MINOR_PENTATONIC = [0, 3, 5, 7, 10, 12, 15];
const SCHEDULER_LOOKAHEAD_S = 0.12;
const SCHEDULER_INTERVAL_MS = 40;

class StudioPreviewPlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private delaySend: GainNode | null = null;

  private state: StudioPreviewState = {
    status: 'stopped',
    trackIndex: 0,
    elapsedSec: 0,
    liked: false,
    shuffle: false,
    repeat: 'off',
  };

  private listeners = new Set<(state: StudioPreviewState) => void>();
  private scheduler: number | null = null;
  private tickTimer: number | null = null;
  private nextNoteTime = 0;
  private step = 0;
  private startedAt = 0; // ctx.currentTime на момент (последнего) старта
  private elapsedBase = 0; // накоплено до последнего старта

  getState = (): StudioPreviewState => ({ ...this.state });

  subscribe = (listener: (state: StudioPreviewState) => void): (() => void) => {
    this.listeners.add(listener);
    listener(this.getState());
    return () => this.listeners.delete(listener);
  };

  /** Получить доли заполнения полос (0..1) для анализатора; без аудио — пустой массив. */
  sampleBars(target: Float32Array): void {
    const analyser = this.analyser;
    if (!analyser || this.state.status !== 'playing') {
      target.fill(0);
      return;
    }
    const bins = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(bins);
    // Берём нижнюю половину спектра (там энергия синтеза), пропускаем 0-бин (DC).
    const maxBin = Math.floor(bins.length * 0.55);
    for (let i = 0; i < target.length; i += 1) {
      const bin = 1 + Math.floor((i / target.length) * (maxBin - 1));
      target[i] = (bins[bin] ?? 0) / 255;
    }
  }

  toggle = (): void => {
    if (this.state.status === 'playing') this.pause();
    else this.play();
  };

  play = (): void => {
    const ctx = this.ensureContext();
    if (!ctx) return;
    void ctx.resume();
    if (this.state.status === 'playing') return;
    this.state = { ...this.state, status: 'playing' };
    this.startedAt = ctx.currentTime;
    if (this.scheduler === null) {
      this.nextNoteTime = ctx.currentTime + 0.06;
      this.startScheduler();
    }
    this.startTick();
    this.emit();
  };

  pause = (): void => {
    if (this.state.status !== 'playing') return;
    if (this.ctx) {
      this.elapsedBase = this.currentElapsed();
      void this.ctx.suspend();
    }
    this.state = { ...this.state, status: 'paused', elapsedSec: this.elapsedBase };
    this.stopTick();
    this.emit();
  };

  toggleLike = (): void => {
    this.state = { ...this.state, liked: !this.state.liked };
    this.emit();
  };

  toggleShuffle = (): void => {
    this.state = { ...this.state, shuffle: !this.state.shuffle };
    this.emit();
  };

  cycleRepeat = (): void => {
    const order: StudioRepeatMode[] = ['off', 'all', 'one'];
    const next = order[(order.indexOf(this.state.repeat) + 1) % order.length];
    this.state = { ...this.state, repeat: next };
    this.emit();
  };

  prev = (): void => {
    const index = (this.state.trackIndex - 1 + STUDIO_DEMO_TRACKS.length) % STUDIO_DEMO_TRACKS.length;
    this.switchTo(index);
  };

  next = (): void => {
    const index = (this.state.trackIndex + 1) % STUDIO_DEMO_TRACKS.length;
    this.switchTo(index);
  };

  /** Полный сброс: вызывается при демонтировании панели (закрытие студии). */
  dispose = (): void => {
    this.stopScheduler();
    this.stopTick();
    this.state = { ...this.state, status: 'stopped', elapsedSec: 0 };
    this.elapsedBase = 0;
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
      this.analyser = null;
      this.master = null;
      this.delaySend = null;
    }
    this.emit();
  };

  /* ---------- Внутреннее ---------- */

  private switchTo(index: number): void {
    const wasPlaying = this.state.status === 'playing';
    this.stopScheduler();
    this.stopTick();
    if (this.ctx) void this.ctx.suspend();
    this.elapsedBase = 0;
    this.step = 0;
    this.state = { ...this.state, trackIndex: index, status: wasPlaying ? 'paused' : 'stopped', elapsedSec: 0, liked: false };
    if (wasPlaying) {
      // Играло — продолжаем уже новый трек.
      this.play();
    } else {
      if (this.ctx) this.ctx.resume().catch(() => undefined);
      this.emit();
    }
  }

  private currentElapsed(): number {
    if (!this.ctx) return this.elapsedBase;
    return Math.min(
      STUDIO_DEMO_TRACKS[this.state.trackIndex].durationSec,
      this.elapsedBase + Math.max(0, this.ctx.currentTime - this.startedAt),
    );
  }

  private emit(): void {
    const snapshot = this.getState();
    this.listeners.forEach((listener) => listener(snapshot));
  }

  private startTick(): void {
    this.stopTick();
    this.tickTimer = window.setInterval(() => {
      const elapsed = this.currentElapsed();
      const duration = STUDIO_DEMO_TRACKS[this.state.trackIndex].durationSec;
      if (elapsed >= duration - 0.05) {
        this.handleEnded();
        return;
      }
      this.state = { ...this.state, elapsedSec: elapsed };
      this.emit();
    }, 250);
  }

  private stopTick(): void {
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private handleEnded(): void {
    this.stopScheduler();
    this.stopTick();
    const next = nextDemoIndex(this.state.trackIndex, STUDIO_DEMO_TRACKS.length, this.state.shuffle, this.state.repeat, Math.random());
    this.elapsedBase = 0;
    this.step = 0;
    this.state = { ...this.state, elapsedSec: 0 };
    if (next === null) {
      this.state = { ...this.state, status: 'stopped' };
      if (this.ctx) void this.ctx.suspend();
      this.emit();
      return;
    }
    // Играем дальше: следующий трек включается сам, как в настоящем плеере.
    this.state = { ...this.state, trackIndex: next, liked: false, status: 'paused', elapsedSec: 0 };
    this.play();
  }

  private startScheduler(): void {
    this.stopScheduler();
    this.scheduler = window.setInterval(() => {
      if (!this.ctx) return;
      const track = STUDIO_DEMO_TRACKS[this.state.trackIndex];
      const stepDur = 60 / track.bpm / 4;
      while (this.nextNoteTime < this.ctx.currentTime + SCHEDULER_LOOKAHEAD_S) {
        this.scheduleStep(track, this.step, this.nextNoteTime);
        this.step += 1;
        this.nextNoteTime += stepDur;
      }
    }, SCHEDULER_INTERVAL_MS);
  }

  private stopScheduler(): void {
    if (this.scheduler !== null) {
      window.clearInterval(this.scheduler);
      this.scheduler = null;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = 0.55;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 22;
      compressor.ratio.value = 5;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.78;
      master.connect(compressor);
      compressor.connect(analyser);
      analyser.connect(ctx.destination);

      // Эхо-шина для лида (3/8 такта) — характерный «синтво-волну».
      const delay = ctx.createDelay(1.0);
      delay.delayTime.value = (60 / STUDIO_DEMO_TRACKS[this.state.trackIndex].bpm) * 0.75;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.34;
      const delayMix = ctx.createGain();
      delayMix.gain.value = 0.22;
      const send = ctx.createGain();
      send.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(delayMix);
      delayMix.connect(master);

      this.ctx = ctx;
      this.master = master;
      this.analyser = analyser;
      this.delaySend = send;
      return ctx;
    } catch {
      return null;
    }
  }

  private scheduleStep(track: StudioDemoTrack, step: number, time: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const stepInBar = step % 16;
    const bar = Math.floor(step / 16);
    const rng = mulberry32(track.seed + bar * 7919);
    void rng; // арпеджио детерминировано от bar через зерно, ниже — дискретная сетка

    // Kick: 4 на полутакте
    if (stepInBar % 4 === 0) this.kick(time);
    // Hats: оффбиты
    if (stepInBar % 4 === 2) this.hat(time);
    // Snare: бэкбит
    if (stepInBar === 4 || stepInBar === 12) this.snare(time);
    // Бас: синкопированная линия на тонике
    if (stepInBar === 0 || stepInBar === 3 || stepInBar === 6 || stepInBar === 8 || stepInBar === 11 || stepInBar === 14) {
      this.bass(midiToFreq(track.rootMidi), time, 0.16);
    }
    // Пэд: открывается на границе такта
    if (stepInBar === 0) this.pad(track.rootMidi + 12, time, (60 / track.bpm) * 4);
    // Лид-арпеджио: восьмушки, пентатоника минор
    if (stepInBar % 2 === 1) {
      const pickRng = mulberry32(track.seed * 31 + step * 131);
      const degree = MINOR_PENTATONIC[Math.floor(pickRng() * MINOR_PENTATONIC.length)] + (pickRng() > 0.82 ? 12 : 0);
      this.lead(midiToFreq(track.rootMidi + 24 + degree), time, 0.12);
    }
  }

  private kick(time: number): void {
    const ctx = this.ctx; const master = this.master;
    if (!ctx || !master) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.11);
    gain.gain.setValueAtTime(0.9, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);
    osc.connect(gain); gain.connect(master);
    osc.start(time); osc.stop(time + 0.24);
  }

  private hat(time: number): void {
    const ctx = this.ctx; const master = this.master;
    if (!ctx || !master) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = 7600;
    gain.gain.setValueAtTime(0.16, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
    osc.connect(gain); gain.connect(master);
    osc.start(time); osc.stop(time + 0.05);
  }

  private snare(time: number): void {
    const ctx = this.ctx; const master = this.master;
    if (!ctx || !master) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = 190;
    gain.gain.setValueAtTime(0.42, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.13);
    osc.connect(gain); gain.connect(master);
    osc.start(time); osc.stop(time + 0.14);
  }

  private bass(freq: number, time: number, dur: number): void {
    const ctx = this.ctx; const master = this.master;
    if (!ctx || !master) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = freq;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, time);
    filter.Q.value = 9;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(0.5, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(filter); filter.connect(gain); gain.connect(master);
    osc.start(time); osc.stop(time + dur + 0.02);
  }

  private pad(rootMidi: number, time: number, barDur: number): void {
    const ctx = this.ctx; const master = this.master;
    if (!ctx || !master) return;
    [0, 3, 7].forEach((interval) => {
      const freq = midiToFreq(rootMidi + interval);
      [-6, 6].forEach((detune) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        osc.detune.value = detune;
        filter.type = 'lowpass';
        filter.frequency.value = 1150;
        gain.gain.setValueAtTime(0.0001, time);
        gain.gain.exponentialRampToValueAtTime(0.055, time + barDur * 0.25);
        gain.gain.setValueAtTime(0.055, time + barDur * 0.72);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + barDur * 0.98);
        osc.connect(filter); filter.connect(gain); gain.connect(master);
        osc.start(time); osc.stop(time + barDur);
      });
    });
  }

  private lead(freq: number, time: number, dur: number): void {
    const ctx = this.ctx; const master = this.master; const delaySend = this.delaySend;
    if (!ctx || !master) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = freq;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, time);
    filter.frequency.exponentialRampToValueAtTime(2400, time + dur * 0.4);
    filter.Q.value = 7;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(0.11, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(filter); filter.connect(gain);
    gain.connect(master);
    if (delaySend) gain.connect(delaySend);
    osc.start(time); osc.stop(time + dur + 0.02);
  }
}

/** Синглтон: один предпросмотр на приложение; переживает перемонтирование панели внутри одной сессии студии. */
export const studioPreviewPlayer = new StudioPreviewPlayer();
