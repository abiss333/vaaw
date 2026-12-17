import { describe, expect, it } from 'vitest';
import {
  generateSingBoxConfig,
  normalizeUtlsFingerprint,
  normalizeProxyUriInput,
  inspectProxyProfileInput,
  parseMultipleProxyLinks,
  parseSingBoxUri,
} from '../src/shared/proxyParser';

describe('parseSingBoxUri & generateSingBoxConfig', () => {
  it('parses VLESS + Reality URI and generates valid sing-box config', () => {
    const uri =
      'vless://11111111-2222-3333-4444-555555555555@nl.example.com:443?type=tcp&security=reality&pbk=PubKeyBase64&fp=chrome&sni=www.cloudflare.com&sid=8a2f&flow=xtls-rprx-vision#NL%20Server';

    const parsed = parseSingBoxUri(uri);
    expect(parsed.protocol).toBe('vless');
    if (parsed.protocol === 'vless') {
      expect(parsed.label).toBe('NL Server');
      expect(parsed.server).toBe('nl.example.com');
      expect(parsed.port).toBe(443);
      expect(parsed.security).toBe('reality');
      expect(parsed.pbk).toBe('PubKeyBase64');
      expect(parsed.sid).toBe('8a2f');
      expect(parsed.flow).toBe('xtls-rprx-vision');
    }

    const cfg = generateSingBoxConfig(uri, 17890) as {
      inbounds: Array<{ type: string; listen: string; listen_port: number }>;
      outbounds: Array<Record<string, unknown>>;
    };
    expect(cfg.inbounds[0]).toEqual({
      type: 'mixed',
      tag: 'mixed-in',
      listen: '127.0.0.1',
      listen_port: 17890,
    });
    expect(cfg.outbounds[0].type).toBe('vless');
    expect(cfg.outbounds[0].server_port).toBe(443);
  });

  it('parses VLESS + WebSocket + TLS URI including IPv6 host', () => {
    const uri =
      'vless://aaaa-bbbb@[2001:db8::1]:8443?type=ws&security=tls&path=%2Fws-audio&host=cdn.example.com&sni=cdn.example.com#WS';
    const parsed = parseSingBoxUri(uri);
    expect(parsed.protocol).toBe('vless');
    if (parsed.protocol === 'vless') {
      expect(parsed.server).toBe('2001:db8::1');
      expect(parsed.port).toBe(8443);
      expect(parsed.transport).toBe('ws');
      expect(parsed.wsPath).toBe('/ws-audio');
      expect(parsed.wsHost).toBe('cdn.example.com');
    }
  });

  it('parses Shadowsocks SIP002 and legacy base64 URIs', () => {
    const creds = Buffer.from('aes-256-gcm:my-secret-pass').toString('base64');
    const sip002 = `ss://${creds}@fi.example.com:8388#Finland`;
    const parsed1 = parseSingBoxUri(sip002);
    expect(parsed1).toMatchObject({
      protocol: 'shadowsocks',
      server: 'fi.example.com',
      port: 8388,
      method: 'aes-256-gcm',
      password: 'my-secret-pass',
      label: 'Finland',
    });

    const fullB64 = Buffer.from('chacha20-ietf-poly1305:pass123@de.example.com:9000').toString('base64');
    const parsed2 = parseSingBoxUri(`ss://${fullB64}#Germany`);
    expect(parsed2).toMatchObject({
      protocol: 'shadowsocks',
      server: 'de.example.com',
      port: 9000,
      method: 'chacha20-ietf-poly1305',
      password: 'pass123',
      label: 'Germany',
    });
  });

  it('parses Trojan URI cleanly', () => {
    const uri = 'trojan://superpass@se.example.com:443?sni=se.example.com&fp=firefox#Sweden';
    const parsed = parseSingBoxUri(uri);
    expect(parsed).toMatchObject({
      protocol: 'trojan',
      server: 'se.example.com',
      port: 443,
      password: 'superpass',
      sni: 'se.example.com',
    });
  });

  it('rejects VLESS Reality without pbk', () => {
    expect(() =>
      parseSingBoxUri('vless://1111@host:443?security=reality&sni=google.com')
    ).toThrow(/pbk/i);
  });

  it('validates SOCKS5 / HTTP proxy profile input', () => {
    expect(
      inspectProxyProfileInput({
        mode: 'proxy',
        proxyUrl: 'socks5://127.0.0.1:10808',
        uri: '',
      })
    ).toMatchObject({
      valid: true,
      protocol: 'socks5',
      server: '127.0.0.1',
      port: 10808,
    });

    expect(
      inspectProxyProfileInput({
        mode: 'proxy',
        proxyUrl: 'ftp://127.0.0.1:21',
        uri: '',
      }).valid
    ).toBe(false);
  });

  it('parses VMess URI and base64 subscription bundles with multiple links', () => {
    const vmessPayload = Buffer.from(
      JSON.stringify({
        v: '2',
        ps: 'DE VMess Node',
        add: 'de.example.com',
        port: '443',
        id: '11111111-2222-3333-4444-555555555555',
        aid: '0',
        net: 'ws',
        path: '/vm',
        host: 'de.example.com',
        tls: 'tls',
      })
    ).toString('base64');

    const parsedVmess = parseSingBoxUri(`vmess://${vmessPayload}`);
    expect(parsedVmess).toMatchObject({
      protocol: 'vmess',
      label: 'DE VMess Node',
      server: 'de.example.com',
      port: 443,
      tls: true,
      transport: 'ws',
    });

    const subText = [
      'vless://11111111-2222-3333-4444-555555555555@nl.example.com:443?security=tls&sni=nl.example.com#NL1',
      `vmess://${vmessPayload}`,
      'socks5://127.0.0.1:10808',
    ].join('\n');
    const subBase64 = Buffer.from(subText).toString('base64');

    const imported = parseMultipleProxyLinks(subBase64, 17890, 'https://sub.example.com/abc');
    expect(imported).toHaveLength(3);
    expect(imported[0]).toMatchObject({
      name: 'NL1',
      mode: 'singbox-uri',
      subscriptionUrl: 'https://sub.example.com/abc',
    });
    expect(imported[1]).toMatchObject({
      name: 'DE VMess Node',
      mode: 'singbox-uri',
    });
    expect(imported[2]).toMatchObject({
      mode: 'proxy',
      proxyUrl: 'socks5://127.0.0.1:10808',
    });
  });
});


describe('sing-box TLS fingerprint compatibility', () => {
  it.each([
    ['hellofirefox_120', 'firefox'], ['HelloFirefox_120', 'firefox'],
    ['HelloChrome_120', 'chrome'], ['chrome_131', 'chrome'],
    ['chrome_psk', 'chrome'], ['HelloSafari_16_0', 'safari'],
    ['HelloIOS_14', 'ios'], ['HelloAndroid_11_OkHttp', 'android'],
    ['randomized', 'randomized'], ['random', 'random'], ['EDGE', 'edge'],
    ['unknown-client', 'chrome'], ['', undefined],
  ])('normalizes %s to %s', (input, expected) => {
    expect(normalizeUtlsFingerprint(input)).toBe(expected);
  });
  it.each(['vless', 'trojan'])('generates a supported %s fingerprint without disabling certificate checks', (protocol) => {
    const config = generateSingBoxConfig(
      `${protocol}://11111111-2222-3333-4444-555555555555@example.com:443?type=ws&security=tls&fp=hellofirefox_120&path=%2Fsocket&sni=example.com`,
      17890
    ) as { outbounds: Array<{ tls: { insecure: boolean; utls: { fingerprint: string }; server_name: string }; transport: { path: string } }> };
    expect(config.outbounds[0].tls.utls.fingerprint).toBe('firefox');
    expect(config.outbounds[0].tls.insecure).toBe(false);
    expect(config.outbounds[0].tls.server_name).toBe('example.com');
    expect(config.outbounds[0].transport.path).toBe('/socket');
  });
  it('supports the fingerprint parameter alias', () => {
    expect(parseSingBoxUri('vless://test@example.com:443?security=tls&fingerprint=HelloChrome_120'))
      .toMatchObject({ fp: 'chrome' });
  });
});


describe('proxy links copied from formatted messages', () => {
  const uuid = '11111111-2222-3333-4444-555555555555';
  const key = 'A'.repeat(43);
  const plain = `vless://${uuid}@node.example.com:443?flow=xtls-rprx-vision&type=tcp&security=reality&fp=qq&sni=node.example.com&pbk=${key}&sid=bbe7cea59ba5fc76&spx=%2F#Example`;
  const formatted = plain.replace(`${uuid}@node.example.com`, `[${uuid}@node.example.com](mailto:${uuid}@node.example.com)`)
    .replace('sni=node.example.com', 'sni=[node.example.com](http://node.example.com)')
    .replaceAll('&', '&amp;');
  it('restores the exact URI from HTML entities and inline Markdown links', () => {
    expect(normalizeProxyUriInput(formatted)).toBe(plain);
    expect(parseSingBoxUri(formatted)).toMatchObject({
      uuid, security: 'reality', fp: 'qq', sni: 'node.example.com',
      pbk: key, sid: 'bbe7cea59ba5fc76', spx: '/', flow: 'xtls-rprx-vision',
    });
  });
  it('preserves all REALITY verification fields in the generated configuration', () => {
    const config = generateSingBoxConfig(formatted, 17890) as { outbounds: Array<Record<string, unknown>> };
    expect(config.outbounds[0]).toMatchObject({
      server: 'node.example.com', uuid, flow: 'xtls-rprx-vision',
      tls: { server_name: 'node.example.com', insecure: false,
        utls: { enabled: true, fingerprint: 'qq' },
        reality: { enabled: true, public_key: key, short_id: 'bbe7cea59ba5fc76' } },
    });
  });
  it('imports formatted links and stores cleaned values', () => {
    expect(parseMultipleProxyLinks(formatted)[0].uri).toBe(plain);
  });
  it('does not alter percent encoded delimiters or already clean links', () => {
    expect(normalizeProxyUriInput(plain)).toBe(plain);
    expect(normalizeProxyUriInput('vless://test@example.com:443?path=%2F%26amp%3B')).toContain('%2F%26amp%3B');
  });
  it('accepts numeric HTML ampersands and whole-link Markdown wrappers', () => {
    expect(normalizeProxyUriInput(`[Server](${plain})`)).toBe(plain);
    expect(normalizeProxyUriInput(plain.replaceAll('&', '&#38;'))).toBe(plain);
    expect(normalizeProxyUriInput(plain.replaceAll('&', '&#x26;'))).toBe(plain);
  });
});

describe('SNI fallback for IP-literal VLESS/Trojan servers', () => {
  const uuid = '11111111-2222-3333-4444-555555555555';
  it('uses the WebSocket Host header as TLS server_name when sni is omitted', () => {
    const uri = `vless://${uuid}@185.86.145.80:443?type=ws&security=tls&path=%2Fws&host=cdn.example.com&fp=firefox`;
    const parsed = parseSingBoxUri(uri);
    expect(parsed.protocol).toBe('vless');
    if (parsed.protocol === 'vless') expect(parsed.sni).toBe('cdn.example.com');
    const cfg = generateSingBoxConfig(uri, 17890) as { outbounds: Array<{ tls: { server_name: string; insecure: boolean } }> };
    expect(cfg.outbounds[0].tls.server_name).toBe('cdn.example.com');
    expect(cfg.outbounds[0].tls.insecure).toBe(false);
  });
  it('accepts serverName / server_name aliases', () => {
    expect(parseSingBoxUri(`vless://${uuid}@185.86.145.80:443?type=tcp&security=tls&serverName=cover.example.com`))
      .toMatchObject({ sni: 'cover.example.com' });
    expect(parseSingBoxUri(`vless://${uuid}@185.86.145.80:443?type=tcp&security=tls&server_name=cover.example.com`))
      .toMatchObject({ sni: 'cover.example.com' });
  });
  it('keeps an explicit sni over the host fallback', () => {
    const parsed = parseSingBoxUri(`vless://${uuid}@185.86.145.80:443?type=ws&security=tls&host=ws-host.example.com&sni=explicit.example.com`);
    expect(parsed.protocol).toBe('vless');
    if (parsed.protocol === 'vless') expect(parsed.sni).toBe('explicit.example.com');
  });
  it('leaves sni undefined (server_name = IP) when no sni/host is provided — verification cannot be faked', () => {
    const parsed = parseSingBoxUri(`vless://${uuid}@185.86.145.80:443?type=tcp&security=tls`);
    expect(parsed.protocol).toBe('vless');
    if (parsed.protocol === 'vless') expect(parsed.sni).toBeUndefined();
    const cfg = generateSingBoxConfig(`vless://${uuid}@185.86.145.80:443?type=tcp&security=tls`, 17890) as { outbounds: Array<{ tls: { server_name: string } }> };
    expect(cfg.outbounds[0].tls.server_name).toBe('185.86.145.80');
  });
  it('trojan uses host fallback too', () => {
    expect(parseSingBoxUri('trojan://pass@185.86.145.80:443?type=ws&security=tls&host=cover.example.com'))
      .toMatchObject({ sni: 'cover.example.com' });
  });
});

describe('Hysteria2 (hysteria2:// и hy2://)', () => {
  it('parses full hy2 link and generates sing-box outbound with obfs', () => {
    const uri = 'hysteria2://secretpw@de.example.com:443?sni=de.example.com&obfs=salamander&obfs-password=obfspw&upmbps=100&downmbps=200#DE';
    const parsed = parseSingBoxUri(uri);
    expect(parsed).toMatchObject({
      protocol: 'hysteria2',
      password: 'secretpw',
      server: 'de.example.com',
      port: 443,
      sni: 'de.example.com',
      obfs: 'salamander',
      obfsPassword: 'obfspw',
      upMbps: 100,
      downMbps: 200,
      label: 'DE',
    });
    const cfg = generateSingBoxConfig(uri, 17890) as { outbounds: Array<{ type: string; password: string; up_mbps: number; down_mbps: number; obfs: { type: string; password: string }; tls: { enabled: boolean; server_name: string; insecure: boolean } }> };
    expect(cfg.outbounds[0]).toMatchObject({
      type: 'hysteria2',
      server_port: 443,
      password: 'secretpw',
      up_mbps: 100,
      down_mbps: 200,
      obfs: { type: 'salamander', password: 'obfspw' },
    });
    expect(cfg.outbounds[0].tls).toMatchObject({ enabled: true, server_name: 'de.example.com', insecure: false });
  });
  it('hy2:// alias works and insecure=1 is explicit opt-out of verification', () => {
    expect(parseSingBoxUri('hy2://pw@203.0.113.7:8443?insecure=1')).toMatchObject({ protocol: 'hysteria2', allowInsecure: true });
    const cfg = generateSingBoxConfig('hy2://pw@203.0.113.7:8443?insecure=1', 17890) as { outbounds: Array<{ tls: { server_name: string; insecure: boolean } }> };
    expect(cfg.outbounds[0].tls).toMatchObject({ server_name: '203.0.113.7', insecure: true });
  });
  it('defaults server_name to the server when sni is omitted', () => {
    const cfg = generateSingBoxConfig('hy2://pw@de.example.com:443', 17890) as { outbounds: Array<{ tls: { server_name: string } }> };
    expect(cfg.outbounds[0].tls.server_name).toBe('de.example.com');
  });
  it('rejects salamander obfs without obfs-password', () => {
    expect(() => parseSingBoxUri('hysteria2://pw@de.example.com:443?obfs=salamander')).toThrow('obfs-password');
  });
  it('imports hy2 links from base64 subscription bodies', () => {
    const sub = Buffer.from([
      'hysteria2://pw@a.example.com:443?sni=a.example.com#A',
      'hy2://pw@b.example.com:443#B',
    ].join('\n')).toString('base64');
    const imported = parseMultipleProxyLinks(sub, 17890);
    expect(imported.map((p) => p.name)).toEqual(['A', 'B']);
  });
  it('inspectProxyProfileInput summarizes hysteria2', () => {
    const summary = inspectProxyProfileInput({ mode: 'singbox-uri', proxyUrl: '', uri: 'hy2://pw@de.example.com:443?sni=de.example.com' });
    expect(summary).toMatchObject({ valid: true, protocol: 'hysteria2', server: 'de.example.com', port: 443, sni: 'de.example.com', insecure: false });
  });
});
