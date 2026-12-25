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
    // The form guards itself, so it asks once more before what was typed is given up.
    const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
    await changeThisTab(question(page, SECOND), leave);
    await leave.getByRole('button', { name: 'Leave', exact: true }).click();
    await expect(shows(page, SECOND)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'New lead', level: 1 })).toBeVisible();
    await expect(page.getByLabel('Customer name')).toHaveValue('');
  });
});

/**
 * Follows the tab frame by frame, however often it is loaded again: whether a lead of the second
 * company ever stood under the first one's name, and whether a page waited for its company.
 */
async function watchNames(page: Page) {
  await page.addInitScript((first) => {
    const look = () => {
      const main = document.querySelector('main');
      const named = document.querySelector(`header [aria-label^="Showing ${first}"]`) !== null;
      // These two of the seed are the second company's alone, on the board and among those that need
      // attention.
      if (named && /Ramesh Choudhary \d{6}|Devki Nandan Sharma/.test(main?.innerText ?? '')) {
        sessionStorage.setItem('two names', 'seen');
      }
      if (main?.querySelector('[data-company-wait]')) sessionStorage.setItem('wait', 'seen');
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, FIRST);
  return (what: 'two names' | 'wait') =>
    page.evaluate((key) => sessionStorage.getItem(key) === 'seen', what);
}

const viewLink = (page: Page, name: 'List' | 'Board') =>
  page.getByRole('main').getByRole('link', { name, exact: true });
const LIST = /\/leads(\?.*)?$/;
/** The second company's lead, which `watchNames()` looks for under the first one's name. */
const secondLead = (page: Page) =>
  page
    .getByRole('main')
    .getByText(/Ramesh Choudhary \d{6}|Devki Nandan Sharma/)
    .filter({ visible: true })
    .first();

test.describe('a page that comes for the company of the other tab', () => {
  // An Executive sees every lead; a team lead only their team's, which is none in the second company.
  test.use(signedInAs('executive'));

  /** This tab shows the first company and knows nothing of the other tab, which chose the second. */
  async function behind(page: Page, other: Page) {
    await deaf(page);
    const seen = await watchNames(page);
    await page.goto('/leads');
    await showCompany(page, FIRST);
    await page.goto('/leads/board');
    await hydrated(viewLink(page, 'List'));
    await page.waitForLoadState('networkidle');
    await other.goto('/leads');
    await showCompany(other, SECOND);
    await expect(shows(page, FIRST)).toBeVisible();
    return seen;
  }

  test('is not shown under the name of the old one: the tab follows', async ({ page, context }) => {
    const seen = await behind(page, await context.newPage());
    await viewLink(page, 'List').click();
    await expect(shows(page, SECOND)).toBeVisible();
    await expect(page).toHaveURL(LIST);
    await expect(secondLead(page)).toBeVisible();
    expect(await seen('two names')).toBe(false);
    expect(await seen('wait')).toBe(true);

    // Back, to a page this tab had read for the first company, and forward again.
    await page.goBack();
    await expect(page).toHaveURL(/\/leads\/board/);
    await expect(viewLink(page, 'Board')).toHaveAttribute('aria-current', 'page');
    await expect(shows(page, SECOND)).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL(LIST);
    await expect(secondLead(page)).toBeVisible();
    await expect(shows(page, SECOND)).toBeVisible();
    expect(await seen('two names')).toBe(false);
  });

  test('is not shown on a slow line either, however long the way there takes', async ({
    page,
    context,
  }) => {
    test.slow();
    const seen = await behind(page, await context.newPage());
    await page.route(/\/leads(\?|$)/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2_500));
      await route.continue();
    });
    await viewLink(page, 'List').click();
    await expect(shows(page, SECOND)).toBeVisible({ timeout: 30_000 });
    await expect(secondLead(page)).toBeVisible();
    expect(await seen('two names')).toBe(false);
  });

  test('comes once the signal is back, when the change was heard without one', async ({
    page,
    context,
  }) => {
    const seen = await watchNames(page);
    await page.goto('/leads');
    await showCompany(page, FIRST);
    await page.goto('/leads');
    await hydrated(viewLink(page, 'Board'));
    await page.waitForLoadState('networkidle');
    // This tab's own questions to the server get no answer; the other tab's do.
    let asked = 0;
    await page.route('**/leads', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      asked += 1;
      return route.abort();
    });
    const other = await context.newPage();
    await other.goto('/leads');
    await showCompany(other, SECOND);
    await expect.poll(() => asked).toBeGreaterThan(0);
    await expect(shows(page, FIRST)).toBeVisible();
    await page.unroute('**/leads');
    await page.evaluate(() => {
      window.dispatchEvent(new Event('online'));
    });
    await expect(shows(page, SECOND)).toBeVisible();
    expect(await seen('two names')).toBe(false);
  });
});

test('an ordinary press of a link waits for nothing and loads no page again', async ({
  browser,
}) => {
  // Somebody of two companies, and somebody of one.
  for (const role of ['teamLead', 'gm'] as const) {
    const context = await browser.newContext(signedInAs(role));
    const page = await context.newPage();
    const seen = await watchNames(page);
    await page.goto('/leads');
    await hydrated(viewLink(page, 'Board'));
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-same-page', '');
    });
    for (const [name, at] of [
      ['Board', /\/leads\/board/],
      ['List', LIST],
      ['Board', /\/leads\/board/],
    ] as const) {
      await viewLink(page, name).click();
      await expect(page).toHaveURL(at);
      await expect(viewLink(page, name)).toHaveAttribute('aria-current', 'page');
    }
    await page.goBack();
    await expect(page).toHaveURL(/\/leads(\?.*)?$/);
    await expect(viewLink(page, 'List')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('html[data-same-page]')).toHaveCount(1);
    expect(await seen('wait')).toBe(false);
    await context.close();
  }
});

test.describe('a file on its way', () => {
  test.use(signedInAs('executive'));

  test('is work in hand: the tab asks, and the file arrives', async ({ page, context }) => {
    test.slow();
    await page.goto('/imports/new?kind=leads');
    await showCompany(page, FIRST);
    await page.goto('/imports/new?kind=leads');
    let send: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      send = resolve;
    });
    await page.route('**/*', async (route) => {
      if (route.request().method() === 'PUT') await held;
      await route.continue();
    });
    const input = await hydrated(page.locator('input[type="file"]'));
    const name = `two-tabs-${String(Date.now())}.csv`;
    await input.setInputFiles({
      name,
      mimeType: 'text/csv',
      buffer: Buffer.from(`Name,Mobile,Village\nGeeta Devi,9${name.slice(-13, -4)},Ajmer\n`),
    });
    await expect(page.getByRole('progressbar')).toBeVisible();

    const other = await context.newPage();
    await other.goto('/leads');
    await showCompany(other, SECOND);
    const asks = question(page, SECOND);
    await expect(asks).toBeVisible();
    await asks.getByRole('button', { name: 'Go on here' }).click();
    await expect(asks).toBeHidden();
    await expect(page.getByRole('progressbar')).toBeVisible();
    send();
    await expect(shows(page, FIRST)).toBeVisible();
    await expect(page.getByRole('progressbar')).toHaveCount(0);
    await expect(page.getByText(/^Uploaded\.|^Checking|^Import of /).first()).toBeVisible();
  });
});

test.describe('a question to the assistant', () => {
  test.use(signedInAs('executive'));

  test('refused in a tab that did not hear leads to the way on', async ({ page, context }) => {
    await deaf(page);
    await page.goto('/ask');
    await showCompany(page, FIRST);
    await page.goto('/ask');
    const box = await hydrated(page.getByLabel('Your question'));
    await box.fill('How many open leads are there?');
    const other = await context.newPage();
    await other.goto('/leads');
    await showCompany(other, SECOND);
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    const asks = question(page, SECOND);
    await expect(asks).toBeVisible();
    await expect(page.getByText(CHANGED)).toBeVisible();
    await expect(box).toHaveValue('How many open leads are there?');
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
    // A role is changed with every company in view alone, so here it is only read, as it was.
    await expect(page.getByLabel('See leads')).toHaveCount(0);
    await expect(
      page.getByRole('main').getByText('To change it, choose All companies', { exact: false }),
    ).toBeVisible();
    await showCompany(page, 'All companies');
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
    const link = page.getByRole('main').getByRole('link', { name: 'New lead' });
    await expect(link).toBeVisible();
    // What keeps the page comes right after it.
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    await link.click();
    // The page's own band says that there is none; the link says only what becomes of it.
    const kept = page.getByText('This page stays as it is.', { exact: false });
    await expect(kept).toBeVisible();
    await expect(page.getByText('There is no signal', { exact: true })).toHaveCount(1);
    await expect(page.getByText('You have no signal.').filter({ visible: true })).toHaveCount(0);
    // So do the filters, which hold what is chosen meanwhile.
    await page.getByLabel('Name, village or last digits').fill('Ramesh');
    await expect(page.getByText('The list stays as it is', { exact: false })).toBeVisible();
    await expect(page.getByText('You have no signal.').filter({ visible: true })).toHaveCount(0);
    await page.getByLabel('Name, village or last digits').fill('');
    await expect(page).toHaveURL(/\/leads(\?.*)?$/);
    await expect(page.getByRole('heading', { name: 'Leads', level: 1 })).toBeVisible();
    // The search box goes by itself, with no link to hold.
    await context.setOffline(false);
    const openBox = page.getByRole('button', { name: 'Find a customer, order or screen' }).first();
    await openBox.click();
    const typed = page.getByRole('dialog').getByRole('combobox');
    await typed.fill('Customers');
    await expect(page.getByRole('option', { name: 'Customers', exact: true })).toBeVisible();
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    await context.setOffline(true);
    await page.getByRole('option', { name: 'Customers', exact: true }).click();
    await expect(kept).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Leads', level: 1 })).toBeVisible();
    await context.setOffline(false);
    await link.click();
    await expect(page).toHaveURL(/\/leads\/new/);
  });
});
