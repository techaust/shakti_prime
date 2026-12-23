import { readFile } from 'node:fs/promises';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  signedInAs,
  snap,
  test,
} from './support/fixtures';

// RP1a the report library (docs/03-roadmap-appendix/phase6.md §5, PRD RPT-01 and RPT-02, docs/
// runs/phase6/rp1a-reports.md point 9): the Executive runs the funnel and downloads it, and the
// download is on the Activity log with its report, dates and rows; a Sales Team Lead's funnel is
// their team's; the library lists the stock valuation only to a reader of costs; the General
// Manager's home shows what waits on the team, and (D2) opens the time to deliver orders and (J4)
// the subsidy applications by stage and the days for each subsidy approval. Company 1's leads and
// subsidy flows come from the seed and the other journeys, so the figures are read, never assumed.

const FUNNEL = 'Leads by source, campaign and caller';
/**
 * The people of company 1's calling team (e2e/setup/seed.ts, the calling team), with each
 * project's team member who has left (`E2E team leaver <project>`), whose leads stay the team's.
 */
const TEAM = /^(Neha Saini|Rakesh Choudhary|Kishan Verma|E2E team leaver [a-z-]+)$/;

test.describe('as the Executive, the report library', () => {
  test.use(signedInAs('executive'));

  test('runs the funnel by source, downloads it, and finds the download on the Activity log', async ({
    page,
  }) => {
    await page.goto('/reports');
    await expect(page.getByRole('heading', { name: 'Reports', level: 1 })).toBeVisible();
    const library = page.getByRole('list', { name: 'Reports you can open' });
    await expect(library.getByRole('link', { name: /Stock value/ })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'reports-library');

    await library.getByRole('link', { name: new RegExp(FUNNEL) }).click();
    await expect(page.getByRole('heading', { name: FUNNEL, level: 1 })).toBeVisible();
    await (
      await hydrated(page.getByLabel('Company', { exact: true }))
    ).selectOption({ value: '1' });
    // By source: a handful of rows on any database, where the callers of an aged one pass the
    // download's 500-row limit (the suites add callers on every run).
    await page.getByLabel('Group by', { exact: true }).selectOption({ label: 'Source' });
    await page.getByRole('button', { name: 'Show report', exact: true }).click();
    await expect(page).toHaveURL(/company=1/);
    await expect(page).toHaveURL(/group=source/);
    await expect(page.getByLabel('Group by', { exact: true })).toHaveValue('source');
    const grid = dataGrid(page, 'Leads by group');
    await expect(grid.or(page.getByText('Nothing to show for this period.'))).toBeVisible();
    await expect(page.getByText(/margin|profit/i)).toHaveCount(0);
    await expectNoAxeViolations(page);
    // The filters only: the rows grow as other journeys of the run add leads, which changes the
    // page's height even with the figures masked; the dates move with the clock.
    await snap(page, 'reports-funnel', {
      element: page.getByRole('form', { name: 'Choose the company, dates and grouping' }),
      mask: [page.getByLabel('From'), page.getByLabel('To')],
    });

    const download = page.waitForEvent('download');
    await (await hydrated(page.getByRole('button', { name: 'Download file' }))).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(
      new RegExp(`^${FUNNEL} \\d{2}-\\d{2}-\\d{4} to \\d{2}-\\d{2}-\\d{4}\\.csv$`),
    );
    const text = await readFile(await file.path(), 'utf8');
    expect(text.split('\r\n')[0]).toBe('Source,Leads,Qualified,Quoted,Won,Lost');
    expect(text).toMatch(/\r\nAll,\d+,\d+,\d+,\d+,\d+\r\n$/);
    await expect(page.getByText('The file is saved in your downloads.')).toBeVisible();

    await page.goto('/admin/activity');
    await expect(page.getByRole('heading', { name: 'Activity log', level: 1 })).toBeVisible();
    await (
      await hydrated(page.getByLabel('What happened'))
    ).selectOption({ label: 'Report downloaded' });
    await page.getByRole('button', { name: 'Show', exact: true }).click();
    const log = dataGrid(page, 'Activity log');
    const view = log.getByRole('button', { name: /Report downloaded/ }).first();
    await expect(view).toBeVisible({ timeout: 30_000 });
    await view.click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByText(FUNNEL)).toBeVisible();
    await expect(sheet.getByText('Grouped by')).toBeVisible();
    await expect(sheet.getByText('Source', { exact: true })).toBeVisible();
    await expect(sheet.getByText('Rows in the file')).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('as a Sales Team Lead, the funnel', () => {
  test.use(signedInAs('teamLead'));

  test('counts only the team’s leads', async ({ page }) => {
    // The last 31 days in India, which hold the seed's leads of the team (Kavita Saini, the
    // tele-caller's, and Pooja Gurjar, the team lead's), made on the fresh database of the run.
    const today = new Date(Date.now() + 330 * 60_000);
    const from = new Date(today.getTime() - 30 * 86_400_000).toISOString().slice(0, 10);
    await page.goto(
      `/reports/funnel?company=1&group=caller&from=${from}&to=${today.toISOString().slice(0, 10)}`,
    );
    await expect(page.getByRole('heading', { name: FUNNEL, level: 1 })).toBeVisible();
    await expect(page.getByLabel('Group by', { exact: true })).toHaveValue('caller');
    const grid = dataGrid(page, 'Leads by group');
    await expect(grid).toBeVisible();
    // Every caller of the rows is one of the team; nobody else's leads are counted.
    const callers = await grid
      .locator('tbody tr td:first-child')
      .or(grid.locator('li > div:first-child'))
      .allInnerTexts();
    expect(callers.length).toBeGreaterThan(0);
    for (const caller of callers) expect(caller.trim()).toMatch(TEAM);
    // A team lead reads no project steps, so the library does not list them.
    await page.goto('/reports');
    const library = page.getByRole('list', { name: 'Reports you can open' });
    await expect(library.getByRole('link', { name: new RegExp(FUNNEL) })).toBeVisible();
    await expect(library.getByRole('link', { name: /Days per project step/ })).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});

test.describe('as the General Manager', () => {
  test.use(signedInAs('gm'));

  test('sees no stock valuation in the library without the cost grant', async ({ page }) => {
    await page.goto('/reports');
    const library = page.getByRole('list', { name: 'Reports you can open' });
    await expect(library.getByRole('link', { name: /Quotes to orders/ })).toBeVisible();
    await expect(library.getByRole('link', { name: /Stock value/ })).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('opens the time to deliver orders, by business line (D2)', async ({ page }) => {
    await page.goto('/reports');
    const library = page.getByRole('list', { name: 'Reports you can open' });
    await library.getByRole('link', { name: /Time to deliver orders/ }).click();
    await expect(
      page.getByRole('heading', { name: 'Time to deliver orders', level: 1 }),
    ).toBeVisible();
    const grid = dataGrid(page, 'Orders and days to deliver by business line');
    await expect(grid.or(page.getByText('Nothing to show for this period.'))).toBeVisible();
    // Grouped by business line, so no grouping or business line is offered.
    await expect(page.getByLabel('Group by', { exact: true })).toHaveCount(0);
    await expect(page.getByText(/margin|profit/i)).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('opens the subsidy applications by stage, and the days for each approval (J4)', async ({
    page,
  }) => {
    await page.goto('/reports');
    const library = page.getByRole('list', { name: 'Reports you can open' });
    await library.getByRole('link', { name: /Subsidy applications by stage/ }).click();
    await expect(
      page.getByRole('heading', { name: 'Subsidy applications by stage', level: 1 }),
    ).toBeVisible();
    // The subsidy journeys' flows of company 1 (e2e/setup/subsidy.ts) are opened on the run's day,
    // and those journeys move them on: the rows are read, never counted here.
    const grid = dataGrid(page, 'Subsidy applications by stage');
    await expect(grid.or(page.getByText('Nothing to show for this period.'))).toBeVisible();
    await expect(page.getByLabel('Group by', { exact: true })).toHaveCount(0);
    await expect(page.getByText(/margin|profit/i)).toHaveCount(0);
    await expectNoAxeViolations(page);
    // The filters only, as for the funnel: the stages' rows change as the subsidy journeys move
    // their flows, and the dates move with the clock.
    await snap(page, 'reports-subsidy', {
      element: page.getByRole('form', { name: 'Choose the company, dates and grouping' }),
      mask: [page.getByLabel('From'), page.getByLabel('To')],
    });

    // Project cycle's second table: the subsidy journeys' portal registrations were approved.
    await page.goto('/reports/project_cycle?company=1');
    await expect(
      page.getByRole('heading', { name: 'Days per project step', level: 1 }),
    ).toBeVisible();
    const gates = dataGrid(page, 'Days for each subsidy approval');
    await expect(gates).toBeVisible();
    await expect(gates.getByText('Portal registration').first()).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('sees what waits on the team on the home page', async ({ page }) => {
    await page.goto('/home?view=figures');
    const service = page.getByRole('region', { name: 'Waiting on the team' });
    await expect(service).toBeVisible();
    await expect(service.getByText('Callbacks due now')).toBeVisible();
    await expect(service.getByText('Orders held for credit')).toBeVisible();
    await expect(service.getByText('Quotes running out within a day')).toBeVisible();
    await expect(service.getByText('Dispatches ready but missing an e-way bill')).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('as the Inventory Manager, the library', () => {
  test.use(signedInAs('inventoryManager'));

  test('has no loan status, whose customer orders the role cannot open', async ({ page }) => {
    await page.goto('/reports');
    await expect(page.getByRole('heading', { name: 'Reports', level: 1 })).toBeVisible();
    // No report of the library is the Inventory Manager's: loan status was the last one.
    await expect(page.getByRole('link', { name: /Customer loans by status/ })).toHaveCount(0);
    await expect(
      page.getByText('None of the reports covers the work your role sees.', { exact: false }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await page.goto('/reports/loan_status?company=1');
    await expect(
      page.getByRole('heading', { name: 'Customer loans by status', level: 1 }),
    ).toHaveCount(0);
  });
});

test.describe('as Accounts, the customer loans', () => {
  test.use(signedInAs('accounts'));

  test('are in the library, as for every role that reads customer orders', async ({ page }) => {
    await page.goto('/reports');
    const library = page.getByRole('list', { name: 'Reports you can open' });
    await library.getByRole('link', { name: /Customer loans by status/ }).click();
    await expect(
      page.getByRole('heading', { name: 'Customer loans by status', level: 1 }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('as Accounts, the stock valuation', () => {
  test.use(signedInAs('accounts'));

  test('is in the library and its page offers the download', async ({ page }) => {
    await page.goto('/reports');
    const library = page.getByRole('list', { name: 'Reports you can open' });
    await library.getByRole('link', { name: /Stock value/ }).click();
    await expect(page.getByRole('heading', { name: 'Stock valuation', level: 1 })).toBeVisible();
    // Company 1 holds the stock journeys' costed stock from the seed (e2e/setup/stock.ts).
    const button = page.getByRole('button', { name: 'Download file' });
    await expect(button).toBeVisible();
    const download = page.waitForEvent('download');
    await (await hydrated(button)).click();
    const text = await readFile(await (await download).path(), 'utf8');
    expect(text.split('\r\n')[0]).toBe('Hub,Category,Quantity,Average cost,Value');
    expect(text).toContain('Journey godown');
    // The saved-file notice fades in and out on its own: axe reads the page once it has gone, never
    // a half-drawn notice whose colours are still changing.
    await expect(page.getByText('The file is saved in your downloads.')).toBeVisible();
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    await expectNoAxeViolations(page);
  });
});
