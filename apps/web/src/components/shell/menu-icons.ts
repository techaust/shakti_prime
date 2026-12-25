import {
  CompanyIcon,
  HelpIcon,
  InboxIcon,
  MenuIcon,
  NotificationsIcon,
  OpenDownIcon,
  OpenIcon,
  SearchIcon,
  TalkIcon,
} from '@shakti/ui/icons';
import {
  PanelLeftClose,
  PanelLeftOpen,
  type LucideIcon,
  type LucideIconData,
  type LucideIconNode,
} from 'lucide-react';
import { createHash } from 'node:crypto';
import type { ReactElement } from 'react';
import { HOME, MENU_AREAS, REPORTS, SETTINGS } from '../../menu';
import { NAV_ITEMS, type NavItem } from '../../nav';
import {
  LOGO_VIEWBOX,
  MARK_LOWER,
  MARK_SMALL_LOWER,
  MARK_SMALL_UPPER,
  MARK_UPPER,
  WORD_DOTS,
  WORD_PRIME,
  WORD_SHAKTI,
} from '../brand/logo-paths';
import {
  areaIconId,
  entryIconId,
  LOGO_ID,
  MARK_ID,
  MARK_VIEWBOX,
  shellIconId,
  type ShellIconName,
} from './menu-icon';

// The menu's icons as one SVG sprite, read on the server only: `app/menu-icons.svg/route.ts`
// serves it, and the shell draws each entry's icon with `<use href="…#<entry id>">`
// (`MenuIcon`), so neither the browser's JavaScript nor a page's HTML carries an icon's drawing.

/** Where the sprite is served (`app/menu-icons.svg/route.ts`). */
export const MENU_ICONS_PATH = '/menu-icons.svg';

/**
 * Lucide's own stroke, as its icons draw it (its default attributes): set once per symbol, so
 * the icons look as they did when lucide drew each one inline.
 */
const STROKE =
  'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';

/**
 * An icon's drawing as lucide holds it. A lucide icon is a component that hands its data to
 * lucide's shared `Icon`; calling its render function, as React would, returns that element
 * without drawing anything.
 */
function iconData(icon: LucideIcon): LucideIconData {
  const render = (icon as unknown as { render?: (props: object, ref: null) => unknown }).render;
  const element = render?.({}, null) as ReactElement<{ icon?: LucideIconData }> | undefined;
  const data = element?.props.icon;
  if (data === undefined || !Array.isArray(data.node)) {
    throw new Error(`no drawing for the menu icon ${String(icon.displayName)}`);
  }
  return data;
}

function escapeAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/** One shape of an icon as SVG markup; React's `key` is not an attribute. */
function shape([tag, attributes, children]: LucideIconNode): string {
  const attrs = Object.entries(attributes as Record<string, unknown>)
    .flatMap(([name, value]) =>
      name !== 'key' && (typeof value === 'string' || typeof value === 'number')
        ? [` ${name}="${escapeAttribute(String(value))}"`]
        : [],
    )
    .join('');
  const inner = (children ?? []).map(shape).join('');
  return `<${tag}${attrs}>${inner}</${tag}>`;
}

/**
 * The logo and its mark, as `Logo` draws them (`components/brand`), for the shell: their outlines
 * then load once with the icons and not with every page. The colours are the theme's own, which a
 * symbol takes from the place it is shown in.
 */
function logoSymbols(): string {
  const symbol = (id: string, viewBox: string, paths: readonly (readonly [string, string])[]) =>
    `<symbol id="${id}" viewBox="${viewBox}">${paths
      .map(([colour, d]) => `<path fill="var(--${colour})" d="${d}"/>`)
      .join('')}</symbol>`;
  return [
    symbol(LOGO_ID, LOGO_VIEWBOX, [
      ['brand', MARK_UPPER],
      ['brand-deep', MARK_LOWER],
      ['text', WORD_SHAKTI],
      ['brand', WORD_PRIME],
      ['brand', WORD_DOTS],
    ]),
    symbol(MARK_ID, MARK_VIEWBOX, [
      ['brand', MARK_SMALL_UPPER],
      ['brand-deep', MARK_SMALL_LOWER],
    ]),
  ].join('');
}

/** The sprite of these entries' icons: one `<symbol>` per entry, named by the entry's id; and the logo. */
export function buildMenuSprite(items: readonly Pick<NavItem, 'id' | 'icon'>[]): string {
  const symbols = items.map(({ id, icon }) => {
    const data = iconData(icon);
    const width = data.size ?? data.width ?? 24;
    const height = data.size ?? data.height ?? 24;
    return `<symbol id="${escapeAttribute(id)}" viewBox="0 0 ${String(width)} ${String(height)}"><g ${STROKE}>${data.node.map(shape).join('')}</g></symbol>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg">${symbols.join('')}${logoSymbols()}</svg>`;
}

/** The sprite's address with its version, a hash of its markup, so a changed menu gets a new one. */
export function menuSpriteHref(sprite: string): string {
  const version = createHash('sha256').update(sprite).digest('hex').slice(0, 12);
  return `${MENU_ICONS_PATH}?v=${version}`;
}

const SHELL_ICONS: Record<ShellIconName, LucideIcon> = {
  company: CompanyIcon,
  fold: PanelLeftClose,
  help: HelpIcon,
  inbox: InboxIcon,
  menu: MenuIcon,
  notifications: NotificationsIcon,
  open: OpenIcon,
  openDown: OpenDownIcon,
  search: SearchIcon,
  talk: TalkIcon,
  unfold: PanelLeftOpen,
};

/** Every icon the shell draws: each screen's, those of the menu's entries and areas, and its own. */
export const SPRITE_ICONS: readonly Pick<NavItem, 'id' | 'icon'>[] = [
  ...NAV_ITEMS,
  ...[HOME, ...MENU_AREAS.flatMap((area) => area.entries), REPORTS, SETTINGS].map((entry) => ({
    id: entryIconId(entry.key),
    icon: entry.icon,
  })),
  ...MENU_AREAS.map((area) => ({ id: areaIconId(area.key), icon: area.icon })),
  ...Object.entries(SHELL_ICONS).map(([name, icon]) => ({
    id: shellIconId(name as ShellIconName),
    icon,
  })),
];

let built: { sprite: string; href: string } | undefined;

function menuIcons(): { sprite: string; href: string } {
  if (built === undefined) {
    const sprite = buildMenuSprite(SPRITE_ICONS);
    built = { sprite, href: menuSpriteHref(sprite) };
  }
  return built;
}

/** The sprite of every icon of the menu and the screens, built once per server. */
export function menuIconSprite(): string {
  return menuIcons().sprite;
}

/** The versioned address the shell draws the menu's icons from. */
export function menuIconsHref(): string {
  return menuIcons().href;
}
