import { readFile } from 'node:fs/promises';
import type { Browser, Locator, Page } from '@playwright/test';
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
import { JOB_COST_JOURNEY as J, seededUsers, storageStatePath } from './support/users';

// RP1b margins, job-cost variance and incentive statements (docs/03-roadmap-appendix/phase6.md §5,
// docs/runs/phase6/rp1b-margins.md point 10). The figures come from FN6's and HR3's journey seeds
// (`e2e/setup/job-costs.ts`, `e2e/setup/incentives.ts`, called by `e2e/setup/seed.ts`) and from
// the other journeys, which confirm orders in company 1 as the run goes on: every figure is read
// from FN6's own pages and compared, never assumed. The Executive's home shows margin on jobs by
// company and business line and the project budgets, the figures FN6's totals show for the same
// period; the Executive opens job costs against budget from the library on the jobs over budget, adds
// them up by engineer, downloads them and finds the download on the Activity log with no amount; HR downloads
// a closed month's incentive statements from the library's entry, and the Executive finds that
// download on the Activity log (HR reads no Activity log); Accounts is offered the variance
// and not the statements; the General Manager and the Sales Team Lead are offered neither, see no
// margin on the home and are shown the not-found screen on the variance.

const NOT_FOUND = /^We couldn[’']t find this screen$/;
const VARIANCE = 'Job costs against budget';
const STATEMENTS = 'Incentive statements';
const MONEY = /-?₹[\d,]+\.\d{2}/g;
const COMPANY_1 = 'Shakti Supreme';

/** A report's row in the library, by its name. */
const listed = (page: Page, name: string) =>
  page.getByRole('main').getByRole('link', { name: new RegExp(`^${name}`) });

/** Every amount and share a row or card shows, in its order. */
async function figuresOf(row: Locator): Promise<string[]> {
  const text = await row.innerText();
  return [...(text.match(MONEY) ?? []), ...(text.match(/-?\d+\.\d{2}%/g) ?? [])];
}

/**
 * Opens the newest "Report downloaded" rows of the Activity log one by one until one names the
 * report: the other journeys of the run download reports as the same Executive meanwhile.
 */
async function openDownload(page: Page, report: string): Promise<Locator> {
  await page.goto('/admin/activity');
  await expect(page.getByRole('heading', { name: 'Activity log', level: 1 })).toBeVisible();
  await (
    await hydrated(page.getByLabel('What happened'))
  ).selectOption({ label: 'Report downloaded' });
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  const log = dataGrid(page, 'Activity log');
  const rows = log.getByRole('button', { name: /Report downloaded/ });
  await expect(rows.first()).toBeVisible({ timeout: 30_000 });
  const sheet = page.getByRole('dialog');
  for (let i = 0; i < Math.min(await rows.count(), 8); i++) {
    await rows.nth(i).click();
    await expect(sheet).toBeVisible();
    if ((await sheet.getByText(report, { exact: true }).count()) > 0) return sheet;
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  }
  throw new Error(`no download of ${report} on the Activity log`);
}

test.describe('as the Executive, margins and job costs against budget', () => {
  test.use(signedInAs('executive'));

  test('the home shows margin on jobs and project budgets as FN6 adds them up', async ({
    page,
  }) => {
    // Up to four pages a round, read again while other journeys confirm orders.
    test.setTimeout(150_000);
    await page.goto('/home?view=figures');
    const margins = page.getByRole('region', { name: 'Margin on jobs this financial year' });
    await expect(margins).toBeVisible();
    const projects = page.getByRole('region', { name: 'Project budgets this financial year' });
    await expect(projects).toBeVisible();
    await expect(margins.getByText(/Company overheads are not included\./)).toBeVisible();
    const from = await margins.locator('time').first().getAttribute('datetime');
    const to = await margins.locator('time').nth(1).getAttribute('datetime');
    expect(from).toMatch(/^\d{4}-04-01$/);
    expect(to).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Company 1's line of the group and its business lines, the seed's job among them.
    await expect(rowOf(dataGrid(page, 'Margin on jobs by company'), 'All companies')).toBeVisible();
    await expect(
      rowOf(
        dataGrid(page, `Margin on jobs by business line, ${COMPANY_1}`),
        'Commercial solar projects',
      ),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    // The same company and period on FN6's totals by company and on the last line of its totals: equal figures. The
    // other journeys confirm orders as the run goes on, so both are read again until they agree.
    const period = `from=${String(from)}&to=${String(to)}`;
    await expect(async () => {
      await page.goto('/home?view=figures');
      const home = await figuresOf(
        rowOf(dataGrid(page, 'Margin on jobs by company'), COMPANY_1).first(),
      );
      const budgets = projects
        .locator('div')
        .filter({ has: page.getByRole('heading', { name: COMPANY_1, level: 3 }) })
        .filter({ has: page.locator('dl') });
      const tiles = await figuresOf(budgets);
      await page.goto(`/finance/job-costs?company=${String(J.entityId)}&view=company&${period}`);
      const fn6 = await rowOf(dataGrid(page, "The period's jobs by company"), COMPANY_1)
        .first()
        .innerText();
      for (const figure of home) expect(fn6).toContain(figure);
      await page.goto(`/finance/job-costs?company=${String(J.entityId)}&view=segment&${period}`);
      const totals = await rowOf(
        dataGrid(page, "The period's jobs by business line"),
        'All jobs',
      ).innerText();
      // The budget stands on the last line of FN6's totals; the suites compare the material used and
      // its difference with the summary.
      expect(tiles).toHaveLength(3);
      expect(totals).toContain(tiles[0] ?? '');
    }).toPass({ timeout: 90_000 });

    // The project budgets lead to the jobs of the same company and period.
    await page.goto('/home?view=figures');
    await projects
      .locator('div')
      .filter({ has: page.getByRole('heading', { name: COMPANY_1, level: 3 }) })
      .getByRole('link', { name: 'See each job' })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: VARIANCE, level: 1 })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`company=1&from=${String(from)}&to=${String(to)}`));
    await expect(page.locator('[data-report-answer]')).toBeVisible();
    await page.getByRole('link', { name: /^All jobs/ }).click();
    await expect(
      page.getByRole('main').getByText(J.soNo, { exact: false }).filter({ visible: true }).first(),
    ).toBeVisible();
  });

  test('opens on the jobs over budget, adds the jobs up by engineer, and finds the download', async ({
    page,
  }) => {
    await page.goto('/reports');
    await expect(listed(page, STATEMENTS)).toBeVisible();
    await (await hydrated(listed(page, VARIANCE))).click();
    await expect(page.getByRole('heading', { name: VARIANCE, level: 1 })).toBeVisible();
    // The page opens on what needs a person: the jobs over their budget, said in a sentence.
    await page.goto(`/reports/job-cost-variance?company=${String(J.entityId)}`);
    await expect(page.locator('[data-report-answer]')).toBeVisible();
    await expect(page.getByRole('link', { name: /^Over budget \d/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(
      page.getByText('Invoiced is what was invoiced in Tally, without GST, less credit notes.', {
        exact: false,
      }),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    // Every job, the seed's among them: this month's jobs, over budget first.
    await page.getByRole('link', { name: /^All jobs \d/ }).click();
    await expect(page).toHaveURL(/view=job/);
    await expect(page.getByRole('heading', { name: 'All jobs', level: 2 })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('link', { name: 'By engineer', exact: true }).click();
    await expect(page).toHaveURL(/view=engineer/);
    await expect(
      page.getByText(
        "A job counts in full under each engineer who visited it, so these may add up to more than the company's total.",
      ),
    ).toBeVisible();
    const grid = dataGrid(page, 'Jobs added up by engineer');
    await expect(rowOf(grid, 'Ravi Meena')).toBeVisible();
    await expect(rowOf(grid, 'Every job in these days')).toBeVisible();
    await expectNoAxeViolations(page);
    // The choices only: the rows and totals grow as other journeys confirm orders.
    await snap(page, 'job-cost-variance', {
      element: page.getByRole('group', { name: 'What this report shows' }),
    });

    const download = page.waitForEvent('download');
    await (await hydrated(page.getByRole('button', { name: 'Download file' }))).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(
      new RegExp(`^${VARIANCE} \\d{2}-\\d{2}-\\d{4} to \\d{2}-\\d{2}-\\d{4}\\.csv$`),
    );
    const text = await readFile(await file.path(), 'utf8');
    expect(text.split('\r\n')[0]).toMatch(
      /^Engineer,Jobs,Material budget,Material of budgeted jobs,/,
    );
    expect(text).toContain('Ravi Meena');
    expect(text).toMatch(/\r\nEvery job in the period,\d+,/);
    await expect(page.getByText('The file is saved in your downloads.')).toBeVisible();

    const sheet = await openDownload(page, VARIANCE);
    await expect(sheet.getByText('Grouped by')).toBeVisible();
    await expect(sheet.getByText('Engineer', { exact: true })).toBeVisible();
    await expect(sheet.getByText('Rows in the file')).toBeVisible();
    // The audit row holds the report, its filters and its rows: never an amount.
    await expect(sheet.getByText(/₹/)).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});

/** The Executive's page in the same browser, for the Activity log HR does not read. */
async function asExecutive(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: storageStatePath('executive') });
  return context.newPage();
}

test.describe('as HR, the incentive statements', () => {
  test.use(signedInAs('hrAdmin'));

  test('downloads a closed month from the library, and the Executive finds the download', async ({
    page,
    browser,
  }) => {
    const { entityId, months } = seededUsers().incentives;
    await page.goto('/reports');
    await expect(listed(page, VARIANCE)).toHaveCount(0);
    await listed(page, STATEMENTS).click();
    await expect(page.getByRole('heading', { name: 'Incentives', level: 1 })).toBeVisible();
    // A month of the seed that waits for HR's confirmation, which no journey gives.
    const { month } = months[projectName()];
    await page.goto(`/hr/incentives?company=${String(entityId)}&month=${month}`);
    await expect(page.getByRole('heading', { name: 'Incentives', level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm the month' })).toBeVisible();
    await expectNoAxeViolations(page);

    const download = page.waitForEvent('download');
    if (projectName() === 'phone') {
      // The bar at the foot is Confirm the month's while the month waits, so the file is under More.
      const more = await hydrated(page.getByRole('button', { name: 'More about incentives' }));
      await more.click();
      const line = page.getByRole('menuitem', { name: 'Download file' });
      // Both are pressed with a finger. The menu grows as it opens, so its line is measured still.
      for (const part of [more, line]) {
        await expect
          .poll(async () => {
            const box = await part.boundingBox({ timeout: 5_000 });
            return Math.min(box?.height ?? 0, box?.width ?? 0);
          })
          .toBeGreaterThanOrEqual(44);
      }
      await line.click();
    } else {
      await (await hydrated(page.getByRole('button', { name: 'Download file' }))).click();
    }
    const file = await download;
    expect(file.suggestedFilename()).toMatch(
      new RegExp(`^${STATEMENTS} [A-Z][a-z]+ \\d{4}\\.csv$`),
    );
    const text = await readFile(await file.path(), 'utf8');
    expect(text.split('\r\n')[0]).toBe('Name,Paid to,Last day,Earned,Released,Waiting,Taken back');
    expect(text.split('\r\n').length).toBeGreaterThan(2);
    // A statement carries names and amounts, never a phone number.
    expect(text).not.toMatch(/\+91|\b[6-9]\d{9}\b/);
    await expect(page.getByText('The file is saved in your downloads.')).toBeVisible();

    const executive = await asExecutive(browser);
    const sheet = await openDownload(executive, STATEMENTS);
    await expect(sheet.getByText('Month ending')).toBeVisible();
    await expect(sheet.getByText('Rows in the file')).toBeVisible();
    await expect(sheet.getByText(/₹/)).toHaveCount(0);
    await expectNoAxeViolations(executive);
    await executive.context().close();
  });
});

test.describe('as Accounts, the library', () => {
  test.use(signedInAs('accounts'));

  test('offers the variance and not the statements', async ({ page }) => {
    await page.goto('/reports');
    await expect(listed(page, VARIANCE)).toBeVisible();
    await expect(listed(page, STATEMENTS)).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});

for (const [role, label] of [
  ['gm', 'the General Manager'],
  ['teamLead', 'the Sales Team Lead'],
] as const) {
  test.describe(`as ${label}, who reads no costs`, () => {
    test.use(signedInAs(role));

    test('is offered neither report, sees no margin and is shown not-found', async ({ page }) => {
      await page.goto('/home');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('region', { name: /Margin on jobs/ })).toHaveCount(0);
      await expect(page.getByRole('region', { name: /Project budgets/ })).toHaveCount(0);
      await page.goto('/reports');
      await expect(page.getByRole('heading', { name: 'Reports', level: 1 })).toBeVisible();
      await expect(listed(page, VARIANCE)).toHaveCount(0);
      await expect(listed(page, STATEMENTS)).toHaveCount(0);
      await page.goto('/reports/job-cost-variance');
      await expect(page.getByRole('heading', { name: NOT_FOUND })).toBeVisible();
    });
  });
}
