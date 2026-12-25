import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { MENU_ICONS_PATH, menuIconSprite } from '../../components/shell/menu-icons';
import { proxy } from '../../proxy';
import { GET } from './route';

describe('the menu icon sprite route', () => {
  it('answers the sprite as an SVG image a browser keeps for good', async () => {
    const response = GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/svg+xml; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(await response.text()).toBe(menuIconSprite());
  });

  it('is served at the address the shell draws from, with or without a session', async () => {
    expect(new URL('./route.ts', import.meta.url).pathname).toMatch(
      new RegExp(`/app${MENU_ICONS_PATH}/route\\.ts$`),
    );
    for (const cookie of [undefined, 'shakti.session_token=abc']) {
      const headers = new Headers(cookie === undefined ? {} : { cookie });
      const asked = new NextRequest(new URL(`${MENU_ICONS_PATH}?v=0`, 'https://bos.shakti.test'), {
        headers,
      });
      expect((await proxy(asked)).headers.get('location')).toBeNull();
    }
  });
});
