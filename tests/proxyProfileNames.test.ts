import { describe, expect, it } from 'vitest';
import { normalizeProxyProfileNames } from '../src/shared/proxyProfiles';
import type { ProxyProfile } from '../src/shared/types';

const vless = (id: string, host: string, name: string): ProxyProfile => ({
  id,
  name,
  mode: 'singbox-uri',
  proxyUrl: '',
  uri: `vless://11111111-2222-3333-4444-555555555555@${host}:443?type=tcp&security=tls#node`,
  localPort: 17890,
});

describe('normalizeProxyProfileNames', () => {
  it('renames a generic singbox profile to its host', () => {
    const [result] = normalizeProxyProfileNames([vless('a', 'sp.netgridflow.com', 'Ссылка провайдера')]);
    expect(result.name).toBe('sp.netgridflow.com');
  });
  it('numbers duplicates by host', () => {
    const result = normalizeProxyProfileNames([
      vless('a', 'sp.netgridflow.com', 'Ссылка провайдера'),
      vless('b', 'sp.netgridflow.com', ''),
    ]);
    expect(result.map((p) => p.name)).toEqual(['sp.netgridflow.com', 'sp.netgridflow.com #2']);
  });
  it('renames non-direct «Напрямую (без прокси)» to the host, keeping Напрямую only for direct', () => {
    const result = normalizeProxyProfileNames([
      vless('a', 'nl-edge.example.com', 'Напрямую (без прокси)'),
      { id: 'd', name: 'Ссылка провайдера', mode: 'direct', proxyUrl: '', uri: '', localPort: 17890 },
    ]);
    expect(result[0].name).toBe('nl-edge.example.com');
    expect(result[1].name).toBe('Напрямую (без прокси)');
  });
  it('keeps user-chosen names', () => {
    const [result] = normalizeProxyProfileNames([vless('a', 'sp.netgridflow.com', 'Мой сервер в Амстердаме')]);
    expect(result.name).toBe('Мой сервер в Амстердаме');
  });
  it('numbers duplicate user-chosen names too', () => {
    const result = normalizeProxyProfileNames([
      vless('a', 'sp.netgridflow.com', 'Мой сервер'),
      vless('b', 'nl-edge.example.com', 'Мой сервер'),
    ]);
    expect(result.map((p) => p.name)).toEqual(['Мой сервер', 'Мой сервер #2']);
  });
  it('falls back to the name when the uri is not parseable', () => {
    const [result] = normalizeProxyProfileNames([
      { id: 'a', name: '', mode: 'singbox-uri', proxyUrl: '', uri: 'not-a-uri', localPort: 17890 },
    ]);
    expect(result.name).toBe('Прокси');
  });
});
