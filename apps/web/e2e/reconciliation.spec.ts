import type { Locator, Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  savedMessagesGone,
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
// receipt and the order, an order found by its number too, and Cancel changes nothing. A link moved
// by somebody else while the question was open is not undone, and a question whose step is running
// cannot be put away.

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

/** The order's advance in its Payments view: a row of the table, or a card on a phone. */
function advanceRow(page: Page) {
  return rows(page, 'Payments of this order')
    .locator('tbody tr, li')
    .filter({ hasText: 'Advance' })
    .filter({ visible: true })
    .first();
}

test.describe('as Accounts, the review queue', () => {
  test.use(signedInAs('accounts'));
  // The journeys share the project's receipt: one after the other.
  test.describe.configure({ mode: 'serial' });

  test('links a waiting receipt and sees the advance paid; unlinks it and sees it due again', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { entityId, receipts } = seededUsers().reconciliation;
    const receipt = receipts[projectName()];
    const queue = `/finance/reconciliation?company=${String(entityId)}`;
    const order = `/orders/${String(entityId)}/${receipt.orderId}?view=payments`;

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
    await savedMessagesGone(page);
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
    await expect(page.getByRole('heading', { level: 1, name: receipt.dealer })).toBeVisible();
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

    // The order found asks as a suggested one does, naming the record, the order and the customer.
    await dialog
      .getByRole('button', { name: `Link ${receipt.voucherNo} to order ${receipt.soNo}` })
      .click();
    const question = page.getByRole('dialog', { name: `Link to order ${receipt.soNo}` });
    await expect(question).toContainText(`Receipt ${receipt.voucherNo} of ₹`);
    await expect(question).toContainText(`will be linked to order ${receipt.soNo} of `);
    await expect(question.locator(':focus')).toHaveCount(1);
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(
      waiting.getByRole('button', { name: `Find the order for ${receipt.voucherNo}` }),
    ).toBeFocused();
    await expect(waiting).toBeVisible();
  });

  test('does not undo a link somebody else changed while the question was open', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    const { entityId, receipts } = seededUsers().reconciliation;
    const receipt = receipts[projectName()];
    const queue = `/finance/reconciliation?company=${String(entityId)}`;
    const linkIt = async (on: Page) => {
      await recordRow(on, 'Tally records waiting to be linked', receipt.voucherNo)
        .getByRole('button', { name: `Link ${receipt.voucherNo} to order ${receipt.soNo}` })
        .click();
      const asked = on.getByRole('dialog', { name: `Link to order ${receipt.soNo}` });
      await asked.getByRole('button', { name: 'Link', exact: true }).click();
      await expect(asked).toHaveCount(0);
      await expect(linkedRow(on)).toBeVisible();
    };
    const linkedRow = (on: Page) =>
      recordRow(on, 'Tally records linked to orders', receipt.voucherNo);
    const unlinkOn = async (on: Page) => {
      await linkedRow(on)
        .getByRole('button', { name: `Unlink ${receipt.voucherNo}` })
        .click();
      return on.getByRole('dialog', { name: 'Unlink this record' });
    };

    await page.goto(queue);
    await hydrated(
      page
        .getByRole('button', { name: /^Unlink |^Find the order for / })
        .filter({ visible: true })
        .first(),
    );
    // A retry after a failure past the link starts from the link there is.
    if (!(await linkedRow(page).isVisible())) await linkIt(page);
    const question = await unlinkOn(page);
    await expect(question).toContainText(`is linked to order ${receipt.soNo}.`);
    // The notice of the link goes first: its colours as it fades are not the ones axe should read.
    const notice = page.getByText(`Linked to order ${receipt.soNo}.`, { exact: true });
    await expect(notice).toHaveCount(0, { timeout: 30_000 });

    // Somebody else unlinks it meanwhile and links it again: another link than the one asked about.
    const other = await context.newPage();
    await other.goto(queue);
    await hydrated(
      other.getByRole('button', { name: `Unlink ${receipt.voucherNo}` }).filter({ visible: true }),
    );
    const theirs = await unlinkOn(other);
    await theirs.getByRole('button', { name: 'Unlink' }).click();
    await expect(theirs).toHaveCount(0);
    await expect(linkedRow(other)).toHaveCount(0);
    await linkIt(other);

    await question.getByRole('button', { name: 'Unlink' }).click();
    await expect(
      question.getByText(
        "Someone else has changed this record's link, so nothing was unlinked. Close this and check the record in the list again.",
      ),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(linkedRow(page)).toBeVisible();

    // Asked again, it names the link there is now, with no word of the refusal, and is undone.
    // While that runs the question stays: Escape and Cancel do not put it away.
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/finance/reconciliation**', async (route) => {
      if (route.request().method() === 'POST') await held;
      await route.continue();
    });
    const again = await unlinkOn(page);
    await expect(again.getByText('Someone else has changed')).toHaveCount(0);
    await again.getByRole('button', { name: 'Unlink' }).click();
    await expect(again.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(again).toBeVisible();
    release();
    await expect(again).toHaveCount(0);
    await expect(page.getByText('Unlinked. The record is waiting again.')).toBeVisible();
    await expect(
      recordRow(page, 'Tally records waiting to be linked', receipt.voucherNo),
    ).toBeVisible();
  });
});
