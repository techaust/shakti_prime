import type { Page, Route } from '@playwright/test';

/**
 * The reads a settings screen makes when a person chooses another company, held or stopped, so a
 * journey sees what stands on the screen meanwhile (the settings audit of 23-12-2026, S3). A
 * screen reads through a server action, a POST to its own address that carries `next-action`, or
 * by opening its own address for the other company, a GET that carries `rsc`.
 */
export async function interceptReads(page: Page, answer: (route: Route) => Promise<void>) {
  await page.route('**/*', async (route) => {
    const headers = route.request().headers();
    const read =
      headers['next-action'] !== undefined ||
      (headers.rsc !== undefined && headers['next-router-prefetch'] === undefined);
    await (read ? answer(route) : route.fallback());
  });
}

/** Stops every read from now on, as a lost connection does; the answer lets them through again. */
export async function stopReads(page: Page): Promise<() => Promise<void>> {
  await interceptReads(page, (route) => route.abort('connectionfailed'));
  return () => page.unroute('**/*');
}

/** Holds every read from now on until the answer is called. */
export async function holdReads(page: Page): Promise<() => Promise<void>> {
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await interceptReads(page, async (route) => {
    await released;
    await route.continue();
  });
  return () => {
    release();
    return Promise.resolve();
  };
}
