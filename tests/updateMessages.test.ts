import { describe, expect, it } from 'vitest';
import { humanizeUpdateError } from '../src/shared/update';

describe('humanizeUpdateError', () => {
  it('never leaks raw technical text', () => {
    for (const raw of ['Update check timed out', 'getaddrinfo ENOTFOUND api.github.com', 'GitHub API answered with HTTP 403', 'weird failure XYZ']) {
      const text = humanizeUpdateError(raw);
      expect(text).toMatch(/[а-яё]/i);
      expect(text).not.toMatch(/HTTP|ENOTFOUND|timed out|XYZ/);
    }
  });
  it('explains the common cases', () => {
    expect(humanizeUpdateError('Update check timed out')).toContain('Нет связи');
    expect(humanizeUpdateError('GitHub API answered with HTTP 403')).toContain('ограничил');
    expect(humanizeUpdateError('Releases are not published yet')).toContain('пока нет');
    expect(humanizeUpdateError(null)).toContain('Не удалось');
  });
});
