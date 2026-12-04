/**
 * Opens the help panel from elsewhere in the top bar (HP1). Below the `md` breakpoint the top bar
 * has no room for the Help button, so the account menu opens the panel instead; `HelpButton`
 * listens for this event on every width.
 */
export const OPEN_HELP_EVENT = 'shakti:open-help';

export function openHelp(): void {
  window.dispatchEvent(new Event(OPEN_HELP_EVENT));
}
