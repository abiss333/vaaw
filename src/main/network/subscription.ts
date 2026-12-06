import type { Agent } from 'node:http';
import { inspectProxyProfileInput, parseMultipleProxyLinks } from '../../shared/proxyParser';
import type { ImportProxyUrlResult } from '../../shared/types';
import { httpRequest } from './httpClient';

function decodeProfileTitle(headerVal?: string | string[]): string | undefined {
  const raw = Array.isArray(headerVal) ? headerVal[0] : headerVal;
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (trimmed.toLowerCase().startsWith('base64:')) {
    try {
      return Buffer.from(trimmed.slice(7).trim(), 'base64').toString('utf8').trim();
    } catch {
      return undefined;
    }
  }
  return trimmed;
}

export async function importProxyFromUrlOrText(
  rawInput: string,
  defaultLocalPort: number,
  getAgent: () => Agent | undefined
): Promise<ImportProxyUrlResult> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Вставьте ссылку подписки (https://...) или URI узла (vless://, ss://, trojan://, vmess://)');
  }

  // Direct single or multi-line node / socks links
  const lower = trimmed.toLowerCase();
  const isHttpSubscription =
    (lower.startsWith('https://') || lower.startsWith('http://')) &&
    !trimmed.includes('\n');

  if (!isHttpSubscription) {
    const profiles = parseMultipleProxyLinks(trimmed, defaultLocalPort);
    if (profiles.length === 0) {
      throw new Error('Не удалось распознать ни одной корректной ссылки (vless://, ss://, trojan://, vmess://, socks5://)');
    }
    return {
      profiles,
      importedCount: profiles.length,
      sourceType: 'uri',
    };
  }

  // Try fetching HTTP/HTTPS subscription URL (try direct first, then proxy agent, or vice versa)
  const agent = getAgent();
  const headers = {
    'User-Agent': 'v2rayN/6.50',
    Accept: 'text/plain, */*',
  };

  let response: Awaited<ReturnType<typeof httpRequest>> | null = null;
  let lastError: Error | null = null;

  const attempts: Array<Agent | undefined> = agent ? [agent, undefined] : [undefined];
  for (const attemptAgent of attempts) {
    try {
      const res = await httpRequest(trimmed, {
        method: 'GET',
        headers,
        agent: attemptAgent,
        timeoutMs: 12000,
      });
      if (res.status >= 200 && res.status < 300 && res.body.trim()) {
        response = res;
        break;
      }
      lastError = new Error(`Сервер подписки вернул HTTP ${res.status}`);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  if (response) {
    const subscriptionTitle = decodeProfileTitle(response.headers['profile-title']);
    const profiles = parseMultipleProxyLinks(response.body, defaultLocalPort, trimmed);
    if (profiles.length > 0) {
      return {
        profiles,
        importedCount: profiles.length,
        sourceType: 'subscription',
        subscriptionTitle,
      };
    }
  }

  // If user pasted an actual HTTP proxy like http://user:pass@host:8080
  const parsedUrl = new URL(trimmed);
  if (parsedUrl.username || (parsedUrl.port && !['80', '443'].includes(parsedUrl.port) && parsedUrl.pathname === '/')) {
    const check = inspectProxyProfileInput({
      mode: 'proxy',
      proxyUrl: trimmed,
      uri: '',
    });
    if (check.valid) {
      return {
        profiles: [
          {
            id: `imp-${Date.now()}-0`,
            name: check.label || `HTTP Proxy (${parsedUrl.hostname})`,
            mode: 'proxy',
            proxyUrl: trimmed,
            uri: '',
            localPort: defaultLocalPort,
          },
        ],
        importedCount: 1,
        sourceType: 'uri',
      };
    }
  }

  throw lastError || new Error('По указанной ссылке не найдено рабочих серверов подписки');
}
