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

/**
 * The look of `app/(bos)/error.tsx`, by which its code is known. It comes with the page and not with
 * the shell, and the page's part waits for it, whichever way the build shares out the rest.
 */
const OF_THE_PAGE = 'mx-auto flex w-full max-w-form flex-col gap-6';

/**
 * Keeps the scripts back in two parts, as a slow line brings them: the shell first and the page's
 * part later. In between React has the page, and the forms are still the server's.
 */
export async function holdScriptsInParts(
  page: Page,
): Promise<{ shell: () => void; form: () => void }> {
  const gate = () => {
    let open: () => void = () => undefined;
    const opened = new Promise<void>((resolve) => {
      open = resolve;
    });
    return { open, opened };
  };
  const shell = gate();
  const form = gate();
  await page.route('**/_next/static/**/*.js*', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    await (body.includes(OF_THE_PAGE) ? form : shell).opened;
    // A page that was left meanwhile wants no answer any more.
    await route.fulfill({ response, body }).catch(() => undefined);
  });
  return { shell: shell.open, form: form.open };
}
