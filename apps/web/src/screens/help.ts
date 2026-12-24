// The help panel's pure helpers (HP1, docs/03-roadmap-appendix/phase7.md §4), shared by the top
// bar's Help button and its tests. Browser code: types only from the contracts.
import { isTypingTarget } from './keyboard';

/**
 * The screens whose own `?` key does something else, so the top bar's Help leaves it to them: the
 * Converting workspace's `?` shows and hides its list of keys. A screen that gives `?` a use of
 * its own is added here in its slice; Help stays on its button there. Each names its menu id and
 * its address: the Help button is on every page, so it asks by address and the menu table
 * (`nav.ts`) stays out of the page's JavaScript; `first-load.test.ts` holds the two equal.
 */
export const SCREENS_WITH_OWN_HELP_KEY: readonly { screen: string; path: string }[] = [
  { screen: 'converting', path: '/converting' },
];

/** Whether the page at `pathname` uses the `?` key itself. */
export function usesOwnHelpKey(pathname: string): boolean {
  return SCREENS_WITH_OWN_HELP_KEY.some(
    ({ path }) => pathname === path || pathname.startsWith(`${path}/`),
  );
}

/**
 * Whether a key press opens or closes the help panel: `?` with no Ctrl, Alt or command key, on a
 * screen that does not use the key itself (`SCREENS_WITH_OWN_HELP_KEY`), while no field has the
 * keyboard, no other dialog is open and nothing else has used the press.
 */
export function isHelpShortcut(
  event: {
    key: string;
    ctrlKey: boolean;
    metaKey: boolean;
    altKey: boolean;
    defaultPrevented: boolean;
    target: EventTarget | null;
  },
  otherDialogOpen: boolean,
  /** The address of the page the person is on. */
  pathname: string,
): boolean {
  if (event.key !== '?' || event.ctrlKey || event.metaKey || event.altKey) return false;
  if (usesOwnHelpKey(pathname)) return false;
  if (event.defaultPrevented || otherDialogOpen) return false;
  return !isTypingTarget(event.target);
}

/** The attribute that marks the help panel, so the shortcut can tell it from other dialogs. */
export const HELP_PANEL_ATTRIBUTE = 'data-help-panel';

/** Whether a dialog other than the help panel is open on the page. */
export function otherDialogOpen(): boolean {
  return document.querySelector(`[role="dialog"]:not([${HELP_PANEL_ATTRIBUTE}])`) !== null;
}
