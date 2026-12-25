import type { Page } from '@playwright/test';
import {
  chooseMore,
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { solidPng } from './support/png';
import { pdfPages } from './support/quote-pdf';
import { lookAgain, lostPress } from './support/sales';
import { DISPATCH_IDS, DISPATCH_JOURNEY } from './support/users';

// D2 dispatch, challans and the e-way bill gate (docs/03-roadmap-appendix/phase3.md §8.1). The
// Inventory Manager of company 1 makes a dispatch from a confirmed order's Dispatch tab, picks its
// pump by scanning its serial and its panels by count, marks it ready (its challan numbered and
// printed), and is told what it waits for above the e-way bill threshold; Accounts records the
// e-way bill; the dispatch leaves and is delivered with a photo of the material at the site. A split
// order across two godowns reaches "Delivered" only when both its dispatches are delivered. The
// steps run in order, each project on its own orders.

test.describe.configure({ mode: 'serial' });

const DIALOG_ONLY = { include: '[role="dialog"]' };

/** The sheet of the dispatch the first journey made, for the steps after it. */
let sheet = '';

/** A local `datetime-local` value, hours from now, in India's time. */
function localIn(hours: number): string {
  const ist = new Date(Date.now() + hours * 3_600_000 + 5.5 * 3_600_000);
  return ist.toISOString().slice(0, 16);
}

/** The dispatch's page, whose title is whom it goes to and whose line under it is its number. */
async function expectDispatch(page: Page, badge: string): Promise<void> {
  await expect(page).toHaveURL(/\/inventory\/dispatch\/[0-9a-f-]+$/);
  await expect(page.getByText(/^Dispatch \d+ for order /)).toBeVisible();
  await expect(page.getByText(badge, { exact: true }).first()).toBeVisible();
}

/** Picks what the screen asks for, one item after another, and marks the dispatch ready. */
async function pickAndReady(page: Page, serial: string | null): Promise<void> {
  await expect(page.getByRole('heading', { name: /^Pick 1 of \d+$/, level: 1 })).toBeVisible();
  const card = (item: string) => page.getByRole('region', { name: item, exact: true });
  if (serial !== null) {
    const { name } = DISPATCH_JOURNEY.pump;
    // Any item may be taken first: it is chosen from those that come next, unless it is in hand.
    const next = page.getByRole('list', { name: 'Next' }).getByRole('button', { name });
    if (await next.isVisible()) await (await hydrated(next)).click();
    const typed = await hydrated(card(name).getByLabel('Or type the serial number'));
    // One that is not held for this order is refused, in words.
    await typed.fill('NOT-THIS-ONE');
    await typed.press('Enter');
    await expect(card(name).getByText('NOT-THIS-ONE is not known here')).toBeVisible();
    // The camera opens on its button and gives the focus back to it.
    const camera = page.getByRole('button', { name: 'Scan a serial number' });
    await camera.click();
    const reader = page.getByRole('dialog', { name: 'Scan with the camera' });
    await expect(reader).toBeVisible();
    await expectNoAxeViolations(page, DIALOG_ONLY);
    await reader.getByRole('button', { name: 'Done' }).click();
    await expect(reader).toBeHidden();
    await expect(camera).toBeFocused();
    await typed.fill(serial);
    await typed.press('Enter');
    await expect(
      card(name).getByRole('list', { name: 'Serial numbers scanned' }).getByRole('listitem'),
    ).toHaveText([serial]);
    await expect(card(name).getByText('All are scanned.')).toBeVisible();
    // With no signal the store keeps what it scanned and is told to save again.
    const save = page.getByRole('button', { name: 'Save and go on' });
    await page.context().setOffline(true);
    await save.click();
    await expect(card(name).getByRole('alert')).toHaveText(
      'The answer did not arrive. Check your connection, then try again. Nothing is saved twice.',
    );
    await page.context().setOffline(false);
    await save.click();
    await expect(page.getByText(`Picked 1 of ${name}.`)).toBeVisible();
  }
  const { name } = DISPATCH_JOURNEY.panel;
  await expect(card(name)).toBeVisible();
  await (await hydrated(page.getByRole('button', { name: 'Save', exact: true }))).click();
  await expect(page.getByRole('heading', { name: 'Everything is picked', level: 1 })).toBeVisible();
  await (await hydrated(page.getByRole('button', { name: 'Mark it ready' }))).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expectNoAxeViolations(page, DIALOG_ONLY);
  await dialog.getByRole('button', { name: 'Mark ready' }).click();
  await expect(dialog).toBeHidden();
  // Marked ready, there is nothing left to pick: the dispatch itself opens.
  await expect(page).toHaveURL(/\/inventory\/dispatch\/[0-9a-f-]+$/);
}

/** The button of the dispatch's More. */
const MORE = /^More about dispatch \d+$/;

/** The labels' PDF, fetched from the signed address the new tab is sent to; answers its store key. */
async function openedSheet(page: Page, open: () => Promise<void>): Promise<string> {
  const signed = page
    .context()
    .waitForEvent('request', (r) => r.url().includes('/api/v1/files/local/'));
  const opened = page.waitForEvent('popup');
  await open();
  const tab = await opened;
  const address = (await signed).url();
  const pdf = await page.request.get(address);
  expect(pdf.status()).toBe(200);
  expect((await pdf.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-');
  await tab.close();
  // A local address carries what it allows, the file's key among it, before its signature.
  const token = new URL(address).pathname.split('/').at(-1) ?? '';
  const grant = JSON.parse(Buffer.from(token.split('.')[0] ?? '', 'base64url').toString()) as {
    key: string;
  };
  return grant.key;
}

async function sendOff(page: Page): Promise<void> {
  await (await hydrated(page.getByRole('button', { name: 'Send off' }))).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Send off' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('On the road', { exact: true }).first()).toBeVisible();
  // The band's button went with what it did: the keyboard is at the next one.
  await expect(page.getByRole('button', { name: 'Record the arrival' })).toBeFocused();
}

async function recordArrival(page: Page): Promise<void> {
  await (await hydrated(page.getByRole('button', { name: 'Record the arrival' }))).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expectNoAxeViolations(page, DIALOG_ONLY);
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'Material at the site.png',
    mimeType: 'image/png',
    buffer: solidPng(320, 200, [210, 220, 200]),
  });
  // The checks run in the app itself on this machine (no queue), then the uploader says so.
  await expect(dialog.getByText('Photo ready.')).toBeVisible({ timeout: 45_000 });
  await dialog.getByRole('button', { name: 'Record arrival' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Delivered', { exact: true }).first()).toBeVisible();
}

test.describe('a dispatch above the e-way bill threshold', () => {
  test.describe('as the Inventory Manager of company 1', () => {
    test.use(signedInAs('inventoryManager'));

    test('makes it from the order, picks by scan, prints the challan and is told what it waits for', async ({
      page,
    }) => {
      await page.goto(`/orders/1/${DISPATCH_IDS.orders[projectName()]}?view=dispatch`);
      const tab = page.getByRole('region', { name: 'Dispatch' });
      await expect(tab.getByText('No dispatch is made for this order yet.')).toBeVisible();
      await (await hydrated(tab.getByRole('button', { name: 'Deliver from here' }))).click();
      await expect(page).toHaveURL(/\/inventory\/dispatch\/[0-9a-f-]+\/pick$/);
      // The picking screen before the run's serial is typed: one item with its bin, then the next.
      await expect(page.getByRole('heading', { name: 'Pick 1 of 2', level: 1 })).toBeVisible();
      await expectNoAxeViolations(page);
      // The notice that the dispatch was made fades on its own; the picture waits for it.
      await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
      await snap(page, 'dispatch-picking', { mask: [page.getByText(/^Dispatch \d+, /)] });
      // With nothing picked the dispatch says so, and offers picking alone.
      const picking = page.url();
      await page.goto(picking.replace(/\/pick$/, ''));
      await expectDispatch(page, 'Being picked');
      await expect(page.getByText('2 items are still to pick')).toBeVisible();
      await expect(page.getByRole('button', { name: /^Mark/ })).toHaveCount(0);
      await expectNoAxeViolations(page);
      await page.getByRole('link', { name: 'Start picking' }).click();
      await expect(page).toHaveURL(picking);
      await pickAndReady(page, DISPATCH_JOURNEY.serial[projectName()]);
      sheet = new URL(page.url()).pathname;

      // Above the threshold: the page names the e-way bill and who records it, not Send off.
      await expectDispatch(page, 'Cannot leave yet');
      await expect(page.getByText('This dispatch waits for its e-way bill')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Send off' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Record the bill' })).toBeVisible();
      await expect(
        page
          .getByText(/^It is being printed/)
          .or(page.getByRole('button', { name: 'Open the challan' }))
          .first(),
      ).toBeVisible();
      await expectNoAxeViolations(page);
      await page.mouse.move(0, 0);
      await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });

      // INV-07: the label of its one package, before it leaves; printing it again says why.
      await chooseMore(page, MORE, 'Print the label');
      const labels = page.getByRole('dialog', { name: /^Package labels for dispatch \d+$/ });
      await expect(labels).toContainText('One label, one for each package.');
      await expectNoAxeViolations(page, DIALOG_ONLY);
      await labels.getByRole('button', { name: 'Print the label' }).click();
      await expect(labels.getByText('The label is ready to print.')).toBeVisible({
        timeout: 45_000,
      });
      const firstLabels = await openedSheet(page, () =>
        labels.getByRole('button', { name: 'Open the labels' }).click(),
      );
      await labels.getByRole('button', { name: 'Close' }).first().click();
      await expect(labels).toBeHidden();
      await expect(page.getByRole('button', { name: MORE })).toBeFocused();
      await chooseMore(page, MORE, 'Print the label');
      // Asked for again they are a new file, so the page needs nothing of the first, whose file is
      // deleted 30 days after it was printed. A reason too short for the record is refused.
      await labels.getByLabel('Why it needs a new label').fill('No');
      await labels.getByRole('button', { name: 'Print the label' }).click();
      await expect(labels.getByText('Say why in 3 to 300 characters.')).toBeVisible();
      await expectNoAxeViolations(page, DIALOG_ONLY);
      await labels.getByLabel('Why it needs a new label').fill('The first label was lost');
      await labels.getByRole('button', { name: 'Print the label' }).click();
      await expect(labels.getByText('The label is ready to print.')).toBeVisible({
        timeout: 45_000,
      });
      const newLabels = await openedSheet(page, () =>
        labels.getByRole('button', { name: 'Open the labels' }).click(),
      );
      expect(firstLabels).toMatch(/^1\/package_label_sheet\//);
      expect(newLabels).toMatch(/^1\/package_label_sheet\//);
      expect(newLabels).not.toBe(firstLabels);
      await labels.getByRole('button', { name: 'Close' }).first().click();
      await expect(labels).toBeHidden();

      // The list every dispatcher opens first: the dispatch waits in To do, with its own button.
      // The address its section had before opens what it named.
      await page.goto(
        `/inventory/dispatch?company=${String(DISPATCH_JOURNEY.entityId)}&view=ready`,
      );
      await expect(page.getByRole('heading', { level: 1, name: 'Dispatch' })).toBeVisible();
      await expect(page.getByLabel('Kind of work')).toHaveValue('ready');
      const list = dataGrid(page, 'To do');
      const mine = page.locator(`a[href="${sheet}"]`);
      const row = list.locator('tbody tr').or(list.getByRole('listitem')).filter({ has: mine });
      await expect(row).toContainText('E-way bill');
      await expect(row).toContainText('Accounts or the store records it');
      await expectNoAxeViolations(page);
      // Other journeys of company 1 (J8's loan and panel dispatches, dispatch-gates.spec.ts) wait
      // here while they run beside this one, so the list holds their rows on some runs. Those rows
      // leave the picture (a mask would keep their height), so it shows this journey's own dispatch
      // and the table's heads alone, whichever journey runs first.
      const rows = list.locator('tbody tr').or(list.getByRole('listitem'));
      await rows.filter({ hasNot: mine }).evaluateAll((others) => {
        for (const other of others) other.remove();
      });
      await expect(rows).toHaveCount(1);
      await snap(page, 'dispatch-list', {
        mask: [
          row.getByText(/^Dispatch \d+, /),
          page.locator('main time'),
          // How many wait counts the other journeys' dispatches too.
          page.getByRole('navigation', { name: 'Dispatches by stage' }),
        ],
      });

      // Found by its number from any tab, whatever its state.
      const number = /\d+/.exec((await row.getByText(/^Dispatch \d+, /).textContent()) ?? '')?.[0];
      await page.goto('/inventory/dispatch?view=delivered');
      await (await hydrated(page.getByLabel('Customer or number'))).fill(number ?? '');
      await expect(page).toHaveURL(/q=/);
      await expect(dataGrid(page, 'Dispatches found').locator(`a[href="${sheet}"]`)).toBeVisible();

      // The list's own button opens the bill's form on the dispatch, once.
      await page.goto('/inventory/dispatch');
      await page
        .getByRole('link', { name: `Record bill, dispatch ${number ?? ''}` })
        .filter({ visible: true })
        .click();
      const bill = page.getByRole('dialog', { name: /e-way bill/i });
      await expect(bill).toBeVisible();
      await bill.getByRole('button', { name: 'Not now' }).click();
      await expect(bill).toBeHidden();
      await expect(page).toHaveURL(new RegExp(`${sheet}$`));
    });
  });

  test.describe('as Accounts of company 1', () => {
    test.use(signedInAs('accounts'));

    test('records the e-way bill', async ({ page }) => {
      expect(sheet).not.toBe('');
      await page.goto(sheet);
      await (await hydrated(page.getByRole('button', { name: 'Record the bill' }))).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expectNoAxeViolations(page, DIALOG_ONLY);
      await dialog.getByLabel('E-way bill number').fill(DISPATCH_JOURNEY.ewayBillNo[projectName()]);
      await dialog.getByLabel('Valid until').fill(localIn(24));
      await dialog.getByLabel('Vehicle number').fill('RJ 14 AB 1234');
      // It starts now and is linked to the challan, unless that is changed under the fold.
      await dialog.getByText('Change what it is linked to').click();
      await dialog.getByLabel('Valid from').fill(localIn(-1));
      await dialog.getByRole('button', { name: 'Record e-way bill' }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByText(DISPATCH_JOURNEY.ewayBillNo[projectName()])).toBeVisible();
      // Nothing holds it now. Accounts record e-way bills; they do not send dispatches.
      await expect(page.getByText('Everything is in place to leave')).toBeVisible();
      await expect(page.getByText('The store sends it off.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Send off' })).toHaveCount(0);
      // Nor do they print labels.
      const more = page.getByRole('button', { name: MORE });
      await (await hydrated(more)).click();
      await expect(page.getByRole('menuitem', { name: 'Record a new e-way bill' })).toBeVisible();
      await expect(page.getByRole('menuitem', { name: /^Print/ })).toHaveCount(0);
    });
  });

  test.describe('as the Inventory Manager of company 1, again', () => {
    test.use(signedInAs('inventoryManager'));

    test('sends it off and records its arrival with a photo', async ({ page }) => {
      await page.goto(sheet);
      await sendOff(page);
      await recordArrival(page);
      await expect(
        page.getByText(DISPATCH_JOURNEY.serial[projectName()]).filter({ visible: true }).first(),
      ).toBeVisible();
      await expectNoAxeViolations(page);
      // The notice that it was delivered fades on its own; the picture waits for it.
      await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
      // The sheet of a delivered dispatch; its number, times, serial and e-way bill differ by run.
      await snap(page, 'dispatch-sheet', {
        mask: [
          page.getByText(/^Dispatch \d+ for order /),
          page.locator('main time'),
          page.getByText(DISPATCH_JOURNEY.serial[projectName()]),
          page.getByText(DISPATCH_JOURNEY.ewayBillNo[projectName()]),
          page.locator('dt', { hasText: /^Challan$/ }).locator('xpath=following-sibling::dd[1]'),
          page.locator('dt', { hasText: /^Order$/ }).locator('xpath=following-sibling::dd[1]'),
        ],
      });
    });
  });
});

/**
 * Cancels the dispatch on the screen after its challan was printed: the sheet then opens the challan
 * marked cancelled, and says that an earlier one was printed.
 */
async function cancelAndOpenChallan(page: Page): Promise<void> {
  const open = page.getByRole('button', { name: 'Open the challan' });
  // No queue on this machine: the worker prints in the app itself, a moment after the answer.
  await expect(async () => {
    await page.reload();
    await expect(open).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 45_000 });
  await expect(page.getByText(/also printed before the dispatch was cancelled/)).toHaveCount(0);
  await chooseMore(page, MORE, 'Cancel the dispatch');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Why').fill('The customer asked for another day');
  await dialog.getByRole('button', { name: 'Cancel dispatch' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Cancelled', { exact: true }).first()).toBeVisible();
  await expect(async () => {
    await page.reload();
    await expect(open).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 45_000 });
  await expect(
    page.getByText(
      'This challan was also printed before the dispatch was cancelled. Take back any copy without the word Cancelled.',
    ),
  ).toBeVisible();
  await expectNoAxeViolations(page);
  // The new tab is sent to the file's signed address; the address itself is fetched here.
  const signed = page
    .context()
    .waitForEvent('request', (r) => r.url().includes('/api/v1/files/local/'));
  const opened = page.waitForEvent('popup');
  await (await hydrated(open)).click();
  const tab = await opened;
  const pdf = await page.request.get((await signed).url());
  expect(pdf.status()).toBe(200);
  const text = (await pdfPages(await pdf.body())).map((p) => p.text).join(' ');
  expect(text).toMatch(/Cancelled on \d{2}-\d{2}-\d{4}/);
  expect(text).not.toContain('The customer asked for another day');
  await tab.close();
}

test.describe('a split order across two godowns', () => {
  test.use(signedInAs('inventoryManager'));

  test('reaches Delivered only when both dispatches are delivered', async ({ page }) => {
    const order = `/orders/1/${DISPATCH_IDS.splits[projectName()]}?view=dispatch`;
    for (const [index, hub] of ['Journey godown', DISPATCH_JOURNEY.secondHub.name].entries()) {
      await page.goto(order);
      const tab = page.getByRole('region', { name: 'Dispatch' });
      const row = tab.getByRole('listitem').filter({ hasText: `${hub}:` });
      const deliver = await hydrated(row.getByRole('button', { name: 'Deliver from here' }));
      if (index === 1) {
        // Its answer is lost: the page looks for the dispatch and opens it, and makes no second one.
        const pressed = lostPress(page, '**/orders/1/*');
        await deliver.click();
        await pressed;
        await lookAgain(page, '**/orders/1/*', /so we don't know yet if this was saved/);
      } else {
        await deliver.click();
      }
      await pickAndReady(page, null);
      if (index === 0) {
        // The first is cancelled once its challan is printed; its stock stays held for the order,
        // which takes a new dispatch from the same godown.
        await cancelAndOpenChallan(page);
        await page.goto(order);
        await (await hydrated(row.getByRole('button', { name: 'Deliver from here' }))).click();
        await pickAndReady(page, null);
      }
      // Below the threshold: it leaves with no e-way bill.
      await sendOff(page);
      await recordArrival(page);
      await page.goto(order);
      await expect(
        page.getByText(index === 0 ? 'Partly delivered' : 'Delivered', { exact: true }).first(),
      ).toBeVisible();
    }
    await expectNoAxeViolations(page);
  });
});
