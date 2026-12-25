import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { pagesHaveNoScripts, pagesReadyWhenOpened } from './ready';
import { standInForTurnstile } from './turnstile';
import { storageStatePath, type ProjectName, type SignedInRole } from './users';

export { expect };
export { expectNoAxeViolations } from './axe';
export { savedMessagesGone, snap } from './snap';

/**
 * Playwright's `test`, whose every browser context serves the Turnstile stand-in (turnstile.ts).
 * A run against an environment with real Turnstile keys (staging, through E2E_BASE_URL) sets
 * E2E_REAL_TURNSTILE=1 and keeps Cloudflare's own widget.
 */
export const test = base.extend<object, object>({
  // Every page is ready for a person once `goto` or `reload` answers (ready.ts).
  browser: [
    async ({ browser }, provide) => {
      pagesReadyWhenOpened(browser);
      await provide(browser);
    },
    { scope: 'worker' },
  ],
  context: async ({ context, javaScriptEnabled }, provide) => {
    if (!javaScriptEnabled) pagesHaveNoScripts(context);
    if (process.env.E2E_REAL_TURNSTILE !== '1') await standInForTurnstile(context);
    await provide(context);
  },
  // `E2E_CPU_THROTTLE=6` slows the browser's own work six times, as a machine short of memory and
  // processors does: the way to reproduce a journey that fails only on a loaded machine (a click
  // before the page has hydrated, a wait that is too short).
  page: async ({ page }, provide) => {
    const rate = Number(process.env.E2E_CPU_THROTTLE ?? '1');
    if (rate > 1) {
      const session = await page.context().newCDPSession(page);
      await session.send('Emulation.setCPUThrottlingRate', { rate });
    }
    await provide(page);
  },
});

/** The running project (desktop light, desktop dark, phone), for the per-project people of the seed. */
export function projectName(): ProjectName {
  return base.info().project.name as ProjectName;
}

/** `test.use(signedInAs('teleCaller'))`: the specs of a describe block act as that role. */
export function signedInAs(role: SignedInRole): { storageState: string } {
  return { storageState: storageStatePath(role) };
}

/** A fresh visitor with no session, for the public screens. */
export const signedOut = { storageState: { cookies: [], origins: [] } };

/**
 * A data grid by its caption: the table on wider screens, the list of cards on a phone
 * (packages/ui/src/data-grid.tsx), whichever the project shows.
 */
export function dataGrid(page: Page, caption: string | RegExp): Locator {
  return page
    .getByRole('table', { name: caption })
    .or(page.getByRole('list', { name: caption }))
    .filter({ visible: true });
}

/**
 * A table by its caption, as `dataGrid` finds one: the table on wider screens, the list of cards
 * on a phone (`CardList`, docs/08-design-system.md §5).
 */
export const tableOrCards = dataGrid;

/** The row or card of a table or card list that holds `text`. */
export function rowOf(table: Locator, text: string | RegExp): Locator {
  return table.getByRole('row').or(table.getByRole('listitem')).filter({ hasText: text });
}

/**
 * Waits until React has taken over an element. Before that, a click on it does nothing; only the
 * press of a form's own button and what is typed are kept (`early-press.spec.ts`). On a machine
 * short of processors the gap between the page showing and the page working is seconds long. React
 * marks each host element it hydrates with an internal key (`__reactProps$...`), which is what this
 * waits for.
 */
export async function hydrated(locator: Locator): Promise<Locator> {
  await locator.waitFor();
  await expect
    .poll(() =>
      locator.evaluate((el) => Object.keys(el).some((key) => key.startsWith('__reactProps$'))),
    )
    .toBe(true);
  return locator;
}

/**
 * Opens `/voice` with a talk to be had. The stop-switch journey (`agents.spec.ts`) stops talks for
 * everyone while it opens one page, and another journey may open `/voice` in that moment, so the
 * page is loaded again until it offers the start.
 */
export async function openVoice(page: Page): Promise<Locator> {
  const start = page.getByRole('button', { name: 'Start talking' });
  await expect(async () => {
    await page.goto('/voice');
    await expect(start).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 45_000 });
  return hydrated(start);
}

/** Chooses one line of a More menu, by the menu's name. */
export async function chooseMore(page: Page, menu: string | RegExp, line: string): Promise<void> {
  await (
    await hydrated(
      page
        .getByRole('button', { name: menu, exact: typeof menu === 'string' })
        .filter({ visible: true })
        .first(),
    )
  ).click();
  await page.getByRole('menuitem', { name: line, exact: true }).click();
}

/**
 * Narrows the screen to one company through the company switcher, as a person with several
 * companies does, and waits until the screen shows it.
 */
export async function showCompany(page: Page, company: string): Promise<void> {
  await page.getByRole('button', { name: /^Showing .*\. Choose a company$/ }).click();
  await page.getByRole('menuitemradio', { name: company }).click();
  await expect(
    page.getByRole('button', { name: `Showing ${company}. Choose a company` }),
  ).toBeVisible({ timeout: 30_000 });
}

/** Opens the whole menu from the bar at a phone's foot, and gives back its sheet. */
export async function openPhoneMenu(page: Page): Promise<Locator> {
  await (
    await hydrated(
      page.getByRole('navigation', { name: 'Main screens' }).getByRole('button', { name: 'Menu' }),
    )
  ).click();
  const sheet = page.getByRole('dialog', { name: 'Menu' });
  await expect(sheet).toBeVisible();
  return sheet;
}

/**
 * The person's button: at the foot of the menu, which a phone shows only once it is opened. Its
 * name says whose account it is: "Your account: Neha Saini Tele-Caller (Cold Calling)".
 */
export async function accountButton(page: Page): Promise<Locator> {
  if (projectName() === 'phone') await openPhoneMenu(page);
  return hydrated(page.getByRole('button', { name: /^Your account: / }));
}
