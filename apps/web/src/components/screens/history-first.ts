declare global {
  interface Window {
    /** Set by `useLeaveGuard` from its first use on: hears each Back and Forward before the router. */
    leaveGuard?: (event: PopStateEvent) => void;
  }
}

/**
 * Hears Back and Forward before the Next.js router, whose own listener puts the page before on the
 * screen, and what was typed is gone. A window calls its listeners in the order they were added,
 * so this one is a script at the head of every page (`app/providers.tsx`), which runs before the
 * app starts. It only passes each press on, and with no guard the router hears it as before. Every
 * page carries it, sign-in too, whose HTML has a few bytes left (`js-budget.json`): keep it short.
 */
export const HISTORY_FIRST_SCRIPT = `addEventListener('popstate',e=>window.leaveGuard?.(e))`;
