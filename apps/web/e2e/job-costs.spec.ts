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
// by the field engineer; and a second order whose pump cost more than its budget. Accounts opens
// on the jobs over their budget; finds the other job with its budget, what was billed and its margin,
// opens it and sees each source; and reads the totals by business line and by engineer; the Executive sees the job's figures on the project's Costs tab; the General Manager
// and the Inventory Manager have no Job costs and are shown the not-found screen; the Project
// Manager has no Costs tab. The journeys only read, so the three projects share the one job.
// No name or figure here is client data.

const NOT_FOUND = /^We couldn[’']t find this screen$/;
/** The period's line names this month's days. */
const PERIOD_LINE = /^Orders confirmed from /;

/**
 * What the other journeys' orders and the clock move: the line of the whole period, the tabs with
 * their counts, and the rows that are not this journey's.
 */
const moving = (page: Page, list: Locator, mine: string) => [
  page.getByText(PERIOD_LINE),
  // Whole, since a count of one figure more moves the tabs after it.
  page.getByRole('navigation', { name: 'Job costs by view' }),
  list.locator('tbody tr, li').filter({ hasNotText: mine }),
];
const SHEET = `/finance/job-costs/${J.orderId}?company=${String(J.entityId)}`;

test.describe('job costs as Accounts', () => {
  test.use(signedInAs('accounts'));

  test('opens on the jobs over their budget, and the job says by how much', async ({ page }) => {
    await page.goto('/finance/job-costs');
    await expect(page.getByRole('heading', { name: 'Job costs', level: 1 })).toBeVisible();
    const over = dataGrid(
      page,
      'Jobs that used more material than their budget, the furthest over first',
    );
    const row = rowOf(over, J.over.soNo);
    await expect(row).toContainText(J.over.material);
    await expect(row).toContainText(`of ${J.over.budget}`);
    await expect(row).toContainText(`${J.over.by} over`);
    await expect(row).toContainText('Not billed yet');
    // A job that used just what was planned is not over.
    await expect(rowOf(over, J.soNo)).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'job-costs-over-budget', { mask: moving(page, over, J.over.soNo) });

    await row.getByRole('link', { name: J.customer }).click();
    await expect(page.getByRole('heading', { name: J.customer, level: 1 })).toBeVisible();
    await expect(page.getByText('Over budget', { exact: true })).toBeVisible();
    await expect(page.getByText(`${J.over.by} over the budget of ${J.over.budget}`)).toBeVisible();
    await expect(page.getByText('It shows once Tally has the invoice')).toBeVisible();
    await expect(page.getByText('No sales invoice is matched to this order yet.')).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('finds a job with its figures, opens it and sees where each cost came from', async ({
    page,
  }) => {
    await page.goto('/finance/job-costs?view=jobs');
    await (
      await hydrated(page.getByLabel('Business line'))
    ).selectOption({ label: 'Commercial solar projects' });
    await expect(page).toHaveURL(/segment=commercial_epc/);
    await page.getByLabel('Order status').selectOption({ label: 'Delivered' });
    await expect(page).toHaveURL(/state=dispatched/);

    const jobs = dataGrid(page, 'Jobs confirmed in the period, newest first');
    const row = rowOf(jobs, J.soNo);
    for (const figure of [
      J.projectNo,
      J.customer,
      J.figures.material,
      `of ${J.figures.budget}`,
      J.figures.cost,
      J.figures.revenue,
      J.figures.margin,
      J.figures.share,
    ]) {
      await expect(row).toContainText(figure);
    }
    await expect(row).not.toContainText(' over');
    await expectNoAxeViolations(page);
    await snap(page, 'job-costs-list', { mask: moving(page, jobs, J.soNo) });

    await row.getByRole('link', { name: J.customer }).click();
    await expect(page.getByRole('heading', { name: J.customer, level: 1 })).toBeVisible();
    await expect(page.getByText(`Order ${J.soNo}, `, { exact: false })).toBeVisible();
    await expect(page.getByText(J.figures.margin, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(`${J.figures.share} of what was billed`)).toBeVisible();
    await expect(page.getByText(`As the budget of ${J.figures.budget}`)).toBeVisible();

    // Every kind of cost, as FN6 adds them up, and every cost with where it came from.
    const costs = dataGrid(page, 'Every cost of this job, newest first');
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
    await expect(rowOf(costs, J.figures.cost).last()).toBeVisible();
    const chart = page.getByRole('figure', { name: 'Where the money went' });
    for (const cost of [
      J.figures.material,
      J.figures.expense,
      J.figures.warranty,
      J.figures.other,
    ]) {
      await expect(chart).toContainText(cost);
    }
    const billed = page.getByRole('region', { name: 'Billed in Tally' });
    await expect(billed).toContainText(`Invoice ${J.invoiceNo}`);
    await expect(billed).toContainText('₹50,000.00');
    await expect(billed).toContainText('-₹5,000.00');
    await expect(page.getByRole('region', { name: 'Budget', exact: true })).toContainText(
      J.figures.budget,
    );
    await expect(page.getByRole('region', { name: 'Engineers who visited' })).toContainText(
      'Ravi Meena',
    );
    await expectNoAxeViolations(page);
    // Every figure is the seed's; the days (confirmed, the costs' and the vouchers') are masked.
    await snap(page, 'job-cost-sheet');
  });

  test('adds the jobs up by business line and by engineer', async ({ page }) => {
    await page.goto('/finance/job-costs');
    const tabs = page.getByRole('navigation', { name: 'Job costs by view' });
    await (await hydrated(tabs.getByRole('link', { name: 'By business line' }))).click();
    await expect(page).toHaveURL(/view=segment/);
    const bySegment = dataGrid(page, "The period's jobs by business line");
    await expect(rowOf(bySegment, 'Commercial solar projects')).toBeVisible();
    await expect(rowOf(bySegment, 'All jobs')).toBeVisible();
    await expectNoAxeViolations(page);

    await tabs.getByRole('link', { name: 'By engineer' }).click();
    await expect(page).toHaveURL(/view=engineer/);
    await expect(
      page.getByText(
        'A job counts in full under each engineer who visited it, so these rows may not add up to all jobs.',
      ),
    ).toBeVisible();
    const byEngineer = dataGrid(page, "The period's jobs by engineer");
    const engineer = rowOf(byEngineer, 'Ravi Meena');
    await expect(engineer).toBeVisible();
    await expectNoAxeViolations(page);
    // Every job of the company confirmed this month counts here, other journeys' among them, so
    // the figures are masked.
    await snap(page, 'job-costs-by-engineer', {
      mask: [page.getByText(PERIOD_LINE), tabs, byEngineer.locator('tbody tr, tfoot tr, li')],
    });
    // The engineer's row opens the jobs that engineer visited, the seed's among them.
    await engineer.getByRole('link', { name: 'Ravi Meena' }).click();
    await expect(page.getByLabel('Engineer', { exact: true })).toContainText('Ravi Meena');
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
    await expect(page.getByRole('heading', { name: J.customer, level: 1 })).toBeVisible();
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
    await expect(
      page.getByRole('heading', { name: "We couldn't find this project" }),
    ).toBeVisible();
  });
});
