import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { EXPENSE_APPROVAL_JOURNEY as J, shownRupees } from './support/expense-approval';
import {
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

// FN5 expense approval and reimbursement (docs/03-roadmap-appendix/phase5.md §8.1, PRD FIN-07).
// The seed (`e2e/setup/expense-approval.ts`) gives company 1's journey person, Neha, her claims
// sent for approval: one with a job line over the seed's test limit and an office line, and one
// Accounts reject; and her manager, the team lead, a claim of his own. In order: the manager sees
// her claim waiting with its line over the limit and approves it, and finds no Approve on his own;
// Accounts approve it and reject the other with a reason, which Neha reads under My work, where
// she opens the claim and copies it to a new one with its receipt, once, and is then led to that one;
// Accounts pay last month (desktop-light alone, the month made payable again by every seed) and
// download a paid month's file; a Field Engineer has no Expense claims and is shown the
// not-found screen. Each project's claims carry totals of their own.

test.describe.configure({ mode: 'serial' });

const notFound = (page: Page) =>
  page
    .getByRole('heading', { name: 'We couldn’t find this screen' })
    .or(page.getByRole('heading', { name: "We couldn't find this screen" }));

/** A month (`YYYY-MM`) as the screens name it, `November 2026`. */
function monthName(month: string): string {
  const [year = 0, mon = 1] = month.split('-').map(Number);
  const name = new Date(Date.UTC(year, mon - 1, 1)).toLocaleString('en-GB', {
    month: 'long',
    timeZone: 'UTC',
  });
  return `${name} ${String(year)}`;
}

/** The month before `month`. */
function before(month: string): string {
  const [y = 0, m = 1] = month.split('-').map(Number);
  return m === 1 ? `${String(y - 1)}-12` : `${String(y)}-${String(m - 1).padStart(2, '0')}`;
}

const thisMonth = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7);

/** The button of a spend's receipt, which the keyboard reaches; the file box it opens is hidden. */
const RECEIPT_BUTTON = 'button[aria-controls$="-receipt"]';

const WAITING = 'Claims that wait for you, oldest first';

/** The row of a claim of `total` in a tab, named by its table. */
async function claimIn(page: Page, tab: string, caption: string, total: string) {
  await page.goto(`/finance/expenses?company=${String(J.entityId)}&view=${tab}`);
  const row = rowOf(dataGrid(page, caption), shownRupees(total)).first();
  await expect(row).toBeVisible();
  return row;
}

/** Opens a claim of `total` by the person's name. */
async function openClaim(page: Page, tab: string, caption: string, total: string, person: string) {
  const row = await claimIn(page, tab, caption, total);
  await (await hydrated(row.getByRole('link', { name: person, exact: true }))).click();
  await expect(page.getByRole('heading', { level: 1, name: person })).toBeVisible();
}

/** The tabs, whole: their counts move with the other projects' claims, and the tabs with them. */
const moving = (page: Page) => [page.getByRole('navigation', { name: /^Expense claims by/ })];

test.describe('the manager step', () => {
  test.use(signedInAs('teamLead'));

  test('the manager approves the claim waiting for him, never his own', async ({ page }) => {
    const approve = J.approve(projectName());
    const row = await claimIn(page, 'waiting', WAITING, approve.total);
    await expect(page.getByRole('heading', { name: 'Expense claims', level: 1 })).toBeVisible();
    await expect(page).toHaveTitle(/^Expense claims · /);
    await expect(row).toContainText(J.claimant);
    await expect(row).toContainText('1 spend over the limit');
    await expect(row).toContainText('Your turn, as the manager');
    // Over a limit, it is opened before it is approved.
    await expect(row.getByRole('button', { name: /^Approve/ })).toHaveCount(0);
    await expect(row.getByRole('link', { name: `Open the claim of ${J.claimant}` })).toBeVisible();
    // His own claim is never waiting for him.
    const waiting = dataGrid(page, WAITING);
    await expect(rowOf(waiting, shownRupees(J.own(projectName()).total))).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'expense-claims-waiting', {
      mask: [
        ...moving(page),
        // The other projects' claims are decided as their journeys reach them.
        waiting.locator('tbody tr, li').filter({ hasNotText: shownRupees(approve.total) }),
        waiting.locator('tfoot'),
        page.getByText(/^Waiting \d+ days?$|^Sent today$/),
      ],
    });

    await openClaim(page, 'waiting', WAITING, approve.total, J.claimant);
    await expect(page.getByText('This claim waits for you')).toBeVisible();
    await expect(
      page.getByText(`${shownRupees('250.00')} over the limit of ${shownRupees(J.testLimit)}`),
    ).toBeVisible();
    await expect(page.getByText('Office spending', { exact: false })).toBeVisible();
    // The receipt stands beside its spend; on a phone it opens under the spend that is pressed.
    const spend = page.getByRole('button', { name: /over the limit of/ });
    if (projectName() === 'phone') await (await hydrated(spend)).click();
    const receipt = page.getByRole('region', { name: 'Receipt', exact: true });
    await expect(receipt).toBeVisible();
    await expectNoAxeViolations(page);
    // The seed's receipts are rows with no file behind them, so what the viewer says is masked.
    await snap(page, 'expense-claim-waiting', { mask: [receipt] });

    const act = page.getByRole('button', { name: `Approve ${shownRupees(approve.total)}` });
    await (await hydrated(act)).click();
    const question = page.getByRole('alertdialog', {
      name: `Approve ${shownRupees(approve.total)} for ${J.claimant}?`,
    });
    await expect(question).toContainText('The claim then goes to Accounts');
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Not now' }).click();
    await expect(act).toBeFocused();
    await act.click();
    await question.getByRole('button', { name: 'Approve the claim' }).dblclick();
    await expect(page.getByText('Claim approved. It now waits for Accounts.')).toHaveCount(1);
    await expect(page.getByText('This claim waits for Accounts')).toBeVisible();
    await expect(act).toHaveCount(0);

    // His own claim stands with the others', and he has nothing to decide on it.
    await openClaim(
      page,
      'others',
      'Claims that wait for others, oldest first',
      J.own(projectName()).total,
      J.manager,
    );
    await expect(
      page.getByText('This is your own claim, so someone else decides it.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /^Approve / })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Turn down' })).toHaveCount(0);
  });
});

test.describe('the Accounts step', () => {
  test.use(signedInAs('accounts'));

  test('Accounts approve the claim and reject another with a reason', async ({ page }) => {
    const total = J.approve(projectName()).total;
    await expect(await claimIn(page, 'waiting', WAITING, total)).toContainText(
      'Your turn, for Accounts',
    );
    await openClaim(page, 'waiting', WAITING, total, J.claimant);
    await expect(page.getByText(`Job ${J.job.projectNo}`, { exact: false })).toBeVisible();
    await (
      await hydrated(page.getByRole('button', { name: `Approve ${shownRupees(total)}` }))
    ).click();
    const question = page.getByRole('alertdialog');
    await expect(question).toContainText('paid with the other claims of its month');
    await question.getByRole('button', { name: 'Approve the claim' }).click();
    await expect(page.getByText('Claim approved. It will be paid with its month.')).toBeVisible();
    await expect(page.getByText('Approved, to be paid')).toBeVisible();

    await openClaim(page, 'waiting', WAITING, J.reject(projectName()).total, J.claimant);
    await (await hydrated(page.getByRole('button', { name: 'Turn down', exact: true }))).click();
    await expect(question).toContainText(`Turn down the claim of ${J.claimant}?`);
    await expectNoAxeViolations(page);
    // It is not turned down without a reason.
    await question.getByRole('button', { name: 'Turn down the claim' }).click();
    await expect(question.getByText('Write a reason of at least 3 characters.')).toBeVisible();
    await question.getByLabel('Reason').fill(J.rejectReason);
    await question.getByRole('button', { name: 'Turn down the claim' }).click();
    await expect(
      page.getByText('Claim turned down. The person can see your reason.'),
    ).toBeVisible();
    await expect(question).toHaveCount(0);
    await expect(page.getByText(/^Turned down by /)).toBeVisible();
    await expect(page.getByText(J.rejectReason, { exact: false })).toBeVisible();
  });
});

test.describe('the person', () => {
  test.use(signedInAs('teleCaller'));

  /** Her own claims, and one of them turned down, opened. */
  const mine = (on: Page) => dataGrid(on, 'Your claims, newest first');
  async function openTurnedDown(on: Page, total: string) {
    await on.goto('/my-work/claims');
    const row = rowOf(mine(on), shownRupees(total)).filter({ hasText: 'Turned down' }).first();
    await (await hydrated(row.getByRole('link', { name: /^Open the claim of / }))).click();
    await expect(on.getByRole('heading', { name: /^Claim of /, level: 1 })).toBeVisible();
  }

  test('reads why her claim was turned down on My work', async ({ page }) => {
    await page.goto('/my-work/claims');
    const row = rowOf(mine(page), shownRupees(J.reject(projectName()).total)).first();
    await expect(row).toContainText('Turned down');
    await expect(row).toContainText(J.rejectReason);
    await expectNoAxeViolations(page);
    // And it stands among what she has to do.
    await page.goto('/my-work');
    await expect(
      page
        .getByRole('list', { name: 'What waits for you' })
        .getByRole('listitem')
        .filter({ hasText: 'was turned down' })
        .filter({ hasText: shownRupees(J.reject(projectName()).total) })
        .first(),
    ).toBeVisible();
  });

  test('opens it, copies it to a new claim with its receipt, and cannot copy it twice', async ({
    page,
    context,
  }) => {
    const total = J.reject(projectName()).total;
    const saved = 'The receipt is saved.';
    // Another window on the same claim, copied there but not saved yet.
    const other = await context.newPage();
    await openTurnedDown(other, total);
    await other.getByRole('link', { name: 'Copy into a new claim' }).click();
    await expect(other.getByRole('heading', { name: 'Copy of a claim', level: 1 })).toBeVisible();
    await openTurnedDown(page, total);
    await expect(page.getByText(/^Turned down by /)).toBeVisible();
    await expect(page.getByText(J.rejectReason, { exact: false })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'expense-claim-turned-down', {
      // The days are the seed's, which moves with the clock; its receipts have no file.
      mask: [
        page.getByText(/\d{2}-\d{2}-\d{4}/),
        page.getByRole('region', { name: 'Receipt', exact: true }),
      ],
    });

    await page.getByRole('link', { name: 'Copy into a new claim' }).click();
    await expect(page.getByRole('heading', { name: 'Copy of a claim', level: 1 })).toBeVisible();
    await expect(page.getByLabel('Amount in rupees')).toHaveValue(total);
    await expect(page.getByText(saved)).toBeVisible();
    await expectNoAxeViolations(page);
    await (
      await hydrated(page.getByLabel('What did you buy or pay for?'))
    ).fill('Petrol for the site visit');
    await page.getByRole('button', { name: 'Save for later' }).click();
    await expect(page.getByText('Claim saved. You can finish it later.')).toBeVisible();
    await page.getByRole('link', { name: 'Your claims' }).click();
    await expect(
      rowOf(mine(page), shownRupees(total)).filter({ hasText: 'Not sent yet' }).first(),
    ).toBeVisible();

    // The receipt is on the new claim now, so the copy of the other window is refused at the spend
    // it is about, which says no longer that it has a receipt, in words that ask for no second
    // photo of the bill.
    await (await hydrated(other.getByRole('button', { name: 'Save for later' }))).click();
    const refusedSpend = other.getByRole('group', { name: 'Spend 1' });
    await expect(refusedSpend.getByRole('alert')).toHaveText(
      'A receipt here is already on another spend of yours. Each bill is paid once, so take that spend off this claim.',
    );
    await expect(refusedSpend.locator(RECEIPT_BUTTON)).toBeFocused();
    await expect(other.getByText(saved)).toHaveCount(0);
    await expectNoAxeViolations(other);

    // And the claim turned down leads to the one that holds its receipt, in place of a copy.
    await openTurnedDown(page, total);
    await expect(page.getByText(/^These spends are already on your claim of /)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Copy into a new claim' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.getByRole('link', { name: 'Open that claim' }).click();
    await expect(page.getByRole('heading', { name: 'Claim not sent yet', level: 1 })).toBeVisible();
    await expect(page.getByLabel('What did you buy or pay for?')).toHaveValue(
      'Petrol for the site visit',
    );
  });

  test('is told which spend’s photo to add again, and of that one alone', async ({ page }) => {
    await openTurnedDown(page, J.unread(projectName()).total);
    await page.getByRole('link', { name: 'Copy into a new claim' }).click();
    const spend = (n: number) => page.getByRole('group', { name: `Spend ${String(n)}` });
    const saved = 'The receipt is saved.';
    await expect(page.getByText(saved)).toHaveCount(3);

    await (await hydrated(page.getByRole('button', { name: 'Save for later' }))).click();
    const sentence = "We couldn't find this receipt photo. Add the photo again.";
    await expect(spend(2).getByRole('alert')).toHaveText(sentence);
    await expect(spend(2).locator(RECEIPT_BUTTON)).toBeFocused();
    await expect(page.getByText(sentence)).toHaveCount(1);
    await expect(page.getByText(saved)).toHaveCount(2);
    await expect(spend(2).getByText(saved)).toHaveCount(0);
    await expectNoAxeViolations(page);

    // The first spend taken off, the sentence stays with its own, now the first of two.
    await spend(1).getByRole('button', { name: 'Remove spend 1' }).click();
    await expect(spend(1).getByRole('alert')).toHaveText(sentence);
    await expect(spend(1).getByLabel('What did you buy or pay for?')).toHaveValue(
      'Lunch at the dealer',
    );
    await expect(spend(2).getByText(saved)).toBeVisible();
    // Taken off too, nothing is left to say. The copy is not saved, so the claim can be copied again.
    await spend(1).getByRole('button', { name: 'Remove spend 1' }).click();
    await expect(page.getByText(sentence)).toHaveCount(0);
  });
});

test.describe('the monthly payment', () => {
  test.use(signedInAs('accounts'));

  /** Downloads the list of who is to be paid: its text, and the mark in its name. */
  async function listToPay(page: Page) {
    const button = page.getByRole('button', { name: 'Download the list', exact: true });
    const download = page.waitForEvent('download');
    await (await hydrated(button)).click();
    const file = await download;
    const name = /^expense-claims-to-pay-\d{4}-\d{2}-([a-p]{12})\.csv$/;
    expect(file.suggestedFilename()).toMatch(name);
    const mark = name.exec(file.suggestedFilename())?.[1] ?? '';
    return { mark, text: await readFile(await file.path(), 'utf8') };
  }

  test('Accounts pay last month and download a paid month’s file', async ({ page, context }) => {
    test.setTimeout(120_000);
    const last = before(thisMonth());
    const paid = before(last);
    await page.goto(`/finance/expenses/reimbursements?company=${String(J.entityId)}`);
    // It opens on the last month that is over.
    await expect(
      page.getByRole('heading', { name: `Claims of ${monthName(last)}`, level: 1 }),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    if (projectName() === 'desktop-light') {
      // A claim left over from an earlier month is paid with this one.
      const both = shownRupees((Number(J.lastMonth.total) + Number(J.leftOver.total)).toFixed(2));
      const older = shownRupees(J.leftOver.total);
      const mine = shownRupees(J.lastMonth.total);
      const whom = dataGrid(page, 'Who is paid for the month');
      await expect(rowOf(whom, older)).toContainText(J.claimant);
      // The list to pay from, before the month is marked paid.
      const first = await listToPay(page);
      expect(first.text).toContain(`,${J.lastMonth.total},`);
      expect(first.text).toContain(`,${J.leftOver.total},`);

      await page.getByRole('button', { name: `Pay ${both}` }).click();
      const question = page.getByRole('alertdialog');
      await expect(question).toContainText(`Mark ${both} for ${monthName(last)} as paid?`);
      await expect(question).toContainText('This cannot be undone.');
      await expectNoAxeViolations(page);

      // Somebody else pays the earlier month while the question stands open.
      const earlier = monthName(before(paid));
      const other = await context.newPage();
      await other.goto(page.url());
      await (
        await hydrated(other.getByLabel('Month', { exact: true }))
      ).selectOption({ label: earlier });
      await (await hydrated(other.getByRole('button', { name: `Pay ${older}` }))).click();
      await other.getByRole('alertdialog').getByRole('button', { name: 'Mark as paid' }).click();
      await expect(other.getByText(`${older} for ${earlier} marked as paid`)).toBeVisible();
      await other.close();

      // So nothing is paid here, and the question says what was.
      await question.getByRole('button', { name: 'Mark as paid' }).click();
      const said = question.getByRole('alert');
      await expect(said).toContainText(`1 claim of ${older} was paid by `);
      await expect(said).toContainText('Nothing was paid now.');
      await expect(question.getByRole('button', { name: 'Mark as paid' })).toHaveCount(0);
      await expectNoAxeViolations(page);
      await question.getByRole('button', { name: 'See it now' }).click();
      await expect(question).toHaveCount(0);
      await expect(rowOf(whom, older)).toHaveCount(0);

      // The list is another one now, and the sum that is left is paid as it is shown.
      const second = await listToPay(page);
      expect(second.mark).not.toBe(first.mark);
      expect(second.text).not.toContain(`,${J.leftOver.total},`);
      await page.getByRole('button', { name: `Pay ${mine}` }).click();
      await question.getByRole('button', { name: 'Mark as paid' }).click();
      await expect(page.getByText(`${mine} for ${monthName(last)} marked as paid`)).toBeVisible();
      await expect(page.getByText('This month is paid')).toBeVisible();
      // The paid month's file holds the same mark as the list it was paid from.
      const paidFile = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Download the list', exact: true }).click();
      expect((await paidFile).suggestedFilename()).toBe(
        `expense-payments-${last}-${second.mark}.csv`,
      );
    }

    // An earlier month, chosen by its name.
    await (
      await hydrated(page.getByLabel('Month', { exact: true }))
    ).selectOption({ label: monthName(paid) });
    await expect(
      page.getByRole('heading', { name: `Claims of ${monthName(paid)}`, level: 1 }),
    ).toBeVisible();
    await expect(page.getByText('This month is paid')).toBeVisible();
    await expectNoAxeViolations(page);
    // The messages go first: how many still stand depends on how fast the journey went.
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    await snap(page, 'expense-payments', {
      // The months move with the clock, and the desktop journey pays two more.
      mask: [
        page.getByText(/\b20\d\d\b/),
        page.getByLabel('Month', { exact: true }),
        page.getByRole('region', { name: 'Months paid' }),
        page.getByRole('region', { name: / so far$/ }),
      ],
    });

    const runs = dataGrid(page, 'Months paid');
    const row = rowOf(runs, monthName(paid));
    await expect(row).toBeVisible();
    const download = page.waitForEvent('download');
    await (
      await hydrated(row.getByRole('button', { name: `Download the list for ${monthName(paid)}` }))
    ).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(
      new RegExp(`^expense-payments-${paid}-[a-p]{12}\\.csv$`),
    );
    const text = await readFile(await file.path(), 'utf8');
    const rows = text.split('\r\n').filter((r) => r.length > 0);
    expect(rows[0]).toBe('Person,Company,Sent on,Approved on,Total,Spends');
    expect(rows.filter((r) => r.startsWith(`${J.claimant},`))).toHaveLength(1);
    expect(text).toContain(`,${J.paidMonth.total},Fuel`);
    await expect(page.getByText('The file is in your downloads.')).toBeVisible();
  });
});

test.describe('a Field Engineer', () => {
  test.use(signedInAs('fieldEngineer'));

  test('has no Expense claims and is shown the not-found screen', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Expense claims', exact: true })).toHaveCount(0);
    await page.goto('/finance/expenses');
    await expect(notFound(page)).toBeVisible();
    await expectNoAxeViolations(page);
  });
});
