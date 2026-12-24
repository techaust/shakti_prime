/**
 * Opens the help panel from elsewhere in the top bar (HP1). Below the `md` breakpoint the top bar
 * has no room for the Help button, so the phone's menu opens the panel instead; `HelpButton`
 * listens for this event on every width.
 */
export const OPEN_HELP_EVENT = 'shakti:open-help';

/** `from` is what the focus goes back to: what opened the help may be gone when it closes. */
export function openHelp(from: HTMLElement | null): void {
  window.dispatchEvent(new CustomEvent(OPEN_HELP_EVENT, { detail: from }));
}
