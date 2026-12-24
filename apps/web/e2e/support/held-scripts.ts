import type { Page } from '@playwright/test';

/**
 * Keeps the page's scripts back, as a slow line does, until the answer is called: the server's page
 * is there to read and to type in, and nothing of ours hears it yet.
 */
export async function holdScripts(page: Page): Promise<() => void> {
  let letThrough: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    letThrough = resolve;
  });
  await page.route('**/_next/static/**/*.js*', async (route) => {
    await held;
    await route.continue();
  });
  return letThrough;
}
