/** Sent for each Back or Forward before the router hears of it; preventing it keeps it from the router. */
export const HISTORY_MOVE = 'historymove';

/**
 * Hears Back and Forward before the Next.js router, whose own listener puts the page before on the
 * screen, and what was typed is gone. A window calls its listeners in the order they were added,
 * so this one is a script at the head of every page (`app/providers.tsx`), which runs before the
 * app starts. It only asks: with nobody holding the page (`useLeaveGuard`) the router hears each
 * press as before.
 */
export const HISTORY_FIRST_SCRIPT = `addEventListener('popstate',function(e){dispatchEvent(new Event('${HISTORY_MOVE}',{cancelable:true}))||e.stopImmediatePropagation()})`;
