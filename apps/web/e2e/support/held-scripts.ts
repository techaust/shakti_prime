import type { Locator, Page, Request } from '@playwright/test';
import { expect } from './fixtures';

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

/** Every address the browser asks for or tells of from now on, the referrers included. */
export function addressesOf(page: Page): () => Promise<string[]> {
  const asked: Request[] = [];
  page.on('request', (request) => asked.push(request));
  return async () => {
    const seen = await Promise.all(
      asked.map(async (request) => [
        request.url(),
        // A request the browser gave up has none.
        (await request.headerValue('referer').catch(() => null)) ?? '',
      ]),
    );
    return [page.url(), ...seen.flat()].map((address) => decodeURIComponent(address));
  };
}

/** The forms sent to our server that hold a word: a page of ours sends them as an action's call. */
export function sentWith(page: Page, word: string): Request[] {
  const sent: Request[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && (request.postData() ?? '').includes(word))
      sent.push(request);
  });
  return sent;
}

/**
 * Presses a button again and again, as an impatient person does. A held button is dimmed, and
 * Playwright would wait for it to be free, 20 seconds and one given-up press later.
 */
export async function pressAtOnce(button: Locator, times: number): Promise<void> {
  await button.click();
  const first = Date.now();
  for (let press = 1; press < times; press += 1) await button.click({ force: true });
  expect(Date.now() - first).toBeLessThan(10_000);
}
