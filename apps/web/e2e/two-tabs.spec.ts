import type { Locator, Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  showCompany,
  signedInAs,
  test,
} from './support/fixtures';

// One browser, two tabs, two companies (docs/07-security.md §3.1): the company in view is a cookie
// every tab shares, so a form opened for one company never saves into the one another tab chose
// since. A tab with nothing in hand follows the other one; a tab with work in hand asks first
// (docs/08-design-system.md §5). And a link pressed with no signal, which leaves the page as it is.

const FIRST = 'Shakti Supreme';
const SECOND = 'Shakti Motor Pumps';
const CHANGED = 'This was opened for a company you are not viewing now.';

/** The company a tab names in its top bar. */
const shows = (page: Page, company: string) =>
  page.getByRole('button', { name: `Showing ${company}. Choose a company` });

/** What a tab with work in hand asks when another one has changed the company. */
const question = (page: Page, company: string) =>
  page.getByRole('alertdialog', { name: `Another tab now shows ${company}` });

/**
 * Presses "Change this tab" until it is taken, which shows `then`: a press in the question's first
 * moment is not taken as meant for it, since it may have been on its way before.
 */
const changeThisTab = (asks: Locator, then: Locator) =>
  expect(async () => {
    if (await then.isVisible()) return;
    await asks.getByRole('button', { name: 'Change this tab' }).click({ timeout: 1_000 });
    await expect(then).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });

/** A tab that hears nothing from the others, as one the browser put to sleep. */
const deaf = (page: Page) =>
  page.addInitScript(() => {
    Reflect.deleteProperty(window, 'BroadcastChannel');
  });

/** The tab comes back to the front. */
const wakes = (page: Page) =>
  page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });

/** The help panel by its key, which every width has; pressed until the screen's code hears it. */
async function openHelp(page: Page) {
  const panel = page.getByRole('dialog', { name: 'Leads' });
  await expect(async () => {
    await page.locator('body').press('?');
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  return panel;
}

test.describe('two tabs in two companies', () => {
  test.use(signedInAs('teamLead'));

  test('a tab with nothing in hand follows the other one', async ({ page, context }) => {
    await page.goto('/leads');
    await showCompany(page, FIRST);
    const other = await context.newPage();
    await other.goto('/leads');
    await expect(shows(other, FIRST)).toBeVisible();
    // Looking for something is no work in hand.
    await page.goto('/leads?stage=new');
    await showCompany(other, SECOND);
    await expect(shows(page, SECOND)).toBeVisible();
    await expect(page).toHaveURL(/\/leads\?stage=new$/);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    // And the other way round.
    await showCompany(page, 'All companies');
    await expect(shows(other, 'All companies')).toBeVisible();
  });

  test('a tab that follows on the same page stays where the person was reading', async ({
    page,
    context,
  }) => {
    await page.goto('/leads');
    await showCompany(page, FIRST);
    await page.setViewportSize({ width: 400, height: 400 });
    await page.goto('/leads');
    await expect(page.getByRole('heading', { name: 'Leads', level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    const down = () => page.evaluate(() => window.scrollY);
    await page.evaluate(() => {
      window.scrollTo(0, 200);
    });
    expect(await down()).toBe(200);
    const other = await context.newPage();
    await other.goto('/leads');
    await showCompany(other, SECOND);
    await expect(shows(page, SECOND)).toBeVisible();
    await expect.poll(down).toBe(200);
  });

  test('a tab that slept follows when it comes back, and asks when something is typed', async ({
    page,
    context,
  }) => {
    await deaf(page);
    await page.goto('/leads');
    await showCompany(page, FIRST);
    const other = await context.newPage();
    await other.goto('/leads');
    await showCompany(other, SECOND);
    await expect(shows(page, FIRST)).toBeVisible();
    await wakes(page);
    await expect(shows(page, SECOND)).toBeVisible();

    await page.goto('/leads/new');
    await (await hydrated(page.getByLabel('Customer name'))).fill('Mohan Lal');
    await showCompany(other, FIRST);
    await wakes(page);
    await expect(question(page, FIRST)).toContainText(`This tab still shows ${SECOND}`);
  });

  test('work in hand stays, and brings its own company back for both tabs', async ({
    page,
    context,
  }) => {
    await page.goto('/leads');
    await showCompany(page, FIRST);
    await page.goto('/leads/new');
    const name = await hydrated(page.getByLabel('Customer name'));
    await name.fill('Mohan Lal');

    const other = await context.newPage();
    await other.goto('/leads');
    await showCompany(other, SECOND);
    const asks = question(page, SECOND);
    await expect(asks).toBeVisible();
    await expect(asks).toContainText(`This tab still shows ${FIRST}`);
    await expect(asks.getByRole('button', { name: 'Go on here' })).toBeFocused();
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
    await asks.getByRole('button', { name: 'Go on here' }).click();
    await expect(asks).toBeHidden();
    await expect(name).toHaveValue('Mohan Lal');
    await expect(shows(page, FIRST)).toBeVisible();
    // The other tab had nothing in hand, so it comes along.
    await expect(shows(other, FIRST)).toBeVisible();
  });

  test('the question waits until the person has stopped typing', async ({ page, context }) => {
    await page.goto('/leads');
    await showCompany(page, FIRST);
    await page.goto('/leads/new');
    const name = await hydrated(page.getByLabel('Customer name'));
    const other = await context.newPage();
    await other.goto('/leads');
    const words = 'Mohan Lal of Bikaner, his brother and their neighbour';
    // Typed all the while the other tab changes. A question in the middle would take the rest.
    await Promise.all([name.pressSequentially(words, { delay: 100 }), showCompany(other, SECOND)]);
    await expect(name).toHaveValue(words);
    await expect(question(page, SECOND)).toBeVisible();
    await expect(name).toHaveValue(words);
  });

  test('work in hand is given up when the person changes this tab too', async ({
    page,
    context,
  }) => {
    await page.goto('/leads');
    await showCompany(page, FIRST);
    await page.goto('/leads/new');
    await (await hydrated(page.getByLabel('Customer name'))).fill('Mohan Lal');
    const other = await context.newPage();
    await other.goto('/leads');
    await showCompany(other, SECOND);
    await expect(question(page, SECOND)).toBeVisible();
    await changeThisTab(question(page, SECOND), shows(page, SECOND));
    await expect(page.getByRole('heading', { name: 'Add a lead', level: 1 })).toBeVisible();
    await expect(page.getByLabel('Customer name')).toHaveValue('');
  });
});

test.describe('the help panel over two companies', () => {
  // Not the person of `help.spec.ts`: each may send only so much feedback a day.
  test.use(signedInAs('executive'));

  test('feedback written for one company is not sent to the other, and stays in its box', async ({
    page,
    context,
  }) => {
    const words = `Two tabs ${String(Date.now())}`;
    // It has not heard of the other tab's choice when the person presses Send.
    await deaf(page);
    await page.goto('/leads');
    await showCompany(page, FIRST);
    await page.goto('/leads');
    const panel = await openHelp(page);
    await panel.getByLabel('Your feedback').fill(words);

    const other = await context.newPage();
    await other.goto('/leads');
    await showCompany(other, SECOND);

    await panel.getByRole('button', { name: 'Send feedback' }).click();
    const asks = question(page, SECOND);
    await expect(asks).toBeVisible();
    // Escape goes on here as well: it keeps what is in hand. One in the first moment does nothing.
    await expect(async () => {
      if (await asks.isVisible()) await page.keyboard.press('Escape');
      await expect(asks).toBeHidden({ timeout: 3_000 });
    }).toPass({ timeout: 15_000 });
    await expect(panel.getByText(CHANGED)).toBeVisible();
    await expect(panel.getByLabel('Your feedback')).toHaveValue(words);

    // Back in its own company, the same press sends it.
    await panel.getByRole('button', { name: 'Send feedback' }).click();
    await expect(page.getByText('Thank you. Your feedback was sent')).toBeVisible();
    // A tab that hears nothing tells nothing either: the other one finds out at the front.
    await wakes(other);
    await expect(shows(other, FIRST)).toBeVisible();
  });

  test('a change of company in the tab itself opens its forms again for that company', async ({
    page,
  }) => {
    await page.goto('/leads/new');
    await showCompany(page, FIRST);
    // The page's own form, and the shell around it, which outlives a page: each is drawn afresh, so
    // what is saved next is of the company now shown.
    const marked = page.locator('[data-two-tabs]');
    await page
      .locator('main form')
      .first()
      .evaluate((form) => {
        form.setAttribute('data-two-tabs', 'form');
      });
    await expect(marked).toHaveCount(1);
    await showCompany(page, SECOND);
    await expect(marked).toHaveCount(0);

    await page.goto('/leads');
    const panel = await openHelp(page);
    await panel.getByLabel('Your feedback').fill(`One tab ${String(Date.now())}`);
    await panel.getByRole('button', { name: 'Send feedback' }).click();
    await expect(page.getByText('Thank you. Your feedback was sent')).toBeVisible();
  });
});

test.describe('work a page guards itself', () => {
  test.use(signedInAs('executive'));

  test('is asked about before the tab changes too', async ({ page, context }) => {
    await page.goto('/admin/roles/store_manager');
    const leads = await hydrated(page.getByLabel('See leads'));
    const before = await leads.inputValue();
    await leads.selectOption(before === 'none' ? 'own' : 'none');
    await expect(page.getByRole('button', { name: 'Undo changes' })).toBeEnabled();

    const other = await context.newPage();
    await other.goto('/admin/users');
    await showCompany(other, SECOND);
    const asks = question(page, SECOND);
    const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
    await expect(asks).toBeVisible();
    await changeThisTab(asks, leave);
    await leave.getByRole('button', { name: 'Keep editing' }).click();
    await expect(leave).toBeHidden();
    // Nothing is decided yet, and nothing lost.
    await expect(asks).toBeVisible();
    await asks.getByRole('button', { name: 'Change this tab' }).click();
    await leave.getByRole('button', { name: 'Leave', exact: true }).click();
    await expect(shows(page, SECOND)).toBeVisible();
    await expect(page.getByLabel('See leads')).toHaveValue(before);
  });
});

test.describe('a file opened after the sign-in ended', () => {
  test.use(signedInAs('hrAdmin'));

  test('leads to the sign-in page, never to an empty one', async ({ page, context }) => {
    // The browser still sends its cookie, but no session is behind it.
    const session = (await context.cookies()).find((c) => c.name.includes('session'));
    expect(session).toBeDefined();
    if (session === undefined) return;
    await context.addCookies([{ ...session, value: 'ended-session' }]);
    await page.goto(
      '/hr/salary-sheets/2026-09/file?company=1&sheet=0190a0b0-0000-7000-8000-000000000001',
    );
    await page.waitForURL(
      '**/sign-in?reason=session_ended&returnTo=%2Fhr%2Fsalary-sheets%2F2026-09',
    );
    await expect(page.getByText('You were signed out', { exact: true })).toBeVisible();
    await page.goto('/procurement/orders/0190a0b0-0000-7000-8000-000000000001/pdf?download=1');
    await page.waitForURL('**/sign-in?reason=session_ended&returnTo=%2Fprocurement%2Forders%2F**');
  });
});

test.describe('a link with no signal', () => {
  test.use(signedInAs('teamLead'));

  test('leaves the page and says so, and works again with a signal', async ({ page, context }) => {
    await page.goto('/leads');
    await expect(page.getByRole('heading', { name: 'Leads', level: 1 })).toBeVisible();
    const link = page.getByRole('main').getByRole('link', { name: 'Add lead' });
    await expect(link).toBeVisible();
    // What keeps the page comes right after it.
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    await link.click();
    await expect(page.getByText('You have no signal.')).toBeVisible();
    await expect(page).toHaveURL(/\/leads(\?.*)?$/);
    await expect(page.getByRole('heading', { name: 'Leads', level: 1 })).toBeVisible();
    await context.setOffline(false);
    await link.click();
    await expect(page).toHaveURL(/\/leads\/new/);
  });
});
