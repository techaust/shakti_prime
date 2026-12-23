import type { Page } from '@playwright/test';
import { PLAIN_ORDER_JOURNEY as j } from './orders-without-prices-fixtures';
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

// The Inventory Manager opens an order made from a quote, which they read with no lead of their own:
// from Orders, the search, the item's stock card and the dispatch, and makes its dispatch from it.
// No price is on the screen, in the page's source or in what the server answers the browser. The seed
// gives each project its order (`e2e/setup/orders-without-prices.ts`). The steps run in order, and
// the dispatch is taken back at the end.

test.describe.configure({ mode: 'serial' });

const orderPath = () => `/orders/${String(j.entityId)}/${j.orders[projectName()]}`;

/** A figure as the database writes it, and as the screen does. */
const written = (figure: string): string[] => [figure, figure.replace(/^(\d)(\d{3})/, '$1,$2')];

/** A figure's whole rupees. */
const rupees = (figure: string): string => figure.slice(0, -3);

/** Whether a text holds the number by itself: a record's random id may hold the same digits. */
const standsAlone = (text: string, number: string): boolean =>
  new RegExp(`(?<![\\w-])${number}(?![\\w-])`).test(text);

/**
 * A field of money with a figure in it, in an answer or in the data a page carries, where its quotes
 * are escaped. A screen's own words may hold the same key ("grandTotal":"Total"), with no figure.
 */
const MONEY_FIELD =
  /(\w*(?:total|price|amount|taxable|gst|roundOff|paid|cost|margin)\w*)\\*":\\*"?-?\d/gi;

/** What of the order's price, its quote or its lead a text holds. */
function leaks(text: string): string[] {
  const project = projectName();
  const figures = [j.total, j.unitPrice, j.due];
  const secrets = [
    ...figures.flatMap(written),
    j.quotes[project],
    j.quoteNo[project],
    j.leads[project],
  ].filter((secret) => text.includes(secret));
  secrets.push(...figures.map(rupees).filter((number) => standsAlone(text, number)));
  return [...secrets, ...[...text.matchAll(MONEY_FIELD)].map(([, field]) => field ?? '')];
}

interface Answer {
  kind: string;
  text: string;
}

/**
 * Every page, page part and action answer of `/orders` the server sends from now on, read before the
 * browser has it: a streamed answer's text is lost to a listener once the page moves on.
 */
async function answersOf(page: Page): Promise<Answer[]> {
  const seen: Answer[] = [];
  await page.route(
    ({ pathname }) => /^\/orders(\/|$)/.test(pathname),
    async (route) => {
      const request = route.request();
      const response = await route.fetch({ maxRedirects: 0 }).catch(() => undefined);
      // The page closed or gave the part up: it never reached the browser.
      if (response === undefined) return;
      seen.push({
        kind: request.method() === 'POST' ? 'action' : request.resourceType(),
        text: await response.text(),
      });
      await route.fulfill({ response }).catch(() => undefined);
    },
  );
  return seen;
}

test.describe('as the Inventory Manager', () => {
  test.use(signedInAs('inventoryManager'));

  test('finds the order in the list and the search, and opens it with no price anywhere', async ({
    page,
  }) => {
    const answers = await answersOf(page);
    const soNo = j.orderNo[projectName()];
    await page.goto('/orders');
    const list = dataGrid(page, 'Orders');
    await expect(list).toBeVisible();
    await (await hydrated(page.getByRole('searchbox', { name: 'Find an order' }))).fill(soNo);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(rowOf(list, soNo)).toContainText(j.customer[projectName()]);
    await expect(page.locator('main')).not.toContainText(/₹|Total|Made from/);
    await expectNoAxeViolations(page);

    await list.getByRole('link', { name: soNo }).click();
    await expect(page.getByRole('heading', { level: 1, name: soNo })).toBeVisible();
    const main = page.locator('main');
    await expect(main).toContainText(j.customer[projectName()]);
    await expect(main).toContainText(j.site.address);
    const waits = page.getByRole('region', { name: 'What this order waits for' });
    await expect(waits).toContainText('A payment due before dispatch is not in.');
    await expect(waits).toContainText('Some of the goods are not in stock yet.');
    const item = j.item[projectName()].name;
    await expect(rowOf(dataGrid(page, 'Items on this order'), item)).toContainText('1 waiting');
    await expect(rowOf(dataGrid(page, 'Stock held for orders'), item)).toBeVisible();
    await expect(main).not.toContainText(/₹|HSN|GST/);
    await expectNoAxeViolations(page);
    await snap(page, 'order-without-prices');

    // The search finds it by its number, from this page.
    await page
      .getByRole('button', { name: /^Search or go to/ })
      .first()
      .click();
    const palette = page.getByRole('dialog');
    await palette.getByRole('combobox').fill(soNo);
    await palette.getByRole('option', { name: new RegExp(soNo) }).click();
    await expect(palette).toBeHidden();
    await expect(page.getByRole('heading', { level: 1, name: soNo })).toBeVisible();

    // The page read as a document, and everything the server answered on the way.
    await page.goto(orderPath());
    await expect(page.getByRole('heading', { level: 1, name: soNo })).toBeVisible();
    expect(leaks(await page.content())).toEqual([]);
    // An answer still on its way is waited for, so none goes unread.
    await page.unrouteAll({ behavior: 'wait' });
    for (const kind of ['document', 'fetch', 'action']) {
      expect(
        answers.some((a) => a.kind === kind && a.text.includes(soNo)),
        `an answer of kind ${kind} names the order`,
      ).toBe(true);
    }
    expect(answers.flatMap((a) => leaks(a.text))).toEqual([]);
  });

  test('opens it from the item’s stock card, by its hold and as an order waiting', async ({
    page,
  }) => {
    const soNo = j.orderNo[projectName()];
    const card = `/inventory/stock/${String(j.entityId)}/${j.item[projectName()].id}`;
    for (const grid of ['Stock held for orders', 'Orders waiting for this item']) {
      await page.goto(card);
      await dataGrid(page, grid).getByRole('link', { name: soNo }).click();
      await expect(page).toHaveURL(new RegExp(`${orderPath()}$`));
      await expect(page.getByRole('heading', { level: 1, name: soNo })).toBeVisible();
    }
  });

  test('makes its dispatch, opens the order from the dispatch, and takes it back', async ({
    page,
  }) => {
    const soNo = j.orderNo[projectName()];
    await page.goto(orderPath());
    const tab = page.getByRole('region', { name: 'Dispatch', exact: true });
    await (await hydrated(tab.getByRole('button', { name: 'Deliver from here' }))).click();
    await expect(page.getByRole('heading', { name: /^Pick dispatch \d+$/ })).toBeVisible();
    await page.getByRole('link', { name: 'Back to the dispatch' }).click();
    const title = page.getByRole('heading', { name: /^Dispatch \d+$/ });
    await expect(title).toBeVisible();
    const made = await title.innerText();
    await expectNoAxeViolations(page);
    const sheet = page.url();

    await page.locator('main').getByRole('link', { name: soNo, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: soNo })).toBeVisible();
    await expect(tab.getByRole('link', { name: made, exact: true })).toBeVisible();
    await expect(page.locator('main')).not.toContainText('₹');

    await page.goto(sheet);
    await (await hydrated(page.getByRole('button', { name: 'Cancel dispatch' }))).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Why', { exact: true }).fill('Waits for the balance');
    await dialog.getByRole('button', { name: 'Cancel dispatch' }).click();
    await expect(dialog).toBeHidden();
  });
});

test.describe('as the General Manager', () => {
  test.use(signedInAs('gm'));

  test('still opens the same order in full, with its amounts', async ({ page }) => {
    await page.goto(orderPath());
    await expect(
      page.getByRole('heading', { level: 1, name: j.orderNo[projectName()] }),
    ).toBeVisible();
    await expect(page.locator('main')).toContainText('₹7,531.29');
    // The journey's own check sees the figures and the quote where they are.
    const found = leaks(await page.content());
    for (const secret of [j.total, rupees(j.total), 'grandTotal', j.quotes[projectName()]]) {
      expect(found).toContain(secret);
    }
  });
});
