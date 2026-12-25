import type { Page } from '@playwright/test';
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
import { STOCK_COUNT_JOURNEY } from './support/users';

// H3's stock count screens (docs/03-roadmap-appendix/phase3.md §7.3). The seed gives each project
// a godown of company 1 with a cable (40 metres in CA-01, 10 in CA-02) and a pump with three
// serials in CA-01, put back to that stock each run, and cancels any count a run before left live
// (`e2e/setup/stock-counts.ts`). The counter counts blind: no expected quantity, difference or
// number of serials appears on the counting screen at any step. The Inventory Manager then reviews
// the differences, asks for one item again, and posts. Only the Executive, the Inventory Manager
// and the Field Engineer (`own`) hold `inventory.stock.move` today, so the count is counted by the
// Inventory Manager on the counting screen; the Store Manager reads the counts and cannot count.

/** This project's godown, items and serials. */
const journey = () => STOCK_COUNT_JOURNEY.projects[projectName()];

/** No number the records hold for these shelves, and no word for a difference, on the page. */
async function expectBlind(page: Page): Promise<void> {
  const main = page.getByRole('main');
  await expect(main).not.toContainText(/\b(40|10)\b/);
  await expect(main).not.toContainText(/difference|expected|records hold|short|extra/i);
}

/** The item's row in a bin of the counting screen. */
function itemIn(page: Page, bin: string, name: string) {
  return page
    .getByRole('list', { name: `Items in bin ${bin}` })
    .getByRole('listitem')
    .filter({
      hasText: name,
    });
}

test.describe('a stock count', () => {
  test.describe.configure({ mode: 'serial' });
  /** The cable's stock card, found by the Inventory Manager before the count starts. */
  let cardPath = '';

  test.describe('as the Inventory Manager', () => {
    test.use(signedInAs('inventoryManager'));

    test('is cancelled from the list before anyone counts it', async ({ page }) => {
      const { hub, cable } = journey();
      await page.goto('/inventory/counts');
      await (await hydrated(page.getByRole('button', { name: 'Start a count' }))).click();
      const start = page.getByRole('dialog', { name: 'Start a stock count' });
      await start.getByLabel('Hub', { exact: true }).selectOption({ label: hub.name });
      await start.getByRole('button', { name: 'Start count' }).click();
      await expect(
        page.getByRole('heading', { name: `Count ${hub.name}`, level: 1 }),
      ).toBeVisible();
      await expect(page.getByText(cable.name).first()).toBeVisible();

      await page.goto('/inventory/counts?state=open');
      const list = dataGrid(page, 'Stock counts, newest first');
      const row = rowOf(list, hub.name).first();
      const cancel = row.getByRole('button', { name: `Cancel count: ${hub.name}` });
      await (await hydrated(cancel)).click();
      const dialog = page.getByRole('dialog', { name: 'Cancel this count' });
      await expect(dialog).toBeVisible();
      await expectNoAxeViolations(page);
      // Thinking again keeps the count, and the keyboard goes back to its button.
      await dialog.getByRole('button', { name: 'Not now' }).click();
      await expect(dialog).toBeHidden();
      await expect(cancel).toBeFocused();
      await cancel.click();
      await dialog.getByLabel('Reason').fill('Started for the wrong godown');
      await dialog.getByRole('button', { name: 'Cancel count' }).click();
      await expect(page.getByText('Count cancelled.')).toBeVisible();
      await expect(row).toContainText('Cancelled');
      await expect(cancel).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Start a count' })).toBeFocused();
      await page.reload();
      await expect(rowOf(list, hub.name)).toHaveCount(0);
    });

    test('is not cancelled from a list read before it was started, which then shows it', async ({
      page,
    }) => {
      const { hub, cable } = journey();
      const [first] = STOCK_COUNT_JOURNEY.bins;
      await page.goto('/inventory/counts');
      await (await hydrated(page.getByRole('button', { name: 'Start a count' }))).click();
      const start = page.getByRole('dialog', { name: 'Start a stock count' });
      await start.getByLabel('Hub', { exact: true }).selectOption({ label: hub.name });
      await start.getByRole('button', { name: 'Start count' }).click();
      await expect(page.getByText(cable.name).first()).toBeVisible();
      const counting = await page.context().newPage();
      await counting.goto(page.url());

      await page.goto('/inventory/counts?state=open');
      const row = rowOf(dataGrid(page, 'Stock counts, newest first'), hub.name).first();
      const cancel = row.getByRole('button', { name: `Cancel count: ${hub.name}` });
      await hydrated(cancel);

      // Someone counts the cable while the list is open.
      const cableRow = itemIn(counting, first, cable.name);
      await (await hydrated(cableRow.getByRole('button', { name: `Count ${cable.name}` }))).click();
      await cableRow.getByLabel('Quantity counted').fill('38');
      await cableRow.getByRole('button', { name: 'Save count' }).click();
      await expect(cableRow).toContainText('You entered 38 metres');

      await cancel.click();
      await expect(page.getByText('This count is no longer waiting to start.')).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(row).toContainText('Counting');
      await expect(cancel).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Start a count' })).toBeFocused();

      // The review still cancels it, and says what is lost.
      const reviewHref = counting.url().replace(/(\/inventory\/counts\/[^/?]+)/, '$1/review');
      await counting.goto(reviewHref);
      await (await hydrated(counting.getByRole('button', { name: 'Cancel count' }))).click();
      const dialog = counting.getByRole('dialog', { name: 'Cancel this count' });
      await expect(dialog.getByText('anything already counted is lost')).toBeVisible();
      await dialog.getByLabel('Reason').fill('Started for the wrong godown');
      await dialog.getByRole('button', { name: 'Cancel count' }).click();
      await expect(counting.getByText('Count cancelled.')).toBeVisible();
      await counting.close();
    });

    test('is started for a hub', async ({ page }) => {
      const { hub, cable } = journey();
      // The cable's stock card, to open again as the counter.
      await page.goto(`/inventory/stock?q=${encodeURIComponent(cable.sku)}`);
      await (await hydrated(page.getByRole('link', { name: cable.name }).first())).click();
      await expect(page.getByRole('heading', { name: cable.name, level: 1 })).toBeVisible();
      await expect(page.getByRole('main')).toContainText(hub.name);
      const url = new URL(page.url());
      cardPath = `${url.pathname}${url.search}`;

      await page.goto('/inventory/counts');
      await expect(page.getByRole('heading', { name: 'Stock counts', level: 1 })).toBeVisible();
      await expectNoAxeViolations(page);
      await (await hydrated(page.getByRole('button', { name: 'Start a count' }))).click();
      const start = page.getByRole('dialog', { name: 'Start a stock count' });
      await start.getByLabel('Hub', { exact: true }).selectOption({ label: hub.name });
      await expect(start.getByLabel('The whole hub')).toBeChecked();
      await expectNoAxeViolations(page);
      await start.getByRole('button', { name: 'Start count' }).click();
      await expect(page.getByText('Count started.')).toBeVisible();
      await expect(
        page.getByRole('heading', { name: `Count ${hub.name}`, level: 1 }),
      ).toBeVisible();
    });
  });

  test.describe('as the Store Manager', () => {
    test.use(signedInAs('storeManager'));

    test('is counted blind, with nothing of the counted shelves on the stock card', async ({
      page,
    }) => {
      const { hub, cable, pump, serials } = journey();
      const [first, second] = STOCK_COUNT_JOURNEY.bins;
      // While the count is live, the stock card holds nothing of the counted hub.
      expect(cardPath).not.toBe('');
      await page.goto(cardPath);
      await expect(page.getByRole('heading', { name: cable.name, level: 1 })).toBeVisible();
      // It says the stock is being counted, never that the company holds none.
      await expect(
        page.getByText(
          "This item's stock is being counted, so it doesn't show here. It shows again once the count is posted.",
        ),
      ).toBeVisible();
      await expect(page.getByText('The company holds none of this item.')).toHaveCount(0);
      await expect(page.getByRole('main')).not.toContainText(hub.name);
      await expectBlind(page);
      await expectNoAxeViolations(page);

      await page.goto('/inventory/counts');
      const list = dataGrid(page, 'Stock counts, newest first');
      await expect(page.getByRole('button', { name: 'Start a count' })).toHaveCount(0);
      await rowOf(list, hub.name)
        .first()
        .getByRole('link', { name: `Count: Open the count of ${hub.name}` })
        .click();

      // The counting screen: the bins and items, nothing of what the records hold.
      await expect(
        page.getByRole('heading', { name: `Count ${hub.name}`, level: 1 }),
      ).toBeVisible();
      await expect(page.getByText('3 items still to count.')).toBeVisible();
      await expectBlind(page);
      await snap(page, 'count-to-count');
      await expectNoAxeViolations(page);

      // The cable in the first bin: 38 metres on the shelf.
      await (
        await hydrated(
          itemIn(page, first, cable.name).getByRole('button', { name: `Count ${cable.name}` }),
        )
      ).click();
      await itemIn(page, first, cable.name).getByLabel('Quantity counted').fill('38');
      await expectNoAxeViolations(page);
      await itemIn(page, first, cable.name).getByRole('button', { name: 'Save count' }).click();
      await expect(page.getByText('Count saved.')).toBeVisible();
      await expect(itemIn(page, first, cable.name)).toContainText('You entered 38 metres');

      // The cable in the second bin, as many as the shelf holds.
      await itemIn(page, second, cable.name)
        .getByRole('button', { name: `Count ${cable.name}` })
        .click();
      await itemIn(page, second, cable.name).getByLabel('Quantity counted').fill('9');
      await itemIn(page, second, cable.name).getByRole('button', { name: 'Save count' }).click();
      await expect(itemIn(page, second, cable.name)).toContainText('You entered 9 metres');

      // The pump: two serials scanned, the second scanned twice.
      const pumpRow = itemIn(page, first, pump.name);
      await pumpRow.getByRole('button', { name: `Count ${pump.name}` }).click();
      const serial = pumpRow.getByLabel('Serial number', { exact: true });
      await serial.fill(serials[0]);
      await serial.press('Enter');
      await serial.fill(serials[1]);
      await serial.press('Enter');
      await serial.fill(serials[1]);
      await serial.press('Enter');
      await expect(pumpRow.getByText('You have already added this serial number.')).toBeVisible();
      await expect(
        pumpRow.getByRole('list', { name: 'Serial numbers found' }).getByRole('listitem'),
      ).toHaveCount(2);
      await expectBlind(page);
      // The cable's "Count saved" notice closes before the picture (slice-integration §10).
      await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
      await snap(page, 'count-serials', { element: pumpRow });
      await expectNoAxeViolations(page);
      await pumpRow.getByRole('button', { name: 'Save count' }).click();
      await expect(pumpRow).toContainText('You found 2 serial numbers');

      await expect(page.getByText('Every item is counted.')).toBeVisible();
      await expectBlind(page);
      await page.getByRole('button', { name: 'Send for review' }).click();
      await expect(page.getByText('Sent for review.')).toBeVisible();
      await expect(
        page.getByText(/This count is not open for counting\. In review\./),
      ).toBeVisible();
      // The review is the Inventory Manager's.
      await expect(page.getByRole('link', { name: 'Review this count' })).toHaveCount(0);
    });
  });

  test.describe('as the Inventory Manager, again', () => {
    test.use(signedInAs('inventoryManager'));

    test('is reviewed, one item counted again, and posted', async ({ page }) => {
      const { hub, cable, pump, serials } = journey();
      const [first] = STOCK_COUNT_JOURNEY.bins;
      await page.goto('/inventory/counts?state=review');
      const list = dataGrid(page, 'Stock counts, newest first');
      const row = rowOf(list, hub.name).first();
      await expect(row).toContainText('In review');
      await row.getByRole('link', { name: `Review: Open the count of ${hub.name}` }).click();

      await expect(
        page.getByRole('heading', { name: `Review the count of ${hub.name}`, level: 1 }),
      ).toBeVisible();
      const lines = dataGrid(page, 'What was counted, against the records');
      // 38 against 40 in the first bin; 9 against 10 in the second; the third serial missing.
      await expect(rowOf(lines, cable.name).filter({ hasText: first }).first()).toContainText('-2');
      await expect(rowOf(lines, serials[2])).toContainText('-1');
      // The Inventory Manager holds no finance.cost.read: no value anywhere.
      await expect(page.getByText(/Net value/)).toHaveCount(0);
      await expect(
        page.getByText('No stock moved in the counted bins during the count.'),
      ).toBeVisible();
      await expectNoAxeViolations(page);
      await snap(page, 'count-review', { element: lines });

      // Another tab stands at the question before posting, which says three lines change stock.
      const stale = await page.context().newPage();
      await stale.goto(page.url());
      const stalePost = stale.getByRole('region', { name: 'Post this count' });
      await (await hydrated(stalePost.getByLabel('Note for the records'))).fill('Too early');
      await stalePost.getByRole('button', { name: 'Post count' }).click();
      const staleConfirm = stale.getByRole('dialog', { name: 'Post this count now' });
      await expect(staleConfirm).toContainText('3 lines change stock.');

      // The first bin's cable again: back to counting, then counted at 40 on the counting screen.
      await (
        await hydrated(
          page.getByRole('button', { name: `Count again: ${cable.name} in bin ${first}` }),
        )
      ).click();
      await expect(page.getByText('Asked for that item to be counted again.')).toBeVisible();
      await page.getByRole('link', { name: 'Open the counting screen' }).click();
      const cableRow = itemIn(page, first, cable.name);
      await expect(cableRow).toContainText('Count again');
      // The recount shows nothing of the first count.
      await expect(cableRow).not.toContainText('38');
      await expectBlind(page);
      await cableRow.getByRole('button', { name: `Count ${cable.name}` }).click();
      await cableRow.getByLabel('Quantity counted').fill('40');
      await cableRow.getByRole('button', { name: 'Save count' }).click();
      await expect(cableRow).toContainText('You entered 40 metres');
      await page.getByRole('button', { name: 'Send for review' }).click();
      await expect(page.getByText('Sent for review.')).toBeVisible();

      await page.getByRole('link', { name: 'Review this count' }).click();
      await expect(rowOf(lines, cable.name).filter({ hasText: first }).first()).toContainText(
        'First count 38',
      );
      // Now two do, so the other tab's question posts nothing, and that page reads the count again.
      await staleConfirm.getByRole('button', { name: 'Post count' }).click();
      await expect(stalePost.getByText('Someone else changed this')).toBeVisible();
      await expect(staleConfirm).toHaveCount(0);
      await expect(
        rowOf(dataGrid(stale, 'What was counted, against the records'), cable.name)
          .filter({ hasText: first })
          .first(),
      ).toContainText('First count 38');
      await stale.close();
      const post = page.getByRole('region', { name: 'Post this count' });
      await post.getByLabel('Note for the records').fill('Month-end count of the journey godown');
      await post.getByLabel(`Why ${serials[2]} is missing (optional)`).fill('Not on the rack');
      await expectNoAxeViolations(page);
      await post.getByRole('button', { name: 'Post count' }).click();
      // It asks first: the cable in the second bin and the missing serial change stock.
      const confirm = page.getByRole('dialog', { name: 'Post this count now' });
      await expect(confirm).toContainText('2 lines change stock. This cannot be undone.');
      await expectNoAxeViolations(page);
      await confirm.getByRole('button', { name: 'Not now' }).click();
      await expect(confirm).toBeHidden();
      await expect(post.getByLabel('Note for the records')).toHaveValue(
        'Month-end count of the journey godown',
      );
      await expect(page.getByText('Count posted.', { exact: false })).toHaveCount(0);
      await post.getByRole('button', { name: 'Post count' }).click();
      // A double press posts once.
      await confirm.getByRole('button', { name: 'Post count' }).dblclick();
      await expect(
        page.getByText('Count posted. The stock now matches what was counted.'),
      ).toBeVisible();
      await expect(page.getByText('Posted', { exact: true }).first()).toBeVisible();

      // The sheet for the record, printed from the review.
      await page.goto(page.url().replace('/review', '/sheet'));
      await expect(
        page.getByRole('heading', { name: 'Stock count sheet', level: 1 }),
      ).toBeVisible();
      await expect(
        page.frameLocator('iframe[title="Stock count sheet"]').getByText(pump.name).first(),
      ).toBeVisible();
      // The printed sheet is a document of its own, always light; axe checks the page around it.
      await expectNoAxeViolations(page, { removeFrames: 'iframe[title="Stock count sheet"]' });
    });
  });

  // A count of its own, so the pictures above hold no find.
  test.describe('of a bin holding a unit the records have in another', () => {
    /** The find's review, for whoever sees values to open. */
    let reviewPath = '';

    test.describe('as the Inventory Manager', () => {
      test.use(signedInAs('inventoryManager'));

      test('says where the records had it, on the review and once posted', async ({ page }) => {
        const { hub, cable, pump, serials } = journey();
        const [first, second] = STOCK_COUNT_JOURNEY.bins;
        const sentence = `The records had it in bin ${first}, ${hub.name}.`;
        await page.goto('/inventory/counts');
        await (await hydrated(page.getByRole('button', { name: 'Start a count' }))).click();
        const start = page.getByRole('dialog', { name: 'Start a stock count' });
        await start.getByLabel('Hub', { exact: true }).selectOption({ label: hub.name });
        await start.getByLabel('Chosen bins').check();
        await start.getByLabel(new RegExp(`^${second} `)).check();
        await start.getByRole('button', { name: 'Start count' }).click();
        await expect(
          page.getByRole('heading', { name: `Count ${hub.name}`, level: 1 }),
        ).toBeVisible();

        // The cable as the records have it, and a pump found that nothing here lists.
        const cableRow = itemIn(page, second, cable.name);
        await (
          await hydrated(cableRow.getByRole('button', { name: `Count ${cable.name}` }))
        ).click();
        await cableRow.getByLabel('Quantity counted').fill('9');
        await cableRow.getByRole('button', { name: 'Save count' }).click();
        await expect(cableRow).toContainText('You entered 9 metres');
        await page.getByLabel('Find an item').fill(pump.sku);
        await page.getByRole('button', { name: 'Find', exact: true }).click();
        const found = page.getByRole('region', { name: "Found an item that isn't listed?" });
        await found.getByRole('button', { name: `Count ${pump.name}` }).click();
        const serial = found.getByLabel('Serial number', { exact: true });
        await serial.fill(serials[0]);
        await serial.press('Enter');
        await found.getByRole('button', { name: 'Save count' }).click();
        const pumpRow = itemIn(page, second, pump.name);
        await expect(pumpRow).toContainText('You found 1 serial number');
        // Whoever counts is told nothing of the other bin.
        await expect(page.getByRole('main')).not.toContainText(first);
        await expect(page.getByRole('main')).not.toContainText('The records had it');
        await page.getByRole('button', { name: 'Send for review' }).click();
        await expect(page.getByText('Sent for review.')).toBeVisible();

        await page.getByRole('link', { name: 'Review this count' }).click();
        const lines = dataGrid(page, 'What was counted, against the records');
        await expect(rowOf(lines, serials[0])).toContainText('+1');
        await expect(rowOf(lines, serials[0])).toContainText(sentence);
        await expect(rowOf(lines, cable.name)).not.toContainText('The records had it');
        // The Inventory Manager sees no value, so nothing is said of the company's total.
        await expect(page.getByText(/Some items were found here/)).toHaveCount(0);
        await expectNoAxeViolations(page);

        const post = page.getByRole('region', { name: 'Post this count' });
        await post.getByLabel('Note for the records').fill('One pump stood in the wrong bin');
        await post.getByRole('button', { name: 'Post count' }).click();
        const confirm = page.getByRole('dialog', { name: 'Post this count now' });
        await expect(confirm).toContainText('1 line changes stock. This cannot be undone.');
        await confirm.getByRole('button', { name: 'Post count' }).click();
        await expect(
          page.getByText('Count posted. The stock now matches what was counted.'),
        ).toBeVisible();
        await expect(rowOf(lines, serials[0])).toContainText(sentence);
        const url = new URL(page.url());
        reviewPath = `${url.pathname}${url.search}`;
      });
    });

    test.describe('as the Executive', () => {
      test.use(signedInAs('executive'));

      test('says beside the net value that the total did not change, and on the sheet', async ({
        page,
      }) => {
        const { hub, serials } = journey();
        const [first] = STOCK_COUNT_JOURNEY.bins;
        const sentence = `The records had it in bin ${first}, ${hub.name}.`;
        const total =
          "Some items were found here but recorded in another bin. Moving them does not change the company's total stock.";
        expect(reviewPath).not.toBe('');
        await page.goto(reviewPath);
        const lines = dataGrid(page, 'What was counted, against the records');
        await expect(rowOf(lines, serials[0])).toContainText(sentence);
        await expect(page.getByText(/Net value of the differences/)).toBeVisible();
        await expect(page.getByText(total)).toBeVisible();
        await expectNoAxeViolations(page);

        await page.goto(reviewPath.replace('/review', '/sheet'));
        const sheet = page.frameLocator('iframe[title="Stock count sheet"]');
        await expect(sheet.getByText(sentence)).toBeVisible();
        await expect(sheet.getByText(total)).toBeVisible();
        await expectNoAxeViolations(page, { removeFrames: 'iframe[title="Stock count sheet"]' });
      });
    });
  });
});
