// The help panel's pure helpers (HP1, docs/03-roadmap-appendix/phase7.md §4), shared by the top
// bar's Help button and its tests. Browser code: types only from the contracts.
import { isTypingTarget } from './keyboard';

/**
 * The help screens (menu ids) whose own `?` key does something else, so the top bar's Help leaves
 * it to them: the Converting workspace's `?` shows and hides its list of keys. A screen that gives
 * `?` a use of its own is added here in its slice; Help stays on its button there.
 */
export const SCREENS_WITH_OWN_HELP_KEY: readonly string[] = ['converting'];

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
  /** The menu screen the person is on; undefined for one outside their menu. */
  screen: string | undefined,
): boolean {
  if (event.key !== '?' || event.ctrlKey || event.metaKey || event.altKey) return false;
  if (screen !== undefined && SCREENS_WITH_OWN_HELP_KEY.includes(screen)) return false;
  if (event.defaultPrevented || otherDialogOpen) return false;
  return !isTypingTarget(event.target);
}

/** The attribute that marks the help panel, so the shortcut can tell it from other dialogs. */
export const HELP_PANEL_ATTRIBUTE = 'data-help-panel';

/** Whether a dialog other than the help panel is open on the page. */
export function otherDialogOpen(): boolean {
  return document.querySelector(`[role="dialog"]:not([${HELP_PANEL_ATTRIBUTE}])`) !== null;
}
