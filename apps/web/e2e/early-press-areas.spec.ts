import type { Locator, Page } from '@playwright/test';
import { expect, hydrated, projectName, signedInAs, test } from './support/fixtures';
import { addressesOf, holdScripts, pressAtOnce, sentWith } from './support/held-scripts';
import { SALARY_SHEET_JOURNEY } from './support/salary-sheet';
import { SNAPSHOT_VENDORS, STOCK_JOURNEY } from './support/users';

// A slow line (docs/08-design-system.md §6) on one page of each area whose pages are new: a form
// filled and pressed twice before the page's scripts have arrived goes once, by itself, when they
// are here, and nothing that was typed stands in an address or a referrer. The count of stock is
// tried in stock-counts.spec.ts, whose hub it needs; the older pages in early-press.spec.ts.

/** The page's button of that name, of the header or, on a phone, of the bar at the foot. */
const button = (page: Page, name: string): Locator =>
  page.getByRole('main').getByRole('button', { name, exact: true }).filter({ visible: true });

/** Letters and figures of this run and project alone. */
const mark = () => `${projectName().replace('desktop-', '')} ${Date.now().toString(36)}`;

/** Opens a page whose scripts are held back; what it asks for from now on is written down. */
async function openSlowly(page: Page, address: string, word: string) {
  const addresses = addressesOf(page);
  const sent = sentWith(page, word);
  const letThrough = await holdScripts(page);
  await page.goto(address, { waitUntil: 'commit' });
  return {
    sent,
    letThrough,
    /** Presses twice, lets the scripts through, and sees that one press came of it. */
    async pressEarly(save: Locator) {
      await pressAtOnce(save, 2);
      await expect(save).toHaveAttribute('data-pressed-early', '');
      expect(sent).toHaveLength(0);
      letThrough();
    },
    /** What was typed stands in no address, and one post took it. */
    async sentOnce(...typed: string[]) {
      expect(sent).toHaveLength(1);
      for (const address of await addresses())
        for (const one of typed) expect(address).not.toContain(one);
    },
  };
}

test.describe('on a slow line, as the Executive', () => {
  test.use(signedInAs('executive'));

  test('a person is invited once (settings)', async ({ page }) => {
    test.slow();
    const name = `Early Invited ${mark()}`;
    const email = `early.${mark().replace(' ', '.')}@example.com`;
    const slow = await openSlowly(page, '/admin/users?invite=1', name);
    await page.getByLabel('Full name').fill(name);
    await page.getByLabel('Work email').fill(email);
    await page
      .getByLabel('Shakti Supreme', { exact: true })
      .selectOption({ label: 'Tele-Caller (Cold Calling)' });
    await slow.pressEarly(button(page, 'Send invitation'));
    await expect(page.getByText(`Invitation sent to ${email}.`)).toBeVisible();
    await slow.sentOnce('Early Invited', email, email.split('@')[0] ?? '');
  });

  test('a crew is saved once, though the page ticks its lead by itself (visits)', async ({
    page,
  }) => {
    test.slow();
    const name = `Early crew ${mark()}`;
    const slow = await openSlowly(page, '/projects/schedule/crews/new?company=1', name);
    await page.getByLabel('Name of the crew').fill(name);
    const lead = page.getByLabel('Who leads it');
    const first = await lead.locator('option').nth(1).textContent();
    await lead.selectOption({ index: 1 });
    await slow.pressEarly(button(page, 'Save the crew'));
    await expect(page.getByText('The crew is saved.')).toBeVisible();
    const mine = page.getByRole('link', { name: `Change ${name}` });
    await expect(mine).toHaveCount(1);
    await slow.sentOnce('Early crew', first ?? 'nobody');

    // The board is as it was before.
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await mine.click();
    await (await hydrated(page.getByRole('button', { name: `More for ${name}` }))).click();
    await page.getByRole('menuitem', { name: 'Archive the crew' }).click();
    await page
      .getByRole('alertdialog', { name: `Archive ${name}?` })
      .getByRole('button', { name: 'Archive the crew' })
      .click();
    await expect(page.getByText('The crew is archived.')).toBeVisible();
  });

  test('a limit of an assistant is saved once (the assistants)', async ({ page }) => {
    test.slow();
    const sent: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && (request.postData() ?? '').includes('dailySpendCapPaise'))
        sent.push(request.postData() ?? '');
    });
    const addresses = addressesOf(page);
    await page.goto('/admin/agents');
    // A phone shows the cards, and has the table's row beside them, hidden.
    const first = () =>
      page.locator('form:has(input[name="cap"])').filter({ visible: true }).first();
    const before = await first().locator('input').inputValue();
    // A limit no other project's run and no picture has.
    const limit = `4${String(100 + Math.floor(Math.random() * 900))}`;
    const letThrough = await holdScripts(page);
    await page.goto('/admin/agents', { waitUntil: 'commit' });
    await first().locator('input').fill(limit);
    await pressAtOnce(first().getByRole('button'), 2);
    expect(sent).toHaveLength(0);
    letThrough();
    try {
      await expect.poll(() => sent.length).toBe(1);
      expect(sent[0]).toContain(`${limit}00`);
      await expect(page.getByText(/^The spending limit of .+ is saved\.$/)).toBeVisible();
      for (const address of await addresses()) expect(address).not.toContain(limit);
    } finally {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await page.goto('/admin/agents');
      await first().locator('input').fill(before);
      await first().getByRole('button').click();
      await expect.poll(() => sent.length).toBe(2);
    }
  });

  test('a question typed early is asked once, and stands in no address (the assistants)', async ({
    page,
  }) => {
    test.slow();
    const question = `How many open leads are in each stage, early ${mark()}?`;
    const slow = await openSlowly(page, '/ask', question);
    await page.getByLabel('Your question').fill(question);
    // With an empty box nothing can be asked, so the server's button is off until the page hears.
    const ask = button(page, 'Ask');
    await expect(ask).toBeDisabled();
    slow.letThrough();
    await expect(ask).toBeEnabled();
    await ask.click();
    await expect(
      page.getByRole('region', { name: question }).getByRole('article').first(),
    ).toContainText(/has \d+ open leads/, { timeout: 45_000 });
    await expect(page).toHaveURL(/\/ask\?conversation=[0-9a-f-]{36}$/);
    await slow.sentOnce('How many', 'early');
  });
});

test.describe('on a slow line, as HR', () => {
  test.use(signedInAs('hrAdmin'));

  test('somebody joins the staff once, their day typed without dashes (people)', async ({
    page,
  }) => {
    test.slow();
    const name = `Early Joiner ${mark()}`;
    const { company } = SALARY_SHEET_JOURNEY.phone;
    const [year, month, day] = new Date(Date.now() - 18.5 * 3_600_000)
      .toISOString()
      .slice(0, 10)
      .split('-');
    await page.goto('/hr/people/new');
    const id = await page
      .getByLabel('Company', { exact: true })
      .locator('option', { hasText: company })
      .getAttribute('value');
    const slow = await openSlowly(page, `/hr/people/new?company=${id ?? ''}`, name);
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByLabel('Works under').selectOption({ label: 'Nobody' });
    await page.getByLabel('Shift', { exact: true }).selectOption({ label: 'No shift yet' });
    // As one types it when the page puts the dashes in.
    const joined = page.getByLabel('Joined on');
    await joined.fill(`${day ?? ''}${month ?? ''}${year ?? ''}`);
    await slow.pressEarly(button(page, 'Add the person'));
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    await slow.sentOnce('Early Joiner', `${day ?? ''}${month ?? ''}${year ?? ''}`);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.goto(`/hr/people?company=${id ?? ''}&q=${encodeURIComponent(name)}`);
    await expect(page.getByRole('link', { name, exact: true })).toHaveCount(1);
  });
});

test.describe('on a slow line, as the Inventory Manager', () => {
  test.use(signedInAs('inventoryManager'));

  test('a purchase order is changed once (purchasing)', async ({ page }) => {
    test.slow();
    await page.goto('/procurement/orders/new');
    const vendor = await hydrated(page.getByRole('combobox', { name: 'Vendor' }));
    await vendor.fill(SNAPSHOT_VENDORS.cables);
    await page
      .getByRole('option')
      .filter({ has: page.getByText(SNAPSHOT_VENDORS.cables, { exact: true }) })
      .click();
    await page.getByLabel('Deliver to').selectOption({ label: STOCK_JOURNEY.hub.name });
    await page.getByRole('combobox', { name: 'Add an item' }).fill('Solar cable 4 sq mm');
    await page.getByRole('option', { name: 'Solar cable 4 sq mm' }).click();
    await page.getByLabel('Quantity').fill('10');
    await page.getByLabel('Rate before GST').fill('72.50');
    await button(page, 'Save the draft').click();
    await expect(page.getByText('To approve', { exact: true }).first()).toBeVisible();
    await expect(page).toHaveURL(/\/procurement\/orders\/[0-9a-f-]{36}/);
    const order = new URL(page.url()).pathname;

    const note = `Early change ${mark()}`;
    const slow = await openSlowly(page, `${order}/edit`, note);
    await page.getByLabel('Quantity').fill('12');
    await page.getByLabel('Note to the vendor').fill(note);
    await slow.pressEarly(button(page, 'Save changes'));
    await expect(page).toHaveURL(new RegExp(`${order}$`));
    await expect(page.getByText(note)).toBeVisible();
    await expect(page.getByRole('main')).toContainText('12');
    await slow.sentOnce('Early change', '72.50');
  });
});
