import { describe, expect, it } from 'vitest';
import { isTrustedSoundCloudUrl, safeSoundCloudUrlHost, untrustedUrlError } from '../src/shared/soundcloudUrl';

describe('isTrustedSoundCloudUrl — что разрешено', () => {
  it('soundcloud.com и его поддомены по https доверенные', () => {
    for (const url of [
      'https://soundcloud.com/',
      'https://soundcloud.com/user/track',
      'https://api-v2.soundcloud.com/tracks?limit=10',
      'https://api-v2.soundcloud.com/me?client_id=0000',
      'https://a-v2.sndcdn.com/?x=1'.replace('sndcdn.com', 'soundcloud.com'), // soundcloud(.com-форма)
      'https://m.soundcloud.com/',
      'https://a.b.c.soundcloud.com/deep/path?query=1#frag',
      'https://SOUNDCLOUD.COM/UpperCaseHost',
      'https://Api-V2.SoundCloud.Com/tracks',
      'https://soundcloud.com:443/explicit-standard-port',
    ]) {
      expect(isTrustedSoundCloudUrl(url), url).toBe(true);
    }
  });

  it('параметры с client_id и токенами не влияют на доверие к хосту', () => {
    expect(isTrustedSoundCloudUrl('https://api-v2.soundcloud.com/stream/123/redirect?client_id=abc&secret=xyz#fragment')).toBe(true);
  });
});

describe('isTrustedSoundCloudUrl — что запрещено', () => {
  it('подмена хоста', () => {
    for (const url of [
      'https://soundcloud.com.evil.example/',
      'https://evilsoundcloud.com/',
      'https://soundcloud.evil.example/',
      'https://www-soundcloud.com/',
      'https://soundcloudcom.com/',
      'https://soundcloud.co/',
      'https://soundcloud.com.attacker.ru/',
    ]) {
      expect(isTrustedSoundCloudUrl(url), url).toBe(false);
    }
  });

  it('userinfo: api-v2.soundcloud.com@evil.example — это evil.example, а не SoundCloud', () => {
    expect(isTrustedSoundCloudUrl('https://api-v2.soundcloud.com@evil.example/')).toBe(false);
    expect(isTrustedSoundCloudUrl('https://soundcloud.com@evil.example/tracks')).toBe(false);
    expect(isTrustedSoundCloudUrl('https://soundcloud.com:p4ss@evil.example/')).toBe(false);
    expect(isTrustedSoundCloudUrl('https://user:pass@soundcloud.com/')).toBe(false);
  });

  it('http и другие протоколы запрещены', () => {
    expect(isTrustedSoundCloudUrl('http://soundcloud.com/')).toBe(false);
    expect(isTrustedSoundCloudUrl('http://api-v2.soundcloud.com/')).toBe(false);
    expect(isTrustedSoundCloudUrl('ftp://soundcloud.com/')).toBe(false);
    expect(isTrustedSoundCloudUrl('file:///etc/passwd')).toBe(false);
    expect(isTrustedSoundCloudUrl('javascript:alert(1)')).toBe(false);
    expect(isTrustedSoundCloudUrl('data:text/plain,hello')).toBe(false);
    expect(isTrustedSoundCloudUrl('wss://soundcloud.com/')).toBe(false);
  });

  it('нестандартный порт запрещён', () => {
    expect(isTrustedSoundCloudUrl('https://soundcloud.com:8443/')).toBe(false);
    expect(isTrustedSoundCloudUrl('https://api-v2.soundcloud.com:444/tracks')).toBe(false);
    expect(isTrustedSoundCloudUrl('https://soundcloud.com:80/')).toBe(false);
    expect(isTrustedSoundCloudUrl('https://soundcloud.com:65535/')).toBe(false);
  });

  it('IDN-подмены и точки-символы не совпадают с soundcloud.com', () => {
    // Кириллические буквы в домене: new URL отдаст punycode — не soundcloud.com
    expect(isTrustedSoundCloudUrl('https://ѕоundcloud.com/')).toBe(false);
    expect(isTrustedSoundCloudUrl('https://soundclоud.com/')).toBe(false);
    // Одноточечный лидер (U+2024) — вообще не URL, бросаем
    expect(isTrustedSoundCloudUrl('https://soundcloud․com/')).toBe(false);
    // Полноширинная точка (U+FF0E) разворачивается парсером в обычную точку:
    // эффективный хост — настоящий soundcloud.com, а не подмена — разрешаем.
    expect(new URL('https://soundcloud．com/').hostname).toBe('soundcloud.com');
    expect(isTrustedSoundCloudUrl('https://soundcloud．com/')).toBe(true);
  });

  it('пробелы и переводы строк отвергаются', () => {
    expect(isTrustedSoundCloudUrl('https://soundcloud.com/ with-space')).toBe(false);
    expect(isTrustedSoundCloudUrl('https://soundcloud.com/\r\n@evil.example/')).toBe(false);
    expect(isTrustedSoundCloudUrl('https://soundcloud.com\n.evil.example/')).toBe(false);
    expect(isTrustedSoundCloudUrl('https://soundcloud.com/%0a')).toBe(true); // percent — внутри пути, хост не меняется
    expect(isTrustedSoundCloudUrl(' https://soundcloud.com/')).toBe(false);
    expect(isTrustedSoundCloudUrl('https://soundcloud.com/\ttrack')).toBe(false);
  });

  it('мусор не падает, а возвращает false', () => {
    expect(isTrustedSoundCloudUrl('')).toBe(false);
    expect(isTrustedSoundCloudUrl('not a url')).toBe(false);
    expect(isTrustedSoundCloudUrl('https://')).toBe(false);
    expect(isTrustedSoundCloudUrl('//soundcloud.com/protocol-relative')).toBe(false);
    // @ts-expect-error защита от нестрогого вызова
    expect(isTrustedSoundCloudUrl(undefined)).toBe(false);
  });
});

describe('safeSoundCloudUrlHost / untrustedUrlError — логи без секретов', () => {
  it('показывает только хост', () => {
    expect(safeSoundCloudUrlHost('https://api-v2.soundcloud.com/me?client_id=SECRET&oauth_token=SECRET2')).toBe('api-v2.soundcloud.com');
    expect(safeSoundCloudUrlHost('not a url')).toBe('(некорректный адрес)');
  });

  it('ошибка не содержит URL целиком и его параметров', () => {
    const err = untrustedUrlError('https://soundcloud.com.evil.example/me?client_id=SECRETTOKEN&oauth_token=OAUTHSECRET');
    expect(err.message).toContain('Недопустимый адрес запроса');
    expect(err.message).toContain('soundcloud.com.evil.example');
    expect(err.message).not.toContain('SECRETTOKEN');
    expect(err.message).not.toContain('OAUTHSECRET');
    expect(err.message).not.toContain('client_id');
  });
});
