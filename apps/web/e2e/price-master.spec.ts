import type { Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import {
  QUOTE_TIER,
  SEND_AGAIN_COMPANY,
  SIZING_AGENT,
  SNAPSHOT_COMPANY,
  storageStatePath,
} from './support/users';

// Prices and items (docs/01-blueprint.md §8.3): what each item sells for, one item, the price
// lists and one typed down. The pictures come first and hold the rows of the snapshot company that
// only the seed makes; the journeys after them set prices no other journey reads, on a list of
// their own that ends withdrawn. In order, in one worker, so that no draft stands in a picture.
test.describe.configure({ mode: 'default' });

/** The seeded items of the pictures and of the typing: found by these words. */
const CABLES = 'sq mm';
const CABLE = 'Solar cable 4 sq mm';

/** The day a journey's own list starts: far off, and another for each project. */
const STARTS = { 'desktop-light': '01-01-2091', 'desktop-dark': '01-01-2092', phone: '01-01-2093' };

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { name, level: 1 });

/** Opens an item of the list by its name, from the search box as a person does. */
async function openItem(page: Page, base: '/price-master' | '/catalogue', name: string) {
  await page.goto(base);
  await (await hydrated(page.getByRole('searchbox', { name: 'Find an item' }))).fill(name);
  await expect(page).toHaveURL(/[?&]q=/);
  await page.getByRole('link', { name, exact: true }).filter({ visible: true }).click();
  await expect(heading(page, name)).toBeVisible();
}

/** How many pixels of the page lie past the right edge of the screen: none does. */
const widerThanScreen = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** How far each name of two lines or more runs into the line under it, in pixels: none does. */
const nameOverlaps = (page: Page) =>
  page.locator('a[data-opens-row]:visible').evaluateAll((links) =>
    links.flatMap((link) => {
      const textOf = (node: Element) => {
        const text = document.createRange();
        text.selectNodeContents(node);
        return text;
      };
      const under = link.nextElementSibling;
      if (under === null || textOf(link).getClientRects().length < 2) return [];
      const overlap =
        textOf(link).getBoundingClientRect().bottom - under.getBoundingClientRect().top;
      return [Math.max(0, Math.round(overlap))];
    }),
  );

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('opens the items, the kits, the lists, one list and one item with their prices', async ({
    page,
  }) => {
    test.slow();
    await page.goto(`/price-master?q=${encodeURIComponent(CABLES)}`);
    await expect(heading(page, 'Prices and items')).toBeVisible();
    await showCompany(page, SNAPSHOT_COMPANY.name);
    const items = dataGrid(page, /^Items/);
    await expect(rowOf(items, CABLE)).toContainText('₹85.50');
    await expectNoAxeViolations(page);
    await snap(page, 'price-master-executive');

    const views = page.getByRole('navigation', { name: 'Prices and items' });
    await views.getByRole('link', { name: 'Kits' }).click();
    await expect(page).toHaveURL(/\/price-master\/kits/);
    await expectNoAxeViolations(page);
    // No kit is seeded, and no journey adds one.
    await snap(page, 'price-master-kits-empty');

    await page.goto('/price-master/lists');
    const list = `${QUOTE_TIER}, ${SNAPSHOT_COMPANY.name}`;
    await expect(rowOf(page.locator('main'), list).filter({ visible: true })).toContainText(
      'In use',
    );
    await expectNoAxeViolations(page);
    await page.getByRole('link', { name: list }).filter({ visible: true }).click();
    // A list in use is read here: a slip on it would reach the next quote.
    await expect(heading(page, list)).toBeVisible();
    await expect(page.getByText('This list is in use')).toBeVisible();
    await expect(page.locator('main').getByRole('textbox')).toHaveCount(0);
    await (
      await hydrated(page.getByRole('searchbox', { name: 'Find an item or a kit' }))
    ).fill(CABLES);
    await expect(page).toHaveURL(/[?&]q=/);
    await expect(
      rowOf(dataGrid(page, `Prices of ${list}`), CABLE).filter({ visible: true }),
    ).toContainText('The same');
    await expectNoAxeViolations(page);
    // The day the list was approved is the day the seed ran.
    await snap(page, 'price-list-in-use', { mask: [page.getByText(/Approved by .+ on \d/)] });

    await openItem(page, '/price-master', CABLE);
    await expect(
      rowOf(dataGrid(page, 'Price on each price list'), new RegExp(`^${QUOTE_TIER}`)),
    ).toContainText('₹85.50');
    await expectNoAxeViolations(page);
    await snap(page, 'price-master-item');
  });
});

test.describe('as a tele-caller, who reads prices only', () => {
  test.use(signedInAs('teleCaller'));

  test('reads the prices and one item, with no action, no stock and no draft to approve', async ({
    page,
  }) => {
    await page.goto(`/price-master?q=${encodeURIComponent(CABLES)}`);
    await expect(heading(page, 'Prices and items')).toBeVisible();
    await expect(rowOf(dataGrid(page, /^Items/), CABLE)).toContainText('₹90.00');
    for (const action of [/^Add an item/, /^More actions/, /^Start a new price list/]) {
      await expect(page.getByRole('button', { name: action })).toHaveCount(0);
    }
    await expect(page.getByRole('link', { name: 'Add an item' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Review the list' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'price-master-read-only');

    await openItem(page, '/price-master', CABLE);
    await expect(
      rowOf(dataGrid(page, 'Price on each price list'), SIZING_AGENT.tier),
    ).toContainText('₹90.00');
    const main = page.locator('main');
    for (const name of ['Set a price', 'Edit details', /^More actions/]) {
      await expect(main.getByRole('button', { name })).toHaveCount(0);
    }
    await expect(main.getByRole('link', { name: 'Edit details' })).toHaveCount(0);
    await expect(main.getByText('Free to sell')).toHaveCount(0);
    await expect(main).not.toContainText(/cost|margin|supplier rate/i);
    await expectNoAxeViolations(page);
  });
});

test.describe('as the Store Manager, who reads prices and does not keep the items', () => {
  test.use(signedInAs('storeManager'));

  test('is led from the old addresses of the catalogue, with the search', async ({ page }) => {
    await page.goto(`/catalogue?q=${encodeURIComponent(CABLES)}`);
    await expect(page).toHaveURL(/\/price-master\?q=sq\+mm$/);
    await expect(heading(page, 'Prices and items')).toBeVisible();
    await page.goto('/catalogue/kits');
    await expect(page).toHaveURL(/\/price-master\/kits$/);
  });
});

test.describe('as an Executive with a new price list', () => {
  test.use(signedInAs('executive'));

  test('types the prices down by keyboard, mends one, approves it and withdraws it', async ({
    page,
    context,
  }) => {
    test.slow();
    const starts = STARTS[projectName()];
    await page.goto('/price-master/lists');
    await showCompany(page, 'All companies');
    await (await hydrated(page.getByRole('button', { name: 'Start a new price list' }))).click();
    const start = page.getByRole('dialog');
    await start.getByLabel('Price tier').selectOption({ label: 'Commercial' });
    await start.getByLabel('Company').selectOption({ label: 'All companies' });
    await start.getByLabel('Start date').fill(starts);
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    await start.getByRole('button', { name: 'Start list' }).click();

    // The draft opens on what has no price yet.
    await expect(heading(page, 'Commercial, All companies')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(`From ${starts}`, { exact: false }).first()).toBeVisible();
    const views = page.getByRole('navigation', { name: 'Views of this price list' });
    await expect(views.getByRole('link', { name: /^Not priced/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await (
      await hydrated(page.getByRole('searchbox', { name: 'Find an item or a kit' }))
    ).fill('Solar');
    await expect(page).toHaveURL(/[?&]q=Solar/);
    const box = (name: string) =>
      page.getByRole('textbox', { name: `New price of ${name}` }).filter({ visible: true });
    // Not the cable, whose page and its price changes are pictured.
    const panel = 'Solar module 540 Wp';
    const pump = 'Solar pump set 5 HP';
    await (await hydrated(box(panel))).focus();
    // A comma that groups no thousands is asked for again, never read as ten times the price.
    await page.keyboard.type('12400,5');
    await page.keyboard.press('Enter');
    await expect(
      page.getByText('Write 12400.5, with a point.').filter({ visible: true }),
    ).toHaveCount(1);
    await expect(box(panel)).toHaveValue('12400,5');
    await box(panel).focus();
    await page.keyboard.type('12400');
    await page.keyboard.press('Enter');
    await expect(box(pump)).toBeFocused();
    await page.keyboard.type('twelve');
    await page.keyboard.press('Enter');
    await expect(
      page
        .getByText('Enter the price in rupees, such as 24750 or 24750.50.')
        .filter({ visible: true }),
    ).toHaveCount(1);
    await expect(box(pump)).toHaveValue('twelve');
    await expectNoAxeViolations(page);
    // Its start day is another in each project, so each project has its own day in the picture.
    await expect(page.getByText('First price').filter({ visible: true })).toHaveCount(1);
    // What stands for a moment only is waited out.
    await expect(page.getByText('The draft list is ready.', { exact: false })).toHaveCount(0);
    await expect(page.getByText('Saved', { exact: true }).filter({ visible: true })).toHaveCount(0);
    await snap(page, 'price-list-typed-down');

    // What is not saved is not left without a question.
    await page.getByRole('link', { name: 'Price lists', exact: true }).first().click();
    const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
    await leave.getByRole('button', { name: 'Keep editing' }).click();
    await expect(leave).toBeHidden();

    // The word that a price is saved is read whole, inside its row, on the narrowest phone too.
    const size = page.viewportSize() ?? { width: 1280, height: 800 };
    if (projectName() === 'phone') await page.setViewportSize({ width: 320, height: 700 });
    await box(pump).fill('45000');
    await box(pump).press('Enter');
    const saved = page.getByText('Saved', { exact: true }).filter({ visible: true });
    await expect(saved).toBeVisible();
    const past = await saved.evaluate(
      (word) =>
        word.getBoundingClientRect().right -
        (word.closest('li, tr') ?? document.body).getBoundingClientRect().right,
    );
    expect(past).toBeLessThanOrEqual(0);
    await page.setViewportSize(size);
    await expect(
      page.getByRole('status').filter({ hasText: /^(1 price|2 prices) saved$/ }),
    ).toBeAttached();
    await expect(page.getByText('First price').filter({ visible: true })).toHaveCount(2);

    // With no signal the price stays in its box, and Try again saves it.
    await context.setOffline(true);
    await box(panel).fill('12500');
    await box(panel).press('Enter');
    const again = page
      .getByRole('button', { name: `Try again, the price of ${panel}` })
      .filter({ visible: true });
    await expect(again).toBeVisible();
    await expect(box(panel)).toHaveValue('12500');
    await context.setOffline(false);
    await again.click();
    await expect(again).toBeHidden();

    // Another view pressed at once opens when the price is saved, and nothing is asked. There the
    // two are changes, and wait under Not priced no more.
    await views.getByRole('link', { name: /^Changed/ }).click();
    await expect(page).toHaveURL(/view=changed/);
    await expect(box(panel)).toHaveValue('12500');
    await expect(box(pump)).toHaveValue('45000');

    await page.getByRole('button', { name: 'Approve the list' }).click();
    const approve = page.getByRole('alertdialog', { name: 'Approve Commercial, All companies?' });
    await expect(approve).toContainText(`From ${starts}, quotes use the prices of this list.`);
    await expect(approve).toContainText(/items and kits have no price on it/);
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
    await snap(page, 'price-list-approve', { element: approve });
    await approve.getByRole('button', { name: /^Approve with \d+ not priced$/ }).click();
    await expect(page.getByText('Commercial, All companies is approved.')).toBeVisible();
    await expect(page.getByText(`This list is approved and starts on ${starts}`)).toBeVisible();
    await expect(page.locator('main').getByRole('textbox')).toHaveCount(0);

    await (await hydrated(page.getByRole('button', { name: /^More actions for/ }))).click();
    await page.getByRole('menuitem', { name: 'Withdraw the list' }).click();
    const withdraw = page.getByRole('alertdialog', { name: 'Withdraw Commercial, All companies?' });
    await withdraw.getByRole('button', { name: 'Withdraw the list' }).click();
    await expect(page).toHaveURL(/\/price-master\/lists$/);
  });

  test('sets a price on a list in use, told that new quotes use it at once', async ({ page }) => {
    const item = {
      'desktop-light': 'Journey cable, light',
      'desktop-dark': 'Journey cable, dark',
      phone: 'Journey cable, phone',
    }[projectName()];
    await openItem(page, '/price-master', item);
    await showCompany(page, SIZING_AGENT.company.name);
    await (await hydrated(page.getByRole('button', { name: 'Set a price' }))).click();
    const form = page.getByRole('dialog', { name: `Set a price for ${item}` });
    const list = form.getByLabel('On which price list');
    const [inUse] = await list
      .getByRole('option', { name: `${SIZING_AGENT.tier}, ${SIZING_AGENT.company.name}` })
      .allTextContents();
    await list.selectOption({ label: inUse ?? '' });
    await expect(form.getByText('New quotes use it at once.')).toBeVisible();
    await form.getByLabel('Price in rupees').fill('42.50');
    await form.getByLabel('Reason for the change').fill('First price of the journey cable');
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    await form.getByRole('button', { name: 'Use it for new quotes' }).click();
    await expect(page.getByText(`${item} is now ₹42.50.`)).toBeVisible();
    await expect(
      rowOf(dataGrid(page, 'Price on each price list'), SIZING_AGENT.tier),
    ).toContainText('₹42.50');
    await expect(page.getByRole('region', { name: 'Price changes' })).toContainText(
      'First price of the journey cable',
    );

    // On a narrow phone the name of a list takes two lines, and its version stays under it.
    await page.goto('/price-master/lists');
    await page.setViewportSize({ width: 320, height: 700 });
    const named = `${SIZING_AGENT.tier}, ${SIZING_AGENT.company.name}`;
    await expect(page.getByRole('link', { name: named }).filter({ visible: true })).toBeVisible();
    const overlaps = await nameOverlaps(page);
    expect(overlaps.length).toBeGreaterThan(0);
    expect(Math.max(...overlaps)).toBeLessThanOrEqual(2);
  });
});

test.describe('as two Executives on one price list', () => {
  test.use(signedInAs('executive'));

  test('neither sets a price over one the other just set, unread', async ({
    page,
    browser,
  }, testInfo) => {
    test.slow();
    // An attempt that failed may have left its list approved, and a new draft starts with the prices
    // of the approved one before it: each later attempt, and project, takes an earlier day.
    const day = `0${String(2 - Math.min(testInfo.retry, 1))}`;
    const starts = {
      'desktop-light': `${day}-01-2093`,
      'desktop-dark': `${day}-01-2092`,
      phone: `${day}-01-2091`,
    }[projectName()];
    const list = `Commercial, ${SEND_AGAIN_COMPANY.name}`;
    const panel = 'Solar module 540 Wp';
    const size = page.viewportSize() ?? { width: 1280, height: 800 };
    const box = (on: Page) =>
      on.getByRole('textbox', { name: `New price of ${panel}` }).filter({ visible: true });
    const savedOn = (on: Page) => on.getByText('Saved', { exact: true }).filter({ visible: true });

    // A draft of the one company the two of them share, which this journey withdraws at its end.
    await page.goto('/price-master/lists');
    await showCompany(page, 'All companies');
    await (await hydrated(page.getByRole('button', { name: 'Start a new price list' }))).click();
    const start = page.getByRole('dialog');
    await start.getByLabel('Price tier').selectOption({ label: 'Commercial' });
    await start.getByLabel('Company').selectOption({ label: SEND_AGAIN_COMPANY.name });
    await start.getByLabel('Start date').fill(starts);
    await start.getByRole('button', { name: 'Start list' }).click();
    await expect(heading(page, list)).toBeVisible({ timeout: 30_000 });
    const [address = ''] = page.url().split('?');
    const sheet = `${address}?view=all&q=${encodeURIComponent(panel)}`;

    const theirs = await browser.newContext({
      storageState: storageStatePath('homeExecutive'),
      viewport: size,
    });
    const other = await theirs.newPage();
    await other.goto(sheet);
    await hydrated(box(other));
    await page.goto(sheet);
    await (await hydrated(box(page))).fill('12400');
    await box(page).press('Enter');
    await expect(savedOn(page)).toBeVisible();

    // The other's page still shows no price: their own stays typed, and the next press saves it,
    // once they can have read what is new. The key still held down is no such press.
    await box(other).fill('12900');
    await box(other).focus();
    await other.keyboard.down('Enter');
    const told = other
      .getByText('Arvind Mehta set it to ₹12,400.00 while you had it open.', { exact: false })
      .filter({ visible: true });
    await expect(told).toBeVisible();
    await other.waitForTimeout(1_000);
    await other.keyboard.down('Enter');
    await other.keyboard.up('Enter');
    await expect(told).toBeVisible();
    await expect(box(other)).toHaveValue('12900');
    await expectNoAxeViolations(other);
    for (const width of [size.width, 400, 320]) {
      await other.setViewportSize({ width, height: size.height });
      await expect(told).toBeInViewport();
      expect(await widerThanScreen(other)).toBeLessThanOrEqual(0);
    }
    await other.setViewportSize(size);
    await box(other).press('Enter');
    await expect(savedOn(other)).toBeVisible();
    await expect(told).toBeHidden();

    // The form of one price, opened by both on the same price.
    const openForm = async (on: Page) => {
      await openItem(on, '/price-master', panel);
      await (await hydrated(on.getByRole('button', { name: 'Set a price' }))).click();
      const form = on.getByRole('dialog', { name: `Set a price for ${panel}` });
      const lists = form.getByLabel('On which price list');
      // By its id: an attempt before this one may have left a draft of the same day.
      await lists.selectOption(address.split('/').at(-1) ?? '');
      await expect(lists.locator('option:checked')).toContainText(`${list}, Draft from ${starts}`);
      await expect(form.getByText('It is ₹12,900.00 on this list now.')).toBeVisible();
      return form;
    };
    const mine = await openForm(page);
    const their = await openForm(other);
    await their.getByLabel('Price in rupees').fill('13100');
    await their.getByRole('button', { name: 'Save the price' }).click();
    await expect(other.getByText(`${panel} is now ₹13,100.00.`)).toBeVisible();

    await mine.getByLabel('Price in rupees').fill('12700');
    await mine.getByLabel('Reason for the change').fill('The maker’s new rate');
    await mine.getByRole('button', { name: 'Save the price' }).click();
    const changed = mine.getByRole('group', {
      name: 'This changed while it was open on your screen',
    });
    await expect(changed).toBeFocused();
    await expect(changed).toContainText('by Mohan Lal Gupta.');
    await expect(changed).toContainText('₹12,900.00');
    await expect(changed).toContainText('₹13,100.00');
    await expect(mine.getByLabel('Price in rupees')).toHaveValue('12700');
    await expect(mine.getByLabel('Reason for the change')).toHaveValue('The maker’s new rate');
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    for (const width of [size.width, 400, 320]) {
      await page.setViewportSize({ width, height: size.height });
      expect(await widerThanScreen(page)).toBeLessThanOrEqual(0);
    }
    await page.setViewportSize(size);
    await mine.getByRole('button', { name: 'Save the price' }).click();
    await expect(page.getByText(`${panel} is now ₹12,700.00.`)).toBeVisible();

    // Approved by one while the other still types on it as a draft: that price is not taken.
    await other.goto(sheet);
    await hydrated(box(other));
    await page.goto(address);
    await (await hydrated(page.getByRole('button', { name: 'Approve the list' }))).click();
    await page
      .getByRole('alertdialog', { name: `Approve ${list}?` })
      .getByRole('button', { name: /^Approve with \d+ not priced$/ })
      .click();
    await expect(page.getByText(`${list} is approved.`)).toBeVisible();
    await box(other).fill('12000');
    await box(other).press('Enter');
    const closed = other
      .getByRole('alert')
      .filter({ hasText: 'Arvind Mehta approved this list' })
      .first();
    await expect(closed).toBeFocused();
    await expect(closed).toContainText('This price was not saved:');
    await expect(closed).toContainText(`${panel}, 12000`);
    await theirs.close();

    await (await hydrated(page.getByRole('button', { name: /^More actions for/ }))).click();
    await page.getByRole('menuitem', { name: 'Withdraw the list' }).click();
    await page
      .getByRole('alertdialog', { name: `Withdraw ${list}?` })
      .getByRole('button', { name: 'Withdraw the list' })
      .click();
    await expect(page).toHaveURL(/\/price-master\/lists$/);
  });
});
