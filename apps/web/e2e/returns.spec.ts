import type { Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { pickMore } from './support/sales';
import { RETURNS_IDS, RETURNS_JOURNEY, SNAPSHOT_VENDORS } from './support/users';

// R2 returns and the surplus pool (docs/03-roadmap-appendix/phase3.md §9.1). The Inventory Manager
// of company 1 records a customer return from a delivered dispatch, receives it into quarantine,
// passes one serial to storage and writes the other off; logs leftovers from the dispatch; a later
// dispatch suggests them, takes them and leaves; goods go back to the supplier from a receipt; an
// order wholly returned is cancelled by the General Manager; and a Store Manager reaches the
// oldest return and sees returns and leftover stock with no value. The steps run in order, each
// project on its own fixtures.

test.describe.configure({ mode: 'serial' });

const DIALOG_ONLY = { include: '[role="dialog"]' };

const id = (n: number) => RETURNS_IDS.project(projectName(), n);

/** The supplier return the fourth step made, for the Store Manager's look. */
let supplierReturn = '';

async function dialogDo(page: Page, opener: string, confirm: string): Promise<void> {
  await (await hydrated(page.getByRole('button', { name: opener }).first())).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expectNoAxeViolations(page, DIALOG_ONLY);
  await dialog.getByRole('button', { name: confirm }).click();
  await expect(dialog).toBeHidden();
}

test.describe('returns and leftover stock', () => {
  test.describe('as the Inventory Manager of company 1', () => {
    test.use(signedInAs('inventoryManager'));

    test('records a customer return, receives it into quarantine and decides each serial', async ({
      page,
    }) => {
      const project = projectName();
      const pump = RETURNS_JOURNEY.pump[project].name;
      const [kept, broken] = RETURNS_JOURNEY.serials[project];
      await page.goto(`/inventory/dispatch/${id(11)}`);
      await (await hydrated(page.getByRole('link', { name: 'Record a return' }))).click();
      await expect(
        page.getByRole('heading', { level: 1, name: /^Return from dispatch \d+$/ }),
      ).toBeVisible();
      const scan = await hydrated(page.getByLabel('Serial numbers'));
      for (const serial of [kept, broken]) {
        await scan.fill(serial);
        await scan.press('Enter');
      }
      await page.getByLabel('Why it comes back').fill('The customer bought one pump too many');
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: 'Record return' }).click();
      await expect(page).toHaveURL(/\/inventory\/returns\/[0-9a-f-]+$/);
      await expect(page.getByRole('heading', { level: 1, name: /^Return \d+$/ })).toBeVisible();
      await expect(page.getByText('Being prepared', { exact: true })).toBeVisible();

      await dialogDo(page, 'Receive', 'Receive');
      await expect(page.getByText('Received', { exact: true }).first()).toBeVisible();
      await expectNoAxeViolations(page);
      // The notice that the return was received fades on its own; the picture waits for it.
      await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
      await snap(page, 'returns-sheet-received', {
        mask: [page.getByRole('heading', { level: 1 }), page.locator('time'), page.locator('dd')],
      });

      // The first serial back to storage, the other written off with why.
      await (await hydrated(page.getByRole('button', { name: `Decide ${pump}` }))).click();
      let dialog = page.getByRole('dialog');
      await expectNoAxeViolations(page, DIALOG_ONLY);
      await dialog.getByRole('button', { name: 'Move to storage' }).click();
      await expect(dialog).toBeHidden();
      // The sheet refreshes after each decision; until it shows the first one, the button still
      // opens the serial just decided, whose write-off is then refused and leaves the dialog open.
      await expect(page.getByText(`${kept} (Back to storage)`, { exact: false })).toBeVisible();
      // The keyboard stays at the line, ready for its next serial.
      await expect(page.getByRole('button', { name: `Decide ${pump}` })).toBeFocused();
      await (await hydrated(page.getByRole('button', { name: `Decide ${pump}` }))).click();
      dialog = page.getByRole('dialog');
      await dialog.getByLabel('What to do').selectOption('scrapped');
      await dialog.getByLabel('Why it is written off').fill('The casing is cracked');
      await dialog.getByRole('button', { name: 'Write off' }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByText('Closed', { exact: true }).first()).toBeVisible();
      await expect(page.getByText(`${kept} (Back to storage)`, { exact: false })).toBeVisible();
      await expect(page.getByText(`${broken} (Written off)`, { exact: false })).toBeVisible();
      // Nothing is left to do here, so the keyboard is where the buttons were, not at the top.
      await expect(page.getByRole('group', { name: /^Actions for return \d+$/ })).toBeFocused();
    });

    test('logs leftovers from the dispatch into leftover stock', async ({ page }) => {
      const project = projectName();
      await page.goto(`/inventory/dispatch/${id(11)}`);
      await (await hydrated(page.getByRole('link', { name: 'Log leftovers' }))).click();
      await expect(
        page.getByRole('heading', { level: 1, name: /^Leftovers from dispatch \d+$/ }),
      ).toBeVisible();
      await page.getByLabel('Quantity').fill('1');
      await expectNoAxeViolations(page);
      await (await hydrated(page.getByRole('button', { name: 'Log leftovers' }))).click();
      await expect(page).toHaveURL(/\/inventory\/surplus\?company=1/);
      await expect(page.getByRole('heading', { level: 1, name: 'Leftover stock' })).toBeVisible();
      await expect(page.getByText(RETURNS_JOURNEY.panel[project].name).first()).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test('a later dispatch suggests the leftovers, takes them and leaves', async ({ page }) => {
      const project = projectName();
      const panel = RETURNS_JOURNEY.panel[project].name;
      await page.goto(`/orders/1/${id(12)}?view=dispatch`);
      const tab = page.getByRole('region', { name: 'Dispatch' });
      await (await hydrated(tab.getByRole('button', { name: 'Deliver from here' }))).click();
      await expect(page).toHaveURL(/\/inventory\/dispatch\/[0-9a-f-]+\/pick$/);
      const leftovers = page.getByRole('region', { name: 'Leftover stock' });
      await expect(leftovers.getByText(/1 at /).first()).toBeVisible();
      await expectNoAxeViolations(page);
      await (
        await hydrated(leftovers.getByRole('button', { name: `Use leftover stock for ${panel}` }))
      ).click();
      // The dialog loads on first use, so it is checked once it shows.
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expectNoAxeViolations(page, DIALOG_ONLY);
      await dialog.getByLabel('Lot of 1').fill('1');
      await dialog.getByRole('button', { name: 'Use leftover stock' }).click();
      await expect(dialog).toBeHidden();
      await expect(leftovers.getByText('1 taken for this dispatch')).toBeVisible();
      // The rest is picked from the godown as usual: the line is the one open, chosen already.
      await page.getByRole('button', { name: 'Pick', exact: true }).click();
      await expect(page.getByText('Everything is picked.', { exact: false })).toBeVisible();
      await page.getByRole('link', { name: 'Back to the dispatch' }).click();
      await dialogDo(page, 'Mark ready', 'Mark ready');
      await dialogDo(page, 'Send off', 'Send off');
      await expect(page.getByText('On the road', { exact: true }).first()).toBeVisible();
    });

    test('sends goods back to the supplier from a receipt', async ({ page }) => {
      const project = projectName();
      // The order the goods came on is among the received ones, found by its item.
      const item = encodeURIComponent(RETURNS_JOURNEY.cable[project].name);
      await page.goto(`/procurement/receipts?company=1&q=${item}`);
      await page
        .getByRole('main')
        .getByRole('link', { name: SNAPSHOT_VENDORS.cables })
        .filter({ visible: true })
        .click();
      await (
        await hydrated(page.getByRole('button', { name: /^More actions for /, exact: false }))
      ).click();
      await page
        .getByRole('menuitem', { name: `Return goods of ${RETURNS_JOURNEY.grnNo[project]}` })
        .click();
      await expect(
        page.getByRole('heading', { level: 1, name: /^Return to the supplier from receipt / }),
      ).toBeVisible();
      await page.getByLabel('Quantity').fill('2');
      await page.getByLabel('Why it comes back').fill('Wrong gauge supplied');
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: 'Record return' }).click();
      await expect(page).toHaveURL(/\/inventory\/returns\/[0-9a-f-]+$/);
      supplierReturn = new URL(page.url()).pathname;
      await dialogDo(page, 'Send to supplier', 'Send');
      await expect(page.getByText('Sent to the supplier', { exact: true }).first()).toBeVisible();
    });

    test('takes back everything of an order, so it can be cancelled', async ({ page }) => {
      await page.goto(`/inventory/returns/new?company=1&dispatch=${id(14)}`);
      await page.getByLabel('Quantity').fill('1');
      await page.getByLabel('Why it comes back').fill('The customer cancelled the job');
      await page.getByRole('button', { name: 'Record return' }).click();
      await expect(page).toHaveURL(/\/inventory\/returns\/[0-9a-f-]+$/);
      await dialogDo(page, 'Receive', 'Receive');
      await expect(page.getByText('Received', { exact: true }).first()).toBeVisible();
    });
  });

  test.describe('as the General Manager of company 1', () => {
    test.use(signedInAs('gm'));

    test('cancels the order wholly returned', async ({ page }) => {
      await page.goto(`/orders/1/${id(13)}`);
      await pickMore(page, 'Cancel this order');
      const dialog = page.getByRole('alertdialog');
      await dialog.getByLabel('Why it is cancelled').fill('The customer returned every item');
      await dialog.getByRole('button', { name: 'Cancel the order' }).click();
      await expect(page.getByText('Order cancelled.')).toBeVisible();
    });
  });

  test.describe('as the Store Manager of company 1', () => {
    test.use(signedInAs('storeManager'));

    test('reaches the oldest return, a page at a time', async ({ page }) => {
      await page.goto('/inventory/returns?company=1&view=cancelled');
      const oldest = page.locator(`a[href="/inventory/returns/${RETURNS_IDS.historyReturn(0)}"]`);
      const more = page.getByRole('button', { name: 'Load more' });
      await expect(more).toBeVisible();
      await expect(oldest).toHaveCount(0);
      await (await hydrated(more)).click();
      await expect(oldest).toBeVisible();
      await expect(more).toHaveCount(0);
      await expect(page.getByRole('table', { name: 'Cancelled' }).locator('tbody tr')).toHaveCount(
        RETURNS_JOURNEY.historyReturns,
      );
      await expectNoAxeViolations(page);
    });

    test('sees returns and leftover stock with no value', async ({ page }) => {
      await page.goto('/inventory/returns?company=1&view=done');
      await expect(page.getByRole('heading', { level: 1, name: 'Returns' })).toBeVisible();
      await expectNoAxeViolations(page);
      await snap(page, 'returns-list', {
        mask: [page.locator('table a'), page.locator('table time'), page.locator('table td')],
      });
      expect(supplierReturn).not.toBe('');
      await page.goto(supplierReturn);
      await expect(page.getByRole('heading', { level: 1, name: /^Return \d+$/ })).toBeVisible();
      await expect(page.getByText('Value at the receipt’s rate')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Send to supplier' })).toHaveCount(0);
      await expectNoAxeViolations(page);
      await page.goto('/inventory/surplus?company=1');
      await expect(page.getByRole('heading', { level: 1, name: 'Leftover stock' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Write off' })).toHaveCount(0);
      await expect(page.getByLabel('Dispatch number')).toHaveCount(0);
      await expectNoAxeViolations(page);
      await snap(page, 'surplus-list', {
        mask: [page.locator('table td')],
      });
    });
  });
});
