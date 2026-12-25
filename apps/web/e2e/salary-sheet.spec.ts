import { readFile } from 'node:fs/promises';
import type { Browser, Locator, Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  savedMessagesGone,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { journeyDays, journeyMonth, SALARY_SHEET_JOURNEY, shownDate } from './support/salary-sheet';
import { storageStatePath, type SignedInRole } from './support/users';

// HR4 the monthly export for the CA (docs/03-roadmap-appendix/phase5.md §9.1, PRD HR-04). The seed
// (`e2e/setup/salary-sheet.ts`) gives each project a company and a past month of its own, with a
// person on the staff list from its first day: one late day, a day of paid leave, a day of unpaid
// leave, a holiday of the company, a correction of an absent day waiting for HR, a released
// incentive and a claim paid in the month's run. In order: the HR Admin checks the month (the
// person once, with the seeded figures) and makes the sheet, then downloads its file; Accounts of
// the company (the Executive where the journeys have no Accounts) downloads the same version; HR
// approves the correction, checks again, sees the person changed and makes version 2 with a
// reason, then cancels the day of paid leave and opens the month from the answer, which names the
// person again; a Sales Lead has no menu entry and is shown the not-found screen. The figures inside the
// file are the suites' (salary-sheet-file.test.ts, salary-sheets.test.ts), not the journey's.

test.describe.configure({ mode: 'serial' });

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** This project's company, month, days and person. */
function journey() {
  const j = SALARY_SHEET_JOURNEY[projectName()];
  const month = journeyMonth(j.monthsBack);
  const [year = '', mon = '1'] = month.split('-');
  return {
    ...j,
    month,
    label: `${MONTH_NAMES[Number(mon) - 1] ?? ''} ${year}`,
    days: journeyDays(month),
  };
}

const notFound = (page: Page) =>
  page
    .getByRole('heading', { name: 'We couldn’t find this screen' })
    .or(page.getByRole('heading', { name: "We couldn't find this screen" }));

/** Another person's page in the same browser, signed in as that role. */
async function asRole(browser: Browser, role: SignedInRole): Promise<Page> {
  const context = await browser.newContext({ storageState: storageStatePath(role) });
  return context.newPage();
}

/** The value a row shows under a column: a table cell on wider screens, a card's field on a phone. */
async function figure(grid: Locator, row: Locator, column: string): Promise<Locator> {
  const tag = await grid.evaluate((el) => el.tagName);
  if (tag === 'TABLE') {
    const headers = await grid.getByRole('columnheader').allInnerTexts();
    const index = headers.findIndex((h) => h.trim() === column);
    expect(index, column).toBeGreaterThanOrEqual(0);
    return row.locator('th, td').nth(index);
  }
  return row.locator(`dt:text-is("${column}") + dd`);
}

/** The month's page for this project's company. */
async function openMonth(page: Page, check = false): Promise<void> {
  const j = journey();
  await page.goto(
    `/hr/salary-sheets/${j.month}?company=${String(j.entityId)}${check ? '&check=1' : ''}`,
  );
  await expect(
    page.getByRole('heading', { name: `Salary sheet for ${j.label}`, level: 1 }),
  ).toBeVisible();
}

/** Downloads `version` from the month's versions and checks its name and that it is a workbook. */
async function downloadVersion(page: Page, version: number): Promise<void> {
  const j = journey();
  const versions = dataGrid(page, `The versions made for ${j.label}, newest first`);
  const row = rowOf(versions, `Version ${String(version)}`);
  const download = page.waitForEvent('download');
  await row.getByRole('link', { name: `Download version ${String(version)}` }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(
    `${j.company} salary inputs ${j.label} version ${String(version)}.xlsx`,
  );
  const bytes = await readFile(await file.path());
  // An .xlsx workbook is a zip archive: it begins with "PK".
  expect(bytes.subarray(0, 2).toString('latin1')).toBe('PK');
}

test.describe('the salary sheet for the CA', () => {
  test.use(signedInAs('hrAdmin'));

  test('the HR Admin checks the month, makes the sheet and downloads it', async ({ page }) => {
    const j = journey();
    await page.goto('/hr/salary-sheets');
    await expect(
      page.getByRole('heading', { name: 'Salary sheet for the CA', level: 1 }),
    ).toBeVisible();
    await (
      await hydrated(page.getByLabel('Company', { exact: true }))
    ).selectOption({
      label: j.company,
    });
    await page.getByRole('button', { name: 'Show', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`company=${String(j.entityId)}`));
    const months = dataGrid(page, "The company's months, newest first");
    const monthRow = rowOf(months, j.label);
    await expect(monthRow).toContainText('Not made yet');
    // A month without a sheet offers to make it from the list too.
    await expect(
      monthRow.getByRole('button', { name: `Make the sheet for ${j.label}` }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    // The month's row; the list's length and the month's name move with the clock.
    await snap(page, 'salary-sheet-months', {
      element: monthRow,
      mask: [monthRow.getByRole('link')],
    });
    await rowOf(months, j.label).getByRole('link', { name: j.label }).click();
    await expect(
      page.getByRole('heading', { name: `Salary sheet for ${j.label}`, level: 1 }),
    ).toBeVisible();
    await expect(page.getByText('No sheet made for this month yet.')).toBeVisible();

    await page.getByRole('link', { name: 'Check the month' }).click();
    await expect(page).toHaveURL(/check=1/);
    await expect(
      page.getByText(/corrections? of a day (is|are) still waiting for a decision\./),
    ).toBeVisible();
    const people = dataGrid(page, `Each person's figures for ${j.label}`);
    const row = rowOf(people, j.person);
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(`Joined on ${shownDate(j.days.first)}`);
    for (const [column, value] of [
      ['Late', '1'],
      ['Paid leave', '1'],
      ['Unpaid leave', '1'],
      ['Holidays', '1'],
      ['Present', '1'],
      ['Incentives', '₹1,500.00'],
      ['Claims paid', '1'],
      ['Amount reimbursed', '₹750.00'],
    ] as const) {
      await expect(await figure(people, row, column), column).toHaveText(value);
    }
    await expectNoAxeViolations(page);
    // The person's figures; the joining day and the counts that follow the month's length (its
    // working days, Sundays and the days absent) move with the clock.
    await snap(page, 'salary-sheet-check-person', {
      element: row,
      mask: [
        row.getByText(/^Joined on /),
        await figure(people, row, 'Working days'),
        await figure(people, row, 'Absent'),
        await figure(people, row, 'Weekly days off'),
      ],
    });

    await (await hydrated(page.getByRole('button', { name: 'Make the sheet' }))).click();
    const dialog = page.getByRole('dialog', { name: `Make the sheet for ${j.label}` });
    await expect(dialog).toBeVisible();
    await expectNoAxeViolations(page);
    // The month's name moves with the clock.
    await snap(page, 'salary-sheet-make-dialog', {
      element: dialog,
      mask: [dialog.getByRole('heading')],
    });
    await dialog.getByRole('button', { name: 'Make the sheet' }).click();
    await expect(page.getByText('Version 1 is made and its file is stored.')).toBeVisible();

    const versions = dataGrid(page, `The versions made for ${j.label}, newest first`);
    await expect(rowOf(versions, 'Version 1')).toContainText('First version');
    await expectNoAxeViolations(page);
    await savedMessagesGone(page);
    await snap(page, 'salary-sheet-versions', {
      element: page.getByRole('region', { name: 'Versions', exact: true }),
      // The day and time it was made, and the month, move with the clock.
      mask: [page.getByRole('region', { name: 'Versions', exact: true }).getByText(/\b20\d\d\b/)],
    });
    await downloadVersion(page, 1);
  });

  test('Accounts open the same month and download the same version', async ({ browser }) => {
    const j = journey();
    const page = await asRole(browser, j.downloader);
    await openMonth(page);
    await expect(
      rowOf(dataGrid(page, `The versions made for ${j.label}, newest first`), 'Version 1'),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await downloadVersion(page, 1);
    await page.context().close();
  });

  test('HR approves the correction, sees the person changed and makes version 2', async ({
    page,
  }) => {
    const j = journey();
    const reason = `A correction of ${shownDate(j.days.corrected)} approved after the sheet`;
    await page.goto(`/hr/attendance/team?company=${String(j.entityId)}`);
    await expect(page.getByRole('heading', { name: 'Attendance', level: 1 })).toBeVisible();
    const request = rowOf(dataGrid(page, 'What waits for you, oldest first'), j.person).filter({
      hasText: shownDate(j.days.corrected),
    });
    await (await hydrated(request.getByRole('button', { name: /^Accept / }))).click();
    const question = page.getByRole('alertdialog');
    await expect(question).toContainText(`for ${j.person}?`);
    await question.getByRole('button', { name: 'Accept' }).click();
    await expect(page.getByText('Accepted. The day now counts with it.')).toBeVisible();

    await openMonth(page, true);
    const people = dataGrid(page, `Each person's figures for ${j.label}`);
    const row = rowOf(people, j.person);
    await expect(row).toContainText('Changed since version 1');
    await expect(await figure(people, row, 'Present'), 'Present').toHaveText('2');
    await expectNoAxeViolations(page);

    await (await hydrated(page.getByRole('button', { name: 'Make version 2' }))).click();
    const dialog = page.getByRole('dialog', { name: `Make version 2 for ${j.label}` });
    await dialog.getByLabel('What changed').fill(reason);
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Make the sheet' }).click();
    await expect(page.getByText('Version 2 is made and its file is stored.')).toBeVisible();
    const versions = dataGrid(page, `The versions made for ${j.label}, newest first`);
    await expect(rowOf(versions, 'Version 2')).toContainText(reason);
    await expect(rowOf(versions, 'Version 1')).toBeVisible();
    await downloadVersion(page, 2);
  });

  test('HR cancels the paid leave, is told of the sheet and opens the month, which names the person', async ({
    page,
  }) => {
    const j = journey();
    const day = shownDate(j.days.paidLeave);
    await page.goto('/hr/people');
    await (await hydrated(page.getByLabel('Search by name'))).fill(j.person);
    await rowOf(dataGrid(page, 'Staff'), j.person).getByRole('link', { name: j.person }).click();
    await (await hydrated(page.getByRole('button', { name: `Cancel leave from ${day}` }))).click();
    const dialog = page.getByRole('dialog', { name: `Cancel ${j.person}'s leave` });
    // One day of leave: there is no part of it to keep.
    await expect(dialog.getByRole('radio')).toHaveCount(0);
    await expect(dialog).toContainText('Days given back: 1 day.');
    await expect(dialog).toContainText(`The salary sheet is already made for ${j.label}`);
    await dialog.getByLabel('Why').fill('Came to work that day');
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Cancel leave' }).click();
    const done = page.getByRole('dialog', { name: 'Leave cancelled' });
    await expect(done).toContainText('The salary sheet of these months is already made');
    await expectNoAxeViolations(page);
    // The month's name moves with the clock.
    await snap(page, 'leave-cancelled-sheets-dialog', {
      element: done,
      mask: [done.getByRole('link')],
    });
    await done.getByRole('link', { name: j.label }).click();

    await expect(page).toHaveURL(new RegExp(`/hr/salary-sheets/${j.month}\\?.*check=1`));
    const people = dataGrid(page, `Each person's figures for ${j.label}`);
    const row = rowOf(people, j.person);
    await expect(row).toContainText('Changed since version 2');
    await expect(await figure(people, row, 'Paid leave'), 'Paid leave').toHaveText('0');
  });
});

test.describe('a Sales Lead', () => {
  test.use(signedInAs('teamLead'));

  test('has no Salary sheet for the CA and is shown the not-found screen', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Salary sheet for the CA', exact: true }),
    ).toHaveCount(0);
    await page.goto('/hr/salary-sheets');
    await expect(notFound(page)).toBeVisible();
    await expectNoAxeViolations(page);
  });
});
