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
// Accounts approve it and reject the other with a reason, which Neha reads on My expenses, where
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

/** Opens a claim of `total` from the list's view `view`. */
async function openClaim(page: Page, view: string, total: string) {
  await page.goto(`/finance/expenses?company=${String(J.entityId)}&view=${view}`);
  const grid = dataGrid(page, /^Expense claims: /);
  const row = rowOf(grid, shownRupees(total)).first();
  await expect(row).toBeVisible();
  await (await hydrated(row.getByRole('link').first())).click();
  await expect(page.getByRole('heading', { level: 1, name: /^Expense claim of / })).toBeVisible();
  return row;
}

test.describe('the manager step', () => {
  test.use(signedInAs('teamLead'));

  test('the manager approves the claim waiting for him, never his own', async ({ page }) => {
    const approve = J.approve(projectName());
    await page.goto(`/finance/expenses?company=${String(J.entityId)}`);
    await expect(page.getByRole('heading', { name: 'Expense claims', level: 1 })).toBeVisible();
    await expect(page).toHaveTitle(/^Expense claims · /);
    const waiting = dataGrid(page, 'Expense claims: Waiting for me');
    const row = rowOf(waiting, shownRupees(approve.total)).first();
    await expect(row.getByText(J.claimant)).toBeVisible();
    await expect(row.getByText('1 spend over the limit')).toBeVisible();
    await expect(row.getByText('Waiting for approval')).toBeVisible();
    await expect(row.getByText('Your turn, as the manager')).toBeVisible();
    // His own claim is never waiting for him.
    await expect(rowOf(waiting, shownRupees(J.own(projectName()).total))).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'expense-claims-waiting', {
      // The days are the seed's, which moves with the clock.
      mask: [page.getByText(/\d{2}-\d{2}-\d{4}/)],
    });

    await (await hydrated(row.getByRole('link', { name: J.claimant }))).click();
    await expect(
      page.getByRole('heading', { name: `Expense claim of ${J.claimant}`, level: 1 }),
    ).toBeVisible();
    const lines = dataGrid(page, 'Spends on this claim');
    await expect(
      lines.getByText(`${shownRupees('250.00')} over the limit of ${shownRupees(J.testLimit)}`),
    ).toBeVisible();
    await expect(lines.getByText('Office spending')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'expense-claim-waiting', {
      // The days are the seed's, which moves with the clock.
      mask: [page.getByText(/\d{2}-\d{2}-\d{4}/)],
    });
    await (await hydrated(page.getByRole('button', { name: 'Approve as manager' }))).click();
    await expect(page.getByText('Claim approved. It now waits for Accounts.')).toBeVisible();
    await expect(page.getByText('Approved by the manager').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve as manager' })).toHaveCount(0);

    // His own claim: listed with the sent ones, and nothing to decide.
    await openClaim(page, 'submitted', J.own(projectName()).total);
    await expect(
      page.getByText('This is your own claim, so someone else decides it.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve as manager' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Turn down' })).toHaveCount(0);
  });
});

test.describe('the Accounts step', () => {
  test.use(signedInAs('accounts'));

  test('Accounts approve the claim and reject another with a reason', async ({ page }) => {
    await page.goto(`/finance/expenses?company=${String(J.entityId)}`);
    const approve = rowOf(
      dataGrid(page, 'Expense claims: Waiting for me'),
      shownRupees(J.approve(projectName()).total),
    ).first();
    await expect(approve.getByText('Your turn, for Accounts')).toBeVisible();
    await openClaim(page, 'waiting', J.approve(projectName()).total);
    await expect(
      dataGrid(page, 'Spends on this claim').getByText(`Job ${J.job.projectNo}`),
    ).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Approve for payment' }))).click();
    await expect(page.getByText('Claim approved. It will be paid with its month.')).toBeVisible();
    await expect(page.getByText('Approved', { exact: true }).first()).toBeVisible();

    await openClaim(page, 'waiting', J.reject(projectName()).total);
    await (await hydrated(page.getByRole('button', { name: 'Turn down' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Turn down this claim' });
    await expect(dialog).toBeVisible();
    await expectNoAxeViolations(page);
    await dialog.getByLabel('Reason').fill(J.rejectReason);
    await dialog.getByRole('button', { name: 'Turn down claim' }).click();
    await expect(
      page.getByText('Claim turned down. The person can see your reason.'),
    ).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(J.rejectReason, { exact: false })).toBeVisible();
  });
});

test.describe('the person', () => {
  test.use(signedInAs('teleCaller'));

  test('reads why her claim was turned down on My expenses', async ({ page }) => {
    await page.goto('/expenses');
    const grid = dataGrid(page, 'Your expense claims, newest first');
    const row = rowOf(grid, shownRupees(J.reject(projectName()).total)).first();
    await expect(row.getByText(`: ${J.rejectReason}`, { exact: false })).toBeVisible();
    await expect(row.getByText('Turned down', { exact: true }).first()).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('opens it, copies it to a new claim with its receipt, and cannot copy it twice', async ({
    page,
    context,
  }) => {
    const total = J.reject(projectName()).total;
    await page.goto('/expenses');
    const grid = dataGrid(page, 'Your expense claims, newest first');
    const open = async (on: Page = page) => {
      await on.goto('/expenses');
      const turnedDown = rowOf(
        dataGrid(on, 'Your expense claims, newest first'),
        shownRupees(total),
      )
        .filter({ hasText: 'Turned down' })
        .first();
      await (await hydrated(turnedDown.getByRole('button', { name: /^Open the claim/ }))).click();
      await expect(on.getByRole('heading', { name: /^Claim started on / })).toBeVisible();
    };
    // Another window on the same claim, copied there but not saved yet.
    const other = await context.newPage();
    await open(other);
    await other.getByRole('button', { name: 'Copy to a new claim' }).click();
    await open();
    await expect(page.getByText(`: ${J.rejectReason}`, { exact: false })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'expense-claim-turned-down', {
      // The days are the seed's, which moves with the clock.
      mask: [page.getByText(/\d{2}-\d{2}-\d{4}/)],
    });

    await page.getByRole('button', { name: 'Copy to a new claim' }).click();
    await expect(page.getByRole('heading', { name: 'New expense claim' })).toBeFocused();
    await expect(page.getByLabel('Amount in rupees')).toHaveValue(total);
    await expect(
      page.getByText('A receipt is already saved for this spend. Upload another to replace it.'),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByLabel('What you bought or paid for').fill('Petrol for the site visit');
    await page.getByRole('button', { name: 'Save for later' }).click();
    await expect(page.getByText('Claim saved. You can finish it later.')).toBeVisible();
    await page.getByRole('button', { name: 'Back to your claims' }).click();
    await expect(
      rowOf(grid, shownRupees(total)).filter({ hasText: 'Not sent yet' }).first(),
    ).toBeVisible();

    // The receipt is on the new claim now, so the copy of the other window is refused at the spend
    // it is about, which says no longer that it has a receipt, in words that ask for no second
    // photo of the bill.
    await other.getByRole('button', { name: 'Save for later' }).click();
    const refusedSpend = other.getByRole('group', { name: 'Spend 1' });
    await expect(refusedSpend.getByRole('alert')).toHaveText(
      'A receipt here is already on another spend of yours. Each bill is paid once, so take that spend off this claim.',
    );
    await expect(refusedSpend.locator(RECEIPT_BUTTON)).toBeFocused();
    await expect(
      other.getByText('A receipt is already saved for this spend. Upload another to replace it.'),
    ).toHaveCount(0);
    await expectNoAxeViolations(other);

    // And the claim turned down leads to the one that holds its receipt, in place of a copy.
    await open();
    await expect(
      page.getByText(`These spends are already on your claim of ${shownRupees(total)}`),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copy to a new claim' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Open that claim' }).click();
    await expect(page.getByRole('heading', { name: 'Expense claim not sent yet' })).toBeFocused();
    await expect(page.getByLabel('What you bought or paid for')).toHaveValue(
      'Petrol for the site visit',
    );
  });
});

test.describe('the copy of a claim with a receipt that cannot be used', () => {
  test.use(signedInAs('teleCaller'));

  test('names the spend whose photo to add again, and that one alone', async ({ page }) => {
    await page.goto('/expenses');
    const turnedDown = rowOf(
      dataGrid(page, 'Your expense claims, newest first'),
      shownRupees(J.unread(projectName()).total),
    ).first();
    await (await hydrated(turnedDown.getByRole('button', { name: /^Open the claim/ }))).click();
    await page.getByRole('button', { name: 'Copy to a new claim' }).click();
    const spend = (n: number) => page.getByRole('group', { name: `Spend ${String(n)}` });
    const saved = 'A receipt is already saved for this spend. Upload another to replace it.';
    await expect(page.getByText(saved)).toHaveCount(3);

    await page.getByRole('button', { name: 'Save for later' }).click();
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
    await expect(spend(1).getByLabel('What you bought or paid for')).toHaveValue(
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

  test('Accounts pay last month and download a paid month’s file', async ({ page }) => {
    const last = before(thisMonth());
    const paid = before(last);
    await page.goto(`/finance/expenses/reimbursements?company=${String(J.entityId)}`);
    await expect(
      page.getByRole('heading', { name: 'Monthly expense payments', level: 1 }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'expense-payments', {
      // The months and days move with the clock.
      mask: [page.getByText(/\b20\d\d\b/), page.getByLabel('Month', { exact: true })],
    });

    if (projectName() === 'desktop-light') {
      await (await hydrated(page.getByLabel('Month', { exact: true }))).selectOption(last);
      await page.getByRole('button', { name: 'Show month' }).click();
      await expect(page.getByRole('heading', { name: monthName(last), level: 2 })).toBeVisible();
      await expect(page.getByText(/approved claims? to pay/)).toBeVisible();
      await expect(page.getByText(shownRupees(J.lastMonth.total)).first()).toBeVisible();
      await page.getByRole('button', { name: 'Pay this month' }).click();
      const dialog = page.getByRole('dialog', { name: `Pay ${monthName(last)}` });
      await expect(dialog).toBeVisible();
      await expectNoAxeViolations(page);
      await dialog.getByRole('button', { name: 'Mark as paid' }).click();
      await expect(page.getByText(`${monthName(last)} paid`)).toBeVisible();
      await expect(
        page.getByText(
          "This month's claims have already been paid. Its file is in the list below.",
        ),
      ).toBeVisible();
    }

    const runs = dataGrid(page, 'Months paid');
    const row = rowOf(runs, monthName(paid));
    await expect(row).toBeVisible();
    const download = page.waitForEvent('download');
    await (
      await hydrated(row.getByRole('button', { name: `Download file for ${monthName(paid)}` }))
    ).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe(`expense-payments-${paid}.csv`);
    const text = await readFile(await file.path(), 'utf8');
    const rows = text.split('\r\n').filter((r) => r.length > 0);
    expect(rows[0]).toBe('Person,Company,Sent on,Approved on,Total,Spends');
    expect(rows.filter((r) => r.startsWith(`${J.claimant},`))).toHaveLength(1);
    expect(text).toContain(`,${J.paidMonth.total},Fuel`);
    await expect(page.getByText('File downloaded')).toBeVisible();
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
