/**
 * Pure helpers for the update check. No Electron/Node dependencies so they can be unit tested.
 */

export interface ReleaseAsset {
  name: string;
  size: number;
  url: string;
}

export interface ParsedRelease {
  version: string;
  tagName: string;
  name: string;
  url: string;
  publishedAt: string | null;
  assets: ReleaseAsset[];
  /** Краткое тело релиза (ограничено по длине, без HTML). */
  notes: string | null;
}

export interface UpdateStatus {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  releaseUrl: string | null;
  releaseName: string | null;
  assetUrl: string | null;
  assetName: string | null;
  assetSize: number | null;
  checkedAt: string | null;
  /** Human-readable reason when the check failed; null on success. */
  error: string | null;
  /** Тело релиза с GitHub (обрезано); показывается в «Что нового» после обновления. */
  releaseNotes: string | null;
  /** Дата публикации релиза (ISO), если известна — показывается в «Что нового». */
  releaseDate: string | null;
}

/** Normalize a Git tag like "v0.12.0" / "0.12.0" to a bare semver triple, or null if invalid. */
export function normalizeVersion(tag: string | null | undefined): string | null {
  if (!tag) return null;
  const cleaned = tag.trim().replace(/^[vV]/, '');
  const match = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(cleaned);
  if (!match) return null;
  return `${Number(match[1])}.${Number(match[2])}.${Number(match[3])}`;
}

/** Compare two semver-ish versions. Returns negative if a < b, 0 if equal, positive if a > b. */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string): [number, number, number] => {
    const normalized = normalizeVersion(v);
    if (!normalized) return [0, 0, 0];
    const [major, minor, patch] = normalized.split('.').map(Number);
    return [major, minor, patch];
  };
  const left = parse(a);
  const right = parse(b);
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] - right[index];
  }
  return 0;
}

/**
 * Choose the asset to offer for download. Preference order:
 * the Driftune NSIS installer (single distribution), then legacy portable exes
 * (transitional releases), then any .exe.
 */
export function pickInstallerAsset(assets: ReleaseAsset[]): ReleaseAsset | null {
  if (!Array.isArray(assets) || assets.length === 0) return null;
  const setup = assets.find((asset) => /driftune[-_ ]?setup[^/]*\.exe$/i.test(asset.name));
  if (setup) return setup;
  const portableDriftune = assets.find((asset) => /driftune[-_ ]?portable[^/]*\.exe$/i.test(asset.name));
  if (portableDriftune) return portableDriftune;
  const portableLegacy = assets.find((asset) => /wavecloud[-_ ]?portable[^/]*\.exe$/i.test(asset.name));
  if (portableLegacy) return portableLegacy;
  const anyExe = assets.find((asset) => /\.exe$/i.test(asset.name));
  if (anyExe) return anyExe;
  return null;
}

/** Parse the GitHub "latest release" API payload into our shape. Throws on unusable payloads. */
export function parseLatestRelease(payload: unknown): ParsedRelease {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Unexpected release payload');
  }
  const record = payload as Record<string, unknown>;
  const tagName = typeof record.tag_name === 'string' ? record.tag_name : null;
  const version = normalizeVersion(tagName);
  if (!version) {
    throw new Error('Release tag is not a semver version');
  }
  const htmlUrl = typeof record.html_url === 'string' ? record.html_url : null;
  if (!htmlUrl) {
    throw new Error('Release is missing html_url');
  }
  const rawAssets = Array.isArray(record.assets) ? record.assets : [];
  const assets: ReleaseAsset[] = rawAssets
    .map((asset): ReleaseAsset | null => {
      if (!asset || typeof asset !== 'object') return null;
      const entry = asset as Record<string, unknown>;
      const name = typeof entry.name === 'string' ? entry.name : null;
      const url = typeof entry.browser_download_url === 'string' ? entry.browser_download_url : null;
      if (!name || !url) return null;
      const size = typeof entry.size === 'number' && Number.isFinite(entry.size) ? entry.size : 0;
      return { name, size, url };
    })
    .filter((asset): asset is ReleaseAsset => asset !== null);

  const body = typeof record.body === 'string' ? record.body : '';
  const notes = body.replace(/\r\n/g, '\n').trim().slice(0, 1500) || null;
  return {
    version,
    tagName: tagName as string,
    name: typeof record.name === 'string' && record.name.trim() ? record.name : `Driftune ${version}`,
    url: htmlUrl,
    publishedAt: typeof record.published_at === 'string' ? record.published_at : null,
    assets,
    notes,
  };
}

/** Build a consistent status object. Pass `release` when the fetch succeeded, `error` otherwise. */
export function buildUpdateStatus(
  currentVersion: string,
  release: ParsedRelease | null,
  error: string | null,
): UpdateStatus {
  if (!release) {
    return {
      currentVersion,
      latestVersion: null,
      updateAvailable: false,
      releaseUrl: null,
      releaseName: null,
      assetUrl: null,
      assetName: null,
      assetSize: null,
      checkedAt: new Date().toISOString(),
      error,
      releaseNotes: null,
      releaseDate: null,
    };
  }
  const asset = pickInstallerAsset(release.assets);
  return {
    currentVersion,
    latestVersion: release.version,
    updateAvailable: compareVersions(release.version, currentVersion) > 0,
    releaseUrl: release.url,
    releaseName: release.name,
    assetUrl: asset?.url ?? null,
    assetName: asset?.name ?? null,
    assetSize: asset?.size ?? null,
    checkedAt: new Date().toISOString(),
    error: null,
    releaseNotes: release.notes,
    releaseDate: release.publishedAt,
  };
}

/** Состояние установки обновления в этой сессии (его знает только главный процесс, поэтому приходит событиями). */
export type UpdateInstallState =
  | { phase: 'downloading'; version: string; percent: number }
  | { phase: 'ready'; version: string };

/** Превращает техническую ошибку проверки обновлений в понятное сообщение. */
export function humanizeUpdateError(message: string | null | undefined): string {
  const text = (message ?? '').toLowerCase();
  if (!text) return 'Не удалось проверить обновления. Попробуйте ещё раз.';
  if (text.includes('not published yet')) return 'Опубликованных версий пока нет.';
  if (/timed out|timeout|etimedout|econnreset|econnrefused|enotfound|eai_again|socket|network|offline/.test(text)) {
    return 'Нет связи с GitHub. Проверьте интернет или настройки прокси и попробуйте ещё раз.';
  }
  if (/http 403|http 429|rate limit/.test(text)) return 'GitHub временно ограничил запросы. Попробуйте через несколько минут.';
  return 'Не удалось проверить обновления. Попробуйте ещё раз.';
}

export function initialUpdateStatus(currentVersion: string): UpdateStatus {
  return {
    currentVersion,
    latestVersion: null,
    updateAvailable: false,
    releaseUrl: null,
    releaseName: null,
    assetUrl: null,
    assetName: null,
    assetSize: null,
    checkedAt: null,
    error: null,
    releaseNotes: null,
    releaseDate: null,
  };
}
