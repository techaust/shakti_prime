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

async function pickAndReady(page: Page, serial: string | null): Promise<void> {
  await expect(page.getByRole('heading', { name: /^Pick dispatch \d+$/ })).toBeVisible();
  if (serial !== null) {
    await page.getByRole('button', { name: new RegExp(DISPATCH_JOURNEY.pump.name) }).click();
    const scan = await hydrated(page.getByLabel('Scan a serial number'));
    await scan.fill(serial);
    await scan.press('Enter');
    await page.getByRole('button', { name: 'Pick 1 serial' }).click();
    await expect(page.getByText(`Picked 1 of ${DISPATCH_JOURNEY.pump.name}.`)).toBeVisible();
  }
  await page.getByRole('button', { name: new RegExp(DISPATCH_JOURNEY.panel.name) }).click();
  await page.getByRole('button', { name: 'Pick', exact: true }).click();
  await expect(page.getByText('Everything is picked.', { exact: false })).toBeVisible();
  await page.getByRole('link', { name: 'Back to the dispatch' }).click();
  await expect(page.getByRole('heading', { name: /^Dispatch \d+$/ })).toBeVisible();
  await (await hydrated(page.getByRole('button', { name: 'Mark ready' }))).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expectNoAxeViolations(page, DIALOG_ONLY);
  await dialog.getByRole('button', { name: 'Mark ready' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Ready to leave', { exact: true }).first()).toBeVisible();
}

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
}

async function recordArrival(page: Page): Promise<void> {
  await (await hydrated(page.getByRole('button', { name: 'Record arrival' }))).click();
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
      // The picking screen before the run's serial is typed.
      await expect(page.getByRole('heading', { name: /^Pick dispatch \d+$/ })).toBeVisible();
      await expectNoAxeViolations(page);
      // The notice that the dispatch was made fades on its own; the picture waits for it.
      await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
      await snap(page, 'dispatch-picking', { mask: [page.getByRole('heading', { level: 1 })] });
      // With nothing picked the sheet says so, and offers Pick alone.
      await page.getByRole('link', { name: 'Back to the dispatch' }).click();
      await expect(
        page.getByText(
          'Nothing is picked yet. Pick at least one item, then mark the dispatch ready.',
        ),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: 'Mark ready' })).toHaveCount(0);
      await expectNoAxeViolations(page);
      await page.getByRole('link', { name: 'Pick', exact: true }).click();
      await pickAndReady(page, DISPATCH_JOURNEY.serial[projectName()]);
      sheet = new URL(page.url()).pathname;
      await expect(
        page.getByText(/Challan .* is being printed|Open challan/).first(),
      ).toBeVisible();
      await expectNoAxeViolations(page);

      // INV-07: the label of its one package, before it leaves; printing it again asks why.
      const label = page.getByRole('button', { name: 'Print the label', exact: true });
      await (await hydrated(label)).click();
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
      await expect(label).toBeFocused();
      await page.getByRole('button', { name: 'Print the label again' }).click();
      const again = page.getByRole('dialog', { name: /^New package labels for dispatch \d+$/ });
      await again.getByRole('button', { name: 'Print the label' }).click();
      await expect(again.getByText('Say why in 3 to 300 characters.')).toBeVisible();
      await expectNoAxeViolations(page, DIALOG_ONLY);
      // Asked for again they are a new file, so the page needs nothing of the first, whose file is
      // deleted 30 days after it was printed.
      await again.getByLabel('Why it needs a new label').fill('The first label was lost');
      await again.getByRole('button', { name: 'Print the label' }).click();
      await expect(again.getByText('The label is ready to print.')).toBeVisible({
        timeout: 45_000,
      });
      const newLabels = await openedSheet(page, () =>
        again.getByRole('button', { name: 'Open the labels' }).click(),
      );
      expect(firstLabels).toMatch(/^1\/package_label_sheet\//);
      expect(newLabels).toMatch(/^1\/package_label_sheet\//);
      expect(newLabels).not.toBe(firstLabels);
      await again.getByRole('button', { name: 'Close' }).first().click();
      await expect(again).toBeHidden();

      // Above the threshold: the sheet names the e-way bill and who records it, not Send off.
      await expect(
        page
          .getByRole('region', { name: 'What it waits for' })
          .getByText('An e-way bill. Accounts or the Inventory Manager records it here.'),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: 'Send off' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Record e-way bill' })).toBeVisible();

      // The list every dispatcher opens first: the dispatch waits in Ready, with how many wait.
      await page.goto(
        `/inventory/dispatch?company=${String(DISPATCH_JOURNEY.entityId)}&view=ready`,
      );
      await expect(page.getByRole('heading', { level: 1, name: 'Dispatch' })).toBeVisible();
      const row = page.locator(`a[href="${sheet}"]`);
      await expect(row).toBeVisible();
      const waiting = page.getByText(/^\d+ dispatch(es wait| waits) to leave/);
      await expect(waiting).toBeVisible();
      await expectNoAxeViolations(page);
      // Other journeys of company 1 (J8's loan and panel dispatches, dispatch-gates.spec.ts) wait
      // in Ready while they run beside this one, so the list holds their rows on some runs. Those
      // rows leave the picture (a mask would keep their height), so it shows this journey's own
      // dispatch and the table's heads alone, whichever journey runs first.
      const ready = page.getByRole('table', { name: 'Ready', exact: true }).locator('tbody tr');
      await ready.filter({ hasNot: row }).evaluateAll((rows) => {
        for (const other of rows) other.remove();
      });
      await expect(ready).toHaveCount(1);
      await snap(page, 'dispatch-list', {
        // The challan number carries the financial year, so it is masked as on the sheet.
        mask: [
          page.locator('table a'),
          page.locator('table time'),
          page.locator('table td').filter({ hasText: /\/DC\// }),
          // How many wait counts the other journeys' dispatches too.
          waiting,
        ],
      });
    });
  });

  test.describe('as Accounts of company 1', () => {
    test.use(signedInAs('accounts'));

    test('records the e-way bill', async ({ page }) => {
      expect(sheet).not.toBe('');
      await page.goto(sheet);
      await (await hydrated(page.getByRole('button', { name: 'Record e-way bill' }))).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expectNoAxeViolations(page, DIALOG_ONLY);
      await dialog.getByLabel('E-way bill number').fill(DISPATCH_JOURNEY.ewayBillNo[projectName()]);
      await dialog.getByLabel('Valid from').fill(localIn(-1));
      await dialog.getByLabel('Valid until').fill(localIn(24));
      await dialog.getByLabel('Vehicle number').fill('RJ 14 AB 1234');
      await dialog.getByRole('button', { name: 'Record e-way bill' }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByText(DISPATCH_JOURNEY.ewayBillNo[projectName()])).toBeVisible();
      // Nothing holds it now. Accounts record e-way bills; they do not send dispatches.
      await expect(page.getByRole('region', { name: 'What it waits for' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Send off' })).toHaveCount(0);
      // Nor do they print labels.
      await expect(page.getByRole('button', { name: /^Print the label/ })).toHaveCount(0);
    });
  });

  test.describe('as the Inventory Manager of company 1, again', () => {
    test.use(signedInAs('inventoryManager'));

    test('sends it off and records its arrival with a photo', async ({ page }) => {
      await page.goto(sheet);
      await sendOff(page);
      await recordArrival(page);
      await expect(page.getByText(DISPATCH_JOURNEY.serial[projectName()])).toBeVisible();
      await expectNoAxeViolations(page);
      // The notice that it was delivered fades on its own; the picture waits for it.
      await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
      // The sheet of a delivered dispatch; its number, times, serial and e-way bill differ by run.
      await snap(page, 'dispatch-sheet', {
        mask: [
          page.getByRole('heading', { level: 1 }),
          page.locator('time'),
          page.getByText(DISPATCH_JOURNEY.serial[projectName()]),
          page.getByText(DISPATCH_JOURNEY.ewayBillNo[projectName()]),
          page
            .locator('dt', { hasText: /^Challan number$/ })
            .locator('xpath=following-sibling::dd[1]'),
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
  const open = page.getByRole('button', { name: 'Open challan' });
  // No queue on this machine: the worker prints in the app itself, a moment after the answer.
  await expect(async () => {
    await page.reload();
    await expect(open).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 45_000 });
  await expect(page.getByText(/also printed before the dispatch was cancelled/)).toHaveCount(0);
  await (await hydrated(page.getByRole('button', { name: 'Cancel dispatch' }))).click();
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
