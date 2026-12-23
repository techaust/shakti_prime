import type { Locator, Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { seededUsers } from './support/users';

// TC3 reconciliation (docs/03-roadmap-appendix/phase5.md §7.1). The seed gives each project a
// dealer's Tally receipt of company 1 for its order's advance, waiting unlinked in the review
// queue, the order's payments as planned on confirmation (`e2e/setup/reconciliation.ts`).
// Accounts link the receipt to the order the queue suggests and see the advance paid on the
// order's Payments tab, then unlink it and see the advance due again. Each asks first, naming the
// receipt and the order, and Cancel changes nothing.

/** A table by its caption: the table on wider screens, the list of cards on a phone. */
function rows(page: Page, caption: string) {
  return page
    .getByRole('table', { name: caption })
    .or(page.getByRole('list', { name: caption }))
    .filter({ visible: true });
}

/** One record's row (or card) of a list, by its number. */
function recordRow(page: Page, caption: string, voucherNo: string) {
  return rows(page, caption)
    .locator('tr, li')
    .filter({ hasText: voucherNo })
    .filter({ visible: true })
    .first();
}

/** A payment's state badge, not the card's label of its paid amount. */
function state(row: Locator, name: string) {
  return row.getByText(name, { exact: true }).and(row.locator('span'));
}

/** The order's advance on its Payments tab: a row of the table, or a card on a phone. */
function advanceRow(page: Page) {
  return rows(page, 'Payments of this order')
    .locator('tbody tr, li')
    .filter({ hasText: 'Advance' })
    .filter({ visible: true })
    .first();
}

test.describe('as Accounts, the review queue', () => {
  test.use(signedInAs('accounts'));
  // The two journeys share the project's receipt: one after the other.
  test.describe.configure({ mode: 'serial' });

  test('links a waiting receipt and sees the advance paid; unlinks it and sees it due again', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { entityId, receipts } = seededUsers().reconciliation;
    const receipt = receipts[projectName()];
    const queue = `/finance/reconciliation?company=${String(entityId)}`;
    const order = `/orders/${String(entityId)}/${receipt.orderId}`;

    await page.goto(queue);
    await expect(page.getByRole('heading', { level: 1, name: 'Reconciliation' })).toBeVisible();
    // A retry after a failure past the link starts again from the queue.
    const left = recordRow(page, 'Tally records linked to orders', receipt.voucherNo);
    if (await left.isVisible()) {
      await left.getByRole('button', { name: `Unlink ${receipt.voucherNo}` }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Unlink' }).click();
      await expect(page.getByText('Unlinked. The record is waiting again.')).toBeVisible();
    }
    const waiting = recordRow(page, 'Tally records waiting to be linked', receipt.voucherNo);
    await expect(waiting).toBeVisible();
    await expect(waiting.getByText(receipt.dealer).first()).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'reconciliation-waiting-receipt', { element: waiting });

    const suggested = waiting.getByRole('button', {
      name: `Link ${receipt.voucherNo} to order ${receipt.soNo}`,
    });
    await suggested.click();
    const linkDialog = page.getByRole('dialog', { name: `Link to order ${receipt.soNo}` });
    await expect(linkDialog).toContainText(`Receipt ${receipt.voucherNo} of ₹`);
    await expect(linkDialog).toContainText(`from ${receipt.dealer} will be linked`);
    await expectNoAxeViolations(page);
    await linkDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(linkDialog).toHaveCount(0);
    await expect(suggested).toBeFocused();
    await suggested.click();
    await linkDialog.getByRole('button', { name: 'Link', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Waiting for you' })).toBeFocused();
    await expect(page.getByText(`Linked to order ${receipt.soNo}.`)).toBeVisible();
    const linked = recordRow(page, 'Tally records linked to orders', receipt.voucherNo);
    await expect(linked.getByRole('link', { name: receipt.soNo })).toBeVisible();

    await page.goto(order);
    await expect(page.getByRole('heading', { level: 1, name: receipt.soNo })).toBeVisible();
    const advance = advanceRow(page);
    await expect(state(advance, 'Paid')).toBeVisible();
    await expectNoAxeViolations(page);

    await page.goto(queue);
    const unlink = recordRow(page, 'Tally records linked to orders', receipt.voucherNo).getByRole(
      'button',
      { name: `Unlink ${receipt.voucherNo}` },
    );
    await unlink.click();
    const unlinkDialog = page.getByRole('dialog', { name: 'Unlink this record' });
    await expect(unlinkDialog).toContainText(
      `from ${receipt.dealer} is linked to order ${receipt.soNo}.`,
    );
    await expectNoAxeViolations(page);
    await unlinkDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(unlink).toBeFocused();
    await unlink.click();
    await unlinkDialog.getByRole('button', { name: 'Unlink' }).click();
    await expect(page.getByRole('heading', { name: 'Linked records' })).toBeFocused();
    await expect(page.getByText('Unlinked. The record is waiting again.')).toBeVisible();
    await expect(
      recordRow(page, 'Tally records waiting to be linked', receipt.voucherNo),
    ).toBeVisible();

    await page.goto(order);
    await expect(state(advanceRow(page), 'Due')).toBeVisible();
    await expect(state(advanceRow(page), 'Paid')).toHaveCount(0);
  });

  test('finds an order by its number to link a record by hand', async ({ page }) => {
    const { entityId, receipts } = seededUsers().reconciliation;
    const receipt = receipts[projectName()];
    await page.goto(`/finance/reconciliation?company=${String(entityId)}`);
    const waiting = recordRow(page, 'Tally records waiting to be linked', receipt.voucherNo);
    await waiting.getByRole('button', { name: `Find the order for ${receipt.voucherNo}` }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Order or proforma number').fill(receipt.soNo.toLowerCase());
    await dialog.getByRole('button', { name: 'Find', exact: true }).click();
    await expect(
      dialog.getByRole('button', { name: `Link ${receipt.voucherNo} to order ${receipt.soNo}` }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'reconciliation-find-order', { element: dialog });
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toHaveCount(0);
  });
});
