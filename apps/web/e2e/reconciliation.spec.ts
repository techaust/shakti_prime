import type { Locator, Page } from '@playwright/test';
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
import { screenReads } from './support/reads';
import { seededUsers } from './support/users';

// Tally work's records (docs/03-roadmap-appendix/phase5.md §7.1). The seed gives each project a
// dealer's Tally receipt of company 1 for the whole of its order, waiting unmatched, the order's
// payments as planned on confirmation (`e2e/setup/reconciliation.ts`). Accounts match the receipt
// to the order it seems to belong to and see it paid on the order's Payments tab, then
// undo the match and see it owed again; or find the order by its customer. Each asks first,
// naming the receipt and the order, and Not now changes nothing. A match moved by somebody else
// while the question was open is not undone, and a question whose step is running cannot be put away.

const TO_MATCH = 'Records from Tally to match to an order';
const MATCHED = 'Records from Tally matched to an order';

/** One record's row (or card) of a list, by its number, not one whose number only starts so. */
function recordRow(page: Page, caption: string, voucherNo: string): Locator {
  return dataGrid(page, caption)
    .locator('tr, li')
    .filter({ hasText: new RegExp(`${voucherNo}(?![/\\d])`) })
    .filter({ visible: true })
    .first();
}

/** A payment's state badge, not the card's label of its paid amount. */
function state(row: Locator, name: string) {
  return row.getByText(name, { exact: true }).and(row.locator('span'));
}

/** The dealer's one payment, after the invoice, in the order's Payments view: a row or a card. */
function paymentRow(page: Page) {
  return dataGrid(page, 'Payments of this order')
    .locator('tbody tr, li')
    .filter({ hasText: 'On credit' })
    .filter({ visible: true })
    .first();
}

test.describe('as Accounts, Tally work', () => {
  test.use(signedInAs('accounts'));
  // The journeys share the project's receipt: one after the other.
  test.describe.configure({ mode: 'serial' });

  const mine = () => {
    const { entityId, receipts } = seededUsers().reconciliation;
    const receipt = receipts[projectName()];
    const company = String(entityId);
    return {
      receipt,
      toMatch: `/finance/reconciliation?company=${company}`,
      matched: `/finance/reconciliation?company=${company}&view=matched`,
      order: `/orders/${company}/${receipt.orderId}?view=payments`,
    };
  };
  const question = (page: Page) => page.getByRole('alertdialog');

  /** Opens the question that undoes the match of this project's receipt, from its row's More. */
  async function askToUndo(page: Page, voucherNo = mine().receipt.voucherNo): Promise<Locator> {
    const more = recordRow(page, MATCHED, voucherNo).getByRole('button', {
      name: `More about Receipt ${voucherNo}`,
      exact: true,
    });
    await (await hydrated(more)).click();
    await page.getByRole('menuitem', { name: 'Undo the match' }).click();
    await expect(question(page)).toBeVisible();
    return more;
  }

  /** Matches a receipt of this project's from the list, when it still waits. */
  async function matchIt(page: Page, voucherNo = mine().receipt.voucherNo): Promise<void> {
    const { receipt, toMatch } = mine();
    await page.goto(toMatch);
    await expect(page.getByRole('heading', { level: 1, name: 'Tally work' })).toBeVisible();
    const waiting = recordRow(page, TO_MATCH, voucherNo);
    if (!(await waiting.isVisible())) return;
    await (
      await hydrated(
        waiting.getByRole('button', {
          name: `Match Receipt ${voucherNo} to order ${receipt.soNo}`,
        }),
      )
    ).click();
    await question(page).getByRole('button', { name: 'Match', exact: true }).click();
    await expect(question(page)).toHaveCount(0);
    await expect(waiting).toHaveCount(0);
  }

  /** Undoes the match of a receipt on the page of those matched. */
  async function undoIt(page: Page, voucherNo: string): Promise<void> {
    await askToUndo(page, voucherNo);
    await question(page).getByRole('button', { name: 'Undo the match' }).click();
    await expect(question(page)).toHaveCount(0);
    await expect(recordRow(page, MATCHED, voucherNo)).toHaveCount(0);
  }

  /** Puts both receipts back among those to match, when an earlier try left one matched. */
  async function startAfresh(page: Page): Promise<void> {
    const { receipt, matched } = mine();
    await page.goto(matched);
    await expect(page.getByRole('heading', { level: 1, name: 'Tally work' })).toBeVisible();
    for (const voucherNo of [receipt.voucherNo, receipt.partNo]) {
      if (await recordRow(page, MATCHED, voucherNo).isVisible()) await undoIt(page, voucherNo);
    }
  }

  test('matches a receipt and sees the order paid; undoes it and sees it owed again', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { receipt, toMatch, matched, order } = mine();
    await startAfresh(page);
    await page.goto(toMatch);
    const waiting = recordRow(page, TO_MATCH, receipt.voucherNo);
    await expect(waiting).toContainText(receipt.dealer);
    await expect(waiting).toContainText(receipt.soNo);
    await expectNoAxeViolations(page);
    await savedMessagesGone(page);
    await snap(page, 'tally-to-match', {
      mask: [
        // What waits and what is matched moves with the other projects' journeys. The tabs whole,
        // since a count of one figure more moves the tabs after it.
        page.getByRole('navigation', { name: 'Parts of Tally work' }),
        page.getByText(/^Read from Tally|^Nothing has been read/),
        dataGrid(page, TO_MATCH).locator('tbody tr, li').filter({ hasNotText: receipt.voucherNo }),
      ],
    });

    const match = waiting.getByRole('button', {
      name: `Match Receipt ${receipt.voucherNo} to order ${receipt.soNo}`,
    });
    await (await hydrated(match)).click();
    await expect(question(page)).toContainText(`Match this to order ${receipt.soNo}?`);
    await expect(question(page)).toContainText(`Receipt ${receipt.voucherNo} of ₹`);
    await expect(question(page)).toContainText(`from ${receipt.dealer} is then matched`);
    await expect(question(page)).toContainText(
      /It owes ₹[\d,.]+, so ₹[\d,.]+ stays to be paid\.|This settles all that is still owed on it\./,
    );
    await expectNoAxeViolations(page);
    await snap(page, 'tally-match-question', { element: question(page) });
    await question(page).getByRole('button', { name: 'Not now' }).click();
    await expect(question(page)).toHaveCount(0);
    await expect(match).toBeFocused();

    // With no signal nothing is matched: the question stays and says so, and the next try works.
    const reads = await screenReads(page);
    await match.click();
    reads.stop();
    await question(page).getByRole('button', { name: 'Match', exact: true }).click();
    await expect(question(page).getByRole('alert')).toBeVisible();
    reads.pass();
    await question(page).getByRole('button', { name: 'Match', exact: true }).click();
    await expect(page.getByText(`Matched to order ${receipt.soNo}.`)).toBeVisible();
    await expect(waiting).toHaveCount(0);
    // The button went with its row, so the keyboard's place is the list.
    await expect(page.getByRole('group', { name: TO_MATCH })).toBeFocused();

    await page.goto(order);
    await expect(page.getByRole('heading', { level: 1, name: receipt.dealer })).toBeVisible();
    await expect(state(paymentRow(page), 'Paid')).toBeVisible();

    await page.goto(matched);
    const row = recordRow(page, MATCHED, receipt.voucherNo);
    await expect(row.getByRole('link', { name: receipt.soNo })).toBeVisible();
    await expectNoAxeViolations(page);
    const more = await askToUndo(page);
    await expect(question(page)).toContainText(
      `from ${receipt.dealer} is matched to order ${receipt.soNo}.`,
    );
    await expectNoAxeViolations(page);
    await question(page).getByRole('button', { name: 'Not now' }).click();
    await expect(more).toBeFocused();
    await askToUndo(page);
    await question(page).getByRole('button', { name: 'Undo the match' }).click();
    await expect(
      page.getByText('The match is undone. The record waits to be matched again.'),
    ).toBeVisible();
    await expect(row).toHaveCount(0);
    await page.goto(toMatch);
    await expect(waiting).toBeVisible();

    await page.goto(order);
    await expect(state(paymentRow(page), 'Waiting')).toBeVisible();
    await expect(state(paymentRow(page), 'Paid')).toHaveCount(0);
  });

  test('matches nothing when a colleague’s match changed what the order owes meanwhile', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    const { receipt, toMatch, matched } = mine();
    await startAfresh(page);
    await page.goto(toMatch);
    const waiting = recordRow(page, TO_MATCH, receipt.voucherNo);
    const match = waiting.getByRole('button', {
      name: `Match Receipt ${receipt.voucherNo} to order ${receipt.soNo}`,
      exact: true,
    });
    await (await hydrated(match)).click();
    const before = await question(page).textContent();

    const other = await context.newPage();
    await matchIt(other, receipt.partNo);

    await question(page).getByRole('button', { name: 'Match', exact: true }).click();
    const said = question(page).getByRole('alert');
    await expect(said).toContainText(/^This order now owes ₹[\d,.]+\. Nothing was matched\.$/);
    // The sum it names is not the one the question stood on.
    const owes = /₹[\d,]+\.\d\d/.exec((await said.textContent()) ?? '')?.[0] ?? 'no sum';
    expect(before).not.toContain(`owes ${owes}`);
    await expect(question(page).getByRole('button', { name: 'Match', exact: true })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await question(page).getByRole('button', { name: 'See it now' }).click();
    await expect(question(page)).toHaveCount(0);
    // The record still waits, beside the sum the order owes now.
    await expect(waiting).toContainText(`owes ${owes}`);
    await expect(match).toBeFocused();

    await other.goto(matched);
    await expect(recordRow(other, MATCHED, receipt.voucherNo)).toHaveCount(0);
    await undoIt(other, receipt.partNo);
    await other.close();
  });

  test('finds a record by the name in Tally or its number', async ({ page }) => {
    const { receipt, toMatch } = mine();
    await startAfresh(page);
    await page.goto(toMatch);
    const search = page.getByRole('searchbox', { name: 'Name or number' });
    await (await hydrated(search)).fill(receipt.partNo.toLowerCase());
    await expect(
      dataGrid(page, TO_MATCH).locator('tbody tr, li').filter({ visible: true }),
    ).toHaveCount(1);
    await expect(recordRow(page, TO_MATCH, receipt.partNo)).toBeVisible();
    await search.fill(receipt.dealer.slice(0, 7).toLowerCase());
    await expect(recordRow(page, TO_MATCH, receipt.voucherNo)).toBeVisible();
    await search.fill('nobody of this name');
    await expect(page.getByText('No record found for “nobody of this name”')).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('link', { name: 'Clear the search' }).click();
    await expect(recordRow(page, TO_MATCH, receipt.voucherNo)).toBeVisible();
  });

  test('finds the order of a record by its customer, and by its number', async ({ page }) => {
    const { receipt, toMatch } = mine();
    await startAfresh(page);
    await page.goto(toMatch);
    await recordRow(page, TO_MATCH, receipt.voucherNo)
      .getByRole('link', { name: 'Find another order' })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Find the order' })).toBeVisible();
    await expect(
      page.getByText(`Receipt ${receipt.voucherNo} of `, { exact: false }),
    ).toBeVisible();
    await expect(page.getByRole('region', { name: 'Orders it seems to belong to' })).toContainText(
      receipt.soNo,
    );
    await expectNoAxeViolations(page);
    await snap(page, 'tally-find-order', {
      // The orders that owe about the sum are any journey's.
      mask: [page.getByRole('region', { name: 'Orders that owe about this much' })],
    });

    const search = page.getByRole('searchbox', { name: 'Customer or number' });
    await (await hydrated(search)).fill('nobody of this name');
    await expect(page.getByText('No open order matches “nobody of this name”')).toBeVisible();
    const found = dataGrid(page, 'Orders found');
    await search.fill(receipt.dealer.toLowerCase());
    await expect(found.getByText(receipt.soNo)).toBeVisible();
    await search.fill(receipt.soNo.toLowerCase());
    await expect(found.getByText(receipt.dealer)).toBeVisible();
    await expectNoAxeViolations(page);

    // The order found asks as a suggested one does, naming the record, the order and the customer.
    await found
      .getByRole('button', { name: `Match Receipt ${receipt.voucherNo} to order ${receipt.soNo}` })
      .click();
    await expect(question(page)).toContainText(
      `matched to order ${receipt.soNo} of ${receipt.dealer}.`,
    );
    await question(page).getByRole('button', { name: 'Not now' }).click();
    await expect(question(page)).toHaveCount(0);

    await page.getByRole('main').getByRole('link', { name: 'Tally work', exact: true }).click();
    await expect(recordRow(page, TO_MATCH, receipt.voucherNo)).toBeVisible();
  });

  test('does not undo a match somebody else changed while the question was open', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    const { receipt, toMatch, matched } = mine();
    await matchIt(page);
    await page.goto(matched);
    await expect(recordRow(page, MATCHED, receipt.voucherNo)).toBeVisible();
    const askedAbout = await recordRow(page, MATCHED, receipt.voucherNo).elementHandle();
    await askToUndo(page);

    // Somebody else undoes it meanwhile and matches it again: another match than the one asked about.
    const other = await context.newPage();
    await other.goto(matched);
    await askToUndo(other);
    await question(other).getByRole('button', { name: 'Undo the match' }).click();
    await expect(question(other)).toHaveCount(0);
    await expect(recordRow(other, MATCHED, receipt.voucherNo)).toHaveCount(0);
    await matchIt(other);
    await other.close();

    await question(page).getByRole('button', { name: 'Undo the match' }).click();
    await expect(question(page).getByRole('alert')).toContainText(
      `This record is now matched to ${receipt.soNo} by `,
    );
    await expect(question(page).getByRole('alert')).toContainText('Nothing was undone.');
    await expectNoAxeViolations(page);
    await question(page).getByRole('button', { name: 'See it now' }).click();
    await expect(question(page)).toHaveCount(0);
    // The list is read again then, and the row of the new match takes the place of the old one, with
    // any menu opened on it meanwhile.
    await askedAbout.waitForElementState('hidden');
    await expect(recordRow(page, MATCHED, receipt.voucherNo)).toBeVisible();

    // Asked again, it names the match there is now, with no word of the refusal, and is undone.
    // While that runs the question stays: Escape and Not now do not put it away.
    const reads = await screenReads(page);
    await askToUndo(page);
    await expect(question(page).getByRole('alert')).toHaveCount(0);
    const answer = reads.hold();
    await question(page).getByRole('button', { name: 'Undo the match' }).click();
    await expect(question(page).getByRole('button', { name: 'Not now' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(question(page)).toBeVisible();
    answer();
    await expect(question(page)).toHaveCount(0);
    await expect(recordRow(page, MATCHED, receipt.voucherNo)).toHaveCount(0);
    await page.goto(toMatch);
    await expect(recordRow(page, TO_MATCH, receipt.voucherNo)).toBeVisible();
  });
});
