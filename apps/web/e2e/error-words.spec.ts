import { readFileSync } from 'node:fs';
import type { Page, Route } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  signedInAs,
  signedOut,
  test,
} from './support/fixtures';

// The error sentences are in one file the browser keeps (`src/i18n/error-words.ts`): no page
// carries them, and a failure is never without its words, whatever becomes of that file.

const { errors } = JSON.parse(
  readFileSync(new URL('../messages/en.json', import.meta.url), 'utf8'),
) as { errors: Record<string, string> };
const sentence = (key: string): string => {
  const words = errors[key];
  if (words === undefined) throw new Error(`no sentence ${key}`);
  return words;
};

const FILE = '**/error-words/*.json';
/** Ten staff pages an Executive opens, of ten areas. */
const PAGES = [
  '/home',
  '/leads',
  '/customers',
  '/quotes',
  '/orders',
  '/inbox',
  '/catalogue',
  '/inventory',
  '/projects',
  '/admin/users',
];

/** The add-a-lead form with a number the server refuses under its field. */
async function refusedLead(page: Page) {
  await page.goto('/leads/new');
  const save = await hydrated(page.getByRole('button', { name: 'Save lead' }));
  await page.getByLabel('Customer name').fill('Mohan Lal');
  const mobile = page.getByLabel('Mobile number');
  await mobile.fill('12345');
  const company = page.getByLabel('Company', { exact: true });
  if (await company.isVisible()) await company.selectOption({ label: 'Shakti Supreme' });
  await page.getByLabel('Line of business').selectOption({ index: 1 });
  await page.getByLabel('Type of customer').selectOption({ label: 'Farm' });
  return { save, mobile, said: page.locator('[role="alert"]').filter({ hasText: /\S/ }) };
}

test.describe('the file of error sentences', () => {
  test.use(signedInAs('executive'));

  test('is named by every page, carried by none and asked for once', async ({
    page: other,
    browser,
  }) => {
    // A context with nothing routed (the Turnstile stand-in is): a routed one keeps no files.
    const context = await browser.newContext(signedInAs('executive'));
    const page = await context.newPage();
    test.setTimeout(120_000);
    const asked: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/error-words/')) asked.push(new URL(request.url()).pathname);
    });
    const names = new Set<string>();
    for (const path of PAGES) {
      const html = await (await other.request.get(path)).text();
      expect(html, path).not.toContain('already sent with different details');
      const name = /\/error-words\/[0-9a-f]{16}\.json/.exec(html)?.[0];
      expect(name, path).toBeDefined();
      names.add(name ?? '');
    }
    expect(names.size).toBe(1);
    const [name = ''] = names;

    const first = page.waitForResponse(FILE);
    await page.goto('/leads');
    expect((await first).status()).toBe(200);
    // The next page finds it in the browser's own store: nothing of it comes over the line.
    await page.goto('/orders');
    const weight = () =>
      page.evaluate(
        (file) =>
          (
            performance.getEntriesByName(new URL(file, location.href).href)[0] as
              PerformanceResourceTiming | undefined
          )?.transferSize,
        name,
      );
    await expect.poll(weight).toBe(0);
    expect(new Set(asked)).toEqual(new Set([name]));
    await context.close();
  });

  test('is of one version: another name is answered with nothing', async ({ page }) => {
    const gone = await page.request.get('/error-words/0123456789abcdef.json');
    expect(gone.status()).toBe(404);
    expect(gone.headers()['cache-control']).toBe('no-store');
  });

  test('a press whose answer gets lost says so in a toast, and claims nothing about saving', async ({
    page,
  }) => {
    await page.goto('/home');
    await page.waitForLoadState('networkidle');
    await page.route('**/home', (route) =>
      route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.fallback(),
    );
    await page.getByRole('button', { name: /Choose a company$/ }).click();
    await page.getByRole('menuitemradio', { name: 'Shakti Supreme' }).click();
    await expect(page.getByText(sentence('connection_lost'))).toBeVisible();
    await expect(page).toHaveURL(/\/home$/);
  });
});

test.describe('a refused press', () => {
  test.use(signedInAs('teleCaller'));

  test('says its own sentence once the file has come, as late as it is', async ({ page }) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(FILE, async (route) => {
      await held;
      await route.continue();
    });
    const { save, mobile, said } = await refusedLead(page);
    const answered = page.waitForResponse((r) => r.request().method() === 'POST');
    await save.click();
    await answered;
    // The words are on their way: no empty box, no key, and the press still counts as running.
    await expect(said).toHaveCount(0);
    release();
    await expect(said).toHaveText(sentence('validation_failed'));
    await expect(mobile).toBeFocused();
    await expectNoAxeViolations(page);
  });

  test('says that nothing was saved when the file cannot be had, and its own words after that', async ({
    page,
  }) => {
    const block = (route: Route) => route.abort('internetdisconnected');
    await page.route(FILE, block);
    const { save, mobile, said } = await refusedLead(page);
    await save.click();
    await expect(said).toHaveText(sentence('not_saved'));
    await expect(mobile).toBeFocused();
    await page.unroute(FILE, block);
    await save.click();
    await expect(said).toHaveText(sentence('validation_failed'));
  });

  test('says the short sentence when the file is stuck on a slow line', async ({ page }) => {
    await page.route(FILE, () => new Promise(() => undefined));
    const { save, said } = await refusedLead(page);
    await save.click();
    await expect(said).toHaveText(sentence('not_saved'));
    // Only the first failure is held up by a file that does not come.
    const again = Date.now();
    await save.click();
    await expect(said).toHaveText(sentence('not_saved'));
    expect(Date.now() - again).toBeLessThan(4_000);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  // What `src/closed-answer.ts` gives while the owner has shut the site: every call, the file of
  // sentences with them, and the browser reads the word out of a failed action.
  test('while the site is shut says so at once, and keeps what was typed', async ({ page }) => {
    const { save, said } = await refusedLead(page);
    await page.route(FILE, (route) => route.fulfill({ status: 503, body: '{}' }));
    await page.route('**/leads/new', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 503, contentType: 'text/plain', body: 'site_closed' })
        : route.fallback(),
    );
    await save.click();
    await expect(said).toHaveText(sentence('site_closed_save'));
    await expect(page.getByLabel('Customer name')).toHaveValue('Mohan Lal');
    // Open again, the same press reaches the site.
    await page.unrouteAll();
    await save.click();
    await expect(said).toHaveText(sentence('validation_failed'));
  });

  test('on a page open since before a release says the short sentence, and asks once', async ({
    page,
  }) => {
    let asked = 0;
    await page.route(FILE, (route) => {
      asked += 1;
      return route.fulfill({ status: 404, headers: { 'cache-control': 'no-store' } });
    });
    const { save, said } = await refusedLead(page);
    await save.click();
    await expect(said).toHaveText(sentence('not_saved'));
    await save.click();
    await expect(said).toHaveText(sentence('not_saved'));
    expect(asked).toBe(1);
  });
});

test.describe('the public pages', () => {
  test.use(signedOut);

  test('keep the few sentences they carry, and ask for no file', async ({ page }) => {
    const html = await (await page.request.get('/sign-in')).text();
    expect(html).toContain(sentence('sign_in_failed').slice(0, 20));
    expect(html).not.toContain('/error-words/');
  });
});
