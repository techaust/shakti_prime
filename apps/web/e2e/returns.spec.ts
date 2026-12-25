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
import { pickMore } from './support/sales';
import { RETURNS_IDS, RETURNS_JOURNEY, SNAPSHOT_VENDORS } from './support/users';

// Returns and leftovers (docs/03-roadmap-appendix/phase3.md §9.1). The Inventory Manager of company 1
// records a customer's return from a delivery, takes the goods in, decides each serial number and is
// asked before a decision is lost; logs leftovers from the delivery he finds in the list; a later
// dispatch suggests them, takes them and leaves; goods go back to the vendor from a receipt; an order
// wholly returned is cancelled by the General Manager; and a Store Manager reaches the oldest return
// and sees returns and leftovers with no value and nothing to press. The steps run in order, each
// project on its own fixtures.

test.describe.configure({ mode: 'serial' });

const DIALOG_ONLY = { include: '[role="dialog"], [role="alertdialog"]' };

/** What the page asks: a form, or a question that has to be answered. */
const asked = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

const id = (n: number) => RETURNS_IDS.project(projectName(), n);

/** The supplier return the fourth step made, for the Store Manager's look. */
let supplierReturn = '';

/** The one a person sees: a list is a table on a computer and cards on a phone, both in the page. */
const seen = (found: Locator) => found.filter({ visible: true });

async function dialogDo(page: Page, opener: string, confirm: string): Promise<void> {
  await (await hydrated(page.getByRole('button', { name: opener }).first())).click();
  const dialog = asked(page);
  await expect(dialog).toBeVisible();
  await expectNoAxeViolations(page, DIALOG_ONLY);
  await dialog.getByRole('button', { name: confirm }).click();
  await expect(dialog).toBeHidden();
}

/**
 * Takes a customer's goods in: of each item it is said that it is sent again, which the page asks and
 * never guesses.
 */
async function takeIn(page: Page): Promise<void> {
  const dialog = asked(page);
  await expect(dialog).toBeVisible();
  for (const item of await dialog.getByRole('radio', { name: /^It is sent again/ }).all()) {
    await item.check();
  }
  await expectNoAxeViolations(page, DIALOG_ONLY);
  await dialog.getByRole('button', { name: 'Take them in' }).click();
  await expect(dialog).toBeHidden();
}

/** Notices fade on their own; a picture waits for them. */
const noNotices = (page: Page) =>
  expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });

test.describe('returns and leftover stock', () => {
  test.describe('as the Inventory Manager of company 1', () => {
    test.use(signedInAs('inventoryManager'));

    test('records what came back of a delivery, takes it in and decides each one', async ({
      page,
    }) => {
      const project = projectName();
      const pump = RETURNS_JOURNEY.pump[project].name;
      const starter = RETURNS_JOURNEY.starter[project].name;
      const starterNo = RETURNS_JOURNEY.starterSerial[project];
      const [kept, broken] = RETURNS_JOURNEY.serials[project];
      const farm = RETURNS_JOURNEY.customer;
      await page.goto(`/inventory/dispatch/${id(11)}`);
      await chooseMore(page, /^More about dispatch /, 'Record a return');
      await expect(
        page.getByRole('heading', { level: 1, name: `Return from ${farm}` }),
      ).toBeVisible();
      const record = await hydrated(page.getByRole('button', { name: 'Record the return' }));
      // Nothing filled in is answered in sentences, and the keyboard goes to the first box.
      await record.click();
      await expect(page.getByText('Say what came back: a number, or a tick,')).toBeVisible();
      await expect(page.getByText('Say why, in a few words.')).toBeVisible();
      for (const serial of [kept, broken, starterNo]) await page.getByLabel(serial).check();
      await page.getByLabel('Why does it come back?').fill('The customer bought one too many');
      await expectNoAxeViolations(page);
      await snap(page, 'return-form');
      // What is filled in is not lost without a question.
      await page.getByRole('link', { name: 'Another delivery' }).click();
      await asked(page).getByRole('button', { name: 'Keep editing' }).click();
      await expect(page.getByLabel(kept)).toBeChecked();
      // With no signal it says so and keeps what is filled in; the same press goes through later.
      await page.context().setOffline(true);
      await record.click();
      await expect(page.getByText('The answer did not arrive.')).toBeVisible();
      await page.context().setOffline(false);
      await expect(page.getByLabel(kept)).toBeChecked();
      await record.click();
      await expect(page).toHaveURL(/\/inventory\/returns\/[0-9a-f-]+$/);
      await expect(page.getByRole('heading', { level: 1, name: farm })).toBeVisible();
      await expect(page.getByText(`${farm} has not brought these back yet`)).toBeVisible();

      await (await hydrated(page.getByRole('button', { name: 'Take it in' }).first())).click();
      await takeIn(page);
      const item = page.getByRole('region', { name: pump });
      await expect(item.getByText('Where does it go?')).toBeVisible();
      await expect(item.getByText('Item 1 of 2')).toBeVisible();
      await expectNoAxeViolations(page);
      await noNotices(page);
      await snap(page, 'return-to-decide', {
        mask: [page.getByText(/^Return \d+, from a customer/), page.locator('dd')],
      });

      // The first back on the shelf, the other written off with why.
      await item.getByLabel(broken).uncheck();
      await item.getByLabel('Which bin?').selectOption({ index: 0 });
      // A decision nobody saved is not lost without a question.
      await page.getByRole('link', { name: 'Returns and leftovers' }).first().click();
      await asked(page).getByRole('button', { name: 'Keep editing' }).click();
      const bin = item.getByLabel('Which bin?');
      if ((await bin.inputValue()) === '') await bin.selectOption({ index: 1 });
      await item.getByRole('button', { name: 'Save this part' }).click();
      const decided = page.getByRole('region', { name: /^What was decided/ });
      await expect(seen(decided.getByText('1 back on the shelf', { exact: true }))).toBeVisible();
      await expect(seen(decided.getByText(kept))).toBeVisible();
      // The keyboard goes on to what is left.
      await expect(item).toBeFocused();
      await item.getByLabel('Write it off').check();
      await item.getByRole('button', { name: 'Save, then the next' }).click();
      await expect(item.getByText('Say why, in a few words.')).toBeVisible();
      await item.getByLabel('Why is it written off?').fill('The casing is cracked');
      // The second item can go first; its button says which one it is.
      const other = page.getByRole('region', { name: starter });
      await page.getByRole('button', { name: `Decide this first: ${starter}` }).click();
      await asked(page).getByRole('button', { name: 'Leave' }).click();
      await expect(other.getByText('Where does it go?')).toBeVisible();
      await page.getByRole('button', { name: `Decide this first: ${pump}` }).click();
      await item.getByLabel('Write it off').check();
      await item.getByLabel('Why is it written off?').fill('The casing is cracked');
      await item.getByRole('button', { name: 'Save, then the next' }).click();
      // The keyboard goes on to the second item.
      await expect(other).toBeFocused();
      await expect(seen(decided.getByText('1 written off', { exact: true }))).toBeVisible();
      await other.getByLabel('Write it off').check();
      await other.getByLabel('Why is it written off?').fill('The board is burnt');
      await other.getByRole('button', { name: 'Save and finish' }).click();
      await expect(page.getByText('Finished', { exact: true })).toBeVisible();
      await expect(seen(decided.getByText(broken))).toBeVisible();
      await expect(seen(decided.getByText(starterNo))).toBeVisible();
      // Nothing is left to do here, so the keyboard is where it was, not at the top.
      await expect(page.getByRole('group', { name: 'What this return waits for' })).toBeFocused();
      await expectNoAxeViolations(page);
    });

    test('logs leftovers from a delivery found by its number', async ({ page }) => {
      const project = projectName();
      const number = String(RETURNS_JOURNEY.dispatchNo[project]);
      await page.goto('/inventory/returns?company=1&view=leftovers');
      await (await hydrated(page.getByRole('link', { name: 'Log leftovers' }))).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Log leftovers' })).toBeVisible();
      const search = await hydrated(page.getByRole('searchbox'));
      // A wrong number is answered with the last deliveries still in sight.
      await search.fill('00000000');
      await search.press('Enter');
      await expect(page.getByText('No delivery found for “00000000”')).toBeVisible();
      await expect(dataGrid(page, 'Delivered lately')).toBeVisible();
      await expectNoAxeViolations(page);
      await search.fill(number);
      await search.press('Enter');
      // The delivery may stand in the list before the search too: the answer is waited for.
      await expect(page).toHaveURL(new RegExp(`[?&]q=${number}`));
      await expect(page.getByRole('heading', { name: 'What we found' })).toBeVisible();
      const delivery = rowOf(dataGrid(page, 'Delivered lately'), `dispatch ${number}`);
      await delivery.getByRole('link', { name: RETURNS_JOURNEY.customer }).click();
      await expect(
        page.getByRole('heading', { level: 1, name: `Leftovers of ${RETURNS_JOURNEY.customer}` }),
      ).toBeVisible();
      await (await hydrated(page.getByLabel(/^How much is left over/))).fill('4');
      await expect(page.getByText('Only 3 of this delivery can still come back.')).toBeVisible();
      await page.getByLabel(/^How much is left over/).fill('1');
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: 'Log leftovers' }).click();
      await expect(page).toHaveURL(/\/inventory\/returns\?company=1&view=leftovers/);
      await expect(seen(page.getByText(RETURNS_JOURNEY.panel[project].name)).first()).toBeVisible();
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
      const dialog = asked(page);
      await expect(dialog).toBeVisible();
      await expectNoAxeViolations(page, DIALOG_ONLY);
      await dialog.getByLabel('Lot of 1').fill('1');
      await dialog.getByRole('button', { name: 'Use leftover stock' }).click();
      await expect(dialog).toBeHidden();
      await expect(leftovers.getByText('1 taken for this dispatch')).toBeVisible();
      // The rest is picked from the godown as usual: the line is the one in hand.
      await (await hydrated(page.getByRole('button', { name: 'Save', exact: true }))).click();
      await expect(page.getByRole('heading', { name: 'Everything is picked' })).toBeVisible();
      await dialogDo(page, 'Mark it ready', 'Mark ready');
      await dialogDo(page, 'Send off', 'Send off');
      await expect(page.getByText('On the road', { exact: true }).first()).toBeVisible();
    });

    test('sends goods back to the vendor from a receipt', async ({ page }) => {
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
      await expect(page.getByRole('heading', { level: 1, name: /^Goods back to / })).toBeVisible();
      const much = await hydrated(page.getByLabel(/^How much goes back/));
      await much.fill('9999');
      await expect(
        page.getByText(/^Only [\d.]+ of this receipt can still go back\.$/),
      ).toBeVisible();
      await much.fill('2');
      await page.getByLabel('Why does it go back?').fill('Wrong gauge supplied');
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: 'Record the return' }).click();
      await expect(page).toHaveURL(/\/inventory\/returns\/[0-9a-f-]+$/);
      supplierReturn = new URL(page.url()).pathname;
      await expect(page.getByText('They leave with the vehicle’s number.')).toBeVisible();
      // With no signal the form cannot come: the page stays and says so, and the next press opens it.
      const send = await hydrated(page.getByRole('button', { name: 'Send it' }));
      await page.context().setOffline(true);
      await send.click();
      await expect(page.getByText('The question did not open.')).toBeVisible();
      await page.context().setOffline(false);
      await send.click();
      const dialog = asked(page);
      await expect(dialog).toBeVisible();
      await expectNoAxeViolations(page, DIALOG_ONLY);
      // The message that the form did not open fades by itself, and lies over the form until then.
      await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
      await snap(page, 'return-send-dialog', { element: dialog });
      await dialog.getByRole('button', { name: 'Send it' }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByText('Sent to the vendor', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('Worth before GST')).toBeVisible();
    });

    test('takes back everything of an order, and cancels a return nobody brought', async ({
      page,
    }) => {
      const start = async () => {
        await page.goto(`/inventory/returns/new?company=1&dispatch=${id(14)}`);
        await (await hydrated(page.getByLabel(/^How much came back/))).fill('1');
        await page.getByLabel('Why does it come back?').fill('The customer cancelled the job');
        await page.getByRole('button', { name: 'Record the return' }).click();
        await expect(page).toHaveURL(/\/inventory\/returns\/[0-9a-f-]+$/);
      };
      await start();
      await chooseMore(page, /^More actions for return /, 'Cancel this return');
      const dialog = asked(page);
      await dialog.getByLabel('Why it is cancelled').fill('Recorded by mistake');
      await expectNoAxeViolations(page, DIALOG_ONLY);
      await dialog.getByRole('button', { name: 'Cancel the return' }).click();
      await expect(page.getByText('This return was cancelled')).toBeVisible();
      await expect(page.getByText('Recorded by mistake')).toBeVisible();
      await start();
      // The list's button opens the same question.
      const mine = new URL(page.url()).pathname;
      await page.goto('/inventory/returns?company=1');
      await seen(page.locator(`a[href="${mine}?act=receive"]`)).click();
      await takeIn(page);
      // The fixture's delivery left no stock at a cost, so it comes back as leftovers at once and
      // nothing is left to decide.
      await expect(page.getByText('Finished', { exact: true })).toBeVisible();
      await expect(seen(page.getByText('1 to leftovers', { exact: true }))).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${mine}$`));
    });
  });

  test.describe('as the General Manager of company 1', () => {
    test.use(signedInAs('gm'));

    test('cancels the order wholly returned', async ({ page }) => {
      await page.goto(`/orders/1/${id(13)}`);
      await pickMore(page, 'Cancel this order');
      const dialog = asked(page);
      await dialog.getByLabel('Why it is cancelled').fill('The customer returned every item');
      await dialog.getByRole('button', { name: 'Cancel the order' }).click();
      await expect(page.getByText('Order cancelled.')).toBeVisible();
    });
  });

  test.describe('as the Store Manager of company 1', () => {
    test.use(signedInAs('storeManager'));

    test('reaches the oldest return, a page at a time', async ({ page }) => {
      // The address of the cancelled returns there was before leads to where they are now.
      await page.goto('/inventory/returns?company=1&view=cancelled');
      await expect(page).toHaveURL(/view=finished&state=cancelled/);
      const oldest = page.locator(`a[href="/inventory/returns/${RETURNS_IDS.historyReturn(0)}"]`);
      const more = page.getByRole('link', { name: 'Load more' });
      await expect(more).toBeVisible();
      await expect(oldest).toHaveCount(0);
      const grid = dataGrid(page, 'Finished returns');
      const rows = grid.locator('tbody tr').or(grid.getByRole('listitem'));
      while (await more.isVisible()) {
        const shown = await rows.count();
        await (await hydrated(more)).click();
        await expect.poll(() => rows.count()).toBeGreaterThan(shown);
      }
      await expect(seen(oldest)).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test('sees returns and leftovers with no value and nothing to press', async ({ page }) => {
      await page.goto('/inventory/returns?company=1');
      await expect(
        page.getByRole('heading', { level: 1, name: 'Returns and leftovers' }),
      ).toBeVisible();
      await expect(page.getByRole('link', { name: 'Record a return' })).toHaveCount(0);
      await expect(page.locator('a[href*="act="]')).toHaveCount(0);
      await expectNoAxeViolations(page);
      await snap(page, 'returns-list', {
        mask: [
          dataGrid(page, 'Returns that wait for something'),
          page.getByRole('navigation', { name: /by stage$/ }),
        ],
      });
      // The search finds a return by its customer and by a serial number, and says when none has it.
      const search = page.getByRole('searchbox', { name: 'Customer, serial or return number' });
      const finds = async (words: string, tab: string) => {
        await page.goto(`/inventory/returns?company=1&view=${tab}`);
        await (await hydrated(search)).fill(words);
        await search.press('Enter');
        await expect(page).toHaveURL(/[?&]q=/);
      };
      const [kept] = RETURNS_JOURNEY.serials[projectName()];
      await finds(kept, 'finished');
      const finished = dataGrid(page, 'Finished returns');
      await expect(finished.getByRole('link', { name: RETURNS_JOURNEY.customer })).toHaveCount(1);
      await finds(RETURNS_JOURNEY.customer.toUpperCase(), 'finished');
      await expect(
        finished.getByRole('link', { name: RETURNS_JOURNEY.customer }).first(),
      ).toBeVisible();
      await finds('Nobody has this name', 'finished');
      await expect(page.getByText('Nothing matches what you chose')).toBeVisible();
      await expectNoAxeViolations(page);
      await page.getByRole('link', { name: 'Show the whole list' }).click();
      await expect(finished).toBeVisible();
      expect(supplierReturn).not.toBe('');
      await page.goto(supplierReturn);
      await expect(page.getByText('Sent to the vendor', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('Worth before GST')).toHaveCount(0);
      await expect(page.getByText(/₹/)).toHaveCount(0);
      await expectNoAxeViolations(page);
      // The address of the leftover stock there was before leads to its tab.
      await page.goto('/inventory/surplus?company=1');
      await expect(page).toHaveURL(/\/inventory\/returns\?company=1&view=leftovers/);
      await expect(page.getByText('Leftovers carry no value in the books.')).toBeVisible();
      const what = await hydrated(page.getByRole('button', { name: /^What to do with / }).first());
      await what.click();
      await expect(page.getByRole('menuitem', { name: 'See where it came from' })).toBeVisible();
      await expect(page.getByRole('menuitem', { name: 'Write it off' })).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expectNoAxeViolations(page);
      await snap(page, 'leftovers-list', {
        mask: [dataGrid(page, 'Leftovers'), page.getByRole('navigation', { name: /by stage$/ })],
      });
    });
  });
});
