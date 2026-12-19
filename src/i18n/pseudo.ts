/**
 * Псевдоязык (xx): исходные строки удлиняются примерно на 40% и наполняются диакритикой —
 * для проверки вёрстки на длинных текстах. Параметры {name} и ICU-подобные ключи сохраняются.
 * Права доступа: только dev/test (салон подключён в dev-сборке и в тестовом окружении).
 */

const LATIN_ACCENT: Record<string, string> = {
  a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù', y: 'ỳ',
  A: 'À', E: 'È', I: 'Ì', O: 'Ò', U: 'Ù', Y: 'Ỳ',
};

// Кириллических составленных акцентов в Unicode почти нет — берём диакритику через U+0301 (убирающийся острый).
const CYRILLIC_VOWELS = new Set(['а', 'е', 'ё', 'и', 'о', 'у', 'ы', 'э', 'ю', 'я', 'А', 'Е', 'Ё', 'И', 'О', 'У', 'Ы', 'Э', 'Ю', 'Я']);
const COMBINING_ACUTE = '́';

/** Удлинить строку: каждая гласная дублируется, первая копия — с диакритикой. */
export function pseudoText(text: string): string {
  // Не трогаем места подстановки {param}
  const parts = text.split(/(\{[^}]*\})/g);
  const mapped = parts.map((part, index) => {
    if (index % 2 === 1) return part; // placeholder
    let out = '';
    for (const ch of part) {
      const lower = ch.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(LATIN_ACCENT, lower)) {
        out += (LATIN_ACCENT[lower] ?? ch) + ch;
      } else if (CYRILLIC_VOWELS.has(ch)) {
        out += ch + COMBINING_ACUTE + ch;
      } else {
        out += ch;
      }
    }
    return out;
  });
  return mapped.join('');
}

/** Рекурсивно преобразовать все строки словаря (множественные формы — тоже). */
export function pseudoDict(dict: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(dict)) {
    if (typeof value === 'string') {
      out[key] = pseudoText(value);
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      out[key] = pseudoDict(value as Record<string, unknown>);
    } else {
      out[key] = value;
    }
  }
  return out;
}
