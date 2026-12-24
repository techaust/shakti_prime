import type { ContrastPreference, Theme } from '@shakti/contracts';

/** Mirror of the profile's theme for server rendering (docs/08-design-system.md §7). */
export const THEME_COOKIE = 'theme';

/** next-themes keeps the active choice in localStorage under this key. */
export const THEME_STORAGE_KEY = 'theme';

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

/**
 * Mirror of the profile's higher-contrast choice (docs/08-design-system.md §2.1, the variant for field phones in
 * daylight) for server rendering, as `THEME_COOKIE` mirrors the theme: a cookie, not browser
 * storage, so the server draws the first paint in it. The profile (`users.contrast`) is the record.
 */
export const CONTRAST_COOKIE = 'contrast';

/** The stronger contrast, as the profile, the cookie and `<html data-contrast>` name it. */
export const HIGH_CONTRAST = 'high';

/**
 * The contrast the person chose in the app, which is the value `<html data-contrast>` takes. Without
 * one there is no attribute, and the page follows the device: a device set to more contrast gets the
 * high-contrast tokens (`prefers-contrast` in `tokens.css`). The app's choice wins over the device's.
 */
export function chosenContrast(value: string | null | undefined): ContrastPreference | undefined {
  return value === HIGH_CONTRAST || value === 'standard' ? value : undefined;
}

/** The cookie line for the choice; `undefined`, no choice, clears it. */
export function contrastCookie(choice: ContrastPreference | undefined, secure: boolean): string {
  const value = choice ?? '';
  const maxAge = choice === undefined ? 0 : ONE_YEAR_SECONDS;
  return `${CONTRAST_COOKIE}=${value}; Path=/; Max-Age=${String(maxAge)}; SameSite=Lax${secure ? '; Secure' : ''}`;
}

/**
 * The cookie that lets the first paint on this device use the saved theme. It holds only the
 * preference, so the browser may read it; `undefined` clears it (sign-out on a shared desk).
 */
export function themeCookie(theme: Theme | undefined, secure: boolean): string {
  const value = theme ?? '';
  const maxAge = theme === undefined ? 0 : ONE_YEAR_SECONDS;
  return `${THEME_COOKIE}=${value}; Path=/; Max-Age=${String(maxAge)}; SameSite=Lax${secure ? '; Secure' : ''}`;
}
