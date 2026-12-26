// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ProfileView } from '../src/renderer/components/ProfileView';
import type { ScUserProfileData } from '../src/shared/types';

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function profileWith(visualUrl: string | null): ScUserProfileData {
  return {
    user: {
      id: 7,
      username: 'tester',
      avatar_url: 'https://example.com/avatar.jpg',
      visuals: visualUrl ? [{ visual_url: visualUrl, visual_type: 'banner' }] : [],
    },
    tracks: { items: [] },
  } as unknown as ScUserProfileData;
}

function renderProfile(visualUrl: string | null) {
  act(() => root.render(createElement(ProfileView, {
    profile: profileWith(visualUrl),
    loading: false,
    isOwnProfile: true,
    isFollowing: false,
    isPlaying: false,
    onToggleFollow: vi.fn(),
    onOpenAuthModal: vi.fn(),
    onEditProfile: vi.fn(),
    onPlayTrack: vi.fn(),
    onTogglePlayPause: vi.fn(),
    onOpenSection: vi.fn(),
  })));
}

it('блок F: баннер целиком (contain) поверх размытой подложки (cover)', () => {
  renderProfile('https://example.com/bannerimg-wide.jpg');
  const imgs = [...host.querySelectorAll('img')].filter((img) => (img.getAttribute('src') ?? '').includes('bannerimg'));
  expect(imgs).toHaveLength(2);
  const main = imgs.find((img) => img.className.includes('object-contain'))!;
  const underlay = imgs.find((img) => img.className.includes('object-cover'))!;
  expect(main).toBeTruthy();
  expect(underlay).toBeTruthy();
  // Размытие и масштаб — на обёртке подложки (ArtworkImage отдаёт className обёртке).
  expect(underlay.closest('span')?.className).toContain('blur-xl');
  expect(underlay.closest('span')?.className).toContain('scale-125');
  // Высота карточки ограничена и уменьшается на узких контейнерах.
  const bannerBox = main.closest('div')!;
  expect(bannerBox.className).toContain('h-28');
  expect(bannerBox.className).toContain('@[1100px]:h-44');
});

it('блок F: без баннера — один градиентный слой, без крупных инициалов', () => {
  renderProfile(null);
  const imgs = [...host.querySelectorAll('img')].filter((img) => (img.getAttribute('src') ?? '').includes('bannerimg'));
  expect(imgs).toHaveLength(0);
  // Баннерный блок существует (h-28), но пуст: ни картинок, ни инициалов внутри.
  const bannerBox = [...host.querySelectorAll('div')].find((d) => d.className.includes('h-28') && d.className.includes('@[560px]:h-36'))!;
  expect(bannerBox).toBeTruthy();
  expect(bannerBox.textContent?.trim() ?? '').toBe('');
});
