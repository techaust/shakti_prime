import type { Page } from '@playwright/test';

/**
 * The reads a settings screen makes when a person chooses another company, held or stopped, so a
 * journey sees what stands on the screen meanwhile (the settings audit of 23-12-2026, S3). A
 * screen reads through a server action, a POST to its own address that carries `next-action`, or
 * by opening its own address for the other company, a GET that carries `rsc`. Every read made
 * after a call follows that call; one held earlier stays held until it is released.
 */
export interface ScreenReads {
  /** Stops each read from now on, as a lost connection does. */
  stop: () => void;
  /** Holds each read from now on; the answer releases the ones held by this call. */
  hold: () => () => void;
  /** Lets each read from now on through. */
  pass: () => void;
}

export async function screenReads(page: Page): Promise<ScreenReads> {
  let stopped = false;
  let gate: Promise<void> | undefined;
  await page.route('**/*', async (route) => {
    const headers = route.request().headers();
    const read =
      headers['next-action'] !== undefined ||
      (headers.rsc !== undefined && headers['next-router-prefetch'] === undefined);
    if (!read) return route.fallback();
    if (stopped) return route.abort('connectionfailed');
    await gate;
    return route.fallback();
  });
  const set = (stop: boolean, wait: Promise<void> | undefined) => {
    stopped = stop;
    gate = wait;
  };
  return {
    stop: () => {
      set(true, undefined);
    },
    hold: () => {
      let release: () => void = () => undefined;
      set(
        false,
        new Promise<void>((resolve) => {
          release = resolve;
        }),
      );
      return () => {
        release();
      };
    },
    pass: () => {
      set(false, undefined);
    },
  };
}
