// The names of the screens as people read them, for what is told of a screen by its id: feedback,
// and the Activity log. Server code: the menu's table stays out of the browser.
import en from '../../messages/en.json';
import { NAV_ITEMS } from '../nav';
import { helpNavItem } from './registry';

/** The name of the screen a help screen is; undefined for the general help. */
export function helpScreenName(screen: string): string | undefined {
  const item = helpNavItem(screen);
  return item === undefined ? undefined : en.nav[item.label];
}

/** Every screen's name by its id. */
export const screenNames = (): Record<string, string> =>
  Object.fromEntries(NAV_ITEMS.map((item) => [item.id, en.nav[item.label]]));
