import type { Locator, Page } from '@playwright/test';
import { GOODS_JOURNEY as g } from './goods-and-money-fixtures';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  savedMessagesGone,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { pickMore } from './support/sales';

// The goods and the money tell the same story (docs/runs/phase7/fu-goods-and-money.md; stories 2 and
// 3 of the walk). A dealer's two pumps are invoiced on two invoices; one comes back and is credited;
// Accounts are told of the credit note, match it, and the order closes with the rest paid. A farmer
// pays a part and cancels: the money waits to be given back until Accounts settle it. A kit leaves in
// parts: its balance is due once the first part is ready, and an Executive lets the goods go while it
// is still owed. The steps run in order, each project on its own orders.

const company = String(g.entityId);
const orderPage = (orderId: string) => `/orders/${company}/${orderId}?view=payments`;
const tally = (view?: string) =>
  `/finance/reconciliation?company=${company}${view === undefined ? '' : `&view=${view}`}`;
const asked = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

/** The row, or the card on a phone, that names this. */
const rowWith = (page: Page, caption: string, words: string): Locator =>
  dataGrid(page, caption)
    .locator('tbody tr, li')
    .filter({ hasText: words })
    .filter({ visible: true })
    .first();

/** Matches a record that waits under To match with the order it names. */
async function match(page: Page, record: string, soNo: string): Promise<void> {
  await page.goto(tally());
  const press = page
    .getByRole('button', { name: `Match ${record} to order ${soNo}`, exact: true })
    .filter({ visible: true });
  await (await hydrated(press)).click();
  await asked(page).getByRole('button', { name: 'Match', exact: true }).click();
  await expect(page.getByText(`Matched to order ${soNo}.`).first()).toBeVisible();
  await expect(asked(page)).toHaveCount(0);
}

/** The order's state in its heading, once what follows a change has run. */
async function orderIs(page: Page, orderId: string, state: string): Promise<void> {
  await expect(async () => {
    await page.goto(orderPage(orderId));
    await expect(page.getByText(state, { exact: true }).first()).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 60_000 });
}

const payments = (page: Page) => page.getByRole('region', { name: 'Payments', exact: true });

test.describe('a dealer sends a pump back', () => {
  test.describe.configure({ mode: 'serial' });
  test.describe('as Accounts of Shakti Motor Pumps', () => {
    test.use(signedInAs('journeyAccounts'));

    test('matches the two invoices, each due by its own day', async ({ page }) => {
      const project = projectName();
      const { invoices, soNo, order } = g.dealer;
      for (const no of invoices) await match(page, `Sale ${no[project]}`, soNo[project]);
      await orderIs(page, order[project], 'Invoiced');
      const plan = dataGrid(page, 'Payments of this order');
      await expect(plan.getByText('₹28,000.00').filter({ visible: true })).toHaveCount(2);
      await expect(
        plan.getByText('30 days after the invoice of 20-11-2026').filter({ visible: true }),
      ).toHaveCount(2);
      await expectNoAxeViolations(page);
    });
  });

  test.describe('as an Executive, who takes the pump in', () => {
    test.use(signedInAs('executive'));

    test('says what the customer gets, and puts the answer right', async ({ page }) => {
      const project = projectName();
      await page.goto(
        `/inventory/returns/new?company=${company}&dispatch=${g.dealer.dispatch[project]}`,
      );
      await (await hydrated(page.getByLabel(/^How much came back/))).fill('1');
      await page.getByLabel('Why does it come back?').fill('The borewell gave no water');
      await page.getByRole('button', { name: 'Record the return' }).click();
      await expect(page).toHaveURL(/\/inventory\/returns\/[0-9a-f-]+$/);

      await (await hydrated(page.getByRole('button', { name: 'Take it in' }).first())).click();
      const dialog = asked(page);
      const question = dialog.getByRole('group', {
        name: `${g.pump.name}, 1: what does the customer get?`,
      });
      await expect(question).toBeVisible();
      // Neither answer is chosen beforehand, and none is guessed.
      await expect(question.getByRole('radio', { checked: true })).toHaveCount(0);
      await dialog.getByRole('button', { name: 'Take them in' }).click();
      await expect(dialog.getByText('Say whether it is sent again or credited.')).toBeVisible();
      await expectNoAxeViolations(page, { include: '[role="dialog"]' });
      await snap(page, 'goods-money-receive', { element: dialog });
      await question.getByText('It is sent again', { exact: true }).click();
      await dialog.getByRole('button', { name: 'Take them in' }).click();
      await expect(dialog).toBeHidden();

      // The dealer wants no other pump: credited instead.
      const change = page.getByRole('button', { name: `Credit it instead: ${g.pump.name}` });
      await (await hydrated(change)).click();
      await asked(page).getByRole('button', { name: 'Credit it' }).click();
      await expect(page.getByText(`${g.pump.name} is credited.`)).toBeVisible();
      await expect(
        page.getByRole('button', { name: `Send it again instead: ${g.pump.name}` }),
      ).toBeVisible();
      await expectNoAxeViolations(page);
      await savedMessagesGone(page);
      await snap(page, 'goods-money-return-answered', {
        mask: [page.getByText(/^Return \d+, from a customer/), page.locator('dd')],
      });
    });
  });

  test.describe('as Accounts, who write the credit note in Tally', () => {
    test.use(signedInAs('journeyAccounts'));

    test('are told of it until it is matched, and the order closes with the rest paid', async ({
      page,
    }) => {
      test.setTimeout(180_000);
      const project = projectName();
      const { name, soNo, order, creditNote, receipt } = g.dealer;
      // Home says so first.
      await page.goto('/home');
      await expect(
        page
          .getByText(/^The credit note for .+ is not written yet$|credit notes are to be written/)
          .first(),
      ).toBeVisible();

      await page.goto(tally('credit-notes'));
      const row = rowWith(page, 'Credit notes to write in Tally', soNo[project]);
      await expect(row).toContainText(name);
      await expect(row).toContainText('Goods came back and are credited');
      await expect(row).toContainText('₹28,000.00');
      await expectNoAxeViolations(page);
      await snap(page, 'goods-money-credit-notes', {
        mask: [
          page.getByRole('navigation', { name: 'Parts of Tally work' }),
          page.getByText(/^Read from Tally|^Nothing has been read/),
          dataGrid(page, 'Credit notes to write in Tally').locator('time'),
        ],
      });
      // Asked before it is said for good that none is to come.
      await (
        await hydrated(
          row.getByRole('button', {
            name: `The goods of order ${soNo[project]} were never invoiced`,
          }),
        )
      ).click();
      await expect(asked(page)).toContainText('Were these goods never invoiced?');
      await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
      await asked(page).getByRole('button', { name: 'Not now' }).click();

      await page.goto(orderPage(order[project]));
      await expect(page.getByRole('heading', { name: 'Goods that were credited' })).toBeVisible();
      await expect(page.getByText(/^₹28,000\.00 to credit, since /)).toBeVisible();

      await match(page, `Credit note ${creditNote[project]}`, soNo[project]);
      await page.goto(tally('credit-notes'));
      await expect(rowWith(page, 'Credit notes to write in Tally', soNo[project])).toHaveCount(0);

      // One pump is still owed for: its payment closes the order.
      await match(page, `Receipt ${receipt[project]}`, soNo[project]);
      await orderIs(page, order[project], 'Closed');
      await expectNoAxeViolations(page);
    });
  });
});

test.describe('a farmer pays a part and cancels', () => {
  test.describe.configure({ mode: 'serial' });
  test.describe('as Accounts of Shakti Motor Pumps', () => {
    test.use(signedInAs('journeyAccounts'));

    test('match what was paid', async ({ page }) => {
      const { receipt, soNo } = g.cancelled;
      await match(page, `Receipt ${receipt[projectName()]}`, soNo[projectName()]);
    });
  });

  test.describe('as the General Manager', () => {
    test.use(signedInAs('journeyManager'));

    test('cancels the order', async ({ page }) => {
      await page.goto(`/orders/${company}/${g.cancelled.order[projectName()]}`);
      await pickMore(page, 'Cancel this order');
      await asked(page).getByLabel('Why it is cancelled').fill('The borewell collapsed');
      await asked(page).getByRole('button', { name: 'Cancel the order' }).click();
      await expect(page.getByText('Order cancelled.')).toBeVisible();
    });
  });

  test.describe('as Accounts, whose the money is to settle', () => {
    test.use(signedInAs('journeyAccounts'));

    test('settle a part, and the rest still waits; then the rest', async ({ page }) => {
      test.setTimeout(120_000);
      const project = projectName();
      const { name, soNo, order } = g.cancelled;
      const caption = 'Money to give back';
      const row = rowWith(page, caption, soNo[project]);
      const settle = async (amount: string, how: string) => {
        await (
          await hydrated(
            row.getByRole('button', { name: `Settle the money of order ${soNo[project]}` }),
          )
        ).click();
        const question = asked(page);
        await expect(question).toContainText('It moves no money and changes nothing in Tally.');
        await question.getByLabel('Amount settled').fill(amount);
        await question.getByLabel('How it was settled').fill(how);
        await expectNoAxeViolations(page, { include: '[role="dialog"], [role="alertdialog"]' });
        await question.getByRole('button', { name: 'Settle', exact: true }).click();
        await expect(question).toHaveCount(0);
        await expect(page.getByText('The settlement is recorded.').first()).toBeVisible();
        await savedMessagesGone(page);
      };
      await page.goto(tally('give-back'));
      await expect(row).toContainText(name);
      await expect(row).toContainText('The order was cancelled');
      await expect(row).toContainText('₹20,000.00');
      await expectNoAxeViolations(page);
      await snap(page, 'goods-money-give-back', {
        mask: [
          page.getByRole('navigation', { name: 'Parts of Tally work' }),
          page.getByText(/^Read from Tally|^Nothing has been read/),
          dataGrid(page, caption).locator('time'),
        ],
      });
      await settle('5000', 'Sent back to his bank on the same day');
      await expect(row).toContainText('₹15,000.00');
      await settle('15000', 'Sent back to his bank a day later');
      await expect(row).toHaveCount(0);

      await page.goto(orderPage(order[project]));
      await expect(page.getByText('Nothing is left to give back.')).toBeVisible();
      await expect(page.getByText('Sent back to his bank on the same day')).toBeVisible();
      await expectNoAxeViolations(page);
      await snap(page, 'goods-money-order-settled', {
        // Who settled it and when stands under each settlement.
        mask: [page.locator('time'), page.getByText(/, \d{2}-\d{2}-\d{4} \d{2}:\d{2}$/)],
      });
    });
  });
});

test.describe('a kit leaves in parts before it is paid', () => {
  test.use(signedInAs('executive'));

  test('the balance is due once the first part is ready, and the goods are let go', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const order = g.kitOrder.order[projectName()];
    await page.goto(`/orders/${company}/${order}?view=dispatch`);
    const tab = page.getByRole('region', { name: 'Dispatch' });
    await (await hydrated(tab.getByRole('button', { name: 'Deliver from here' }))).click();
    await expect(page).toHaveURL(/\/inventory\/dispatch\/[0-9a-f-]+\/pick$/);
    // The panel alone: the pump is not here yet.
    await (await hydrated(page.getByRole('button', { name: 'Save', exact: true }))).click();
    await expect(page.getByRole('heading', { name: 'Everything is picked' })).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Mark it ready' }))).click();
    await asked(page).getByRole('button', { name: 'Mark ready' }).click();
    await expect(page).toHaveURL(/\/inventory\/dispatch\/[0-9a-f-]+$/);
    const dispatch = new URL(page.url()).pathname;

    // The whole balance falls due with the first part.
    const balance = rowWith(page, 'Payments of this order', 'Balance');
    await expect(async () => {
      await page.goto(orderPage(order));
      await expect(balance.locator('span').getByText('Due', { exact: true })).toBeVisible({
        timeout: 3_000,
      });
    }).toPass({ timeout: 60_000 });
    await (
      await hydrated(
        payments(page)
          .getByRole('button', { name: 'Let the goods go before Balance is paid' })
          .filter({ visible: true }),
      )
    ).click();
    await expect(asked(page)).toContainText(
      'The customer still owes it, and it is due from today.',
    );
    await asked(page).getByLabel('Why the goods can go').fill('He pays when the pump comes');
    await expectNoAxeViolations(page, { include: '[role="dialog"], [role="alertdialog"]' });
    await asked(page).getByRole('button', { name: 'Let the goods go' }).click();
    await expect(page.getByText('The goods can go').first()).toBeVisible();
    // It is owed as before.
    await expect(balance).toContainText('₹20,000.00');
    await expect(balance.locator('span').getByText('Due', { exact: true })).toBeVisible();
    await expect(balance).toContainText('The goods were let go by');
    await expect(balance).toContainText(': He pays when the pump comes');
    await expectNoAxeViolations(page);
    await savedMessagesGone(page);
    await snap(page, 'goods-money-let-go', { mask: [page.locator('time')] });

    await page.goto(dispatch);
    await (await hydrated(page.getByRole('button', { name: 'Send off' }))).click();
    await asked(page).getByRole('button', { name: 'Send off' }).click();
    await expect(page.getByText('On the road', { exact: true }).first()).toBeVisible();
  });
});
