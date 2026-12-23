import type { MenuAreaKey, MenuEntryKey } from '../../menu';

/** The name an entry of the menu has in the sprite; a screen's icon stands under its own id. */
export const entryIconId = (key: MenuEntryKey) => `menu-${key}`;
export const areaIconId = (key: MenuAreaKey) => `area-${key}`;

/**
 * An icon of the menu or of a screen, drawn from the menu's sprite (`menu-icons.ts`) by its name
 * there: the drawing is fetched once and kept, so the page carries only this reference. Its size
 * and colour come from where it is shown, its stroke from the sprite, as lucide's own icons drew it.
 */
export function MenuIcon({ sprite, id }: { sprite: string; id: string }) {
  return (
    <svg aria-hidden="true" width="24" height="24">
      <use href={`${sprite}#${id}`} />
    </svg>
  );
}
