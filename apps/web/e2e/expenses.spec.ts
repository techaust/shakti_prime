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

// A person's own claims under My work (docs/runs/phase7/vs-people.md points 14 and 15, PRD FIN-07).
// The seed puts Accounts, the journeys' office person, on company 1's staff list
// (`e2e/setup/expenses.ts`): she starts a claim, is told of everything it lacks before it can be
// sent, adds the receipt and sends it, then opens it to read it; a claim saved twice keeps the last
// change, under an address of its own; leaving a claim with something unsaved asks first, with no
// signal too; one left while it is being saved is in the list; and one changed elsewhere while it was
// open is shown before anything is saved over it. Each run's amount is its own, so the claim is
// found by its total on a database earlier runs used.

/**
 * An amount no other project of the run has, nor any run of the last eight hours: drawn from 800,
 * two projects had the same one about once in 270 runs, and the list then holds two such claims.
 */
function ownRupees(): number {
  const project = { 'desktop-light': 0, 'desktop-dark': 1, phone: 2 }[projectName()];
  return 10_000 + (Math.floor(Date.now() / 1000) % 29_000) * 3 + project;
}

const CLAIMS = 'Your claims, newest first';

test.describe('your claims', () => {
  test.use(signedInAs('accounts'));

  test('an office person sends a claim for approval once every spend has its receipt', async ({
    page,
  }) => {
    const rupees = ownRupees();
    const amount = `${String(rupees)}.50`;
    // The address of before leads here.
    await page.goto('/expenses');
    await expect(page).toHaveURL(/\/my-work\/claims$/);
    await expect(page.getByRole('heading', { name: 'My work', level: 1 })).toBeVisible();
    // The page's title streams in after its content; axe needs it (document-title).
    await expect(page).toHaveTitle(/^My claims · /);
    await expectNoAxeViolations(page);

    await page.getByRole('link', { name: 'New claim' }).filter({ visible: true }).click();
    await expect(page.getByRole('heading', { name: 'New claim', level: 1 })).toBeVisible();
    // The day spent is today, so the picture masks it.
    await snap(page, 'expenses-new-claim', { mask: [page.getByLabel('Day', { exact: true })] });

    // Sent with nothing on it: everything it lacks is said at once, and nothing is sent.
    const send = page.getByRole('button', { name: 'Send for approval' });
    await (await hydrated(send)).click();
    await expect(page.getByText('Type the amount in rupees, like 640 or 640.50.')).toBeVisible();
    await expect(page.getByText('Say what you bought or paid for.')).toBeVisible();
    await expect(page.getByText('3 things are missing. They are marked in red.')).toBeVisible();
    await expect(page.getByLabel('Amount in rupees')).toBeFocused();
    await expectNoAxeViolations(page);

    await page.getByText('Fuel', { exact: true }).click();
    await expect(page.getByRole('radio', { name: 'Fuel' })).toBeChecked();
    // A comma typed for the point is asked for again, never read as a hundred times the amount.
    await page.getByLabel('Amount in rupees').fill('640,50');
    await send.click();
    await expect(page.getByText('Write 640.50, with a point.')).toBeVisible();
    await expect(page.getByLabel('Amount in rupees')).toHaveValue('640,50');
    await page.getByLabel('Amount in rupees').fill(amount);
    await page.getByLabel('What did you buy or pay for?').fill('Diesel for the office generator');
    await send.click();
    await expect(
      page.getByText('Add a photo or PDF of the bill, so that the claim can be sent.'),
    ).toBeVisible();

    await page.locator('input[type="file"]').first().setInputFiles({
      name: 'Diesel bill.png',
      mimeType: 'image/png',
      buffer: solidPng(),
    });
    // The checks run in the app itself on this machine (no queue), then the uploader says so.
    await expect(page.getByText('Receipt added.')).toBeVisible({ timeout: 45_000 });
    await send.click();
    await expect(page.getByText('Claim sent for approval.')).toBeVisible();
    await expect(page).toHaveURL(/\/my-work\/claims$/);

    const row = rowOf(dataGrid(page, CLAIMS), `₹${rupees.toLocaleString('en-IN')}.50`);
    await expect(row).toContainText('Your manager has it since');
    await expectNoAxeViolations(page);

    // Sent, it still opens for its person: read, with its receipt, and nothing to change.
    await (await hydrated(row.getByRole('link', { name: /^Open the claim of / }))).click();
    await expect(page.getByRole('heading', { name: /^Claim of /, level: 1 })).toBeVisible();
    await expect(page.getByText('Diesel for the office generator').first()).toBeVisible();
    await expect(page.getByLabel('Amount in rupees')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Copy into a new claim' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.getByRole('link', { name: 'Your claims' }).click();
    await expect(page).toHaveURL(/\/my-work\/claims$/);
  });

  test('a claim saved twice keeps the last change, and opens again from its address', async ({
    page,
  }) => {
    const rupees = ownRupees();
    await page.goto('/my-work/claims/new');
    await (
      await hydrated(page.getByLabel('What did you buy or pay for?'))
    ).fill('Paper for the office printer');
    await page.getByLabel('Amount in rupees').fill('90');
    await page.getByRole('button', { name: 'Save for later' }).click();
    await expect(page.getByRole('heading', { name: 'Claim not sent yet', level: 1 })).toBeVisible();
    await expect(page).toHaveURL(/\/my-work\/claims\/[0-9a-f-]{36}$/);
    await page.getByLabel('Amount in rupees').fill(String(rupees));
    const saved = page.getByText('Claim saved. You can finish it later.');
    await expect(saved).toHaveCount(0, { timeout: 30_000 });
    await page.getByRole('button', { name: 'Save for later' }).click();
    await expect(saved).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Amount in rupees')).toHaveValue(new RegExp(`^${String(rupees)}`));
    await page.getByRole('link', { name: 'Your claims' }).click();
    const row = rowOf(dataGrid(page, CLAIMS), `₹${rupees.toLocaleString('en-IN')}.00`);
    await expect(row).toContainText('Not sent yet');
  });

  test('a claim changed elsewhere while it was open is shown, and never saved over unread', async ({
    page,
    context,
  }) => {
    const what = 'What did you buy or pay for?';
    const save = 'Save for later';
    await page.goto('/my-work/claims/new');
    await (await hydrated(page.getByLabel(what))).fill('Paper for the office printer');
    await page.getByLabel('Amount in rupees').fill('90');
    await page.getByRole('button', { name: save }).click();
    await expect(page).toHaveURL(/\/my-work\/claims\/[0-9a-f-]{36}$/);

    // The same person on another page, as their phone would.
    const other = await context.newPage();
    await other.goto(page.url());
    await (await hydrated(other.getByRole('button', { name: 'Add a spend' }))).click();
    await other.getByLabel(what).last().fill('Toll to Chomu');
    await other.getByLabel('Amount in rupees').last().fill('45');
    await other.getByRole('button', { name: save }).click();
    await expect(other.getByText('Claim saved. You can finish it later.')).toBeVisible();
    await other.close();

    await page.getByLabel('Amount in rupees').fill('120');
    await page.getByRole('button', { name: save }).click();
    const notice = page.getByRole('group', {
      name: 'This changed while it was open on your screen',
    });
    await expect(notice).toBeFocused();
    await expect(notice).toContainText('Toll to Chomu');
    await expect(page.getByLabel('Amount in rupees')).toHaveValue('120');
    await expectNoAxeViolations(page);

    await notice.getByRole('button', { name: 'Use what is there now' }).click();
    await expect(notice).toHaveCount(0);
    await expect(page.getByLabel(what).last()).toHaveValue('Toll to Chomu');
    await expect(page.getByLabel('Amount in rupees').first()).toHaveValue(/^90/);
    await page.getByLabel('Amount in rupees').first().fill('95');
    // The words of the first save may still stand, so the mark of what is unsaved tells this one.
    const unsaved = page.getByText('1 change not saved').filter({ visible: true });
    await expect(unsaved).toBeVisible();
    await page.getByRole('button', { name: save }).click();
    await expect(unsaved).toHaveCount(0);
    await expect(notice).toHaveCount(0);
    await page.reload();
    await expect(page.getByLabel(what)).toHaveCount(2);
    await expect(page.getByText('₹140.00')).toBeVisible();
  });

  test('leaving a claim with something unsaved asks first', async ({ page }) => {
    // Reached inside the app, so Back has a page of the app to go to.
    await page.goto('/my-work/claims');
    const start = page.getByRole('link', { name: 'New claim' }).filter({ visible: true });
    const form = page.getByRole('heading', { name: 'New claim', level: 1 });
    const back = page.getByRole('link', { name: 'Your claims' });
    const spent = page.getByLabel('What did you buy or pay for?');
    const question = page.getByRole('dialog', { name: 'Leave without saving?' });
    const keep = question.getByRole('button', { name: 'Keep editing' });
    const leave = question.getByRole('button', { name: 'Leave', exact: true });
    const begin = async () => {
      await (await hydrated(start)).click();
      await expect(form).toBeVisible();
      await expect(await hydrated(spent)).toHaveValue('');
    };

    // Nothing typed yet, so nothing to ask.
    await begin();
    await back.click();
    await expect(page).toHaveURL(/\/my-work\/claims$/);

    await begin();
    await spent.fill('Tea for the office');
    await back.click();
    await expect(question).toBeVisible();
    await expectNoAxeViolations(page);
    await keep.click();
    await expect(question).toHaveCount(0);
    await expect(spent).toHaveValue('Tea for the office');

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
    await page.locator('nav a[href="/home"]').filter({ visible: true }).first().click();
    await expect(question).toBeVisible();
    await keep.click();
    await expect(page).toHaveURL(/\/my-work\/claims\/new$/);
    await expect(spent).toHaveValue('Tea for the office');

    // Left by Back: the page before, and nothing is kept.
    await history.back();
    await leave.click();
    await expect(page).toHaveURL(/\/my-work\/claims$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Left by a link: that page.
    await begin();
    await spent.fill('Tea for the office');
    await back.click();
    await leave.click();
    await expect(page).toHaveURL(/\/my-work\/claims$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('Tea for the office')).toHaveCount(0);
  });

  test('with no signal the claim stays, and saving says so', async ({ page, context }) => {
    await page.goto('/my-work/claims/new');
    const spent = await hydrated(page.getByLabel('What did you buy or pay for?'));
    await spent.fill('Tea for the office');
    await page.getByLabel('Amount in rupees').fill('120');
    // The question's own code comes as the form opens, before it is asked.
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Save for later' }).click();
    await expect(page.getByRole('alert').filter({ hasText: /\w/ })).toBeVisible();
    await page.getByRole('link', { name: 'Your claims' }).click();
    const question = page.getByRole('dialog', { name: 'Leave without saving?' });
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(question).toHaveCount(0);
    await expect(spent).toHaveValue('Tea for the office');
    await context.setOffline(false);
  });

  test('left while it is being saved, the claim is saved and the person goes on', async ({
    page,
  }) => {
    // Paise of its own, since the claim saved twice above may take its sum in the same second.
    const rupees = ownRupees();
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.goto('/my-work/claims/new');
    await page.route('**/my-work/claims/new', async (route) => {
      if (route.request().method() === 'POST') await held;
      await route.continue();
    });
    const spent = page.getByLabel('What did you buy or pay for?');
    await (await hydrated(spent)).fill('Paper for the office printer');
    await page.getByLabel('Amount in rupees').fill(`${String(rupees)}.25`);
    await page.getByRole('button', { name: 'Save for later' }).click();
    await page.getByRole('link', { name: 'Your claims' }).click();
    await page
      .getByRole('dialog', { name: 'Leave without saving?' })
      .getByRole('button', { name: 'Leave', exact: true })
      .click();
    release();
    await expect(page.getByText('Claim saved. You can finish it later.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'My work', level: 1 })).toBeVisible();
    await expect(page).toHaveURL(/\/my-work\/claims$/);
    await expect(
      rowOf(dataGrid(page, CLAIMS), `₹${rupees.toLocaleString('en-IN')}.25`),
    ).toContainText('Not sent yet');
  });

  test('a spend taken off leaves the keyboard on the next one', async ({ page }) => {
    await page.goto('/my-work/claims/new');
    const add = await hydrated(page.getByRole('button', { name: 'Add a spend' }));
    await add.click();
    await add.click();
    await page.getByRole('button', { name: 'Remove spend 1' }).click();
    await expect(page.getByRole('button', { name: 'Remove spend 3' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Remove spend 1' })).toBeFocused();
    await page.getByRole('button', { name: 'Remove spend 1' }).click();
    // The one spend left is not taken off, so the keyboard goes to Add a spend.
    await expect(page.getByRole('button', { name: /^Remove spend/ })).toHaveCount(0);
    await expect(add).toBeFocused();
  });
});
