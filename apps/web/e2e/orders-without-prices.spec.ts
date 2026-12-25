import type { APIResponse, Page } from '@playwright/test';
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
import { lookAgain, lostPress } from './support/sales';

// The Inventory Manager opens an order made from a quote, which they read with no lead of their own:
// from Orders, the search, the item's stock card and the dispatch, and makes its dispatch from it.
// No price is on the screen, in the page's source or in what the server answers the browser. The seed
// gives each project its orders (`e2e/setup/orders-without-prices.ts`). The steps run in order, and
// the dispatch is taken back at the end. A dealer's own order opens in the same form, from the
// dealer's page too, and is sent off.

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
 * are escaped. A screen's own words may hold the same key with no figure ("grandTotal":"Total"), or
 * begin with a number, as the hint for a GST number does.
 */
const MONEY_FIELD =
  /(\w*(?:total|price|amount|taxable|gst|roundOff|paid|cost|margin)\w*)\\*":\\*"?-?\d[\d,]*(?:\.\d+)?(?:\\*"|[,}\]])/gi;

/** What of the order's price, its quote or its lead a text holds. */
function leaks(text: string): string[] {
  const project = projectName();
  const figures = [j.total, j.unitPrice, j.due, j.dealer.total];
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
 * Every page, page part and action answer of `/orders`, or of the pages asked for, the server sends from now on, read before the
 * browser has it: a streamed answer's text is lost to a listener once the page moves on.
 */
async function answersOf(
  page: Page,
  of = /^\/orders(\/|$)/,
): Promise<{ answers: Answer[]; allRead: () => Promise<void> }> {
  const answers: Answer[] = [];
  let unread = 0;
  await page.route(
    ({ pathname }) => of.test(pathname),
    async (route) => {
      const request = route.request();
      unread += 1;
      let response: APIResponse;
      try {
        response = await route.fetch({ maxRedirects: 0 });
        answers.push({
          kind: request.method() === 'POST' ? 'action' : request.resourceType(),
          text: await response.text(),
        });
      } catch (e) {
        // The browser is told, and the journey fails there and then with the address.
        await route.abort().catch(() => undefined);
        throw new Error(`${request.method()} ${request.url()} gave no answer`, { cause: e });
      } finally {
        unread -= 1;
      }
      // Given up by the page meanwhile, it never reached the browser.
      await route.fulfill({ response }).catch(() => undefined);
    },
  );
  return {
    answers,
    // An answer still on its way is waited for, so none goes unread. Counted here, since the wait of
    // `unrouteAll` never ends when the page gave up a part whose answer was being handed over.
    allRead: async () => {
      await expect.poll(() => unread, { message: 'every answer is read' }).toBe(0);
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    },
  };
}

/** The page of the order with this number is open. */
async function expectOrder(page: Page, soNo: string): Promise<void> {
  await expect(page.getByText(new RegExp(`^Order ${soNo} of `))).toBeVisible();
}

test.describe('as the Inventory Manager', () => {
  test.use(signedInAs('inventoryManager'));

  test('finds the order in the list and the search, and opens it with no price anywhere', async ({
    page,
  }) => {
    const { answers, allRead } = await answersOf(page);
    const soNo = j.orderNo[projectName()];
    await page.goto('/orders');
    const list = dataGrid(page, 'Orders');
    await expect(list).toBeVisible();
    // The counts of its views and what each order waits for, and nothing to work a price out from.
    for (const view of ['Needs attention', 'On the way', 'Delivered', 'All']) {
      await expect(page.getByRole('link', { name: new RegExp(`^${view} \\d+`) })).toBeVisible();
    }
    await (
      await hydrated(page.getByRole('searchbox', { name: 'Customer or order number' }))
    ).fill(soNo);
    await expect(page).toHaveURL(/[?&]q=/);
    await expect(rowOf(list, soNo)).toContainText(j.customer[projectName()]);
    await expect(rowOf(list, soNo)).toContainText('Accounts records it');
    await expect(page.locator('main')).not.toContainText(/₹|Total|Made from/);
    await expectNoAxeViolations(page);

    await rowOf(list, soNo).getByRole('link').first().click();
    await expectOrder(page, soNo);
    const main = page.locator('main');
    await expect(main).toContainText(j.customer[projectName()]);
    await expect(main).toContainText(j.site.address);
    await expect(main).toContainText('What this order waits for');
    await expect(main).toContainText('A payment due before dispatch is not in.');
    await expect(main).toContainText('Some of the goods are not in stock yet.');
    const item = j.item[projectName()].name;
    await expect(rowOf(dataGrid(page, /^Items$/), item)).toContainText('1 waiting');
    await expect(rowOf(dataGrid(page, 'Stock held for orders'), item)).toBeVisible();
    await expect(main).not.toContainText(/₹|HSN|GST/);
    await expectNoAxeViolations(page);
    await snap(page, 'order-without-prices');

    // What happened to it, with no reason anybody typed.
    await page.getByRole('link', { name: 'History', exact: true }).click();
    const happened = page.getByRole('region', { name: 'What happened' });
    await expect(happened.getByText(/^Order confirmed/)).toBeVisible();
    await expect(main).not.toContainText('₹');
    await expectNoAxeViolations(page);

    // The search finds it by its number, from this page.
    await page
      .getByRole('button', { name: /^Search or go to/ })
      .first()
      .click();
    const palette = page.getByRole('dialog');
    await palette.getByRole('combobox').fill(soNo);
    await palette.getByRole('option', { name: new RegExp(soNo) }).click();
    await expect(palette).toBeHidden();
    await expectOrder(page, soNo);

    // The page read as a document, and everything the server answered on the way.
    await page.goto(orderPath());
    await expectOrder(page, soNo);
    expect(leaks(await page.content())).toEqual([]);
    await allRead();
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
      await expectOrder(page, soNo);
    }
  });

  test('makes its dispatch, opens the order from the dispatch, and takes it back', async ({
    page,
  }) => {
    const soNo = j.orderNo[projectName()];
    await page.goto(`${orderPath()}?view=dispatch`);
    const tab = page.getByRole('region', { name: 'Dispatch', exact: true });
    const deliver = await hydrated(tab.getByRole('button', { name: 'Deliver from here' }));
    // Its answer is lost, and the page looks for the dispatch it made.
    const address = `**${orderPath()}*`;
    const pressed = lostPress(page, address);
    await deliver.click();
    await pressed;
    await lookAgain(page, address, /so we don't know yet if this was saved/);
    await expect(page.getByRole('heading', { name: /^Pick dispatch \d+$/ })).toBeVisible();
    await page.getByRole('link', { name: 'Back to the dispatch' }).click();
    const title = page.getByRole('heading', { name: /^Dispatch \d+$/ });
    await expect(title).toBeVisible();
    const made = await title.innerText();
    await expectNoAxeViolations(page);
    const sheet = page.url();

    await page.locator('main').getByRole('link', { name: soNo, exact: true }).click();
    await expectOrder(page, soNo);
    await page
      .getByRole('navigation', { name: 'Views of this order' })
      .getByRole('link', { name: /^Dispatch( \d+)?$/ })
      .click();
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

test.describe('as the Inventory Manager, a dealer’s own order', () => {
  test.use(signedInAs('inventoryManager'));

  test('opens from the dealer’s page with no price, and goes from its dispatch to Send off', async ({
    page,
  }) => {
    const { answers, allRead } = await answersOf(page, /^\/(orders|customers)(\/|$)/);
    const project = projectName();
    const soNo = j.dealer.orderNo[project];
    const path = `/orders/${String(j.entityId)}/${j.dealer.orders[project]}`;
    await page.goto(`/customers/${j.dealer.accounts[project]}?company=${String(j.entityId)}`);
    const orders = page.getByRole('region', { name: 'Orders', exact: true });
    await expect(orders).toContainText(/Made on /);
    // They read no lead: its leads and quotes are left out, which are not "none".
    for (const name of ['Leads', 'Quotes']) {
      await expect(page.getByRole('region', { name, exact: true })).toHaveCount(0);
    }
    await expect(
      page.getByText('You can see this customer but not change', { exact: false }),
    ).toBeVisible();
    await expect(orders).not.toContainText('₹');
    await expectNoAxeViolations(page);
    await orders.getByRole('link', { name: soNo }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expectOrder(page, soNo);
    const main = page.locator('main');
    await expect(main).toContainText(j.dealer.customer[project]);
    await expect(rowOf(dataGrid(page, /^Items$/), j.dealer.item[project].name)).toBeVisible();
    await expect(main).not.toContainText(/₹|HSN|GST/);
    await expect(page.getByText('What this order waits for')).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.goto(path);
    await expectOrder(page, soNo);
    expect(leaks(await page.content())).toEqual([]);
    await allRead();
    expect(answers.some((a) => a.text.includes(soNo))).toBe(true);
    expect(answers.flatMap((a) => leaks(a.text))).toEqual([]);

    // Nothing stops it, so its page leads to the dispatch.
    await main.getByRole('link', { name: 'Make a dispatch' }).click();
    const tab = page.getByRole('region', { name: 'Dispatch', exact: true });
    await (await hydrated(tab.getByRole('button', { name: 'Deliver from here' }))).click();
    await expect(page.getByRole('heading', { name: /^Pick dispatch \d+$/ })).toBeVisible();
    await page.getByRole('button', { name: new RegExp(j.dealer.item[project].name) }).click();
    await page.getByRole('button', { name: 'Pick', exact: true }).click();
    await expect(page.getByText('Everything is picked.', { exact: false })).toBeVisible();
    await page.getByRole('link', { name: 'Back to the dispatch' }).click();
    for (const step of ['Mark ready', 'Send off']) {
      await (await hydrated(page.getByRole('button', { name: step }))).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('button', { name: step }).click();
      await expect(dialog).toBeHidden();
    }
    await expect(page.getByText('On the road', { exact: true }).first()).toBeVisible();
    // The delivery's value stays on its own sheet, once: the e-way bill needs it. No line has one.
    await expect(main.getByText('₹6,284.37')).toHaveCount(1);
    await expect(main.getByRole('columnheader', { name: 'Value with GST' })).toHaveCount(0);
    await main.getByRole('link', { name: soNo, exact: true }).click();
    await expectOrder(page, soNo);
    await expect(main).not.toContainText('₹');
  });
});

test.describe('as the Inventory Manager, the prices', () => {
  test.use(signedInAs('inventoryManager'));

  test('are not in the menu nor at their address, and the catalogue still opens', async ({
    page,
  }) => {
    await page.goto('/catalogue');
    await expect(page.getByRole('heading', { name: 'Items and kits', level: 1 })).toBeVisible();
    await expect(page.locator('main').getByRole('link', { name: 'Price lists' })).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText('₹');
    // The address of the prices leads to the same items without them.
    await page.goto('/price-master');
    await expect(page).toHaveURL(/\/catalogue$/);
    await expect(page.getByRole('heading', { name: 'Items and kits', level: 1 })).toBeVisible();
    await expect(page.locator('main')).not.toContainText('₹');
  });
});

test.describe('as the General Manager', () => {
  test.use(signedInAs('gm'));

  test('still reads a dealer’s own order in full, and its total on the dealer’s page', async ({
    page,
  }) => {
    const project = projectName();
    await page.goto(`/customers/${j.dealer.accounts[project]}?company=${String(j.entityId)}`);
    await expect(page.getByRole('region', { name: 'Orders', exact: true })).toContainText(
      '₹6,284.37, made on ',
    );
    await page.goto(`/orders/${String(j.entityId)}/${j.dealer.orders[project]}`);
    await expect(page.locator('main')).toContainText('₹6,284.37');
  });

  test('still opens the same order in full, with its amounts', async ({ page }) => {
    await page.goto(orderPath());
    await expectOrder(page, j.orderNo[projectName()]);
    await expect(page.locator('main')).toContainText('₹7,531.29');
    // The journey's own check sees the figures and the quote where they are.
    const found = leaks(await page.content());
    for (const secret of [j.total, rupees(j.total), 'grandTotal', j.quotes[projectName()]]) {
      expect(found).toContain(secret);
    }
  });
});
