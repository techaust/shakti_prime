// The help panel's pure helpers (HP1, docs/03-roadmap-appendix/phase7.md §4), shared by the top
// bar's Help button and its tests. Browser code: types only from the contracts.
import { isTypingTarget } from './keyboard';

/**
 * Whether a key press opens or closes the help panel: `?` with no Ctrl, Alt or command key, while
 * no field has the keyboard, no other dialog is open and the screen has not used the key itself
 * (the Converting workspace's own `?` lists its keys).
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
): boolean {
  if (event.key !== '?' || event.ctrlKey || event.metaKey || event.altKey) return false;
  if (event.defaultPrevented || otherDialogOpen) return false;
  return !isTypingTarget(event.target);
}

/** The attribute that marks the help panel, so the shortcut can tell it from other dialogs. */
export const HELP_PANEL_ATTRIBUTE = 'data-help-panel';

/** Whether a dialog other than the help panel is open on the page. */
export function otherDialogOpen(): boolean {
  return document.querySelector(`[role="dialog"]:not([${HELP_PANEL_ATTRIBUTE}])`) !== null;
}
