import type { Locator, Page } from '@playwright/test';
import {
  chooseMore,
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
import { addressesOf, holdScripts, pressAtOnce, sentWith } from './support/held-scripts';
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

/** The card of the item in hand on the counting screen. */
const cardOf = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

/** A line of the counting screen's lists, *Next* and *Counted*, by its item and bin. */
const lineIn = (page: Page, list: 'Next' | 'Counted', bin: string, name: string) =>
  page
    .getByRole('list', { name: list, exact: true })
    .getByRole('listitem')
    .filter({ hasText: name })
    .filter({ hasText: bin });

/** Takes an item of a bin in hand, unless it is there already, being the first to count. */
async function takeUp(page: Page, bin: string, name: string): Promise<void> {
  const card = cardOf(page, name);
  await expect(
    page.getByRole('list', { name: 'Next', exact: true }).or(card).first(),
  ).toBeVisible();
  const line = lineIn(page, 'Next', bin, name).getByRole('button');
  if (await line.isVisible()) await (await hydrated(line)).click();
  await expect(card).toContainText(bin);
}

/** Counts metres of the cable in a bin and saves them. */
async function countCable(page: Page, bin: string, qty: string): Promise<void> {
  const { cable } = journey();
  await takeUp(page, bin, cable.name);
  await (
    await hydrated(cardOf(page, cable.name).getByLabel('How many metres are here?'))
  ).fill(qty);
  await page.getByRole('button', { name: /^Save( and go to the next)?$/ }).click();
  await expect(lineIn(page, 'Counted', bin, cable.name)).toContainText(`You entered ${qty} metres`);
}

/**
 * On a phone with the text at double size, a narrow one too: nothing runs off the side of the
 * screen, no button of the bar at its foot either, which the page's width does not count; and
 * `name` keeps its room.
 */
async function expectRoomForLargeText(page: Page, name?: Locator): Promise<void> {
  const own = page.viewportSize();
  if (projectName() !== 'phone' || own === null) return;
  const text = (size: string) =>
    page.evaluate((to) => {
      document.documentElement.style.fontSize = to;
    }, size);
  await text('200%');
  for (const width of [own.width, 400, 320]) {
    await page.setViewportSize({ width, height: own.height });
    // Against the width that was set: on a phone the window's own grows with what runs off it.
    const beyond = await page.evaluate(
      (screen) => [
        ...(document.documentElement.scrollWidth > screen ? ['the page'] : []),
        ...[...document.querySelectorAll('main :is(button, a, input, select, h1, h2, li)')]
          .filter((part) => part.getBoundingClientRect().right > screen + 0.5)
          .map((part) => part.textContent),
      ],
      width,
    );
    expect(beyond, `off a screen of ${String(width)} px`).toEqual([]);
  }
  await page.setViewportSize(own);
  if (name !== undefined) expect((await name.boundingBox())?.width ?? 0).toBeGreaterThan(200);
  await text('');
}

/** Starts a count of the project's whole hub, or of one bin, from the list, which opens it. */
async function startCount(page: Page, bin?: string): Promise<void> {
  const { hub } = journey();
  await page.goto('/inventory/counts');
  await (await hydrated(page.getByRole('button', { name: 'Start a count' }))).click();
  const start = page.getByRole('dialog', { name: 'Start a stock count' });
  await start.getByLabel('Hub', { exact: true }).selectOption({ label: hub.name });
  await expect(start.getByLabel('The whole hub')).toBeChecked();
  await expectNoAxeViolations(page);
  if (bin !== undefined) {
    await start.getByLabel('Chosen bins').check();
    await start.getByLabel(new RegExp(`^${bin} `)).check();
  }
  await start.getByRole('button', { name: 'Start count' }).click();
  await expect(page.getByText('Count started.')).toBeVisible();
  await expect(page.getByRole('heading', { name: hub.name, level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/inventory\/counts\/[0-9a-f-]+/);
}

/** Sends what was counted for review, which asks first. */
async function sendForReview(page: Page): Promise<void> {
  const send = page.getByRole('button', { name: 'Send for review', exact: true });
  // The last item saved leaves nothing in hand: the keyboard is at what comes next.
  await expect(send).toBeFocused();
  await send.click();
  const question = page.getByRole('alertdialog', {
    name: `Send the count of ${journey().hub.name} for review?`,
  });
  await expect(question).toBeVisible();
  await expectNoAxeViolations(page);
  await question.getByRole('button', { name: 'Send for review' }).click();
  await expect(page.getByText('Sent for review.')).toBeVisible();
  await expect(page.getByText('This count is sent for review')).toBeVisible();
}

const MORE = 'More about this count';
const reviewOf = (countingUrl: string) =>
  countingUrl.replace(/(\/inventory\/counts\/[^/?]+)/, '$1/review');

test.describe('a stock count', () => {
  test.describe.configure({ mode: 'serial' });
  /** The cable's page, found by the Inventory Manager before the count starts. */
  let cardPath = '';

  test.describe('as the Inventory Manager', () => {
    test.use(signedInAs('inventoryManager'));

    test('is cancelled before anyone counts it', async ({ page }) => {
      const { hub, cable } = journey();
      await startCount(page);
      await expect(page.getByText(cable.name).first()).toBeVisible();

      await chooseMore(page, MORE, 'Cancel the count');
      const dialog = page.getByRole('dialog', { name: 'Cancel this count' });
      await expect(dialog).toBeVisible();
      await expectNoAxeViolations(page);
      // Thinking again keeps the count, and the keyboard goes back to its button.
      await dialog.getByRole('button', { name: 'Not now' }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByRole('button', { name: MORE })).toBeFocused();
      await chooseMore(page, MORE, 'Cancel the count');
      await dialog.getByLabel('Reason').fill('Started for the wrong godown');
      await dialog.getByRole('button', { name: 'Cancel the count' }).click();
      await expect(page.getByText('Count cancelled.')).toBeVisible();
      await expect(page.getByText('This count was cancelled')).toBeVisible();
      await expect(page.getByRole('button', { name: /^Save/ })).toHaveCount(0);

      // It is on Finished now, and no longer among the open ones.
      await page.goto('/inventory/counts');
      await expect(rowOf(dataGrid(page, 'Open counts'), hub.name)).toHaveCount(0);
      await page.goto('/inventory/counts?state=cancelled');
      await expect(rowOf(dataGrid(page, 'Finished counts'), hub.name).first()).toContainText(
        'Cancelled',
      );
      await expectNoAxeViolations(page);
    });

    test('is not cancelled from a page read before it was started, which then shows it', async ({
      page,
    }) => {
      const { cable } = journey();
      const [first] = STOCK_COUNT_JOURNEY.bins;
      await startCount(page);
      const counting = await page.context().newPage();
      await counting.goto(page.url());
      await hydrated(page.getByRole('button', { name: MORE }));

      // Someone counts the cable while the page is open.
      await countCable(counting, first, '38');

      await chooseMore(page, MORE, 'Cancel the count');
      await expect(
        page.getByText('Someone has started counting. Look at what is counted before you cancel.'),
      ).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(lineIn(page, 'Counted', first, cable.name)).toContainText('You entered 38');

      // The review still cancels it, and says what is lost.
      await counting.goto(reviewOf(counting.url()));
      await chooseMore(counting, MORE, 'Cancel the count');
      const dialog = counting.getByRole('dialog', { name: 'Cancel this count' });
      await expect(dialog.getByText('anything already counted is lost')).toBeVisible();
      await dialog.getByLabel('Reason').fill('Started for the wrong godown');
      await dialog.getByRole('button', { name: 'Cancel the count' }).click();
      await expect(counting.getByText('Count cancelled.')).toBeVisible();
      await counting.close();
    });

    test('loses nothing where the signal is slow or gone', async ({ page }) => {
      const { cable, pump, serials } = journey();
      const [first] = STOCK_COUNT_JOURNEY.bins;
      const code = '**/_next/static/chunks/**';
      await startCount(page, first);
      await takeUp(page, first, cable.name);
      const qty = await hydrated(cardOf(page, cable.name).getByLabel('How many metres are here?'));
      await qty.fill('38');

      // The form for an unlisted item is fetched on the press: with no signal that is said, what is
      // typed stays, and the next press opens it.
      await page.waitForLoadState('networkidle');
      await page.route(code, (route) => route.abort('internetdisconnected'));
      const add = page.getByRole('button', { name: 'Add an unlisted item' });
      await add.click();
      await expect(page.getByText('This did not open. Check your connection')).toBeVisible();
      await expect(qty).toHaveValue('38');
      await expect(add).toBeFocused();
      await page.unroute(code);
      await add.click();
      const unlisted = page.getByRole('dialog');
      await expect(unlisted).toBeVisible();
      await unlisted.getByRole('button', { name: 'Not now' }).click();
      await expect(qty).toHaveValue('38');
      await countCable(page, first, '38');

      // The pump is next. Its box stands in the server's own page.
      const html = await (await page.request.get(page.url())).text();
      expect(html).toContain('id="count-serial"');
      const known = new Set(html.match(/\/_next\/static\/chunks\/[^"'\\?]+/g));
      let release: () => void = () => undefined;
      const signal = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(code, async (route) => {
        // What the server's page does not name itself comes late.
        if (!known.has(new URL(route.request().url()).pathname)) await signal;
        await route.continue();
      });
      await page.goto(page.url(), { waitUntil: 'commit' });
      const save = page.getByRole('button', { name: 'Save', exact: true });
      await hydrated(page.getByRole('button', { name: 'Add an unlisted item' }));
      await expect(save).toHaveAttribute('aria-busy', 'true');
      const serial = cardOf(page, pump.name).getByLabel('Or type the serial number');
      const address = page.url();
      await serial.fill(serials[0]);
      await serial.press('Enter');
      await save.click({ force: true });
      release();
      await expect(save).not.toHaveAttribute('aria-busy', 'true');
      expect(page.url()).toBe(address);
      await expect(serial).toHaveValue(serials[0]);
      await serial.press('Enter');
      await expect(cardOf(page, pump.name).getByText('1 serial number so far.')).toBeVisible();
      await page.unroute(code);

      await chooseMore(page, MORE, 'Cancel the count');
      const cancel = page.getByRole('dialog', { name: 'Cancel this count' });
      await cancel.getByLabel('Reason').fill('Started to try the signal');
      await cancel.getByRole('button', { name: 'Cancel the count' }).click();
      await expect(page.getByText('Count cancelled.')).toBeVisible();
    });

    test('is counted once when Save is pressed before the page is ready', async ({ page }) => {
      test.slow();
      const { cable } = journey();
      const [first] = STOCK_COUNT_JOURNEY.bins;
      await startCount(page, first);
      const address = page.url();
      const addresses = addressesOf(page);
      const sent = sentWith(page, '37.125');
      const letThrough = await holdScripts(page);
      await page.goto(address, { waitUntil: 'commit' });
      const card = cardOf(page, cable.name);
      await card.getByLabel('How many metres are here?').fill('37.125');
      const save = page.getByRole('button', { name: /^Save( and go to the next)?$/ });
      await pressAtOnce(save, 2);
      expect(sent).toHaveLength(0);
      letThrough();
      await expect(lineIn(page, 'Counted', first, cable.name)).toContainText(
        'You entered 37.125 metres',
      );
      expect(sent).toHaveLength(1);
      for (const one of await addresses()) expect(one).not.toContain('37.125');

      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await chooseMore(page, MORE, 'Cancel the count');
      const cancel = page.getByRole('dialog', { name: 'Cancel this count' });
      await cancel.getByLabel('Reason').fill('Started to try a slow line');
      await cancel.getByRole('button', { name: 'Cancel the count' }).click();
      await expect(page.getByText('Count cancelled.')).toBeVisible();
    });

    test('is started for a hub', async ({ page }) => {
      const { hub, cable } = journey();
      // The cable's page, to open again as the counter.
      await page.goto(`/inventory/stock?view=items&q=${encodeURIComponent(cable.sku)}`);
      await (await hydrated(page.getByRole('link', { name: cable.name }).first())).click();
      await expect(page.getByRole('heading', { name: cable.name, level: 1 })).toBeVisible();
      await expect(page.getByRole('main')).toContainText(hub.name);
      const url = new URL(page.url());
      cardPath = `${url.pathname}${url.search}`;

      await page.goto('/inventory/counts');
      await expect(page.getByRole('heading', { name: 'Stock counts', level: 1 })).toBeVisible();
      await expectNoAxeViolations(page);
      await startCount(page);
    });
  });

  test.describe('as the Store Manager', () => {
    test.use(signedInAs('storeManager'));

    test('is counted blind, with nothing of the counted shelves on the item’s page', async ({
      page,
    }) => {
      const { hub, cable, pump, serials } = journey();
      const [first, second] = STOCK_COUNT_JOURNEY.bins;
      // While the count is live, the item's page holds nothing of the counted hub.
      expect(cardPath).not.toBe('');
      await page.goto(cardPath);
      await expect(page.getByRole('heading', { name: cable.name, level: 1 })).toBeVisible();
      // It says the stock is being counted.
      await expect(page.getByText('Some of this stock is being counted')).toBeVisible();
      await expect(page.getByRole('main')).not.toContainText(hub.name);
      // Hidden is said to be hidden, in one place: nothing beside it says that there is none.
      await expect(page.getByRole('main')).not.toContainText(
        /None on hand|No stock is held|No movements yet|Nothing has moved/,
      );
      await expectBlind(page);
      await expectNoAxeViolations(page);

      await page.goto('/inventory/counts');
      const list = dataGrid(page, 'Open counts');
      await expect(page.getByRole('button', { name: 'Start a count' })).toHaveCount(0);
      await rowOf(list, hub.name)
        .getByRole('link', { name: `Count, ${hub.name}` })
        .click();

      // The counting screen: one item with its bin, and nothing of what the records hold.
      await expect(page.getByRole('heading', { name: hub.name, level: 1 })).toBeVisible();
      await expect(page.getByText('3 of 3 items left to count')).toBeVisible();
      await expectBlind(page);
      await snap(page, 'count-to-count');
      await expectNoAxeViolations(page);

      // With the text at double size on a phone the item's name keeps its room beside or under its
      // bin, and nothing runs off the screen.
      await expectRoomForLargeText(page, page.getByRole('heading', { level: 2 }).first());

      // The cable in the first bin: 38 metres on the shelf. Nothing typed is no count.
      await takeUp(page, first, cable.name);
      await (await hydrated(page.getByRole('button', { name: 'Save and go to the next' }))).click();
      await expect(page.getByText('Enter zero or more, with up to three decimals.')).toBeVisible();
      await expectNoAxeViolations(page);
      await countCable(page, first, '38');
      await expect(page.getByText('2 of 3 items left to count')).toBeVisible();

      // The cable in the second bin, as many as the shelf holds.
      await countCable(page, second, '9');

      // The pump: two serials, the second scanned twice.
      await takeUp(page, first, pump.name);
      const card = cardOf(page, pump.name);
      const serial = await hydrated(card.getByLabel('Or type the serial number'));
      for (const code of [serials[0], serials[1], serials[1]]) {
        await serial.fill(code);
        await serial.press('Enter');
      }
      await expect(card.getByText(`${serials[1]} is already in the list`)).toBeVisible();
      await expect(
        card.getByRole('list', { name: 'Serial numbers scanned' }).getByRole('listitem'),
      ).toHaveCount(2);
      await expect(card.getByText('2 serial numbers so far.')).toBeVisible();
      await expectBlind(page);
      // The cable's notice closes before the picture (slice-integration §10).
      await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
      await snap(page, 'count-serials', { element: card });
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(lineIn(page, 'Counted', first, pump.name)).toContainText(
        'You found 2 serial numbers',
      );
      // Nor with everything counted, each line with its button.
      await expectRoomForLargeText(page);

      await expect(page.getByText('Every item is counted.')).toBeVisible();
      await expectBlind(page);
      await sendForReview(page);
      // The review is the Inventory Manager's.
      await expect(page.getByRole('button', { name: MORE })).toHaveCount(0);
      await expectBlind(page);
    });
  });

  test.describe('as the Inventory Manager, again', () => {
    test.use(signedInAs('inventoryManager'));

    test('is reviewed, one item counted again, and posted', async ({ page }) => {
      const { hub, cable, pump, serials } = journey();
      const [first] = STOCK_COUNT_JOURNEY.bins;
      await page.goto('/inventory/counts?state=review');
      const row = rowOf(dataGrid(page, 'Open counts'), hub.name);
      await expect(row).toContainText('3 items differ');
      await expect(row).toContainText('3 of 3');
      await row.getByRole('link', { name: `Review, ${hub.name}` }).click();

      await expect(page.getByRole('heading', { name: hub.name, level: 1 })).toBeVisible();
      await expect(page.getByText('3 of 3 items differ from the records')).toBeVisible();
      const items = (of: Page) => dataGrid(of, 'Differences');
      const cableRow = (of: Page) => rowOf(items(of), cable.name).filter({ hasText: first });
      // 38 against 40 in the first bin; 9 against 10 in the second; the third serial missing.
      await expect(cableRow(page)).toContainText('-2');
      await expect(rowOf(items(page), pump.name)).toContainText(
        `Serial number ${serials[2]} was not found.`,
      );
      // The Inventory Manager holds no finance.cost.read: no value anywhere.
      await expect(page.getByRole('main')).not.toContainText('₹');
      await expectNoAxeViolations(page);
      await snap(page, 'count-review', { element: items(page) });

      // Another tab stands at the question before posting, which says three items change.
      const stale = await page.context().newPage();
      await stale.goto(page.url());
      await (await hydrated(stale.getByRole('button', { name: 'Post the count' }))).click();
      const question = (of: Page) => of.getByRole('dialog', { name: 'Post this count?' });
      await expect(question(stale)).toContainText('The stock of 3 items changes');
      await question(stale).getByLabel('Why the stock differs').fill('Too early');

      // The first bin's cable again: back to counting, then counted at 40 on the counting screen.
      const countAgain = await hydrated(
        page
          .getByRole('button', { name: `Count again: ${cable.name} in bin ${first}` })
          .filter({ visible: true }),
      );
      await countAgain.click();
      // It asks first: the count goes back to its counter.
      const again = page.getByRole('alertdialog', { name: `Count ${cable.name} again?` });
      await expect(again).toBeVisible();
      await expectNoAxeViolations(page);
      await again.getByRole('button', { name: 'Keep what was counted' }).click();
      await expect(again).toHaveCount(0);
      await expect(countAgain).toBeFocused();
      await countAgain.click();
      await again.getByRole('button', { name: 'Count again' }).click();
      await expect(page.getByText('Asked for that item to be counted again.')).toBeVisible();
      await expect(page.getByText('1 item is being counted again')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Post the count' })).toHaveCount(0);
      await page.getByRole('link', { name: 'Open the counting page' }).click();
      await expect(cardOf(page, cable.name)).toContainText('Count this one again');
      // The recount shows nothing of the first count.
      await expect(cardOf(page, cable.name)).not.toContainText('38');
      await expectBlind(page);
      await countCable(page, first, '40');
      await sendForReview(page);

      await chooseMore(page, MORE, 'Review this count');
      await expect(page.getByText('2 of 3 items differ from the records')).toBeVisible();
      await expect(cableRow(page)).toHaveCount(0);
      await page.getByRole('link', { name: /^All items/ }).click();
      await expect(
        rowOf(dataGrid(page, 'All items'), cable.name).filter({ hasText: first }),
      ).toContainText('First counted as 38');
      await expectNoAxeViolations(page);

      // Now two do, so the other tab's question posts nothing, keeps what was typed, and asks again
      // with what the count now is.
      await question(stale).getByRole('button', { name: 'Post the count' }).click();
      await expect(question(stale).getByText('Someone else changed this')).toBeVisible();
      await expect(question(stale)).toContainText('The stock of 2 items changes');
      await expect(question(stale).getByLabel('Why the stock differs')).toHaveValue('Too early');
      await stale.close();

      const post = page.getByRole('button', { name: 'Post the count' });
      await post.click();
      // It says what changes: the cable in the second bin and the missing serial. It needs a note.
      await expect(question(page)).toContainText(
        'The stock of 2 items changes to what was found. This cannot be undone.',
      );
      await question(page).getByRole('button', { name: 'Post the count' }).click();
      await expect(question(page).getByText('Write 3 to 300 characters.')).toBeVisible();
      await expectNoAxeViolations(page);
      await question(page).getByRole('button', { name: 'Not now' }).click();
      await expect(question(page)).toBeHidden();
      await expect(post).toBeFocused();
      await expect(page.getByText('Count posted.', { exact: false })).toHaveCount(0);
      await post.click();
      await question(page)
        .getByLabel('Why the stock differs')
        .fill('Month-end count of the journey godown');
      await question(page)
        .getByLabel(`Why ${serials[2]} is missing (optional)`)
        .fill('Not on the rack');
      // A double press posts once.
      await question(page).getByRole('button', { name: 'Post the count' }).dblclick();
      await expect(
        page.getByText('Count posted. The stock now matches what was counted.'),
      ).toBeVisible();
      await expect(page.getByText('Finished', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('Note: Month-end count of the journey godown')).toBeVisible();
      await expectNoAxeViolations(page);

      // The sheet for the record, printed from the review.
      await expect(page.getByRole('link', { name: /^Print to sign/ })).toBeVisible();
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
        const { hub, pump, serials } = journey();
        const [first, second] = STOCK_COUNT_JOURNEY.bins;
        const sentence = `The records had ${serials[0]} in bin ${first}, ${hub.name}.`;
        await startCount(page, second);

        // The cable as the records have it, and a pump found that nothing here lists.
        await countCable(page, second, '9');
        await (await hydrated(page.getByRole('button', { name: 'Add an unlisted item' }))).click();
        const found = page.getByRole('dialog', { name: 'Add an unlisted item' });
        await found.getByLabel('Find an item').fill(pump.sku);
        await found.getByRole('button', { name: 'Find', exact: true }).click();
        await found.getByRole('button', { name: `Count ${pump.name}` }).click();
        const card = cardOf(page, pump.name);
        const serial = await hydrated(card.getByLabel('Or type the serial number'));
        await serial.fill(serials[0]);
        await serial.press('Enter');
        await page.getByRole('button', { name: 'Save', exact: true }).click();
        await expect(lineIn(page, 'Counted', second, pump.name)).toContainText(
          'You found 1 serial number',
        );
        // Whoever counts is told nothing of the other bin.
        await expect(page.getByRole('main')).not.toContainText(first);
        await expect(page.getByRole('main')).not.toContainText('The records had');
        await sendForReview(page);

        await chooseMore(page, MORE, 'Review this count');
        const lines = dataGrid(page, 'Differences');
        await expect(rowOf(lines, pump.name)).toContainText('+1');
        await expect(rowOf(lines, pump.name)).toContainText(sentence);
        // The Inventory Manager sees no value, so nothing is said of the company's total.
        await expect(page.getByText(/Some items were found here/)).toHaveCount(0);
        await expectNoAxeViolations(page);

        await (await hydrated(page.getByRole('button', { name: 'Post the count' }))).click();
        const question = page.getByRole('dialog', { name: 'Post this count?' });
        await expect(question).toContainText('The stock of 1 item changes');
        await question.getByLabel('Why the stock differs').fill('One pump stood in the wrong bin');
        await question.getByRole('button', { name: 'Post the count' }).click();
        await expect(
          page.getByText('Count posted. The stock now matches what was counted.'),
        ).toBeVisible();
        await expect(rowOf(dataGrid(page, 'What was corrected'), pump.name)).toContainText(
          sentence,
        );
        const url = new URL(page.url());
        reviewPath = `${url.pathname}${url.search}`;
      });
    });

    test.describe('as the Executive', () => {
      test.use(signedInAs('executive'));

      test('says beside the net value that the total did not change, and on the sheet', async ({
        page,
      }) => {
        const { hub, pump, serials } = journey();
        const [first] = STOCK_COUNT_JOURNEY.bins;
        const sentence = `The records had ${serials[0]} in bin ${first}, ${hub.name}.`;
        const total =
          "Some items were found here but recorded in another bin. Moving them does not change the company's total stock.";
        expect(reviewPath).not.toBe('');
        await page.goto(reviewPath);
        await expect(rowOf(dataGrid(page, 'What was corrected'), pump.name)).toContainText(
          sentence,
        );
        await page.goto(`${reviewPath.replace(/\?.*$/, '')}?view=value`);
        await expect(page.getByText(/Net value of the differences/)).toBeVisible();
        await expect(page.getByText(total)).toBeVisible();
        await expectNoAxeViolations(page);

        await page.goto(reviewPath.replace('/review', '/sheet'));
        const sheet = page.frameLocator('iframe[title="Stock count sheet"]');
        await expect(
          sheet.getByText(`The records had it in bin ${first}, ${hub.name}.`),
        ).toBeVisible();
        await expect(sheet.getByText(total)).toBeVisible();
        await expectNoAxeViolations(page, { removeFrames: 'iframe[title="Stock count sheet"]' });
      });
    });
  });
});
