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
 * Keeps the scripts back in two parts, as a slow line brings them: the shell first and, later, the
 * code of one form, known by a text of its own (`mark`, a box's id). In between React has the page
 * and that form is still the server's.
 */
export async function holdScriptsInParts(
  page: Page,
  mark: string,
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
    await (body.includes(mark) ? form : shell).opened;
    // A page that was left meanwhile wants no answer any more.
    await route.fulfill({ response, body }).catch(() => undefined);
  });
  return { shell: shell.open, form: form.open };
}
