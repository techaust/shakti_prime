/** How long to wait for the browser to say the signal is back before the code is asked for again. */
const AGAIN_MS = 3000;
/** With a signal, code that still does not come after this many tries is not coming. */
const TRIES = 5;

/**
 * Fetches the code of a part, and asks again until it is here. Code that cannot come would
 * otherwise put the error screen in the place of the page, with the call on the line and whatever
 * was typed: a part asked for with no signal keeps its own placeholder instead, while the page
 * says that there is no signal (`SignalPlace`), and opens when the signal is back.
 */
export function whenHere<T>(load: () => Promise<T>): () => Promise<T> {
  return async () => {
    for (let tries = 1; ; tries += 1) {
      try {
        return await load();
      } catch (error) {
        if (typeof window === 'undefined' || (navigator.onLine && tries >= TRIES)) throw error;
        await new Promise<void>((resolve) => {
          const again = () => {
            window.clearTimeout(timer);
            window.removeEventListener('online', again);
            resolve();
          };
          const timer = window.setTimeout(again, AGAIN_MS);
          window.addEventListener('online', again);
        });
      }
    }
  };
}
