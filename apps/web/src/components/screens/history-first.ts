/** Sent for each Back or Forward before the router hears of it; preventing it keeps it from the router. */
export const HISTORY_MOVE = 'historymove';

/**
 * Hears Back and Forward before the Next.js router, whose own listener puts the page before on the
 * screen, and what was typed is gone. A window calls its listeners in the order they were added,
 * so `instrumentation-client.ts` calls this, which Next.js runs before the app and its router
 * start. It only asks: with nobody holding the page (`useLeaveGuard`) the router hears each press
 * as before.
 */
export function hearHistoryFirst(): void {
  window.addEventListener('popstate', (event) => {
    if (!window.dispatchEvent(new Event(HISTORY_MOVE, { cancelable: true }))) {
      event.stopImmediatePropagation();
    }
  });
}
