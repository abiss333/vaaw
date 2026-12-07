import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProfileTextEditor } from '../src/renderer/components/ProfileTextEditor';
import type { ScUser } from '../src/shared/types';

describe('profile text editor', () => {
  it('displays accessible fields and identifies the account being edited', () => {
    const user: ScUser = { id: 42, username: 'Artist', first_name: 'Anna', description: 'About', city: 'Berlin', country_code: 'DE', avatar_url: '', permalink_url: '', followers_count: 0, followings_count: 0 };
    const html = renderToStaticMarkup(createElement(ProfileTextEditor, { user, onClose: vi.fn(), onSave: vi.fn() }));
    for (const text of ['Имя пользователя', 'Имя', 'Фамилия', 'О себе', 'Город', 'Страна', 'ID 42', 'Artist', 'Berlin', 'DE']) expect(html).toContain(text);
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('Сохранить в SoundCloud');
  });
});
