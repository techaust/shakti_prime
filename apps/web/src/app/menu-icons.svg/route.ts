import { menuIconSprite } from '../../components/shell/menu-icons';

/**
 * The menu's icons as one SVG sprite (`components/shell/menu-icons.ts`). It holds drawings only,
 * no grant and nothing about the person, so it needs no session. The shell asks for it with a
 * version in its address, which changes whenever the sprite does, so a browser keeps it for good.
 */
export function GET(): Response {
  return new Response(menuIconSprite(), {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
