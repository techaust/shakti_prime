import type { Page } from '@playwright/test';
import {
  chooseMore,
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  openPhoneMenu,
  projectName,
  rowOf,
  showCompany,
  savedMessagesGone,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { SNAPSHOT_COMPANY, STOCK_COUNT_JOURNEY, STOCK_JOURNEY } from './support/users';

// H1's stock screens (docs/03-roadmap-appendix/phase3.md §6.2). The seed gives each project an
// item of company 1 with stock in the journeys' godown (`e2e/setup/stock.ts`), which the Inventory
// Manager adjusts, moves between bins and reverses from its stock card; and the snapshot company
// a godown of its own with two items' stock at fixed test costs, dated to the snapshot's own day,
// which the Executive values and the screenshots show. No quantity or cost here is a client
// figure. Each run's notes carry a word of their own, so a row is found by its note on a database
// earlier runs used.

const NOT_FOUND = /^We couldn[’']t find this screen$/;

/** Finds the item in the list of every item by its code, and opens its page. */
async function openItem(page: Page, item: { sku: string; name: string }): Promise<void> {
  await page.goto('/inventory/stock?view=items');
  await expect(page.getByRole('heading', { name: 'Stock', level: 1 })).toBeVisible();
  // It searches as it is typed.
  await (await hydrated(page.getByLabel('Item name or code'))).fill(item.sku);
  const list = dataGrid(page, 'Stock by item');
  const row = rowOf(list, item.sku);
  await expect(row).toHaveCount(1);
  // The answer has come once the item stands alone; before that it is one of all, and the page's
  // title goes and comes again with the answer.
  await expect(list.getByRole('link')).toHaveCount(1);
  await expect(page).toHaveTitle(/^Stock/);
  await expectNoAxeViolations(page);
  await row.getByRole('link', { name: item.name }).click();
  await expect(page.getByRole('heading', { name: item.name, level: 1 })).toBeVisible();
}

test.describe('as the Inventory Manager, an item’s stock card', () => {
  test.use(signedInAs('inventoryManager'));

  test('finds the item, adjusts its stock, moves it between bins and reverses the move', async ({
    page,
  }) => {
    const item = STOCK_JOURNEY.items[projectName()];
    const [fromBin, toBin] = STOCK_JOURNEY.bins;
    const run = `R${String(Date.now()).slice(-8)}`;
    await openItem(page, item);
    // Where it is, in each hub.
    await expect(
      page.getByRole('region', { name: 'In each hub' }).getByText(STOCK_JOURNEY.hub.name),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    // A gain of 5 metres in the first bin, with why.
    await (await hydrated(page.getByRole('button', { name: 'Adjust stock' }))).click();
    const adjust = page.getByRole('dialog', { name: `Adjust stock of ${item.name}` });
    await expect(adjust).toBeVisible();
    await adjust.getByLabel('Hub').selectOption({ label: STOCK_JOURNEY.hub.name });
    await adjust.getByLabel('Bin', { exact: true }).selectOption({ label: `${fromBin} (Storage)` });
    await snap(page, 'stock-adjust-dialog', { element: adjust });
    await adjust.getByLabel('Change').selectOption({ label: 'Found (add stock)' });
    await adjust.getByLabel('Quantity').fill('5');
    const gainNote = `Found behind the rack, walk ${run}`;
    await adjust.getByLabel('Reason').fill(gainNote);
    await expectNoAxeViolations(page);
    await adjust.getByRole('button', { name: 'Save adjustment' }).click();
    await expect(page.getByText('Stock adjusted.')).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Last movements' }).getByRole('listitem').first(),
    ).toContainText('Found (gain)');

    // Two metres from the first bin to the second: the newest movement of this project's item.
    await savedMessagesGone(page);
    await chooseMore(page, `More about ${item.name}`, 'Move between bins');
    const move = page.getByRole('dialog', { name: `Move ${item.name} between bins` });
    await move.getByLabel('Hub').selectOption({ label: STOCK_JOURNEY.hub.name });
    await move.getByLabel('From bin').selectOption({ label: `${fromBin} (Storage)` });
    await move.getByLabel('To bin').selectOption({ label: `${toBin} (Storage)` });
    await snap(page, 'stock-move-dialog', { element: move });
    await move.getByLabel('Quantity').fill('2');
    await expectNoAxeViolations(page);
    await move.getByRole('button', { name: 'Move stock' }).click();
    await expect(page.getByText('Stock moved.')).toBeVisible();
    // Every movement stands on a page of its own, from the item's.
    await page.getByRole('link', { name: 'Show all movements' }).click();
    const movements = dataGrid(page, 'Stock movements, newest first');
    await expect(rowOf(movements, gainNote)).toContainText('Found (gain)');
    await expectNoAxeViolations(page);
    // A move carries no note: it is the newest movement of an item that is this project's alone,
    // the first body row of the table or the first card of a phone's list.
    const moved = movements.locator('tbody tr').or(movements.getByRole('listitem')).first();
    await expect(moved).toContainText('Moved between bins');
    await expect(moved).toContainText(`${STOCK_JOURNEY.hub.name}, bin ${toBin}`);

    // Made in error: reversed from its row, with a note of this run.
    await savedMessagesGone(page);
    await moved.getByRole('button', { name: /^Reverse: / }).click();
    const reverse = page.getByRole('dialog', { name: 'Reverse this movement' });
    await snap(page, 'stock-reverse-dialog', { element: reverse });
    const reverseNote = `Moved to the wrong bin, walk ${run}`;
    await reverse.getByLabel('Reason (optional)').fill(reverseNote);
    await expectNoAxeViolations(page);
    await reverse.getByRole('button', { name: 'Reverse movement' }).click();
    await expect(page.getByText('Movement reversed.')).toBeVisible();
    await expect(rowOf(movements, reverseNote)).toContainText('Reversed');
    // Its button went with it: the keyboard is still on the page.
    await expect(page.locator('main a:focus, main button:focus')).toHaveCount(1);
    // The reversal is now the newest row; the move, below it, says it was undone.
    const undone = movements
      .locator('tbody tr')
      .or(movements.getByRole('listitem'))
      .filter({ hasText: 'Moved between bins' })
      .first();
    await expect(undone).toContainText('Undone by a reversal');
  });

  test('an answer lost on its way back is no second movement when it is sent again', async ({
    page,
  }) => {
    const item = STOCK_JOURNEY.items[projectName()];
    const [bin] = STOCK_JOURNEY.bins;
    const note = `Found under the bench, walk R${String(Date.now()).slice(-8)}`;
    await openItem(page, item);
    await (await hydrated(page.getByRole('button', { name: 'Adjust stock' }))).click();
    const adjust = page.getByRole('dialog', { name: `Adjust stock of ${item.name}` });
    await adjust.getByLabel('Hub').selectOption({ label: STOCK_JOURNEY.hub.name });
    await adjust.getByLabel('Bin', { exact: true }).selectOption({ label: `${bin} (Storage)` });
    await adjust.getByLabel('Change').selectOption({ label: 'Found (add stock)' });
    await adjust.getByLabel('Quantity').fill('1.5');
    await adjust.getByLabel('Reason').fill(note);

    // The server saves it, and the connection goes before its answer is here.
    let saved = 0;
    await page.route('**/inventory/stock/**', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      const answer = await route.fetch();
      expect(answer.ok()).toBe(true);
      saved += 1;
      return route.abort('connectionreset');
    });
    const save = adjust.getByRole('button', { name: 'Save adjustment' });
    await save.click();
    await expect(adjust.getByRole('alert')).toContainText('Nothing is saved twice.');
    expect(saved).toBe(1);
    await expectNoAxeViolations(page);
    await page.unroute('**/inventory/stock/**');
    await save.click();
    await expect(page.getByText('Stock adjusted.')).toBeVisible();

    await page.getByRole('link', { name: 'Show all movements' }).click();
    const movements = dataGrid(page, 'Stock movements, newest first');
    const written = movements
      .locator('tbody tr')
      .or(movements.getByRole('listitem'))
      .filter({ hasText: note });
    await expect(written).toHaveCount(1);
    await expect(written).toContainText('1.5');
  });

  test('goes back to the list as it was, with its search, tab and filter', async ({ page }) => {
    const item = STOCK_JOURNEY.items[projectName()];
    const list = `/inventory/stock?view=items&company=1&category=cable&q=${item.sku}`;
    await page.goto(list);
    const back = page.locator('main').getByRole('link', { name: 'Stock', exact: true });
    await rowOf(dataGrid(page, 'Stock by item'), item.sku)
      .getByRole('link', { name: item.name })
      .click();
    await expect(page.getByRole('heading', { name: item.name, level: 1 })).toBeVisible();
    await expect(back.first()).toHaveAttribute('href', list);
    await back.first().click();
    await expect(page.getByLabel('Item name or code')).toHaveValue(item.sku);
    // The other tabs of Stock keep the company.
    await expect(
      page.getByRole('link', { name: 'Hubs and bins', exact: true }).first(),
    ).toHaveAttribute('href', '/inventory/hubs?company=1');
  });

  // Both set a level of the project's one item, and its menu says whether it has any: in turn.
  test.describe('its reorder levels', () => {
    test.describe.configure({ mode: 'serial' });

    test('sets a reorder level, and is asked before it is removed', async ({ page }) => {
      const item = STOCK_JOURNEY.items[projectName()];
      const hub = STOCK_JOURNEY.hub.name;
      const otherHub = STOCK_COUNT_JOURNEY.projects[projectName()].hub.name;
      const menu = `More about ${item.name}`;
      const levels = page.getByRole('region', { name: 'Reorder level' });
      const rule = (at: string) =>
        levels.getByText(
          `When less than 10 is free or due in at ${at}, a purchase order for 100 metres is drafted.`,
        );
      await openItem(page, item);
      const setLevel = async (at: string, line: string) => {
        await chooseMore(page, menu, line);
        const dialog = page.getByRole('dialog', { name: `Reorder level of ${item.name}` });
        await dialog.getByLabel('Hub').selectOption({ label: at });
        await expectNoAxeViolations(page);
        // A level of nothing is no level.
        await dialog.getByRole('button', { name: 'Save the level' }).click();
        await expect(dialog.getByText('Enter a quantity above zero').first()).toBeVisible();
        await dialog.getByLabel(/^Reorder level/).fill('10');
        await dialog.getByLabel(/^Quantity to order/).fill('100');
        await dialog.getByRole('button', { name: 'Save the level' }).click();
        await expect(dialog).toBeHidden();
        await expect(rule(at)).toBeVisible();
      };
      await setLevel(hub, 'Set a reorder level');

      await chooseMore(page, menu, `Remove the level at ${hub}`);
      const question = (at: string) =>
        page.getByRole('alertdialog', { name: `Remove the reorder level at ${at}?` });
      await expectNoAxeViolations(page);
      await question(hub).getByRole('button', { name: 'Keep the level' }).click();
      await expect(question(hub)).toHaveCount(0);
      await expect(page.getByRole('button', { name: menu })).toBeFocused();

      // A removal whose answer never comes says so in its own question, and not in another level's.
      await setLevel(otherHub, 'Change the reorder level');
      await page.route('**/inventory/stock/**', (route) =>
        route.request().method() === 'POST' ? route.abort() : route.continue(),
      );
      await chooseMore(page, menu, `Remove the level at ${otherHub}`);
      await question(otherHub).getByRole('button', { name: 'Remove the level' }).click();
      await expect(question(otherHub).getByRole('alert')).toBeVisible();
      await question(otherHub).getByRole('button', { name: 'Keep the level' }).click();
      await page.unroute('**/inventory/stock/**');
      await chooseMore(page, menu, `Remove the level at ${hub}`);
      await expect(question(hub)).toBeVisible();
      await expect(question(hub).getByRole('alert')).toHaveCount(0);

      // Pressed twice it is removed once, and the keyboard is back at the menu.
      await question(hub).getByRole('button', { name: 'Remove the level' }).dblclick();
      await expect(page.getByText('Reorder level removed.')).toBeVisible();
      await expect(rule(hub)).toHaveCount(0);
      await expect(page.getByRole('button', { name: menu })).toBeFocused();
      await chooseMore(page, menu, `Remove the level at ${otherHub}`);
      await question(otherHub).getByRole('button', { name: 'Remove the level' }).click();
      await expect(levels.getByText('No reorder level is set')).toBeVisible();
    });

    test('a reorder level a colleague set meanwhile is told before it is replaced', async ({
      page,
      browser,
    }) => {
      const item = STOCK_JOURNEY.items[projectName()];
      const hub = STOCK_JOURNEY.hub.name;
      const menu = `More about ${item.name}`;
      const levelOf = async (of: Page) => {
        await chooseMore(of, menu, 'Set a reorder level');
        const dialog = of.getByRole('dialog', { name: `Reorder level of ${item.name}` });
        await dialog.getByLabel('Hub').selectOption({ label: hub });
        return dialog;
      };
      await openItem(page, item);
      const mine = await levelOf(page);
      await mine.getByLabel(/^Quantity to order/).fill('300');

      // The Executive has the same item open, and saves first.
      const elsewhere = await browser.newContext(signedInAs('executive'));
      const colleague = await elsewhere.newPage();
      await colleague.goto(page.url());
      const theirs = await levelOf(colleague);
      await theirs.getByLabel(/^Reorder level/).fill('20');
      await theirs.getByLabel(/^Quantity to order/).fill('200');
      await theirs.getByRole('button', { name: 'Save the level' }).click();
      await expect(theirs).toBeHidden();
      await elsewhere.close();

      await mine.getByLabel(/^Reorder level/).fill('10');
      await mine.getByRole('button', { name: 'Save the level' }).click();
      const told = mine.getByRole('group', {
        name: 'This changed while it was open on your screen',
      });
      await expect(told).toBeFocused();
      await expect(told).toContainText('Arvind Mehta');
      await expect(told).toContainText('200');
      await expect(mine.getByLabel(/^Reorder level/)).toHaveValue('10');
      await expect(mine.getByLabel(/^Quantity to order/)).toHaveValue('300');
      await expectNoAxeViolations(page);
      await mine.getByRole('button', { name: 'Save the level' }).click();
      await expect(mine).toBeHidden();
      await expect(
        page.getByText(
          `When less than 10 is free or due in at ${hub}, a purchase order for 300 metres is drafted.`,
        ),
      ).toBeVisible();
      await chooseMore(page, menu, `Remove the level at ${hub}`);
      await page
        .getByRole('alertdialog', { name: `Remove the reorder level at ${hub}?` })
        .getByRole('button', { name: 'Remove the level' })
        .click();
      await expect(page.getByText('No reorder level is set')).toBeVisible();
    });
  });

  test('sees first what runs low, with what each item needs', async ({ page }) => {
    // JRN-CNL-1's order of company 1 waits for more than its hub holds (`e2e/setup`).
    await page.goto('/inventory/stock?q=JRN-CNL-1');
    const list = dataGrid(page, 'Items running low, the most pressing first');
    const row = rowOf(list, 'JRN-CNL-1');
    await expect(row).toContainText('1 order waits for 1');
    await expect(row).toContainText('Nothing is ordered');
    await expectNoAxeViolations(page);
    await row.getByRole('link', { name: 'Journey canal pump 1' }).click();
    await expect(page.getByText('An order waits for 1 of these')).toBeVisible();
    await expect(
      page
        .getByRole('button', { name: 'Order more' })
        .or(page.getByRole('link', { name: 'Order more' })),
    ).toBeVisible();
    await page.goBack();
    // Nothing by that name says so, with the way out.
    await (await hydrated(page.getByLabel('Item name or code'))).fill('no such item');
    await expect(page.getByText('No item matches')).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('link', { name: 'Show every item' }).click();
    await expect(page.getByLabel('Item name or code')).toHaveValue('');
  });

  test('cannot open the stock valuation, and the menu does not offer it', async ({ page }) => {
    await page.goto('/inventory/valuation');
    await expect(page.getByRole('heading', { name: NOT_FOUND })).toBeVisible();
    await page.goto('/inventory/stock');
    await expect(page.getByRole('heading', { name: 'Stock', level: 1 })).toBeVisible();
    // The screens of the menu's Stock entry are tabs on each of them.
    await expect(
      page.getByRole('link', { name: 'Hubs and bins', exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: /^(Stock valuation|Value)$/ })).toHaveCount(0);
    // On a phone the menu is drawn only once it is opened.
    if (projectName() === 'phone') {
      await openPhoneMenu(page);
      await expect(page.getByRole('link', { name: 'Stock valuation' })).toHaveCount(0);
    }
  });

  test('reads the hubs and bins with no form to change them', async ({ page }) => {
    await page.goto('/inventory/hubs');
    await expect(page.getByRole('heading', { name: 'Hubs and bins', level: 1 })).toBeVisible();
    await (
      await hydrated(page.getByLabel('Hub', { exact: true }))
    ).selectOption({ label: STOCK_JOURNEY.hub.name });
    await expect(dataGrid(page, `Bins of ${STOCK_JOURNEY.hub.name}`)).toBeVisible();
    await expect(page.getByRole('button', { name: /^Add a (hub|bin)$/ })).toHaveCount(0);
    // Its labels are printed; nothing of it is changed.
    await (
      await hydrated(page.getByRole('button', { name: `More about ${STOCK_JOURNEY.hub.name}` }))
    ).click();
    await expect(page.getByRole('menu').getByRole('menuitem')).toHaveText(['Print the bin labels']);
    await page.keyboard.press('Escape');
    await expectNoAxeViolations(page);
  });
});

test.describe('as an Executive, the stock screens', () => {
  test.use(signedInAs('executive'));

  test('values the snapshot company’s stock per hub and category on the snapshot’s day', async ({
    page,
  }) => {
    await page.goto(
      `/inventory/valuation?company=${String(SNAPSHOT_COMPANY.entityId)}&date=${STOCK_JOURNEY.snapshot.date}`,
    );
    await expect(page.getByRole('heading', { name: 'Stock valuation', level: 1 })).toBeVisible();
    const table = dataGrid(page, 'Stock value by hub and category');
    // 120 at ₹85.50 and 300 at ₹42.00.
    await expect(rowOf(table, 'Pipe')).toContainText('₹10,260.00');
    await expect(rowOf(table, 'Cable')).toContainText('₹12,600.00');
    await expect(rowOf(table, 'Total')).toContainText('₹22,860.00');
    await expectNoAxeViolations(page);
    await snap(page, 'stock-valuation');
  });

  test('shows the snapshot company’s stock, an item’s stock card and the hubs', async ({
    page,
  }) => {
    await page.goto(
      `/inventory/stock?view=items&company=${String(SNAPSHOT_COMPANY.entityId)}&q=SNP-STK`,
    );
    const list = dataGrid(page, 'Stock by item');
    for (const item of STOCK_JOURNEY.snapshot.items) {
      await expect(rowOf(list, item.sku)).toBeVisible();
    }
    if (projectName() === 'phone') {
      // The figures first, with no name over them; then where it is, on a line of its own.
      const [item] = STOCK_JOURNEY.snapshot.items;
      const figures = rowOf(list, item.sku).getByText(/on hand, .* held, .* free/);
      const where = rowOf(list, item.sku).getByText('Where it is');
      const [above, below] = [await figures.boundingBox(), await where.boundingBox()];
      expect(above?.y ?? Infinity).toBeLessThan(below?.y ?? 0);
    }
    await expectNoAxeViolations(page);
    await snap(page, 'stock-list');

    // The card: its one movement is older than the reversal window, so it offers no Reverse.
    const [first] = STOCK_JOURNEY.snapshot.items;
    await rowOf(list, first.sku).getByRole('link', { name: first.name }).click();
    await expect(page.getByRole('heading', { name: first.name, level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'stock-card');
    await page.getByRole('link', { name: 'Show all movements' }).click();
    const movements = dataGrid(page, 'Stock movements, newest first');
    await expect(movements).toContainText('Snapshot stock');
    await expect(movements.getByRole('button', { name: /^Reverse/ })).toHaveCount(0);

    await page.goto('/inventory/hubs');
    await expect(page.getByRole('heading', { name: 'Hubs and bins', level: 1 })).toBeVisible();
    await (
      await hydrated(page.getByLabel('Hub', { exact: true }))
    ).selectOption({ label: STOCK_JOURNEY.snapshot.hub.name });
    await expect(dataGrid(page, `Bins of ${STOCK_JOURNEY.snapshot.hub.name}`)).toContainText(
      STOCK_JOURNEY.snapshot.bin,
    );
    await expect(page.getByRole('button', { name: 'Add a hub' })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'stock-hubs');
  });

  test('changes hubs and bins only while acting for every company', async ({ page }) => {
    const { hub } = STOCK_JOURNEY;
    const note = page.getByText('Hubs and bins are shared by every company');
    const changes = page.getByRole('button', { name: /^Add a (hub|bin)$/ });
    const menuOf = (name: string) =>
      page
        .getByRole('button', { name: `More about ${name}`, exact: true })
        .filter({ visible: true });
    const [bin] = STOCK_JOURNEY.bins;

    await page.goto('/inventory/hubs');
    await showCompany(page, SNAPSHOT_COMPANY.name);
    await expect(note).toBeVisible();
    await expect(changes).toHaveCount(0);
    await (
      await hydrated(page.getByLabel('Hub', { exact: true }))
    ).selectOption({ label: hub.name });
    await expect(page.getByRole('heading', { name: `Bins of ${hub.name}` })).toBeVisible();
    // The hub and its bins are read, and their labels printed, as from every company.
    for (const [name, line] of [
      [hub.name, 'Print the bin labels'],
      [bin, 'Print the label'],
    ] as const) {
      await (await hydrated(menuOf(name))).click();
      await expect(page.getByRole('menu').getByRole('menuitem')).toHaveText([line]);
      await expectNoAxeViolations(page);
      await page.keyboard.press('Escape');
    }

    await showCompany(page, 'All companies');
    await expect(note).toHaveCount(0);
    await expect(changes).toHaveCount(2);

    // Saved as it stands, so no other journey meets a changed hub.
    await chooseMore(page, `More about ${hub.name}`, 'Change the hub');
    const dialog = page.getByRole('dialog', { name: `Edit ${hub.name}` });
    await expect(dialog).toBeVisible();
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Save hub' }).click();
    await expect(page.getByText('Hub saved.')).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(menuOf(hub.name)).toBeFocused();

    // Archiving asks first, and a hub or bin that holds stock stays.
    await chooseMore(page, `More about ${bin}`, 'Archive the bin');
    const question = page.getByRole('alertdialog', { name: `Archive bin ${bin}?` });
    await expect(question).toBeVisible();
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Archive' }).click();
    await expect(question.getByRole('alert')).toBeVisible();
    await question.getByRole('button', { name: 'Keep it' }).click();
    await expect(menuOf(bin)).toBeFocused();
  });
});
