import { browserHistory } from './support/browser-history';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { solidPng } from './support/png';

// F4's My expenses on the web (docs/03-roadmap-appendix/phase4.md §8.5, PRD FIN-07). The seed puts
// Accounts, the journeys' office person, on company 1's staff list (`e2e/setup/expenses.ts`): she
// starts a claim, is refused when she sends it for approval before its receipt is added, adds the
// receipt and sends it, then opens it to read it; a claim saved twice keeps the last change; leaving a claim with
// something unsaved asks first, with no signal too; and an answer that comes late leaves alone the
// claim opened since. Each run's amount is its own, so the claim is found by its total on
// a database earlier runs used.

/**
 * An amount no other project of the run has, nor any run of the last eight hours: drawn from 800,
 * two projects had the same one about once in 270 runs, and the list then holds two such claims.
 */
function ownRupees(): number {
  const project = { 'desktop-light': 0, 'desktop-dark': 1, phone: 2 }[projectName()];
  return 10_000 + (Math.floor(Date.now() / 1000) % 29_000) * 3 + project;
}

test.describe('My expenses', () => {
  test.use(signedInAs('accounts'));

  test('an office person sends a claim for approval once every spend has its receipt', async ({
    page,
  }) => {
    const rupees = ownRupees();
    const amount = `${String(rupees)}.50`;
    await page.goto('/expenses');
    await expect(page.getByRole('heading', { name: 'My expenses', level: 1 })).toBeVisible();
    // The page's title streams in after its content; axe needs it (document-title).
    await expect(page).toHaveTitle(/^My expenses · /);
    await expectNoAxeViolations(page);

    await (await hydrated(page.getByRole('button', { name: 'New claim' }))).click();
    await expect(page.getByRole('heading', { name: 'New expense claim' })).toBeVisible();
    // The day spent is today, so the picture masks it.
    await snap(page, 'expenses-new-claim', { mask: [page.getByLabel('Day spent')] });
    await page.getByLabel('What was it for?').selectOption('fuel');
    await page.getByLabel('Amount in rupees').fill(amount);
    await page.getByLabel('What you bought or paid for').fill('Diesel for the office generator');

    // Sent with no receipt: the claim is kept as a draft and the office refuses to send it.
    await page.getByRole('button', { name: 'Send for approval' }).click();
    await expect(
      page.getByText('Add a receipt photo for every line before you submit the claim.'),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    await page.locator('input[type="file"]').first().setInputFiles({
      name: 'Diesel bill.png',
      mimeType: 'image/png',
      buffer: solidPng(),
    });
    // The checks run in the app itself on this machine (no queue), then the uploader says so.
    await expect(page.getByText('Receipt added.')).toBeVisible({ timeout: 45_000 });
    await page.getByRole('button', { name: 'Send for approval' }).click();
    await expect(page.getByText('Claim sent for approval.')).toBeVisible();

    const grid = dataGrid(page, 'Your expense claims, newest first');
    const row = rowOf(grid, `₹${rupees.toLocaleString('en-IN')}.50`);
    await expect(row.getByText('Waiting for approval')).toBeVisible();
    await expectNoAxeViolations(page);

    // Sent, it still opens for its person: read, with its receipt, and nothing to change.
    const open = row.getByRole('button', { name: /^Open the claim started on / });
    await open.click();
    const heading = page.getByRole('heading', { name: /^Claim started on / });
    await expect(heading).toBeFocused();
    const spends = dataGrid(page, 'Spends on this claim');
    await expect(spends.getByText('Diesel for the office generator')).toBeVisible();
    await expect(
      spends.getByRole('button', { name: /^Open receipt for Diesel for the office generator/ }),
    ).toBeVisible();
    await expect(page.getByLabel('Amount in rupees')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Copy to a new claim' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Back to your claims' }).click();
    await expect(open).toBeFocused();
  });

  test('a claim saved twice keeps the last change', async ({ page }) => {
    const rupees = ownRupees();
    await page.goto('/expenses');
    await (await hydrated(page.getByRole('button', { name: 'New claim' }))).click();
    await expect(page.getByRole('heading', { name: 'New expense claim' })).toBeFocused();
    await page.getByLabel('What you bought or paid for').fill('Paper for the office printer');
    await page.getByLabel('Amount in rupees').fill('90');
    await page.getByRole('button', { name: 'Save for later' }).click();
    await expect(page.getByRole('heading', { name: 'Expense claim not sent yet' })).toBeVisible();
    await page.getByLabel('Amount in rupees').fill(String(rupees));
    const saved = page.getByText('Claim saved. You can finish it later.');
    await expect(saved).toHaveCount(0, { timeout: 30_000 });
    await page.getByRole('button', { name: 'Save for later' }).click();
    await expect(saved).toBeVisible();
    await page.getByRole('button', { name: 'Back to your claims' }).click();
    const grid = dataGrid(page, 'Your expense claims, newest first');
    await expect(rowOf(grid, `₹${rupees.toLocaleString('en-IN')}.00`)).toBeVisible();
  });

  test('leaving a claim with something unsaved asks first', async ({ page }) => {
    // A phone's entries are in its menu, which closes as one is pressed.
    const goTo = async (href: '/home' | '/expenses') => {
      if (projectName() === 'phone') {
        await (await hydrated(page.getByRole('button', { name: 'Open menu' }))).click();
      }
      const entry = page.locator(`nav a[href="${href}"]`).filter({ visible: true });
      await (await hydrated(entry)).click();
    };
    // Reached inside the app, so Back has a page of the app to go to.
    await page.goto('/home');
    await goTo('/expenses');
    const start = await hydrated(page.getByRole('button', { name: 'New claim' }));
    const form = page.getByRole('heading', { name: 'New expense claim' });
    const back = page.getByRole('button', { name: 'Back to your claims' });
    const spent = page.getByLabel('What you bought or paid for');
    const question = page.getByRole('dialog', { name: 'Leave without saving?' });
    const keep = question.getByRole('button', { name: 'Keep editing' });
    const leave = question.getByRole('button', { name: 'Leave', exact: true });

    // Nothing typed yet, so nothing to ask.
    await start.click();
    await expect(form).toBeFocused();
    await back.click();
    await expect(start).toBeFocused();

    await start.click();
    await spent.fill('Tea for the office');
    await back.click();
    await expect(question).toBeVisible();
    await expectNoAxeViolations(page);
    await keep.click();
    await expect(back).toBeFocused();
    await expect(spent).toHaveValue('Tea for the office');

    // Left by its own button: the person's claims, with nothing kept.
    await back.click();
    await leave.click();
    await expect(page.getByRole('heading', { name: 'Your claims' })).toBeVisible();
    await expect(start).toBeFocused();
    await start.click();
    await expect(spent).toHaveValue('');
    await spent.fill('Tea for the office');

    // The browser's Back asks too, each time, and so do a reload and a link of the app.
    const history = await browserHistory(page);
    for (let i = 0; i < 2; i += 1) {
      await history.back();
      await expect(question).toBeVisible();
      await keep.click();
      await expect(question).toHaveCount(0);
      await expect(spent).toHaveValue('Tea for the office');
    }
    let asked = 0;
    page.once('dialog', (dialog) => {
      asked += 1;
      void dialog.dismiss();
    });
    await page.evaluate(() => {
      window.location.reload();
    });
    await expect.poll(() => asked).toBe(1);
    await expect(spent).toHaveValue('Tea for the office');
    await goTo('/home');
    await expect(question).toBeVisible();
    await keep.click();
    await expect(page).toHaveURL(/\/expenses$/);
    await expect(spent).toHaveValue('Tea for the office');

    // Left by Back: the page before, and nothing is kept.
    await history.back();
    await leave.click();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await goTo('/expenses');

    // Left by a link: that page.
    await (await hydrated(start)).click();
    await expect(spent).toHaveValue('');
    await spent.fill('Tea for the office');
    await goTo('/home');
    await leave.click();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.goto('/expenses');
    await expect(page.getByRole('heading', { name: 'Your claims' })).toBeVisible();
    await expect(page.getByText('Tea for the office')).toHaveCount(0);
  });

  test('leaving asks with no signal too, and the claim stays', async ({ page, context }) => {
    await page.goto('/expenses');
    await (await hydrated(page.getByRole('button', { name: 'New claim' }))).click();
    const spent = page.getByLabel('What you bought or paid for');
    await spent.fill('Tea for the office');
    // The question's own code comes as the form opens, before it is asked.
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Back to your claims' }).click();
    const question = page.getByRole('dialog', { name: 'Leave without saving?' });
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(question).toHaveCount(0);
    await expect(spent).toHaveValue('Tea for the office');
    await context.setOffline(false);
  });

  test('an answer that comes late leaves alone the claim opened since', async ({ page }) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.goto('/expenses');
    const start = await hydrated(page.getByRole('button', { name: 'New claim' }));
    await page.route('**/expenses', async (route) => {
      if (route.request().method() === 'POST') await held;
      await route.continue();
    });
    const spent = page.getByLabel('What you bought or paid for');
    await start.click();
    await spent.fill('Paper for the office printer');
    await page.getByLabel('Amount in rupees').fill('90');
    await page.getByRole('button', { name: 'Save for later' }).click();
    await page.getByRole('button', { name: 'Back to your claims' }).click();
    await page
      .getByRole('dialog', { name: 'Leave without saving?' })
      .getByRole('button', { name: 'Leave', exact: true })
      .click();
    await start.click();
    await spent.fill('Tea for the office');
    release();
    await expect(page.getByText('Claim saved. You can finish it later.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'New expense claim' })).toBeVisible();
    await expect(spent).toHaveValue('Tea for the office');
  });

  test('a spend taken off leaves the keyboard on the next one', async ({ page }) => {
    await page.goto('/expenses');
    await (await hydrated(page.getByRole('button', { name: 'New claim' }))).click();
    await page.getByRole('button', { name: 'Add a spend' }).click();
    await page.getByRole('button', { name: 'Remove spend 1' }).click();
    await expect(page.getByRole('button', { name: 'Remove spend 2' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Remove spend 1' })).toBeFocused();
    await page.getByRole('button', { name: 'Remove spend 1' }).click();
    await expect(page.getByRole('button', { name: 'Add a spend' })).toBeFocused();
  });
});
