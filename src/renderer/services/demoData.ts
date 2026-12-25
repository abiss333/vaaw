import {
  dedupeAndRankWaveTracks,
  type ScoredCandidateInput,
  type WaveGenerationParams,
  type WaveGenerationResult,
} from '../../shared/wave';
import { t } from '../../i18n';
import type {
  ScConversation,
  ScLikedTrackEntry,
  ScMessage,
  ScNotificationItem,
  ScPlayHistoryEntry,
  ScPlaylist,
  ScRecommendationsBundle,
  ScStreamItem,
  ScTrack,
  ScUser,
  ScWaveformData,
} from '../../shared/types';

function makeArtSvg(c1: string, c2: string, c3: string, glyph: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500" viewBox="0 0 500 500">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="55%" stop-color="${c2}"/>
        <stop offset="100%" stop-color="${c3}"/>
      </linearGradient>
      <radialGradient id="glow" cx="72%" cy="28%" r="55%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="500" height="500" rx="28" fill="url(#g)"/>
    <rect width="500" height="500" rx="28" fill="url(#glow)"/>
    <circle cx="250" cy="250" r="145" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="2"/>
    <circle cx="250" cy="250" r="95" fill="none" stroke="rgba(255,255,255,0.10)" stroke-width="1.5"/>
    <text x="250" y="274" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-weight="800" font-size="88" fill="rgba(255,255,255,0.92)" letter-spacing="-2">${glyph}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function generateDemoWaveform(seed: number, count = 180): ScWaveformData {
  const samples: number[] = [];
  let state = seed % 99991 || 1337;
  for (let i = 0; i < count; i++) {
    state = (state * 48271) % 2147483647;
    const progress = i / count;
    // Musical envelope: intro -> drop -> breakdown -> climax -> outro
    const env =
      progress < 0.12
        ? 0.32 + progress * 3.5
        : progress < 0.45
          ? 0.72 + Math.sin(progress * 18) * 0.2
          : progress < 0.62
            ? 0.42 + Math.cos(progress * 25) * 0.14
            : progress < 0.9
              ? 0.8 + Math.sin(progress * 22) * 0.18
              : Math.max(0.18, (1 - progress) * 5.2);

    const rand = (state % 1000) / 1000;
    const val = Math.round(Math.min(130, Math.max(12, env * (55 + rand * 75))));
    samples.push(val);
  }
  return { width: count, height: 140, samples };
}

export const DEMO_USER: ScUser = {
  id: 90481233,
  urn: 'soundcloud:users:90481233',
  username: 'Mikhail_Waves',
  get full_name() { return t('demo.dataUserFullName'); },
  avatar_url: makeArtSvg('#ff5500', '#9f2b68', '#141422', 'MW'),
  permalink_url: 'https://soundcloud.com',
  city: 'Moscow',
  country_code: 'RU',
  created_at: '2019-03-12T00:00:00Z',
  followers_count: 142,
  followings_count: 68,
  likes_count: 248,
  playlist_likes_count: 14,
  track_count: 6,
};

export const DEMO_TRACKS: ScTrack[] = [
  {
    id: 1001,
    display_date: '2025-11-20T00:00:00Z',
    urn: 'soundcloud:tracks:1001',
    title: 'Night Drive Through Sadovoe (Midnight Flip)',
    permalink_url: 'https://soundcloud.com/driftune-demo/track-1001',
    artwork_url: makeArtSvg('#ff5500', '#ff1e56', '#160f29', 'ND'),
    waveform_url: 'demo://wave/1001',
    get description() { return t('demo.dataTrackNightSadovoeDescription'); },
    duration: 194000,
    genre: 'Wave / Phonk',
    likes_count: 999900,
    playback_count: 421900,
    reposts_count: 99900,
    comment_count: 342,
    user: { id: 501, username: 'Kaito & Northside', verified: true },
    demoSynth: { bpm: 128, rootHz: 110, chord: [220, 261.63, 329.63, 392], accent: '#ff5500' },
  },
  {
    id: 1002,
    display_date: '2025-09-14T00:00:00Z',
    urn: 'soundcloud:tracks:1002',
    title: 'Rain Over Neva (2AM Lo-Fi Tape)',
    permalink_url: 'https://soundcloud.com/driftune-demo/track-1002',
    artwork_url: makeArtSvg('#0ea5e9', '#312e81', '#090d16', 'RN'),
    waveform_url: 'demo://wave/1002',
    duration: 168000,
    genre: 'Lo-Fi Beats',
    likes_count: 1200000,
    playback_count: 184500,
    reposts_count: 99900,
    comment_count: 118,
    user: { id: 502, username: 'Sasha Velour', verified: false },
    demoSynth: { bpm: 84, rootHz: 98, chord: [196, 233.08, 293.66, 349.23], accent: '#0ea5e9' },
  },
  {
    id: 1003,
    display_date: '2026-01-30T00:00:00Z',
    urn: 'soundcloud:tracks:1003',
    title: 'Neon Tram 39 — Liquid DnB Edit',
    permalink_url: 'https://soundcloud.com/driftune-demo/track-1003',
    artwork_url: makeArtSvg('#10b981', '#065f46', '#0a1412', '39'),
    waveform_url: 'demo://wave/1003',
    description:
      '[Intro]\nLast tram rolling past the river lights...\n\n[Chorus]\nNeon tram thirty-nine, carrying echoes down the line,\nStatic fading in the rain, everything resets again.\nHold the rhythm, let it breathe, city glowing underneath.',
    duration: 242000,
    genre: 'Liquid Drum & Bass',
    likes_count: 32900,
    playback_count: 890120,
    reposts_count: 1200000,
    comment_count: 519,
    user: { id: 503, username: 'Monolith Audio', verified: true },
    demoSynth: { bpm: 172, rootHz: 130.81, chord: [261.63, 311.13, 392, 466.16], accent: '#10b981' },
  },
  {
    id: 1004,
    display_date: '2025-06-02T00:00:00Z',
    urn: 'soundcloud:tracks:1004',
    title: 'Amber Reflections (Deep Garage Mix)',
    permalink_url: 'https://soundcloud.com/driftune-demo/track-1004',
    artwork_url: makeArtSvg('#f59e0b', '#b45309', '#1c1008', 'AR'),
    waveform_url: 'demo://wave/1004',
    duration: 215000,
    genre: 'UK Garage',
    likes_count: 999900,
    playback_count: 312400,
    reposts_count: 99900,
    comment_count: 204,
    user: { id: 504, username: 'Boreal Sound', verified: true },
    demoSynth: { bpm: 132, rootHz: 146.83, chord: [293.66, 349.23, 440, 523.25], accent: '#f59e0b' },
  },
  {
    id: 1005,
    urn: 'soundcloud:tracks:1005',
    title: 'Subzero Echoes (Ambient Modular Session)',
    permalink_url: 'https://soundcloud.com/driftune-demo/track-1005',
    artwork_url: makeArtSvg('#8b5cf6', '#4c1d95', '#0f0a1e', 'SE'),
    waveform_url: 'demo://wave/1005',
    duration: 276000,
    genre: 'Ambient Electronic',
    likes_count: 7450,
    playback_count: 96300,
    reposts_count: 510,
    comment_count: 89,
    user: { id: 505, username: 'Kira Horizon', verified: false },
    demoSynth: { bpm: 96, rootHz: 116.54, chord: [233.08, 277.18, 349.23, 415.3], accent: '#8b5cf6' },
  },
  {
    id: 1006,
    urn: 'soundcloud:tracks:1006',
    title: 'Vostok Orbital (Synthwave Bootleg)',
    permalink_url: 'https://soundcloud.com/driftune-demo/track-1006',
    artwork_url: makeArtSvg('#ec4899', '#701a75', '#17091c', 'VO'),
    waveform_url: 'demo://wave/1006',
    duration: 203000,
    genre: 'Synthwave',
    likes_count: 21100,
    playback_count: 540200,
    reposts_count: 2300,
    comment_count: 278,
    user: { id: 506, username: 'Retrograde Club', verified: true },
    demoSynth: { bpm: 118, rootHz: 123.47, chord: [246.94, 293.66, 369.99, 440], accent: '#ec4899' },
  },
  {
    id: 1007,
    urn: 'soundcloud:tracks:1007',
    title: 'Concrete & Velvet (House Dub)',
    permalink_url: 'https://soundcloud.com/driftune-demo/track-1007',
    artwork_url: makeArtSvg('#ef4444', '#7f1d1d', '#180a0a', 'CV'),
    waveform_url: 'demo://wave/1007',
    duration: 228000,
    genre: 'Deep House',
    likes_count: 11200,
    playback_count: 267800,
    reposts_count: 780,
    comment_count: 132,
    user: { id: 507, username: 'Tbilisi Nights', verified: false },
    demoSynth: { bpm: 124, rootHz: 103.83, chord: [207.65, 246.94, 311.13, 392], accent: '#ef4444' },
  },
  {
    id: 1008,
    urn: 'soundcloud:tracks:1008',
    title: 'Afterglow Signal (Unrealesed VIP)',
    permalink_url: 'https://soundcloud.com/driftune-demo/track-1008',
    artwork_url: makeArtSvg('#06b6d4', '#155e75', '#09151a', 'AS'),
    waveform_url: 'demo://wave/1008',
    duration: 185000,
    genre: 'Future Garage',
    likes_count: 25600,
    playback_count: 615000,
    reposts_count: 3100,
    comment_count: 410,
    user: { id: 508, username: 'Dusk & Static', verified: true },
    demoSynth: { bpm: 136, rootHz: 138.59, chord: [277.18, 329.63, 415.3, 493.88], accent: '#06b6d4' },
  },
  {
    id: 1009,
    urn: 'soundcloud:tracks:1009',
    title: 'Midnight Drift Protocol',
    permalink_url: 'https://soundcloud.com/driftune-demo/track-1009',
    artwork_url: makeArtSvg('#f43f5e', '#881337', '#14080d', 'MD'),
    waveform_url: 'demo://wave/1009',
    duration: 162000,
    genre: 'Phonk',
    tag_list: 'phonk dark drift night drive workout bass',
    likes_count: 31200,
    playback_count: 742000,
    reposts_count: 2800,
    comment_count: 295,
    user: { id: 509, username: 'Korsar Phonk', verified: true },
    demoSynth: { bpm: 142, rootHz: 92.5, chord: [185, 220, 277.18, 329.63], accent: '#f43f5e' },
  },
  {
    id: 1010,
    urn: 'soundcloud:tracks:1010',
    title: 'Solstice Sunset (Funk Disco Mix)',
    permalink_url: 'https://soundcloud.com/driftune-demo/track-1010',
    artwork_url: makeArtSvg('#f59e0b', '#d97706', '#221304', 'SS'),
    waveform_url: 'demo://wave/1010',
    duration: 210000,
    genre: 'Nu Disco',
    tag_list: 'happy disco funk dance summer party groove',
    likes_count: 16800,
    playback_count: 390000,
    reposts_count: 1120,
    comment_count: 144,
    user: { id: 510, username: 'Lumina Club', verified: true },
    demoSynth: { bpm: 122, rootHz: 116.54, chord: [233.08, 293.66, 349.23, 466.16], accent: '#f59e0b' },
  },
  {
    id: 1011,
    urn: 'soundcloud:tracks:1011',
    title: 'Glass Corridor (Melancholic Piano & Cloud)',
    permalink_url: 'https://soundcloud.com/driftune-demo/track-1011',
    artwork_url: makeArtSvg('#6366f1', '#1e1b4b', '#070814', 'GC'),
    waveform_url: 'demo://wave/1011',
    duration: 234000,
    genre: 'Sad Electronic',
    tag_list: 'sad melancholic rain piano slow ambient',
    likes_count: 14100,
    playback_count: 285000,
    reposts_count: 910,
    comment_count: 185,
    user: { id: 511, username: 'Mora & Echo', verified: false },
    demoSynth: { bpm: 76, rootHz: 110, chord: [220, 261.63, 329.63, 392], accent: '#6366f1' },
  },
  {
    id: 1012,
    urn: 'soundcloud:tracks:1012',
    title: 'Velvet Horizon (Alt R&B)',
    permalink_url: 'https://soundcloud.com/driftune-demo/track-1012',
    artwork_url: makeArtSvg('#ec4899', '#9d174d', '#160711', 'VH'),
    waveform_url: 'demo://wave/1012',
    duration: 198000,
    genre: 'R&B / Soul',
    tag_list: 'romantic soul rnb love dream synthpop',
    likes_count: 19400,
    playback_count: 430000,
    reposts_count: 1450,
    comment_count: 210,
    user: { id: 512, username: 'Alina Sova', verified: true },
    demoSynth: { bpm: 98, rootHz: 130.81, chord: [261.63, 329.63, 392, 493.88], accent: '#ec4899' },
  },
  {
    id: 1013,
    urn: 'soundcloud:tracks:1013',
    title: 'Deep Orbit Sleep Drone',
    permalink_url: 'https://soundcloud.com/driftune-demo/track-1013',
    artwork_url: makeArtSvg('#14b8a6', '#134e4a', '#061110', 'DO'),
    waveform_url: 'demo://wave/1013',
    duration: 295000,
    genre: 'Ambient',
    tag_list: 'ambient sleep calm drone focus minimal',
    likes_count: 8900,
    playback_count: 148000,
    reposts_count: 420,
    comment_count: 67,
    user: { id: 513, username: 'Nox Atelier', verified: false },
    demoSynth: { bpm: 70, rootHz: 98, chord: [196, 246.94, 293.66, 392], accent: '#14b8a6' },
  },
  {
    id: 1014,
    urn: 'soundcloud:tracks:1014',
    title: 'Turbo Kinetic (Club Tech House)',
    permalink_url: 'https://soundcloud.com/driftune-demo/track-1014',
    artwork_url: makeArtSvg('#3b82f6', '#1e40af', '#080f24', 'TK'),
    waveform_url: 'demo://wave/1014',
    duration: 218000,
    genre: 'Tech House',
    tag_list: 'energetic party club dance tech house workout',
    likes_count: 22300,
    playback_count: 510000,
    reposts_count: 1980,
    comment_count: 231,
    user: { id: 514, username: 'District 909', verified: true },
    demoSynth: { bpm: 129, rootHz: 123.47, chord: [246.94, 311.13, 369.99, 440], accent: '#3b82f6' },
  },
];

export function createDemoWave(params: WaveGenerationParams): WaveGenerationResult {
  const candidates: ScoredCandidateInput[] = [
    ...DEMO_TRACKS.map((track, idx) => ({
      track,
      sourceReason: '',
      sourceKind: 'station' as const,
      coOccurrenceCount: idx % 3 === 0 ? 2 : 1,
    })),
    // Deliberate duplicate to showcase live anti-repeat filtering in Wave mode
    {
      track: { ...DEMO_TRACKS[0], id: 91001, title: `${DEMO_TRACKS[0].title} (Original Mix)` },
      sourceReason: '',
      sourceKind: 'station' as const,
    },
    // Deliberate type-beat & DJ mix to ensure Wave always excludes beats and trash
    {
      track: {
        ...DEMO_TRACKS[0],
        id: 91002,
        title: 'Dark Trap Type Beat 2026 (Free For Profit)',
        genre: 'Beats',
        tag_list: 'typebeat freebeat',
      },
      sourceReason: '',
      sourceKind: 'search' as const,
    },
  ];
  return dedupeAndRankWaveTracks(candidates, params);
}

export const INITIAL_DEMO_LIKED_IDS = [1001, 1002, 1003, 1005, 1008];
export const INITIAL_DEMO_REPOSTED_IDS = [1003, 1008];
export const INITIAL_DEMO_FOLLOWING_IDS = [501, 503, 508];

export function createInitialDemoLikes(): ScLikedTrackEntry[] {
  const now = Date.now();
  return DEMO_TRACKS.filter((t) => INITIAL_DEMO_LIKED_IDS.includes(t.id)).map((track, idx) => ({
    created_at: new Date(now - idx * 86400000 * 2).toISOString(),
    kind: 'like',
    track,
  }));
}

export function createInitialDemoHistory(): ScPlayHistoryEntry[] {
  const now = Date.now();
  return [
    { played_at: now - 18 * 60 * 1000, track_id: 1001, track: DEMO_TRACKS[0] },
    { played_at: now - 2 * 3600 * 1000, track_id: 1003, track: DEMO_TRACKS[2] },
    { played_at: now - 22 * 3600 * 1000, track_id: 1002, track: DEMO_TRACKS[1] },
    { played_at: now - 28 * 3600 * 1000, track_id: 1008, track: DEMO_TRACKS[7] },
    { played_at: now - 3 * 86400 * 1000, track_id: 1004, track: DEMO_TRACKS[3] },
    { played_at: now - 5 * 86400 * 1000, track_id: 1006, track: DEMO_TRACKS[5] },
  ];
}

export function createInitialDemoStream(): ScStreamItem[] {
  const now = Date.now();
  return [
    {
      uuid: 'stream-1',
      type: 'track',
      created_at: new Date(now - 35 * 60 * 1000).toISOString(),
      user: DEMO_TRACKS[7].user,
      track: DEMO_TRACKS[7],
    },
    {
      uuid: 'stream-2',
      type: 'track-repost',
      created_at: new Date(now - 3 * 3600 * 1000).toISOString(),
      user: { id: 503, username: 'Monolith Audio' },
      track: DEMO_TRACKS[3],
    },
    {
      uuid: 'stream-3',
      type: 'track',
      created_at: new Date(now - 7 * 3600 * 1000).toISOString(),
      user: DEMO_TRACKS[6].user,
      track: DEMO_TRACKS[6],
    },
    {
      uuid: 'stream-4',
      type: 'track-repost',
      created_at: new Date(now - 14 * 3600 * 1000).toISOString(),
      user: { id: 501, username: 'Kaito & Northside' },
      track: DEMO_TRACKS[5],
    },
    {
      uuid: 'stream-5',
      type: 'track',
      created_at: new Date(now - 26 * 3600 * 1000).toISOString(),
      user: DEMO_TRACKS[2].user,
      track: DEMO_TRACKS[2],
    },
  ];
}

export const DEMO_PLAYLISTS: ScPlaylist[] = [
  {
    id: 7001,
    get title() { return t('demo.dataPlaylistNightMoscowTitle'); },
    permalink_url: 'https://soundcloud.com',
    artwork_url: makeArtSvg('#ff5500', '#6d28d9', '#09090d', 'NM'),
    get description() { return t('demo.dataPlaylistNightMoscowDescription'); },
    duration: 785000,
    track_count: 4,
    likes_count: 412,
    user: { id: DEMO_USER.id, username: DEMO_USER.username },
    tracks: [DEMO_TRACKS[0], DEMO_TRACKS[2], DEMO_TRACKS[5], DEMO_TRACKS[7]],
  },
  {
    id: 7002,
    title: 'Deep Focus & Late Coding',
    permalink_url: 'https://soundcloud.com',
    artwork_url: makeArtSvg('#0ea5e9', '#1e1b4b', '#09090d', 'DF'),
    get description() { return t('demo.dataPlaylistDeepFocusDescription'); },
    duration: 887000,
    track_count: 4,
    likes_count: 198,
    user: { id: DEMO_USER.id, username: DEMO_USER.username },
    tracks: [DEMO_TRACKS[1], DEMO_TRACKS[4], DEMO_TRACKS[3], DEMO_TRACKS[6]],
  },
  {
    id: 7003,
    title: 'Midnight Drift LP',
    permalink_url: 'https://soundcloud.com',
    artwork_url: makeArtSvg('#f43f5e', '#4c1d95', '#09090d', 'MD'),
    get description() { return t('demo.dataPlaylistMidnightDriftDescription'); },
    duration: 620000,
    track_count: 3,
    likes_count: 840,
    is_album: true,
    user: { id: 501, username: 'Kaito & Northside' },
    tracks: [DEMO_TRACKS[0], DEMO_TRACKS[5], DEMO_TRACKS[7]],
  },
];

export const DEMO_SYSTEM_PLAYLISTS: ScPlaylist[] = [
  {
    id: 'soundcloud:system-playlists:daily-1',
    title: 'Daily Mix #1 · Wave & Future Garage',
    permalink_url: 'https://soundcloud.com',
    artwork_url: makeArtSvg('#ff5500', '#db2777', '#110a1a', 'M1'),
    get description() { return t('demo.dataDailyMixDescription'); },
    duration: 794000,
    track_count: 4,
    user: { id: 0, username: 'SoundCloud Mix' },
    tracks: [DEMO_TRACKS[7], DEMO_TRACKS[0], DEMO_TRACKS[3], DEMO_TRACKS[5]],
  },
  {
    id: 'soundcloud:system-playlists:daily-2',
    title: 'Atmospheric Electronic & DnB',
    permalink_url: 'https://soundcloud.com',
    artwork_url: makeArtSvg('#10b981', '#0f766e', '#071412', 'M2'),
    get description() { return t('demo.dataAtmosphericMixDescription'); },
    duration: 901000,
    track_count: 4,
    user: { id: 0, username: 'SoundCloud Discover' },
    tracks: [DEMO_TRACKS[2], DEMO_TRACKS[4], DEMO_TRACKS[1], DEMO_TRACKS[6]],
  },
];

export function createDemoRecommendations(
  genre = 'soundcloud:genres:all-music',
  seedTrack?: ScTrack | null
): ScRecommendationsBundle {
  const seed = seedTrack || DEMO_TRACKS[0];
  const related = DEMO_TRACKS.filter((t) => t.id !== seed.id).slice(0, 5);
  const trending =
    genre === 'soundcloud:genres:all-music'
      ? [DEMO_TRACKS[2], DEMO_TRACKS[7], DEMO_TRACKS[5], DEMO_TRACKS[0], DEMO_TRACKS[3], DEMO_TRACKS[6]]
      : DEMO_TRACKS.filter((t) =>
          (t.genre || '').toLowerCase().includes(genre.split(':').pop()?.slice(0, 4) || '')
        );

  return {
    selections: [
      {
        id: 'sel-for-you',
        title: t('demo.dataForYouTitle'),
        description: t('demo.dataForYouDescription'),
        items: DEMO_SYSTEM_PLAYLISTS.map((pl) => ({
          key: String(pl.id),
          title: pl.title,
          description: pl.description,
          artwork_url: pl.artwork_url,
          track_count: pl.track_count,
          subtitle: pl.user.username,
        })),
      },
    ],
    albums: [
      {
        key: String(DEMO_PLAYLISTS[0].id),
        title: 'Midnight Highway (LP)',
        description: t('demo.dataMidnightHighwayDescription'),
        artwork_url: makeArtSvg('#ec4899', '#701a75', '#09090d', 'MH'),
        track_count: 8,
        subtitle: 'Kaito & Northside',
        isAlbum: true,
      },
      {
        key: String(DEMO_PLAYLISTS[1].id),
        title: 'Submerged Signals Vol. II',
        description: t('demo.dataSubmergedSignalsDescription'),
        artwork_url: makeArtSvg('#10b981', '#064e3b', '#09090d', 'SS'),
        track_count: 10,
        subtitle: 'Monolith Audio',
        isAlbum: true,
      },
      {
        key: String(DEMO_PLAYLISTS[0].id),
        title: 'Glass Horizons (Deluxe)',
        description: 'Future garage & ambient album',
        artwork_url: makeArtSvg('#06b6d4', '#164e63', '#09090d', 'GH'),
        track_count: 11,
        subtitle: 'Dusk & Static',
        isAlbum: true,
      },
    ],
    relatedTracks: related.length > 0 ? related : DEMO_TRACKS.slice(0, 6),
    relatedSeedTrack: seed,
    trendingTracks: trending.length > 0 ? trending : DEMO_TRACKS.slice(0, 5),
    genre,
  };
}

export const DEMO_USERS: ScUser[] = [
  {
    ...DEMO_USER,
    get description() { return t('demo.dataDemoMixesDescription'); },
    reposts_count: 24,
  },
  {
    id: 501,
    username: 'Kaito & Northside',
    full_name: 'Kaito & Northside Studio',
    avatar_url: makeArtSvg('#ff5500', '#991b1b', '#09090d', 'KN'),
    permalink_url: 'https://soundcloud.com',
    description: 'Wave / Phonk producers based in Tokyo & Moscow.',
    city: 'Tokyo',
    country_code: 'JP',
    verified: true,
    followers_count: 48200,
    followings_count: 112,
    track_count: 34,
    likes_count: 410,
    reposts_count: 95,
  },
  {
    id: 503,
    username: 'Monolith Audio',
    full_name: 'Monolith Audio Collective',
    avatar_url: makeArtSvg('#10b981', '#065f46', '#0a1412', 'MA'),
    permalink_url: 'https://soundcloud.com',
    description: 'Liquid DnB label & atmospheric electronic broadcasts.',
    city: 'London',
    country_code: 'GB',
    verified: true,
    followers_count: 112400,
    followings_count: 84,
    track_count: 68,
    likes_count: 520,
    reposts_count: 180,
  },
  {
    id: 508,
    username: 'Dusk & Static',
    full_name: 'Dusk & Static',
    avatar_url: makeArtSvg('#06b6d4', '#1e3a8a', '#09090d', 'DS'),
    permalink_url: 'https://soundcloud.com',
    description: 'Future Garage & modular textures.',
    city: 'Berlin',
    country_code: 'DE',
    verified: true,
    followers_count: 34900,
    followings_count: 46,
    track_count: 19,
    likes_count: 180,
    reposts_count: 44,
  },
];

export function resolveDemoUser(userId: number): ScUser {
  const existing = DEMO_USERS.find((u) => u.id === userId);
  if (existing) return existing;

  const trackFromUser = DEMO_TRACKS.find((t) => t.user.id === userId);
  const name = trackFromUser?.user.username || `Artist #${userId}`;
  const initials = name
    .split(/\s+/)
    .map((w) => w[0] || '')
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return {
    id: userId,
    username: name,
    full_name: name,
    avatar_url: makeArtSvg('#6366f1', '#312e81', '#09090d', initials || 'SC'),
    permalink_url: 'https://soundcloud.com',
    description: t('demo.dataSoundCloudArtistDescription'),
    verified: Boolean(trackFromUser?.user.verified),
    followers_count: 6420,
    followings_count: 95,
    track_count: DEMO_TRACKS.filter((t) => t.user.id === userId).length || 1,
    likes_count: 120,
    reposts_count: 16,
  };
}

export function createDemoNotifications(): ScNotificationItem[] {
  const now = Date.now();
  return [
    {
      id: 'notif-1',
      type: 'comment',
      created_at: new Date(now - 14 * 60 * 1000).toISOString(),
      user: { id: 501, username: 'Kaito & Northside', avatar_url: resolveDemoUser(501).avatar_url, verified: true },
      track: DEMO_TRACKS[0],
      text: t('demo.dataNotifComment'),
    },
    {
      id: 'notif-2',
      type: 'track',
      created_at: new Date(now - 42 * 60 * 1000).toISOString(),
      user: { id: 508, username: 'Dusk & Static', avatar_url: resolveDemoUser(508).avatar_url, verified: true },
      track: DEMO_TRACKS[7],
      text: t('demo.dataNotifTrackRelease'),
    },
    {
      id: 'notif-3',
      type: 'track-repost',
      created_at: new Date(now - 2 * 3600 * 1000).toISOString(),
      user: { id: 503, username: 'Monolith Audio', avatar_url: resolveDemoUser(503).avatar_url, verified: true },
      track: DEMO_TRACKS[3],
      text: t('demo.dataNotifTrackRepost'),
    },
    {
      id: 'notif-4',
      type: 'track-like',
      created_at: new Date(now - 5 * 3600 * 1000).toISOString(),
      user: { id: 501, username: 'Kaito & Northside', avatar_url: resolveDemoUser(501).avatar_url, verified: true },
      track: DEMO_TRACKS[0],
      text: t('demo.dataNotifTrackLike'),
    },
    {
      id: 'notif-5',
      type: 'playlist-like',
      created_at: new Date(now - 9 * 3600 * 1000).toISOString(),
      user: { id: 508, username: 'Dusk & Static', avatar_url: resolveDemoUser(508).avatar_url, verified: true },
      playlist: DEMO_PLAYLISTS[0],
      text: t('demo.dataNotifPlaylistLike'),
    },
    {
      id: 'notif-6',
      type: 'follow',
      created_at: new Date(now - 18 * 3600 * 1000).toISOString(),
      user: { id: 502, username: 'Sasha Velour', avatar_url: resolveDemoUser(502).avatar_url, verified: false },
      text: t('demo.dataNotifFollow'),
    },
  ];
}

export function createDemoMessagesMap(): Record<number, ScMessage[]> {
  const now = Date.now();
  const kaito = resolveDemoUser(501);
  const monolith = resolveDemoUser(503);
  const dusk = resolveDemoUser(508);

  return {
    [kaito.id]: [
      {
        id: 'm-501-1',
        conversation_id: `${DEMO_USER.id}:${kaito.id}`,
        sender: kaito,
        content: t('demo.dataMessageGreeting'),
        sent_at: new Date(now - 3 * 3600 * 1000).toISOString(),
      },
      {
        id: 'm-501-2',
        conversation_id: `${DEMO_USER.id}:${kaito.id}`,
        sender: DEMO_USER,
        content: t('demo.dataMessageThanks'),
        sent_at: new Date(now - 2.4 * 3600 * 1000).toISOString(),
      },
      {
        id: 'm-501-3',
        conversation_id: `${DEMO_USER.id}:${kaito.id}`,
        sender: kaito,
        content: t('demo.dataMessageFridayPlaylist'),
        sent_at: new Date(now - 19 * 60 * 1000).toISOString(),
      },
    ],
    [monolith.id]: [
      {
        id: 'm-503-1',
        conversation_id: `${DEMO_USER.id}:${monolith.id}`,
        sender: monolith,
        content: t('demo.dataMessageRepostFeed'),
        sent_at: new Date(now - 26 * 3600 * 1000).toISOString(),
      },
      {
        id: 'm-503-track',
        conversation_id: `${DEMO_USER.id}:${monolith.id}`,
        sender: monolith,
        content: 'https://soundcloud.com/driftune-demo/track-1001',
        sent_at: new Date(now - 25 * 3600 * 1000).toISOString(),
      },
    ],
    [dusk.id]: [
      {
        id: 'm-508-1',
        conversation_id: `${DEMO_USER.id}:${dusk.id}`,
        sender: DEMO_USER,
        content: t('demo.dataMessageAskSynth'),
        sent_at: new Date(now - 48 * 3600 * 1000).toISOString(),
      },
      {
        id: 'm-508-2',
        conversation_id: `${DEMO_USER.id}:${dusk.id}`,
        sender: dusk,
        content: t('demo.dataMessageSynthAnswer'),
        sent_at: new Date(now - 46 * 3600 * 1000).toISOString(),
      },
    ],
  };
}

export function createDemoConversations(messagesMap: Record<number, ScMessage[]>): ScConversation[] {
  return [501, 503, 508].map((otherId) => {
    const other = resolveDemoUser(otherId);
    const msgs = messagesMap[otherId] || [];
    const last = msgs[msgs.length - 1] || null;
    return {
      id: `${DEMO_USER.id}:${otherId}`,
      read: otherId !== 501,
      users: [DEMO_USER, other],
      otherUser: other,
      last_message: last,
      started_at: msgs[0]?.sent_at || new Date().toISOString(),
    };
  });
}

const DEMO_FOLLOWER_PREFIXES = [
  'Nox', 'Kira', 'Mori', 'Vortex', 'Aether', 'Sora', 'Lunar', 'Velvet', 'Zero', 'Pulse',
  'Echo', 'Rift', 'Haze', 'Drift', 'Static', 'Koma', 'Zeta', 'Nyx', 'Solar', 'Boreal',
];
const DEMO_FOLLOWER_SUFFIXES = [
  'Wave', 'Audio', 'Beats', 'Tapes', 'Collective', 'FM', 'Sub', 'Cloud', 'Mono', 'Tone',
];
const DEMO_FOLLOWER_COLORS: Array<[string, string]> = [
  ['#ff5500', '#7c2d12'],
  ['#6366f1', '#312e81'],
  ['#10b981', '#065f46'],
  ['#06b6d4', '#164e63'],
  ['#ec4899', '#831843'],
  ['#f59e0b', '#78350f'],
];

/** Демо-список «кого читает пользователь»: детерминированный, но отличный от подписчиков. */
export function createDemoFollowings(userId: number, total = 64): ScUser[] {
  const list: ScUser[] = [...DEMO_USERS.filter((u) => u.id !== userId)].slice(0, 12);
  for (let i = list.length; i < total; i++) {
    const p = DEMO_FOLLOWER_PREFIXES[(i * 3 + userId + 1) % DEMO_FOLLOWER_PREFIXES.length];
    const s = DEMO_FOLLOWER_SUFFIXES[Math.floor((i * 5 + 3) / 2) % DEMO_FOLLOWER_SUFFIXES.length];
    const [c1, c2] = DEMO_FOLLOWER_COLORS[(i * 7 + 2) % DEMO_FOLLOWER_COLORS.length];
    const name = `${p} ${s}`.trim();
    const initials = `${p[0]}${s[0]}`.toUpperCase();
    list.push({
      id: 9100 + i + (userId % 100),
      username: name,
      full_name: name,
      avatar_url: makeArtSvg(c1, c2, '#09090d', initials),
      permalink_url: 'https://soundcloud.com',
      city: i % 3 === 0 ? t('demo.dataCityMoscow') : i % 3 === 1 ? t('demo.dataCityPetersburg') : 'Berlin',
      verified: i % 5 === 0,
      followers_count: 900 + ((i * 613) % 42000),
      followings_count: 55 + ((i * 29) % 400),
      track_count: 9 + ((i * 11) % 60),
    });
  }
  return list;
}

export function createDemoFollowers(userId: number, total = 128): ScUser[] {
  const list: ScUser[] = [...DEMO_USERS.filter((u) => u.id !== userId)];
  for (let i = list.length; i < total; i++) {
    const p = DEMO_FOLLOWER_PREFIXES[(i + userId) % DEMO_FOLLOWER_PREFIXES.length];
    const s = DEMO_FOLLOWER_SUFFIXES[Math.floor((i + 3) / 2) % DEMO_FOLLOWER_SUFFIXES.length];
    const [c1, c2] = DEMO_FOLLOWER_COLORS[i % DEMO_FOLLOWER_COLORS.length];
    const name = `${p} ${s} ${i > 18 ? `#${i + 1}` : ''}`.trim();
    const initials = `${p[0]}${s[0]}`.toUpperCase();
    list.push({
      id: 7000 + i + (userId % 100),
      username: name,
      full_name: name,
      avatar_url: makeArtSvg(c1, c2, '#09090d', initials),
      permalink_url: 'https://soundcloud.com',
      city: i % 3 === 0 ? t('demo.dataCityMoscow') : i % 3 === 1 ? t('demo.dataCityPetersburg') : 'Berlin',
      verified: i % 7 === 0,
      followers_count: 140 + ((i * 397) % 18400),
      followings_count: 35 + ((i * 19) % 320),
      track_count: 4 + ((i * 7) % 45),
    });
  }
  return list;
}



