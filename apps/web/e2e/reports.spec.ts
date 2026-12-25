import type { Locator, Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  signedInAs,
  snap,
  tableOrCards,
  test,
} from './support/fixtures';
import { PHASE6_REPORTS } from './phase6-reports-fixtures';

// The one library of reports and its pages (docs/runs/phase7/vs-insight.md, points 1 to 6, PRD RPT-01
// and RPT-02): the Executive chooses the days and sees the days before beside them, downloads the
// report and finds the download on the Activity log; a wrong date takes the cursor; a report that
// did not open tries again; an old address leads to the new one; each role is offered its own
// reports. Company 1's records come from the seed and the other journeys, so its figures are read,
// never assumed; the pictures are of one week of July 2025 in RCREF, which only the seed writes.

const LEADS = 'Where leads and orders come from';
const CHOICES = 'What this report shows';
/** The seed's own week, as an address holds it. */
const WEEK = `company=${String(PHASE6_REPORTS.company.entityId)}&period=dates&from=${PHASE6_REPORTS.fromIso}&to=${PHASE6_REPORTS.toIso}`;
/**
 * The people of company 1's calling team (e2e/setup/seed.ts, the calling team), with each
 * project's team member who has left (`E2E team leaver <project>`), whose leads stay the team's.
 */
const TEAM = /^(Neha Saini|Rakesh Choudhary|Kishan Verma|E2E team leaver [a-z-]+)$/;

/** A report's row in the library, by its name. */
const listed = (page: Page, name: string) =>
  page.getByRole('main').getByRole('link', { name: new RegExp(`^${name}`) });

/** The row of choices: on a phone it is one line that opens a sheet. */
async function choices(page: Page): Promise<Locator> {
  if (projectName() !== 'phone') return page.getByRole('group', { name: CHOICES });
  await (
    await hydrated(page.getByRole('group', { name: CHOICES }).getByRole('button').first())
  ).click();
  const sheet = page.getByRole('dialog', { name: CHOICES });
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Closes the sheet of a phone; elsewhere the choices are part of the page. */
async function done(page: Page): Promise<void> {
  if (projectName() === 'phone') {
    await page.getByRole('button', { name: 'Show the figures' }).click();
    await expect(page.getByRole('dialog', { name: CHOICES })).toBeHidden();
  }
}

/** Waits until the report has been read: its sentence stands, and nothing says it is being read. */
async function opened(page: Page): Promise<void> {
  await expect(page.locator('[data-report-answer]')).toBeVisible();
  await expect(page.getByText('Reading the days before')).toHaveCount(0);
}

/** `YYYY-MM-DD` as a person reads it. */
const dmy = (iso: string) => iso.split('-').reverse().join('-');
/** Today's date in India. */
const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

test.describe('as the Executive, the reports', () => {
  test.use(signedInAs('executive'));

  test('stand in one library, by the work they are about, and one can be found by its name', async ({
    page,
  }) => {
    await page.goto('/reports');
    await expect(page.getByRole('heading', { name: 'Reports', level: 1 })).toBeVisible();
    for (const group of ['Sales', 'Stock', 'Projects', 'Money', 'People']) {
      await expect(page.getByRole('heading', { name: group, level: 2 })).toBeVisible();
    }
    await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(15);
    await expectNoAxeViolations(page);
    await snap(page, 'reports-library');

    const find = await hydrated(page.getByRole('searchbox', { name: 'Find a report' }));
    await find.fill('budget');
    await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1);
    await expect(listed(page, 'Job costs against budget')).toBeVisible();
    await find.fill('zzz');
    await expect(page.getByText('No report matches these letters.')).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('set last month beside the month before it, and keep the choice in the address', async ({
    page,
  }) => {
    await page.goto('/reports');
    await (await hydrated(listed(page, LEADS))).click();
    await expect(page.getByRole('heading', { name: LEADS, level: 1 })).toBeVisible();
    await opened(page);
    let row = await choices(page);
    await row.getByRole('combobox', { name: 'Company' }).selectOption({ value: '1' });
    await expect(page).toHaveURL(/company=1/);
    await row.getByText('Last month', { exact: true }).click();
    await expect(page).toHaveURL(/period=last_month/);
    await expect(row.getByRole('radio', { name: 'Last month' })).toBeChecked();
    await done(page);
    await opened(page);

    // The days on the page and the days beside them, each a whole month.
    const [year = 0, month = 0] = today().split('-').map(Number);
    const first = (back: number) =>
      new Date(Date.UTC(year, month - 1 - back, 1)).toISOString().slice(0, 10);
    const last = (back: number) =>
      new Date(Date.UTC(year, month - back, 0)).toISOString().slice(0, 10);
    await expect(page.getByRole('main')).toContainText(
      `Shakti Supreme, ${dmy(first(1))} to ${dmy(last(1))}`,
    );
    await expect(page.getByText(`Set beside ${dmy(first(2))} to ${dmy(last(2))}.`)).toBeVisible();
    await expectNoAxeViolations(page);

    // A choice made and taken back at once is taken back.
    row = await choices(page);
    await row.getByRole('combobox', { name: 'Business line' }).selectOption('farmer_pumps');
    await row.getByRole('combobox', { name: 'Business line' }).selectOption('');
    await expect(page).not.toHaveURL(/segment=/);
    await done(page);

    // The tab keeps the choices, and the way back goes to the library at once.
    await page.getByRole('link', { name: 'Caller', exact: true }).click();
    await expect(page).toHaveURL(/group=caller.*period=last_month/);
    await expect(page.getByRole('link', { name: 'Caller', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await page.getByRole('main').getByRole('link', { name: 'Reports', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Reports', level: 1 })).toBeVisible();
  });

  test('give the sentence, the figures, the chart and the table, and the same in the file', async ({
    page,
  }) => {
    await page.goto(`/reports/funnel?${WEEK}`);
    await opened(page);
    const table = dataGrid(page, `${LEADS}, in figures`);
    await expect(table).toBeVisible();
    await expect(page.getByRole('table', { name: 'How far the leads went' })).toBeVisible();
    await expect(page.getByText(/margin|profit/i)).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'reports-funnel');

    const download = page.waitForEvent('download');
    await (await hydrated(page.getByRole('button', { name: 'Download file' }))).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe(
      `${LEADS} ${PHASE6_REPORTS.from} to ${PHASE6_REPORTS.to}.csv`,
    );
    const lines = (await readFile(await file.path(), 'utf8')).split('\r\n');
    expect(lines[0]).toBe('Source,Leads,Qualified,Quoted,Leads that ordered,Lost');
    // The file's total is the page's.
    const all = lines.find((line) => line.startsWith('All,'))?.split(',') ?? [];
    await expect(page.locator('dl', { hasText: 'Orders from 100 leads' }).first()).toContainText(
      `Leads${all[1] ?? 'no total'}`,
    );
    await expect(page.getByText('The file is saved in your downloads.')).toBeVisible();

    // Under More: the orders and their value by source and campaign together.
    const second = page.waitForEvent('download');
    await page.getByRole('button', { name: 'More for this report' }).click();
    await page.getByRole('menuitem', { name: 'Download orders by campaign' }).click();
    const orders = await readFile(await (await second).path(), 'utf8');
    expect(orders.split('\r\n')[0]).toBe(
      'Source,Campaign,Leads,Leads that ordered,Orders confirmed,Value of orders',
    );

    await page.goto('/admin/activity');
    await expect(page.getByRole('heading', { name: 'Activity log', level: 1 })).toBeVisible();
    await (
      await hydrated(page.getByLabel('What happened'))
    ).selectOption({ label: 'Report downloaded' });
    await page.getByRole('button', { name: 'Show', exact: true }).click();
    const view = dataGrid(page, 'Activity log')
      .getByRole('button', { name: /Report downloaded/ })
      .first();
    await expect(view).toBeVisible({ timeout: 30_000 });
    await view.click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByText('Rows in the file')).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('tell the orders of the leads apart from the orders confirmed, which are those of Home', async ({
    page,
  }) => {
    // Other journeys confirm orders of this company meanwhile, so the two are read again until none
    // came between them.
    await expect(async () => {
      await page.goto('/home?view=figures');
      const home = tableOrCards(page, 'Quotes and orders by company');
      const line = await rowOf(home, 'Shakti Supreme').first().innerText();
      const value = /₹[\d,.]+/.exec(line)?.[0] ?? 'no value';
      await page.goto('/reports/funnel?company=1');
      await opened(page);
      await expect(
        page.getByText('Orders from these leads', { exact: true }).first(),
      ).toBeVisible();
      await expect(
        page.getByText(/^These are the orders of the leads that came in during these days/),
      ).toContainText(`worth ${value} were confirmed in these days.`, {
        timeout: 1_000,
      });
    }).toPass({ timeout: 60_000 });
    await page.getByRole('link', { name: 'See the orders confirmed in these days' }).click();
    await expect(
      page.getByRole('heading', { name: 'Time to deliver orders', level: 1 }),
    ).toBeVisible();
    await expect(page).toHaveURL(/company=1/);
  });

  test('keep every figure in sight in half a window, and their words whole with large text', async ({
    page,
  }) => {
    test.skip(projectName() !== 'desktop-light', 'The widths are set here, whatever the project.');
    await page.setViewportSize({ width: 820, height: 900 });
    // Where the table would be cut at the side, its lines open to every figure instead.
    for (const [address, name] of [
      [`/reports/funnel?${WEEK}`, `${LEADS}, in figures`],
      [`/reports/job-cost-variance?company=1&view=segment`, 'Jobs added up by business line'],
      ['/reports/fulfilment?company=1&period=last_3_months', 'Time to deliver orders, in figures'],
    ] as const) {
      await page.goto(address);
      await opened(page);
      const list = dataGrid(page, name);
      await expect(list).toHaveRole('list');
      const row = list.getByRole('listitem').last();
      await row.locator('summary').click();
      const figure = row.getByText(/^(Value of orders from these leads|Margin|Oldest open, days)$/);
      await figure.scrollIntoViewIfNeeded();
      await expect(figure).toBeInViewport({ ratio: 1 });
      await expectNoAxeViolations(page);
    }
    // A report's name beside the kind of its dates while there is room, and over it when not.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/reports');
    const name = page.getByText('Orders waiting for stock', { exact: true });
    await expect(name).toBeVisible();
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    expect(
      await name.evaluate((el) => {
        const words = document.createRange();
        words.selectNodeContents(el);
        return new Set([...words.getClientRects()].map((at) => Math.round(at.top))).size;
      }),
    ).toBe(1);
  });

  test('of the stock show what they are opened for at every width, and a side with more of the table says so', async ({
    page,
  }) => {
    test.skip(projectName() !== 'desktop-light', 'The widths are set here, whatever the project.');
    const free = page.getByRole('columnheader', { name: 'Free', exact: true });
    const last = page.getByRole('columnheader', { name: 'In quarantine', exact: true });
    for (const [address, figure] of [
      ['stock-on-hand', 'Free'],
      ['ageing', 'Days since'],
      ['movements?reason=adjust_gain&period=last_3_months', 'Quantity'],
      ['backorders', 'Waiting'],
      ['purchase-orders?period=dates&from=2026-04-01&to=2026-04-30', 'Value received'],
    ] as const) {
      await page.setViewportSize({ width: 768, height: 900 });
      await page.goto(`/reports/${address}${address.includes('?') ? '&' : '?'}company=1`);
      const heading = page.getByRole('columnheader', { name: figure, exact: true });
      // Orders waiting for stock may be none when this runs; the others have the seed's rows.
      if (address === 'backorders') {
        const none = page.getByText('No order waits for stock.');
        await expect(heading.or(none).first()).toBeVisible();
        if (await none.isVisible()) continue;
      }
      for (const width of [768, 820, 860, 900, 1024, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(heading, `${figure} at ${String(width)} px`).toBeInViewport({ ratio: 1 });
      }
    }

    // At 820 px the last columns stand out of sight. The side says so, and each way there works.
    await page.setViewportSize({ width: 820, height: 900 });
    await page.goto('/reports/stock-on-hand?company=1');
    const box = page.getByRole('region', { name: 'Stock on hand' });
    const right = page.locator('[data-side="right"]');
    const left = page.locator('[data-side="left"]');
    const start = async () => {
      await box.evaluate((el) => {
        el.scrollLeft = 0;
      });
      await expect(left).toHaveCount(0);
      await expect(right).toBeVisible();
      await expect(last).not.toBeInViewport();
      await expect(free).toBeInViewport({ ratio: 1 });
    };
    await expect(free).toBeVisible();
    await start();
    await expectNoAxeViolations(page);
    // The arrow, as often as there is more; then it goes, and the other side says there is more.
    await expect(async () => {
      if ((await right.count()) > 0) await right.locator('button').click({ timeout: 1_000 });
      await expect(last).toBeInViewport({ ratio: 1, timeout: 1_000 });
      await expect(right).toHaveCount(0, { timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
    await expect(left).toBeVisible();
    // The keyboard: the table is a stop of its own, and the arrow keys slide it.
    await start();
    await box.focus();
    for (let i = 0; i < 30; i += 1) await page.keyboard.press('ArrowRight');
    await expect(last).toBeInViewport({ ratio: 1 });
    await expect(right).toHaveCount(0);
    // A finger, dragged from the table's right side to its left.
    await start();
    const at = await box.boundingBox();
    if (at === null) throw new Error('The table has no place on the page.');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: x === undefined ? [] : [{ x, y: at.y + 60 }],
      });
    await finger('touchStart', at.x + at.width - 40);
    for (let x = at.x + at.width - 60; x > at.x + 20; x -= 20) await finger('touchMove', x);
    await finger('touchEnd');
    await expect(last).toBeInViewport({ ratio: 1 });
    await expect(right).toHaveCount(0);
  });

  test('say beside the date what is wrong with it, and take the cursor there', async ({ page }) => {
    await page.goto('/reports/funnel?company=1&from=2024-10-01&to=2025-12-23');
    const wrong = 'A report covers one year at most. Choose a start date from 23-12-2024.';
    await expect(page.getByText(wrong).filter({ visible: true })).toBeVisible();
    await expect(
      page.getByText('The figures appear here as soon as the dates are right.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Download file' })).toHaveCount(0);
    const row = await choices(page);
    const from = await hydrated(row.getByLabel('From', { exact: true }));
    await expect(from).toBeFocused();
    await expect(from).toHaveAccessibleDescription(new RegExp('A report covers one year at most'));
    await expectNoAxeViolations(page);
    await snap(page, 'reports-wrong-date');

    // A last date before the first is the last one's to mend.
    await from.fill('24-12-2025');
    await expect(
      row
        .getByText('The last date is before the first. Choose a date from 24-12-2025.')
        .filter({ visible: true }),
    ).toBeVisible();
    await expect(row.getByLabel('To', { exact: true })).toBeFocused();

    // A date that does not exist is said at once; a whole pair shows its figures at once.
    await from.fill('31-02-2025');
    await expect(row.getByText('Enter the date as DD-MM-YYYY.')).toBeVisible();
    await from.fill('01-12-2025');
    await expect(page).toHaveURL(/from=2025-12-01/);
    await done(page);
    await opened(page);
    await expect(page.getByText('Set beside 08-11-2025 to 30-11-2025.')).toBeVisible();
  });

  test('keep their figures with no signal, and change once there is one', async ({
    page,
    context,
  }) => {
    await page.goto(`/reports/funnel?${WEEK}`);
    await opened(page);
    const row = await choices(page);
    const lines = await hydrated(row.getByRole('combobox', { name: 'Business line' }));
    // The kit fetches what shows a toast once the page is idle; with no signal it could not come.
    await expect(page.locator('section[aria-label^="Notifications"]')).toBeAttached();
    await context.setOffline(true);
    await lines.selectOption('farmer_pumps');
    await expect(
      page.getByText('There is no internet connection, so the figures stay as they are.', {
        exact: false,
      }),
    ).toBeVisible();
    await expect(lines).toHaveValue('');
    await expect(page.locator('[data-report-answer]')).toBeVisible();
    // A tab beside the choices keeps the page as they do.
    await done(page);
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    const caller = await hydrated(page.getByRole('link', { name: 'Caller', exact: true }));
    await caller.click();
    await expect(
      page.getByText('There is no internet connection, so the figures stay as they are.', {
        exact: false,
      }),
    ).toBeVisible();
    await expect(page.locator('[data-report-answer]')).toBeVisible();
    await expect(page).not.toHaveURL(/group=caller/);
    await context.setOffline(false);
    await caller.click();
    await expect(page).toHaveURL(/group=caller/);
    await (
      await choices(page)
    )
      .getByRole('combobox', { name: 'Business line' })
      .selectOption('farmer_pumps');
    await expect(page).toHaveURL(/segment=farmer_pumps/);
    await done(page);
    await opened(page);
  });

  test('are found at their old addresses, with the choices of the link', async ({ page }) => {
    await page.goto(`/reports/ad_roi?company=1&from=2025-07-01&to=2025-07-31`);
    await expect(page).toHaveURL(
      /\/reports\/funnel\?company=1&from=2025-07-01&to=2025-07-31&group=campaign$/,
    );
    await expect(page.getByRole('link', { name: 'Campaign', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByRole('main')).toContainText('01-07-2025 to 31-07-2025');
    await page.goto('/inventory/reports');
    await expect(page).toHaveURL(/\/reports$/);
    await page.goto('/inventory/reports/ageing?company=1&noMovement=1');
    await expect(page).toHaveURL(/\/reports\/ageing\?company=1&noMovement=1$/);
    await expect(
      page.getByRole('heading', { name: 'Stock that has not moved', level: 1 }),
    ).toBeVisible();
  });

  test('time the steps of one kind of project in the order of the work', async ({ page }) => {
    await page.goto(`/reports/project_cycle?${WEEK}`);
    await opened(page);
    await expect(
      page.getByRole('heading', { name: 'Days for each project step', level: 1 }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'reports-project-steps');

    // Who waits at a step opens the projects that do.
    await page.goto('/reports/project_cycle?company=1');
    await opened(page);
    const steps = dataGrid(page, 'Days for each project step, in figures');
    const waiting = steps.getByRole('link', { name: /^[\d,]+ projects?$/ }).first();
    await expect(waiting).toBeVisible();
    await waiting.click();
    await expect(page).toHaveURL(/\/projects\?company=1&segment=farmer_pumps&step=\w+$/);
    await expect(page.getByRole('heading', { name: 'Projects', level: 1 })).toBeVisible();
    // The view that lists every project going on, not only those that need somebody.
    await expect(page.getByRole('link', { name: /^Going on/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});

test.describe('as a Sales Team Lead, where leads and orders come from', () => {
  test.use(signedInAs('teamLead'));

  test('counts only the team’s leads', async ({ page }) => {
    // The last 31 days in India, which hold the seed's leads of the team (Kavita Saini, the
    // tele-caller's, and Pooja Gurjar, the team lead's), made on the fresh database of the run.
    const now = new Date(Date.now() + 330 * 60_000);
    const from = new Date(now.getTime() - 30 * 86_400_000).toISOString().slice(0, 10);
    await page.goto(`/reports/funnel?company=1&group=caller&from=${from}&to=${today()}`);
    await opened(page);
    const table = dataGrid(page, `${LEADS}, in figures`);
    // Every caller of the rows is one of the team; nobody else's leads are counted.
    const callers = await table
      .locator('tbody th')
      .or(table.locator('li .phone-name'))
      .allInnerTexts();
    const people = callers.map((name) => name.trim()).filter((name) => name !== 'All');
    expect(people.length).toBeGreaterThan(0);
    for (const caller of people) expect(caller).toMatch(TEAM);
    // Home shows a team lead no count of the orders confirmed, so neither does the page.
    await expect(
      page.getByText(/^These are the orders of the leads that came in during these days/),
    ).toBeVisible();
    await expect(page.getByText(/confirmed in these days/)).toHaveCount(0);
    await expect(page.getByRole('link', { name: /^See the orders confirmed/ })).toHaveCount(0);
    // Callers have no orders of their own, so there is no column of their value.
    await expect(table.getByText('Value of orders')).toHaveCount(0);
    // A team lead reads no project steps, so the library does not list them.
    await page.goto('/reports');
    await expect(listed(page, LEADS)).toBeVisible();
    await expect(listed(page, 'Days for each project step')).toHaveCount(0);
    // Eight reports or fewer need no search.
    await expect(page.getByRole('searchbox', { name: 'Find a report' })).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});

test.describe('as the General Manager', () => {
  test.use(signedInAs('gm'));

  test('is told of no stock value and no job costs', async ({ page }) => {
    await page.goto('/reports');
    await expect(listed(page, 'Quotes to orders')).toBeVisible();
    await expect(listed(page, 'Stock value')).toHaveCount(0);
    await expect(listed(page, 'Job costs against budget')).toHaveCount(0);
    // Nor in what the browser was sent, but for the styles, whose margins are of another kind.
    const sent = (await page.content()).replaceAll(/<style.*?<\/style>/gs, '');
    expect(/.{0,60}(?:margin|job costs? against).{0,60}/i.exec(sent)?.[0]).toBeUndefined();
    await expectNoAxeViolations(page);
  });

  test('opens the quotes, the time to deliver and the customer loans', async ({ page }) => {
    for (const name of ['Quotes to orders', 'Time to deliver orders', 'Customer loans']) {
      await page.goto('/reports');
      await (await hydrated(listed(page, name))).click();
      await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
      await opened(page);
      await expect(page.getByText(/margin|profit/i)).toHaveCount(0);
      await expectNoAxeViolations(page);
    }
  });

  test('opens the subsidy applications by stage, and the days for each approval (J4)', async ({
    page,
  }) => {
    // The subsidy journeys' flows of company 1 (e2e/setup/subsidy.ts) are opened on the run's day,
    // and those journeys move them on: the rows are read, never counted here.
    await page.goto('/reports/subsidy_status?company=1');
    await expect(
      page.getByRole('heading', { name: 'Subsidy applications', level: 1 }),
    ).toBeVisible();
    await opened(page);
    await expect(dataGrid(page, 'Subsidy applications, in figures')).toBeVisible();
    // How things stand now has nothing beside it.
    await expect(page.getByText(/Set beside/)).toHaveCount(0);
    await expectNoAxeViolations(page);
    // The choices only: the stages' rows change as the subsidy journeys move their flows.
    await snap(page, 'reports-subsidy', { element: page.getByRole('group', { name: CHOICES }) });

    // PM Surya Ghar's projects have approvals in place of steps.
    await page.goto('/reports/project_cycle?company=1&kind=surya_ghar');
    await opened(page);
    const approvals = dataGrid(page, 'Days for each approval');
    await expect(approvals.getByText('Portal registration').first()).toBeVisible();
    await expect(dataGrid(page, 'Days for each project step, in figures')).toHaveCount(0);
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

for (const [role, label] of [
  ['inventoryManager', 'the Inventory Manager'],
  ['storeManager', 'the Store Manager'],
] as const) {
  test.describe(`as ${label}, the library`, () => {
    test.use(signedInAs(role));

    test('holds the five stock reports, which tell of no price', async ({ page }) => {
      await page.goto('/reports');
      await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(5);
      await expectNoAxeViolations(page);
      for (const name of [
        'Stock on hand',
        'Orders waiting for stock',
        'Stock that has not moved',
        'Stock movements',
        'Purchase orders and receipts',
      ]) {
        await page.goto('/reports');
        await (await hydrated(listed(page, name))).click();
        await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
        await expect(
          // With no filter set, an empty report says what is not there.
          dataGrid(page, name).or(
            page.getByText(
              /^(No stock is recorded here yet|No order waits for stock|No stock moved in these days|No purchase orders in these days)\.$/,
            ),
          ),
        ).toBeVisible();
        // A report with nothing to choose shows no row of choices, nor a button without words.
        await expect(page.getByRole('group', { name: CHOICES })).toHaveCount(
          name === 'Orders waiting for stock' ? 0 : 1,
        );
        // Neither on the page nor in what the browser was sent.
        expect(await page.content(), name).not.toMatch(/₹|grandTotal|"value(In|Out)?":/);
      }
      // No other report opens by its address.
      for (const slug of ['funnel', 'loan_status', 'fulfilment', 'job-cost-variance']) {
        await page.goto(`/reports/${slug}?company=1`);
        await expect(
          page.getByRole('heading', { name: /^We couldn[’']t find this screen$/ }),
        ).toBeVisible();
      }
    });
  });
}

test.describe('as a Tele-caller, the library', () => {
  test.use(signedInAs('teleCaller'));

  test('says whose the reports are and leads home, and opens no report', async ({ page }) => {
    await page.goto('/reports');
    await expect(
      page.getByText('Reports are for managers. Your own figures are on Home.'),
    ).toBeVisible();
    await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.getByRole('main').getByRole('link', { name: 'Go to Home' }).click();
    await expect(page).toHaveURL(/\/home/);
    for (const slug of ['funnel', 'stock-on-hand', 'job-cost-variance']) {
      await page.goto(`/reports/${slug}`);
      await expect(
        page.getByRole('heading', { name: /^We couldn[’']t find this screen$/ }),
      ).toBeVisible();
    }
  });
});

test.describe('as the Store Manager, a report that does not open', () => {
  test.use(signedInAs('storeManager'));

  test('keeps its choices, offers to try again, and opens once one is made', async ({ page }) => {
    // A place in the list that the report never gave: the read refuses it.
    await page.goto('/reports/stock-on-hand?cursor=bm90IGEgcGxhY2U');
    await expect(page.getByRole('heading', { name: 'Stock on hand', level: 1 })).toBeVisible();
    await expect(page.getByText('This report did not open')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'reports-failed');
    await (await hydrated(page.getByRole('button', { name: 'Try again' }))).click();
    await expect(page.getByText('This report did not open')).toBeVisible();

    const row = await choices(page);
    await row.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Cable' });
    await expect(page).toHaveURL(/category=cable$/);
    await done(page);
    await expect(dataGrid(page, 'Stock on hand')).toBeVisible();
    await expect(page.getByText('This report did not open')).toHaveCount(0);
  });
});

test.describe('as Accounts, the stock valuation', () => {
  test.use(signedInAs('accounts'));

  test('is in the library and its page offers the download', async ({ page }) => {
    await page.goto('/reports');
    await (await hydrated(listed(page, 'Stock value'))).click();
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
