import type { Agent } from 'node:http';
import { httpRequest } from '../network/httpClient';
import type { AppStore } from '../store';

export class ClientIdService {
  private cached: string | null = null;
  private appVersion = '1795781941';
  private sessionFetch?: (url: string) => Promise<{ status: number; body: string }>;
  setSessionFetch(fetch: (url: string) => Promise<{ status: number; body: string }>): void { this.sessionFetch = fetch; }
  private async read(url: string, timeoutMs = 10000): Promise<{ status: number; body: string }> {
    try {
      const response = await httpRequest(url, { agent: this.getAgent(), timeoutMs });
      if (response.status >= 200 && response.status < 400) return response;
      if (this.sessionFetch) return this.sessionFetch(url);
      return response;
    } catch (error) {
      if (this.sessionFetch) return this.sessionFetch(url);
      throw error;
    }
  }
  private refreshing: Promise<string> | null = null;

  constructor(
    private store: AppStore,
    private getAgent: () => Agent | undefined
  ) {
    this.cached = store.getClientId() || null;
  }

  hasClientId(): boolean {
    return Boolean(this.cached);
  }

  getAppVersion(): string {
    return this.appVersion;
  }

  async getClientId(forceRefresh = false): Promise<string> {
    if (this.cached && !forceRefresh) {
      return this.cached;
    }
    if (this.refreshing) {
      return this.refreshing;
    }
    this.refreshing = this.fetchAndValidateClientId().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  async validateCurrent(): Promise<boolean> {
    try {
      const id = await this.getClientId(false);
      const ok = await this.testClientId(id);
      if (ok) return true;
      const fresh = await this.getClientId(true);
      return await this.testClientId(fresh);
    } catch {
      return false;
    }
  }

  private async testClientId(clientId: string): Promise<boolean> {
    try {
      const res = await this.read(`https://api-v2.soundcloud.com/resolve?url=https://soundcloud.com/soundcloud&client_id=${encodeURIComponent(clientId)}`, 8000);
      return res.status >= 200 && res.status < 400;
    } catch {
      return false;
    }
  }

  private async fetchAndValidateClientId(): Promise<string> {
    const homeRes = await this.read('https://soundcloud.com/', 12000);
    if (homeRes.status < 200 || homeRes.status >= 400) {
      throw new Error(`Не удалось загрузить soundcloud.com (HTTP ${homeRes.status})`);
    }

    const versionMatch = homeRes.body.match(/__sc_version\s*=\s*["'](\d+)["']/i);
    if (versionMatch?.[1]) {
      this.appVersion = versionMatch[1];
    }

    const scriptMatches = Array.from(
      homeRes.body.matchAll(/<script[^>]+src=["']([^"']+\.js(?:\?[^"']*)?)["']/gi)
    ).map((m) => new URL(m[1], 'https://soundcloud.com/'))
      .filter((url) => url.protocol === 'https:' && url.hostname === 'a-v2.sndcdn.com')
      .map((url) => url.toString());

    if (scriptMatches.length === 0) {
      throw new Error('Не найдены JS-бандлы SoundCloud для получения client_id');
    }

    // SoundCloud typically places client_id inside the last few asset bundles
    const candidateScripts = [...scriptMatches].reverse().slice(0, 24);
    const patterns = [
      /["']?client_id["']?\s*:\s*["']([a-zA-Z0-9]{20,40})["']/g,
      /client_id=([a-zA-Z0-9]{20,40})/g,
    ];

    const checked = new Set<string>();
    for (const scriptUrl of candidateScripts) {
      try {
        const jsRes = await this.read(scriptUrl, 8000);
        if (jsRes.status !== 200) continue;

        for (const regex of patterns) {
          regex.lastIndex = 0;
          let match: RegExpExecArray | null;
          while ((match = regex.exec(jsRes.body)) !== null) {
            const candidate = match[1];
            if (!candidate || checked.has(candidate)) continue;
            checked.add(candidate);
            if (await this.testClientId(candidate)) {
              this.cached = candidate;
              this.store.setClientId(candidate);
              return candidate;
            }
          }
        }
      } catch {
        // Try next bundle
      }
    }

    throw new Error('SoundCloud не выдал рабочий client_id: сайт или API недоступны через выбранное соединение. Повторите проверку сети.');
  }
}
