const CYR_TO_LAT_MAP: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

const CYR_ALT_MAP: Record<string, string> = {
  ...CYR_TO_LAT_MAP,
  в: 'w',
  е: 'ie',
  ё: 'e',
  й: 'i',
  х: 'h',
  ц: 'c',
  ф: 'ph',
  у: 'oo',
  ы: 'i',
  ю: 'ju',
  я: 'ja',
};

// Popular SoundCloud & music artist phonetic aliases (RU -> EN)
const MUSIC_ALIAS_MAP: Record<string, string[]> = {
  скриптонит: ['skriptonit', 'scriptonite'],
  мияги: ['miyagi'],
  эндшпиль: ['endshpil', 'andy panda'],
  кишлак: ['kishlak'],
  фараон: ['pharaoh', 'faraon'],
  тейп: ['big baby tape', 'tape'],
  буда: ['og buda', 'buda'],
  майот: ['mayot'],
  макан: ['macan'],
  токсис: ['toxis'],
  моргенштерн: ['morgenshtern'],
  оксимирон: ['oxxxymiron', 'oksimiron'],
  обладает: ['obladaet'],
  платина: ['platina'],
  салуки: ['saluki'],
  федук: ['feduk'],
  земфира: ['zemfira'],
  хаски: ['haski', 'husky'],
  лсп: ['lsp'],
  кизару: ['kizaru'],
  фараончик: ['pharaoh'],
  викенд: ['the weeknd', 'weeknd'],
  гориллаз: ['gorillaz'],
  дафт: ['daft'],
  панк: ['punk'],
  лофи: ['lofi', 'lo-fi'],
  фонк: ['phonk'],
  вейв: ['wave'],
  эмбиент: ['ambient'],
  техно: ['techno'],
  хаус: ['house'],
  гараж: ['garage'],
  рэп: ['rap'],
  дрилл: ['drill'],
  найткор: ['nightcore'],
  синтвейв: ['synthwave'],
  кайто: ['kaito'],
  монолит: ['monolith'],
};

const LAT_DIGRAPHS: Array<[RegExp, string]> = [
  [/shch/g, 'щ'],
  [/sch/g, 'щ'],
  [/zh/g, 'ж'],
  [/kh/g, 'х'],
  [/ts/g, 'ц'],
  [/ch/g, 'ч'],
  [/sh/g, 'ш'],
  [/yo/g, 'ё'],
  [/yu/g, 'ю'],
  [/ya/g, 'я'],
  [/ju/g, 'ю'],
  [/ja/g, 'я'],
  [/ph/g, 'ф'],
  [/ck/g, 'к'],
  [/ks/g, 'кс'],
  [/ee/g, 'и'],
  [/oo/g, 'у'],
];

const LAT_SINGLE_MAP: Record<string, string> = {
  a: 'а',
  b: 'б',
  c: 'к',
  d: 'д',
  e: 'е',
  f: 'ф',
  g: 'г',
  h: 'х',
  i: 'и',
  j: 'дж',
  k: 'к',
  l: 'л',
  m: 'м',
  n: 'н',
  o: 'о',
  p: 'п',
  q: 'к',
  r: 'р',
  s: 'с',
  t: 'т',
  u: 'у',
  v: 'в',
  w: 'в',
  x: 'кс',
  y: 'й',
  z: 'з',
};

export function hasCyrillic(text: string): boolean {
  return /[а-яё]/i.test(text);
}

export function hasLatin(text: string): boolean {
  return /[a-z]/i.test(text);
}

export function stripSearchHashtags(query: string): string {
  return (query || '')
    .replace(/(^|\s)#+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function transliterateRuToLat(text: string, variant: 'primary' | 'alt' = 'primary'): string {
  const lower = (text || '').toLowerCase();
  const map = variant === 'alt' ? CYR_ALT_MAP : CYR_TO_LAT_MAP;
  let out = '';

  for (let i = 0; i < lower.length; i++) {
    const ch = lower[i];
    // Handle context-sensitive Russian pairs for cleaner English music translit
    if (ch === 'и' && lower[i + 1] === 'й') {
      out += variant === 'primary' ? 'y' : 'iy';
      i++;
      continue;
    }
    if (ch === 'к' && lower[i + 1] === 'с') {
      out += variant === 'alt' ? 'x' : 'ks';
      i++;
      continue;
    }
    if (ch === 'д' && lower[i + 1] === 'ж') {
      out += 'j';
      i++;
      continue;
    }
    if (ch in map) {
      out += map[ch];
    } else {
      out += ch;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function transliterateLatToRu(text: string): string {
  let out = (text || '').toLowerCase();
  for (const [re, rep] of LAT_DIGRAPHS) {
    out = out.replace(re, rep);
  }
  let res = '';
  for (const ch of out) {
    res += LAT_SINGLE_MAP[ch] ?? ch;
  }
  return res.replace(/\s+/g, ' ').trim();
}

/**
 * Generates ordered search queries (original + Russian<->English translit variants)
 * so SoundCloud searches find both Cyrillic and Latin spellings seamlessly.
 */
export function buildBilingualSearchQueries(rawQuery: string): string[] {
  const clean = stripSearchHashtags(rawQuery);
  if (!clean) return [];

  const queries: string[] = [clean];
  const lower = clean.toLowerCase();

  if (hasCyrillic(lower)) {
    const tokens = lower.split(/\s+/).filter(Boolean);
    const aliasReplaced = tokens.map((tok) => MUSIC_ALIAS_MAP[tok]?.[0] || transliterateRuToLat(tok, 'primary')).join(' ');
    if (aliasReplaced && aliasReplaced !== lower) {
      queries.push(aliasReplaced);
    }

    const primaryLat = transliterateRuToLat(clean, 'primary');
    if (primaryLat && !queries.includes(primaryLat)) {
      queries.push(primaryLat);
    }

    const altLat = transliterateRuToLat(clean, 'alt');
    if (altLat && !queries.includes(altLat) && queries.length < 3) {
      queries.push(altLat);
    }
  } else if (hasLatin(lower)) {
    // Reverse lookup for Cyrillic tracks/artists when searching with Latin letters
    const revAliasEntries = Object.entries(MUSIC_ALIAS_MAP);
    const tokens = lower.split(/\s+/).filter(Boolean);
    const cyrTokens = tokens.map((tok) => {
      const hit = revAliasEntries.find(([, alts]) => alts.includes(tok));
      return hit ? hit[0] : transliterateLatToRu(tok);
    });
    const cyrVariant = cyrTokens.join(' ').trim();
    if (cyrVariant && cyrVariant !== lower) {
      queries.push(cyrVariant);
    }
  }

  return Array.from(new Set(queries.map((q) => q.trim()).filter(Boolean))).slice(0, 3);
}

/**
 * Bilingual string matcher for local filtering (Demo search, Likes filter, etc.)
 * Matches raw text, Ru->Lat transliteration, and Lat->Ru transliteration.
 */
export function matchesBilingualQuery(haystack: string, query: string): boolean {
  const q = stripSearchHashtags(query).toLowerCase();
  if (!q) return true;
  const hayLower = (haystack || '').toLowerCase();
  if (hayLower.includes(q)) return true;

  const hayLat = hasCyrillic(hayLower) ? transliterateRuToLat(hayLower, 'primary') : hayLower;
  const hayLatAlt = hasCyrillic(hayLower) ? transliterateRuToLat(hayLower, 'alt') : hayLower;
  const hayCyr = hasLatin(hayLower) ? transliterateLatToRu(hayLower) : hayLower;

  const variants = buildBilingualSearchQueries(q).map((v) => v.toLowerCase());
  for (const v of variants) {
    if (hayLower.includes(v) || hayLat.includes(v) || hayLatAlt.includes(v) || hayCyr.includes(v)) {
      return true;
    }
  }

  // Also test phonetic query converted to Latin/Cyrillic against normalized haystack
  if (hasCyrillic(q)) {
    const qLat = transliterateRuToLat(q, 'primary');
    if (hayLat.includes(qLat) || hayLower.includes(qLat)) return true;
  } else if (hasLatin(q)) {
    const qCyr = transliterateLatToRu(q);
    if (hayCyr.includes(qCyr) || hayLower.includes(qCyr)) return true;
  }

  return false;
}
