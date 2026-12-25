import type { Locator, Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  rowOf,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { onProject, tabsOf } from './support/projects';
import { JOB_COST_JOURNEY as J } from './support/users';

// FN6 job costing (docs/03-roadmap-appendix/phase5.md §8.2, PRD FIN-05). The seed gives company 1
// one job (`e2e/setup/job-costs.ts`): a confirmed order with its budget, a project, a delivered
// dispatch, a labour charge and its reversal, a crane charge, an approved expense, a warranty
// replacement with the supplier's credit, a sales invoice with GST and a credit note, and a visit
// by the field engineer. Accounts finds the job with its cost by kind, budget, revenue and margin,
// opens its sheet and sees each source, and switches to the totals by business line and by
// engineer; the Executive sees the job's figures on the project's Costs tab; the General Manager
// and the Inventory Manager have no Job costs and are shown the not-found screen; the Project
// Manager has no Costs tab. The journeys only read, so the three projects share the one job.
// No name or figure here is client data.

const NOT_FOUND = /^We couldn[’']t find this screen$/;
/** The period's line names this month's days. */
const PERIOD_LINE = /^Orders confirmed from /;

/** Every row of a table, or every card of its list on a phone. */
function rowsOf(grid: Locator): Locator {
  return grid.locator('tbody tr').or(grid.getByRole('listitem'));
}

/** What changes with the day on the list and the totals: the period's two dates and its line. */
function periodMasks(page: Page) {
  return [
    page.getByLabel('Confirmed from'),
    page.getByLabel('Confirmed up to'),
    page.getByText(PERIOD_LINE),
  ];
}
const SHEET = `/finance/job-costs/${J.orderId}?company=${String(J.entityId)}`;

/** The list of company 1's delivered commercial solar jobs this month, as Accounts chooses it. */
async function showDeliveredSolarJobs(page: Page): Promise<void> {
  await (
    await hydrated(page.getByLabel('Business line'))
  ).selectOption({
    label: 'Commercial solar projects',
  });
  await page.getByLabel('Order status').selectOption({ label: 'Delivered' });
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(page).toHaveURL(/segment=commercial_epc/);
}

test.describe('job costs as Accounts', () => {
  test.use(signedInAs('accounts'));

  test('finds the job with its figures, opens its sheet and sees where each cost came from', async ({
    page,
  }) => {
    await page.goto('/finance/job-costs');
    await expect(page.getByRole('heading', { name: 'Job costs', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);
    await showDeliveredSolarJobs(page);

    const jobs = dataGrid(page, 'Jobs confirmed in the period, newest first');
    const row = rowOf(jobs, J.soNo);
    await expect(row).toBeVisible();
    for (const figure of [
      J.projectNo,
      J.customer,
      J.figures.budget,
      J.figures.material,
      J.figures.expense,
      J.figures.warranty,
      J.figures.other,
      J.figures.cost,
      J.figures.revenue,
      J.figures.margin,
      J.figures.share,
    ]) {
      await expect(row.getByText(figure, { exact: true }).first()).toBeVisible();
    }
    await expectNoAxeViolations(page);
    // The list with its filters; another job a journey confirmed this month is masked.
    await snap(page, 'job-costs-list', {
      mask: [...periodMasks(page), rowsOf(jobs).filter({ hasNotText: J.soNo })],
    });

    await row.getByRole('link', { name: J.soNo }).click();
    await expect(page.getByRole('heading', { name: J.soNo, level: 1 })).toBeVisible();
    const figures = page.getByRole('region', { name: 'Figures' });
    await expect(figures.getByText(J.figures.cost, { exact: true })).toBeVisible();
    await expect(figures.getByText(J.figures.margin, { exact: true })).toBeVisible();
    await expect(figures.getByText(J.figures.share, { exact: true })).toBeVisible();

    const costs = dataGrid(page, 'Every cost of this job, oldest first');
    for (const source of [
      `Goods sent on dispatch ${String(J.dispatchNo)}`,
      'Labour charge',
      'Charge taken back',
      'Other direct charge',
      'Approved expense',
      `Warranty replacement on claim ${J.claimNo}`,
      `Supplier's credit on claim ${J.claimNo}`,
    ]) {
      await expect(rowOf(costs, source).first()).toBeVisible();
    }
    const revenue = dataGrid(page, 'Sales invoices and credit notes linked to this order');
    await expect(rowOf(revenue, J.invoiceNo).getByText('₹50,000.00')).toBeVisible();
    await expect(rowOf(revenue, J.creditNoteNo).getByText('-₹5,000.00')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Budget' })).toContainText(J.figures.budget);
    await expect(page.getByRole('region', { name: 'Engineers who visited' })).toContainText(
      'Ravi Meena',
    );
    await expectNoAxeViolations(page);
    // Every figure is the seed's; the days (confirmed, the costs' and the vouchers') are masked.
    await snap(page, 'job-cost-sheet');
  });

  test('switches to the totals by business line and by engineer', async ({ page }) => {
    await page.goto('/finance/job-costs');
    await (
      await hydrated(page.getByLabel('Show', { exact: true }))
    ).selectOption({
      label: 'Totals by business line',
    });
    await page.getByRole('button', { name: 'Show', exact: true }).click();
    await expect(page).toHaveURL(/view=segment/);
    const bySegment = dataGrid(
      page,
      'Totals by business line for the orders confirmed in the period',
    );
    await expect(rowOf(bySegment, 'Commercial solar projects')).toBeVisible();
    await expect(page.getByRole('region', { name: 'All jobs in the period' })).toBeVisible();
    await expectNoAxeViolations(page);

    await (
      await hydrated(page.getByLabel('Show', { exact: true }))
    ).selectOption({
      label: 'Totals by engineer',
    });
    await page.getByRole('button', { name: 'Show', exact: true }).click();
    await expect(page).toHaveURL(/view=engineer/);
    await expect(
      page.getByText(
        "A job counts in full under each engineer who visited it, so these rows may not add up to the company's total.",
      ),
    ).toBeVisible();
    const byEngineer = dataGrid(page, 'Totals by engineer for the orders confirmed in the period');
    const engineer = rowOf(byEngineer, 'Ravi Meena');
    await expect(engineer).toBeVisible();
    await expectNoAxeViolations(page);
    // The totals with the sentence and the tiles. Every job of the company confirmed this month
    // counts here, other journeys' among them, so the rows and the tiles' figures are masked.
    await snap(page, 'job-costs-by-engineer', {
      mask: [
        ...periodMasks(page),
        rowsOf(byEngineer),
        page.getByRole('region', { name: 'All jobs in the period' }).locator('dd'),
      ],
    });
    // The engineer's row opens the jobs that engineer visited, the seed's among them.
    await engineer.getByRole('link', { name: 'Ravi Meena' }).click();
    await expect(page.getByText('Only the jobs one engineer visited are shown.')).toBeVisible();
    await expect(
      rowOf(dataGrid(page, 'Jobs confirmed in the period, newest first'), J.soNo),
    ).toBeVisible();
  });
});

test.describe('the project’s Costs tab as the Executive', () => {
  test.use(signedInAs('executive'));

  test('shows the job’s figures above the charges, with a link to its sheet', async ({ page }) => {
    await page.goto(`/projects/${String(J.entityId)}/${J.projectId}?tab=costs`);
    await onProject(page, J.customer, J.projectNo);
    // Three figures, each beside what it is measured against, then the cost by kind.
    const main = page.getByRole('main');
    await expect(main.getByText(J.figures.cost, { exact: true })).toBeVisible();
    await expect(main.getByText('The material is exactly on its budget')).toBeVisible();
    await expect(main.getByText(J.figures.revenue, { exact: true })).toBeVisible();
    await expect(main.getByText(J.figures.margin, { exact: true })).toBeVisible();
    await expect(main.getByText(`${J.figures.share} of the revenue`)).toBeVisible();
    const byKind = page.getByRole('region', { name: 'Cost by kind' });
    const kinds = byKind.getByRole('table');
    await expect(kinds).toContainText(J.figures.material);
    await expect(kinds).toContainText(J.figures.warranty);
    await expectNoAxeViolations(page);
    // The chart alone: J6's charges below it are other journeys' to picture.
    await snap(page, 'job-costs-tab', { element: byKind });
    await byKind.getByRole('link', { name: 'Open the job sheet' }).click();
    await expect(page.getByRole('heading', { name: J.soNo, level: 1 })).toBeVisible();
  });
});

for (const [role, label] of [
  ['gm', 'the General Manager'],
  ['inventoryManager', 'the Inventory Manager'],
] as const) {
  test.describe(`job costs as ${label}, who reads no costs`, () => {
    test.use(signedInAs(role));

    test('has no menu entry and is shown the not-found screen', async ({ page }) => {
      await page.goto('/home');
      await expect(page.getByRole('link', { name: 'Job costs', exact: true })).toHaveCount(0);
      await page.goto('/finance/job-costs');
      await expect(page.getByRole('heading', { name: NOT_FOUND })).toBeVisible();
      await page.goto(SHEET);
      await expect(page.getByRole('heading', { name: NOT_FOUND })).toBeVisible();
      await expect(page.getByText(J.figures.cost)).toHaveCount(0);
    });
  });
}

test.describe('the project as its Project Manager', () => {
  test.use(signedInAs('projectManager'));

  test('has no Costs tab', async ({ page }) => {
    await page.goto(`/projects/${String(J.entityId)}/${J.projectId}`);
    await onProject(page, J.customer, J.projectNo);
    await expect(tabsOf(page).getByRole('link', { name: 'Costs' })).toHaveCount(0);
    await page.goto(`/projects/${String(J.entityId)}/${J.projectId}?tab=costs`);
    await expect(page.getByRole('heading', { name: 'This project is not here' })).toBeVisible();
  });
});
