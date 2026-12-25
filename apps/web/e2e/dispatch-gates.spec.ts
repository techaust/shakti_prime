import type { Page } from '@playwright/test';
import { GATES_JOURNEY } from './dispatch-gates-fixtures';
import {
  chooseMore,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';

// J8 DCR/ALMM and loan gates on dispatch (docs/03-roadmap-appendix/phase4.md §8.1, PRD CRM-08 and
// PRJ-02). The seed gives each journey project, in company 1 (`e2e/setup/dispatch-gates.ts`), an
// order whose customer's loan waits for its payout, an order of one made-in-India panel whose PM
// Surya Ghar project is at Material, its serial with no certificate number, and a purchase order of
// one such panel. The Inventory Manager is not offered Send off while the loan waits; the General
// Manager records the payout on the order's Loan section, and the dispatch leaves. The panel's
// dispatch waits until the Inventory Manager records the certificate number from the sheet's
// checks; the Project Manager then records Material delivered. The Inventory Manager receives a
// panel with its certificate number, and its serial's page shows it. An order whose balance is due
// before its dispatch says so on the order and on the dispatch's sheet. The steps run in order.

test.describe.configure({ mode: 'serial' });

const DIALOG_ONLY = { include: '[role="dialog"]' };
const g = GATES_JOURNEY;

/** The sheets of the dispatches the journeys made, for the steps after them. */
let loanSheet = '';

function checks(page: Page) {
  return page.getByRole('region', { name: 'Before it leaves' });
}

/** Makes the order's dispatch from its Dispatch tab, picks its one line and marks it ready. */
async function dispatchOrder(page: Page, orderId: string, serial: string | null): Promise<void> {
  await page.goto(`/orders/${String(g.entityId)}/${orderId}?view=dispatch`);
  const tab = page.getByRole('region', { name: 'Dispatch', exact: true });
  await (await hydrated(tab.getByRole('button', { name: 'Deliver from here' }))).click();
  await expect(page).toHaveURL(/\/inventory\/dispatch\/[0-9a-f-]+\/pick$/);
  // Its one line is the first in hand.
  await expect(page.getByRole('heading', { name: 'Pick 1 of 1', level: 1 })).toBeVisible();
  const card = page.getByRole('region', { name: serial === null ? g.pump.name : g.panel.name });
  if (serial !== null) {
    const typed = await hydrated(card.getByLabel('Or type the serial number'));
    await typed.fill(serial);
    await typed.press('Enter');
    await expect(card.getByText('All are scanned.')).toBeVisible();
  }
  await (await hydrated(page.getByRole('button', { name: 'Save', exact: true }))).click();
  await expect(page.getByRole('heading', { name: 'Everything is picked', level: 1 })).toBeVisible();
  await (await hydrated(page.getByRole('button', { name: 'Mark it ready' }))).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Mark ready' }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/inventory\/dispatch\/[0-9a-f-]+$/);
}

/** The page names what the dispatch waits for and who records it, and does not offer Send off. */
async function expectHeld(page: Page, waitsFor: string, who: string): Promise<void> {
  await expect(page.getByText('Cannot leave yet', { exact: true })).toBeVisible();
  await expect(page.getByText(waitsFor, { exact: true })).toBeVisible();
  // In the band, and for some again under what it needs before it leaves.
  await expect(page.getByText(who).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send off' })).toHaveCount(0);
}

async function sendOff(page: Page): Promise<void> {
  await (await hydrated(page.getByRole('button', { name: 'Send off' }))).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Send off' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('On the road', { exact: true }).first()).toBeVisible();
}

/** The page's changing values: its number, times, and its challan's and order's numbers. */
function sheetMasks(page: Page) {
  const fact = (label: RegExp) =>
    page.locator('dt', { hasText: label }).locator('xpath=following-sibling::dd[1]');
  return [
    page.getByText(/^Dispatch \d+ for order /),
    page.locator('main time'),
    fact(/^Challan$/),
    fact(/^Order$/),
  ];
}

test.describe("a dispatch waiting for the customer's loan", () => {
  test.describe('as the Inventory Manager of company 1', () => {
    test.use(signedInAs('inventoryManager'));

    test('is not offered Send off while the loan waits for its payout', async ({ page }) => {
      await dispatchOrder(page, g.loanOrders[projectName()], null);
      loanSheet = new URL(page.url()).pathname;
      await expect(checks(page).getByText("Waits for the customer's loan")).toBeVisible();
      // The Inventory Manager opens the order without its prices, which has no Loan section to link.
      await expect(checks(page).getByRole('link', { name: "Open the order's loan" })).toHaveCount(
        0,
      );
      await expectHeld(
        page,
        "This dispatch waits for the customer's loan",
        'Whoever looks after the customer records its progress on the order.',
      );
      await expectNoAxeViolations(page);
      await page.mouse.move(0, 0);
      await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
      await snap(page, 'dispatch-gates-loan', { mask: sheetMasks(page) });
    });
  });

  test.describe('as the Store Manager of company 1', () => {
    test.use(signedInAs('storeManager'));

    test('is told that it cannot leave yet and who sees to it, and not what it waits for', async ({
      page,
    }) => {
      expect(loanSheet).not.toBe('');
      await page.goto(loanSheet);
      await expectHeld(page, 'This dispatch cannot leave yet', 'Accounts sees to it.');
      await expect(checks(page).getByText('Everything is in place')).toHaveCount(0);
      // The customer's own name is "Journey loan farm".
      await expect(page.getByRole('main')).not.toContainText(/loan(?! farm)|payment/i);
      await expectNoAxeViolations(page);
    });
  });

  test.describe('as the General Manager of company 1', () => {
    test.use(signedInAs('gm'));

    test("records the loan's payout on the order", async ({ page }) => {
      await page.goto(`/orders/${String(g.entityId)}/${g.loanOrders[projectName()]}#order-loan`);
      const loan = page.getByRole('region', { name: 'Loan' });
      await (await hydrated(loan.getByRole('button', { name: 'Record payout' }))).click();
      const payout = page.getByRole('dialog', { name: 'Record the payout' });
      await payout.getByRole('button', { name: 'Record payout' }).click();
      await expect(page.getByText('Payout recorded')).toBeVisible();
      await expect(loan.getByText('The loan lets the dispatch go')).toBeVisible();
    });
  });

  test.describe('as the Inventory Manager of company 1, again', () => {
    test.use(signedInAs('inventoryManager'));

    test('sends it off once the loan is paid out', async ({ page }) => {
      expect(loanSheet).not.toBe('');
      await page.goto(loanSheet);
      await expect(checks(page).getByText('The loan has reached the agreed stage')).toBeVisible();
      await sendOff(page);
    });
  });
});

test.describe('a dispatch waiting for a payment', () => {
  test.use(signedInAs('inventoryManager'));

  test('the Inventory Manager reads it on the order and on the dispatch, before picking', async ({
    page,
  }) => {
    const waits = 'Waits for a payment due before dispatch';
    await page.goto(`/orders/${String(g.entityId)}/${g.paymentOrders[projectName()]}`);
    await expect(page.getByText('What this order waits for')).toBeVisible();
    const before = page.getByRole('main');
    await expect(before.getByText('A payment due before dispatch is not in.')).toBeVisible();
    // Whoever has no finance.read learns that a payment is due, never how much.
    await expect(before.getByText(/₹|4,000/)).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page
      .getByRole('navigation', { name: 'Views of this order' })
      .getByRole('link', { name: /^Dispatch( \d+)?$/ })
      .click();
    const tab = page.getByRole('region', { name: 'Dispatch', exact: true });
    await (await hydrated(tab.getByRole('button', { name: 'Deliver from here' }))).click();
    await expect(page).toHaveURL(/\/inventory\/dispatch\/[0-9a-f-]+\/pick$/);
    await page.goto(page.url().replace(/\/pick$/, ''));
    await expect(checks(page).getByText(waits)).toBeVisible();
    await expect(checks(page).getByText(/₹|4,000/)).toHaveCount(0);
    await expectNoAxeViolations(page);

    // Taken back, so no other journey's list holds it; it then waits for nothing.
    await chooseMore(page, /^More about dispatch \d+$/, 'Cancel the dispatch');
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Why', { exact: true }).fill('Waits for the balance');
    await dialog.getByRole('button', { name: 'Cancel dispatch' }).click();
    await expect(dialog).toBeHidden();
    await expect(checks(page)).toHaveCount(0);
  });
});

test.describe('a PM Surya Ghar dispatch of made-in-India panels', () => {
  test.describe('as the Inventory Manager of company 1', () => {
    test.use(signedInAs('inventoryManager'));

    test('waits for a serial with no certificate number, and leaves once it is recorded', async ({
      page,
    }) => {
      const serial = g.serial[projectName()];
      await dispatchOrder(page, g.panelOrders[projectName()], serial);
      const panel = checks(page);
      await expect(
        panel.getByText(`Serial ${serial} of ${g.panel.name} has no DCR certificate number yet.`),
      ).toBeVisible();
      await expectHeld(
        page,
        'The made-in-India (DCR) panels are not in order',
        'The Inventory Manager records a missing certificate number.',
      );
      await expectNoAxeViolations(page);
      await page.mouse.move(0, 0);
      await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
      await snap(page, 'dispatch-gates-panels', {
        mask: [...sheetMasks(page), page.getByText(serial)],
      });

      await (await hydrated(panel.getByRole('button', { name: 'Add certificate number' }))).click();
      const record = page.getByRole('dialog', { name: 'Add a DCR certificate number' });
      await expect(record.getByText(`Serial ${serial}`)).toBeVisible();
      await record.getByLabel('Certificate number').fill(g.certificate[projectName()]);
      await record
        .getByLabel('Why you are recording it')
        .fill('The certificate came after the panels');
      await expectNoAxeViolations(page, DIALOG_ONLY);
      await record.getByRole('button', { name: 'Save number' }).click();
      await expect(record).toBeHidden();
      await expect(page.getByText('Certificate number saved on 1 serial')).toBeVisible();
      await expect(panel.getByText('Every panel is ready to go')).toBeVisible();
      await sendOff(page);
    });
  });

  test.describe('as the Project Manager of company 1', () => {
    test.use(signedInAs('projectManager'));

    test('records Material delivered', async ({ page }) => {
      await page.goto(`/projects/${String(g.entityId)}/${g.projects[projectName()]}`);
      const delivered = page.getByRole('main').getByRole('button', { name: 'Material delivered' });
      await (await hydrated(delivered)).click();
      const question = page.getByRole('alertdialog', { name: 'Has the material arrived?' });
      await question.getByRole('button', { name: 'Material delivered' }).click();
      await expect(page.getByText('The project moved on to its next stage.')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Installation', level: 2 })).toBeVisible();
    });
  });
});

test.describe('made-in-India panels received with their certificate number', () => {
  test.use(signedInAs('inventoryManager'));

  test("the serial's page shows the number", async ({ page }) => {
    const serial = g.receivedSerial[projectName()];
    const certificate = g.receivedCertificate[projectName()];
    const order = g.purchaseOrders[projectName()];
    await page.goto(`/procurement/orders/${order}/receive`);
    await (await hydrated(page.getByLabel('How many came'))).fill('1');
    const serials = page.getByLabel('Serial numbers', { exact: true });
    await serials.fill(serial);
    await serials.press('Enter');
    const number = page.getByLabel('DCR certificate number');
    // A code of the wrong shape is answered as a certificate number, not as a serial.
    await number.fill('DCR 12/34');
    await number.press('Enter');
    await expect(
      page.getByText('DCR 12/34 does not look like a DCR certificate number'),
    ).toBeVisible();
    await number.fill(certificate);
    await number.press('Enter');
    await expect(page.getByText(`${certificate} added`)).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Save the receipt' }).filter({ visible: true }).click();
    await page
      .getByRole('alertdialog', { name: 'Save this receipt?' })
      .getByRole('button', { name: 'Save the receipt' })
      .click();
    await expect(page).toHaveURL(new RegExp(`/procurement/orders/${order}$`));

    await page.goto(`/inventory/stock/${String(g.entityId)}/${g.panel.id}`);
    // The last few movements stand on the item's page; the serial numbers are with all of them.
    await page.getByRole('link', { name: 'Show all movements' }).click();
    await page.getByRole('link', { name: serial, exact: true }).first().click();
    await expect(page.getByRole('heading', { name: g.panel.name, level: 1 })).toBeVisible();
    await expect(page.getByText(new RegExp(`\\b${serial}\\b`)).first()).toBeVisible();
    const fact = (label: string) =>
      page
        .locator('dt', { hasText: new RegExp(`^${label}$`) })
        .locator('xpath=following-sibling::dd[1]');
    await expect(fact('DCR certificate number')).toHaveText(certificate);
    await expect(fact('ALMM reference')).toHaveText(g.panel.almmRef);
    await expect(fact('Panel check passed')).toHaveText('Not sent out on a checked dispatch yet');
    await expectNoAxeViolations(page);
    await snap(page, 'serial-dcr', {
      mask: [
        page.getByText(new RegExp(`^Serial number ${serial}`)),
        page.locator('main time'),
        fact('DCR certificate number'),
      ],
    });
  });
});
