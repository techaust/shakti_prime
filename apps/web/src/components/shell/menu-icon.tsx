import type { MenuAreaKey, MenuEntryKey } from '../../menu';
import { LOGO_VIEWBOX } from '../brand/logo-paths';

/** The name an entry of the menu has in the sprite; a screen's icon stands under its own id. */
export const entryIconId = (key: MenuEntryKey) => `menu-${key}`;
export const areaIconId = (key: MenuAreaKey) => `area-${key}`;

/** The icons of the bars and of the menu's own buttons. */
export type ShellIconName =
  | 'company'
  | 'fold'
  | 'help'
  | 'inbox'
  | 'menu'
  | 'notifications'
  | 'open'
  | 'openDown'
  | 'search'
  | 'talk'
  | 'unfold';
export const shellIconId = (name: ShellIconName) => `shell-${name}`;

/** The logo's names in the sprite, and the frame of its mark. */
export const LOGO_ID = 'logo';
export const MARK_ID = 'logo-mark';
export const MARK_VIEWBOX = '0 0 48 48';

/**
 * An icon of the menu or of a screen, drawn from the menu's sprite (`menu-icons.ts`) by its name
 * there: the drawing is fetched once and kept, so the page carries only this reference. Its size
 * and colour come from where it is shown, its stroke from the sprite, as lucide's own icons drew it.
 */
export function MenuIcon({
  sprite,
  id,
  className,
}: {
  sprite: string;
  id: string;
  className?: string | undefined;
}) {
  return (
    <svg aria-hidden="true" width="24" height="24" className={className}>
      <use href={`${sprite}#${id}`} />
    </svg>
  );
}

/** The logo from the sprite, or its mark alone where only icons fit; `label` is the product's name. */
export function SpriteLogo({
  sprite,
  label,
  mark,
}: {
  sprite: string;
  label: string;
  mark: boolean;
}) {
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={mark ? MARK_VIEWBOX : LOGO_VIEWBOX}
      className="h-6 w-auto"
    >
      <use href={`${sprite}#${mark ? MARK_ID : LOGO_ID}`} />
    </svg>
  );
}
