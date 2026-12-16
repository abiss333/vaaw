import { app, shell } from 'electron';
import https from 'node:https';
import {
  buildUpdateStatus,
  initialUpdateStatus,
  parseLatestRelease,
  type UpdateStatus,
} from '../shared/update';

/**
 * Update check against the GitHub Releases of this repository.
 *
 * The latest *published* release is used (drafts are ignored automatically).
 * Nothing is downloaded silently in this version: the app reports availability and
 * opens the release page (or the portable asset) in the user's browser on demand.
 */
const GITHUB_REPO = 'abiss333/vaaw';
const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const RELEASES_PAGE = `https://github.com/${GITHUB_REPO}/releases`;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_BODY_BYTES = 512 * 1024;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

let cached: { status: UpdateStatus; fetchedAt: number } | null = null;
let inFlight: Promise<UpdateStatus> | null = null;

type UpdateAvailableListener = (status: UpdateStatus) => void;
const updateAvailableListeners = new Set<UpdateAvailableListener>();

export function currentAppVersion(): string {
  return app.getVersion();
}

export function getUpdateStatus(): UpdateStatus {
  return cached?.status ?? initialUpdateStatus(currentAppVersion());
}

export function onUpdateAvailable(listener: UpdateAvailableListener): () => void {
  updateAvailableListeners.add(listener);
  return () => updateAvailableListeners.delete(listener);
}

function notifyUpdateAvailable(status: UpdateStatus): void {
  if (!status.updateAvailable) return;
  for (const listener of updateAvailableListeners) {
    try {
      listener(status);
    } catch (error) {
      console.error('[driftune] update listener failed:', error);
    }
  }
}

function fetchLatestReleaseJson(): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const request = https.get(
      LATEST_RELEASE_API,
      {
        headers: {
          'User-Agent': `Driftune/${currentAppVersion()} (update-check)`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        timeout: REQUEST_TIMEOUT_MS,
      },
      (response) => {
        const statusCode = response.statusCode ?? 0;
        if (statusCode >= 300 && statusCode < 400 && response.headers.location) {
          response.resume();
          // Follow a single redirect (http→https style). GitHub itself answers 200 here.
          https
            .get(response.headers.location, {
              headers: {
                'User-Agent': `Driftune/${currentAppVersion()} (update-check)`,
                Accept: 'application/vnd.github+json',
              },
              timeout: REQUEST_TIMEOUT_MS,
            })
            .on('error', reject)
            .on('response', (redirected) => readBody(redirected, resolve, reject));
          return;
        }
        if (statusCode === 404) {
          response.resume();
          reject(new Error('Releases are not published yet'));
          return;
        }
        if (statusCode < 200 || statusCode >= 300) {
          response.resume();
          reject(new Error(`GitHub API answered with HTTP ${statusCode}`));
          return;
        }
        readBody(response, resolve, reject);
      }
    );
    request.on('timeout', () => {
      request.destroy(new Error('Update check timed out'));
    });
    request.on('error', reject);
  });
}

function readBody(
  response: NodeJS.ReadableStream & { statusCode?: number },
  resolve: (value: unknown) => void,
  reject: (reason: Error) => void
): void {
  let received = 0;
  const chunks: Buffer[] = [];
  response.on('data', (chunk: Buffer) => {
    received += chunk.length;
    if (received > MAX_BODY_BYTES) {
      // Destroy the socket to stop the download; 'error' will settle the promise.
      (response as unknown as { destroy?: (error?: Error) => void }).destroy?.(
        new Error('Release payload is too large')
      );
      return;
    }
    chunks.push(chunk);
  });
  response.on('end', () => {
    try {
      resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    } catch {
      reject(new Error('Release payload is not valid JSON'));
    }
  });
  response.on('error', reject);
}

export async function checkForUpdates(options: { manual?: boolean } = {}): Promise<UpdateStatus> {
  const now = Date.now();
  if (!options.manual && cached && now - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.status;
  }
  if (inFlight) return inFlight;

  inFlight = (async () => {
    const currentVersion = currentAppVersion();
    let status: UpdateStatus;
    try {
      const payload = await fetchLatestReleaseJson();
      const release = parseLatestRelease(payload);
      status = buildUpdateStatus(currentVersion, release, null);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      status = buildUpdateStatus(currentVersion, null, message);
    }
    cached = { status, fetchedAt: Date.now() };
    notifyUpdateAvailable(status);
    return status;
  })().finally(() => {
    inFlight = null;
  });

  return inFlight;
}

/** Open the release page (or the portable asset direct link) in the default browser. */
export async function openUpdatePage(): Promise<void> {
  const url = cached?.status.assetUrl ?? cached?.status.releaseUrl ?? RELEASES_PAGE;
  await shell.openExternal(url);
}

/**
 * Silent check ~5s after startup. Only runs for packaged builds and only when the
 * user keeps the setting enabled. Manual checks from Settings always work.
 */
export function initAutoUpdateCheck(options: {
  isEnabled: () => boolean;
  send: (status: UpdateStatus) => void;
}): void {
  if (!app.isPackaged && process.env.DRIFTUNE_UPDATE_CHECK !== '1') return;
  const timer = setTimeout(() => {
    if (!options.isEnabled()) return;
    checkForUpdates()
      .then((status) => {
        if (status.updateAvailable) options.send(status);
      })
      .catch(() => undefined);
  }, 5_000);
  timer.unref?.();
}
