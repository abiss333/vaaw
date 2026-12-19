import { describe, expect, it } from 'vitest';
import {
  buildUpdateStatus,
  compareVersions,
  normalizeVersion,
  parseLatestRelease,
  pickInstallerAsset,
} from '../src/shared/update';

describe('normalizeVersion', () => {
  it('normalizes tags with v prefix', () => {
    expect(normalizeVersion('v0.12.0')).toBe('0.12.0');
    expect(normalizeVersion('0.12.0')).toBe('0.12.0');
    expect(normalizeVersion('V1.2.3')).toBe('1.2.3');
  });
  it('strips pre-release/build suffixes', () => {
    expect(normalizeVersion('v0.12.0-beta.1')).toBe('0.12.0');
    expect(normalizeVersion('0.12.0+build5')).toBe('0.12.0');
  });
  it('rejects invalid tags', () => {
    expect(normalizeVersion('latest')).toBeNull();
    expect(normalizeVersion('v1.2')).toBeNull();
    expect(normalizeVersion('')).toBeNull();
    expect(normalizeVersion(null)).toBeNull();
  });
});

describe('compareVersions', () => {
  it('orders versions correctly', () => {
    expect(compareVersions('0.12.0', '0.11.1')).toBeGreaterThan(0);
    expect(compareVersions('0.11.1', '0.11.1')).toBe(0);
    expect(compareVersions('0.11.1', '0.12.0')).toBeLessThan(0);
    expect(compareVersions('1.0.0', '0.99.99')).toBeGreaterThan(0);
    expect(compareVersions('0.10.0', '0.9.9')).toBeGreaterThan(0);
  });
});

describe('pickInstallerAsset', () => {
  const asset = (name: string) => ({ name, size: 1, url: `https://example.invalid/${name}` });
  it('prefers the Driftune Setup installer', () => {
    const picked = pickInstallerAsset([
      asset('Driftune-Portable-0.12.0-x64.exe'),
      asset('Driftune-Setup-0.12.0-x64.exe'),
    ]);
    expect(picked?.name).toBe('Driftune-Setup-0.12.0-x64.exe');
  });
  it('prefers the Driftune portable exe', () => {
    const picked = pickInstallerAsset([
      asset('SHA256SUMS.txt'),
      asset('Driftune-iOS-unsigned.ipa'),
      asset('Driftune-Portable-0.12.0-x64.exe'),
    ]);
    expect(picked?.name).toBe('Driftune-Portable-0.12.0-x64.exe');
  });
  it('falls back to the legacy WaveCloud portable exe during transition', () => {
    const picked = pickInstallerAsset([asset('SHA256SUMS.txt'), asset('WaveCloud-Portable-0.11.1-x64.exe')]);
    expect(picked?.name).toBe('WaveCloud-Portable-0.11.1-x64.exe');
  });
  it('falls back to any exe, then null', () => {
    expect(pickInstallerAsset([asset('setup-tool.exe')])?.name).toBe('setup-tool.exe');
    expect(pickInstallerAsset([asset('SHA256SUMS.txt')])).toBeNull();
    expect(pickInstallerAsset([])).toBeNull();
  });
});

describe('parseLatestRelease', () => {
  it('parses a minimal GitHub payload', () => {
    const parsed = parseLatestRelease({
      tag_name: 'v0.12.0',
      name: 'Driftune 0.12.0',
      html_url: 'https://github.com/abiss333/vaaw/releases/tag/v0.12.0',
      published_at: '2026-12-16T20:00:00Z',
      assets: [
        { name: 'Driftune-Portable-0.12.0-x64.exe', size: 93000000, browser_download_url: 'https://github.com/x/y.exe' },
      ],
    });
    expect(parsed.version).toBe('0.12.0');
    expect(parsed.assets[0].url).toBe('https://github.com/x/y.exe');
  });
  it('throws on unusable payloads', () => {
    expect(() => parseLatestRelease(null)).toThrow();
    expect(() => parseLatestRelease({ tag_name: 'not-a-version', html_url: 'https://x' })).toThrow();
    expect(() => parseLatestRelease({ tag_name: 'v1.0.0' })).toThrow();
  });
});

describe('buildUpdateStatus', () => {
  const release = parseLatestRelease({
    tag_name: 'v0.13.0',
    name: 'Driftune 0.13.0',
    html_url: 'https://github.com/abiss333/vaaw/releases/tag/v0.13.0',
    published_at: '2026-12-16T20:00:00Z',
    assets: [
      { name: 'Driftune-Portable-0.13.0-x64.exe', size: 93000000, browser_download_url: 'https://github.com/x/y.exe' },
    ],
  });
  it('flags newer releases', () => {
    const status = buildUpdateStatus('0.12.0', release, null);
    expect(status.updateAvailable).toBe(true);
    expect(status.latestVersion).toBe('0.13.0');
    expect(status.assetName).toBe('Driftune-Portable-0.13.0-x64.exe');
  });
  it('does not flag the same version', () => {
    expect(buildUpdateStatus('0.13.0', release, null).updateAvailable).toBe(false);
  });
  it('builds an error status when the release is missing', () => {
    const status = buildUpdateStatus('0.12.0', null, 'boom');
    expect(status.updateAvailable).toBe(false);
    expect(status.error).toBe('boom');
    expect(status.latestVersion).toBeNull();
  });
  it('maps the release publish date into the status', () => {
    expect(buildUpdateStatus('0.12.0', release, null).releaseDate).toBe('2026-12-16T20:00:00Z');
    expect(buildUpdateStatus('0.12.0', null, 'boom').releaseDate).toBeNull();
  });
});
