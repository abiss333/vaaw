/**
 * Санитизатор не должен пропускать выдуманные токены в любых положениях,
 * но и не должен калечить обычные диагностические сообщения.
 * Все токены выдуманные и не совпадают с реальными значениями.
 */
import { describe, expect, it } from 'vitest';
import { buildSupportReport, sanitizeLogText } from '../src/shared/sanitizeLog';

const SC_TOKEN = '2-305419-882144-a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
const JWT = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIwMDAwMDAwMCIsIm5hbWUiOiJ0ZXN0In0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQss5c';
const DATADOME = 'Z2f7ab91cd34ef56gh78ij90kl12mn34op56qr78st90';

describe('выдуманные токены маскируются во всех положениях', () => {
  it('1. одинокий SC-токен на строке', () => {
    expect(sanitizeLogText(`токен: ${SC_TOKEN}`)).not.toContain(SC_TOKEN);
    expect(sanitizeLogText(SC_TOKEN)).not.toContain(SC_TOKEN);
  });

  it('2. SC-токен в JSON', () => {
    const out = sanitizeLogText(`{"oauth_token":"${SC_TOKEN}","user":{"id":1}}`);
    expect(out).not.toContain(SC_TOKEN);
  });

  it('3. SC-токен в URL-параметре', () => {
    const out = sanitizeLogText(`GET /stream/info?access_token=${SC_TOKEN}&client_id=abc123`);
    expect(out).not.toContain(SC_TOKEN);
  });

  it('4. SC-токен в заголовке Authorization', () => {
    const out = sanitizeLogText(`authorization: OAuth ${SC_TOKEN}`);
    expect(out).not.toContain(SC_TOKEN);
    expect(out.toLowerCase()).toContain('authorization');
  });

  it('5. SC-токен после «Bearer» и «token:»', () => {
    expect(sanitizeLogText(`Bearer ${SC_TOKEN}`)).not.toContain(SC_TOKEN);
    expect(sanitizeLogText(`token: ${SC_TOKEN}`)).not.toContain(SC_TOKEN);
  });

  it('6. токены в кавычках (одинарные и двойные)', () => {
    expect(sanitizeLogText(`token = "${SC_TOKEN}"`)).not.toContain(SC_TOKEN);
    expect(sanitizeLogText(`"refresh_token": '${SC_TOKEN}'`)).not.toContain(SC_TOKEN);
    expect(sanitizeLogText(`access_token='${SC_TOKEN}'`)).not.toContain(SC_TOKEN);
  });

  it('7. SC-токен в многострочном логе среди обычного текста', () => {
    const log = [
      'Startup network diagnostics failed: Error: request timed out (30000ms)',
      `auth me -> 200, token ${SC_TOKEN}, next refresh in 7200s`,
      'Network initialization completed',
    ].join('\n');
    const out = sanitizeLogText(log);
    expect(out).not.toContain(SC_TOKEN);
    expect(out).toContain('request timed out (30000ms)');
    expect(out).toContain('Network initialization completed');
  });

  it('8. JWT в трёх положениях: одиночный, JSON, после Bearer', () => {
    expect(sanitizeLogText(`session: ${JWT}`)).not.toContain('SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQss5c');
    expect(sanitizeLogText(`{"id_token":"${JWT}"}`)).not.toContain('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIwMDAwMDAwMCIsIm5hbWUiOiJ0ZXN0In0');
    expect(sanitizeLogText(`Authorization: Bearer ${JWT}`)).not.toContain('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9');
  });

  it('9. client_id, key, secret, signature в паре имя=значение', () => {
    const out = sanitizeLogText('client_id=zzzclientid123 key=zzzkey456 secret=zzzsecret789 signature=zzzsig12345');
    expect(out).not.toContain('zzzclientid123');
    expect(out).not.toContain('zzzkey456');
    expect(out).not.toContain('zzzsecret789');
    expect(out).not.toContain('zzzsig12345');
  });

  it('10. значение cookie datadome', () => {
    const out = sanitizeLogText(`Cookie: datadome=${DATADOME}; path=/; secure`);
    expect(out).not.toContain(DATADOME);
    expect(sanitizeLogText(`set-cookie: datadome=${DATADOME}`)).not.toContain(DATADOME);
  });

  it('11. SC-токен рядом с обычным текстом в одной строке', () => {
    const out = sanitizeLogText(`после входа токен сохранён (${SC_TOKEN}) — вход успешен, пользователь подтверждён`);
    expect(out).not.toContain(SC_TOKEN);
    expect(out).toContain('вход успешен');
  });
});

describe('обычный текст не искажается', () => {
  it('версии, коды ошибок, короткие числовые идентификаторы и категории на месте', () => {
    const input = [
      'Driftune 0.24.0 (win32 x64)',
      'HTTP 401 от сервера, повтор через 30000ms',
      'код ошибки ERR_UPSTREAM_TIMEOUT / 5xx',
      'Категория сбоя: proxy',
      'track id 1234567890, user id 98765',
      'request_id=req_12345',
      'id 1-234-567-8901 (короткое числовое без букв)',
      'порт 17890, порт прокси 10808',
    ].join('\n');
    expect(sanitizeLogText(input)).toBe(input);
  });

  it('ключевые слова без секретных значений не маскируются полностью строки', () => {
    const out = sanitizeLogText('заголовок authorization получен, параметров нет');
    expect(out).toContain('authorization получен');
  });
});

describe('buildSupportReport — отчёт целиком', () => {
  it('полный цикл: заголовок с версией и категорией сохранены, токены в хвосте скрыты', () => {
    const tail = [
      'boot ok',
      `login: oauth_token=${SC_TOKEN}`,
      `diag: cookie datadome=${DATADOME}`,
      'update check failed: HTTP 503',
      `jwt snapshot ${JWT}`,
      'Категория сбоя: session',
    ].join('\n');
    const report = buildSupportReport(
      { appVersion: '0.24.0', platform: 'win32', arch: 'x64', networkMode: 'singbox-uri', networkSummary: 'порт ✓, сайт ✗ (403)', failureCategory: 'session' },
      tail
    );
    expect(report).toContain('Driftune 0.24.0');
    expect(report).toContain('Платформа: win32 (x64)');
    expect(report).toContain('Категория сбоя: session');
    expect(report).toContain('Категория сбоя: session');
    expect(report).toContain('HTTP 503');
    expect(report).not.toContain(SC_TOKEN);
    expect(report).not.toContain(DATADOME);
    expect(report).not.toContain('SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQss5c');
  });
});
