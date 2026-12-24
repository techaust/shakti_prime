import { readFile } from 'node:fs/promises';
import type { Browser, Page } from '@playwright/test';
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

/** The month's page for this project's company. */
async function openMonth(page: Page): Promise<void> {
  const j = journey();
  await page.goto(`/hr/salary-sheets/${j.month}?company=${String(j.entityId)}`);
  await expect(page.getByRole('heading', { name: j.label, level: 1 })).toBeVisible();
}

const people = (page: Page) => dataGrid(page, `${journey().label}, person by person`);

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
    await expect(page.getByRole('heading', { name: 'Salary sheets', level: 1 })).toBeVisible();
    await (
      await hydrated(page.getByLabel('Company', { exact: true }))
    ).selectOption({ label: j.company });
    await expect(page).toHaveURL(new RegExp(`company=${String(j.entityId)}`));
    // The month due stands first, with what waits; this one is among those before it.
    await expect(page.getByRole('link', { name: 'Check the month' })).toBeVisible();
    const row = rowOf(dataGrid(page, 'Earlier months, the newest first'), j.label);
    await expect(row).toContainText('Not made yet');
    await expectNoAxeViolations(page);
    // The month's row; the list's length and the month's name move with the clock.
    await snap(page, 'salary-sheet-months', {
      element: row,
      mask: [row.getByRole('link', { name: j.label, exact: true })],
    });
    await row.getByRole('link', { name: `Open ${j.label}` }).click();
    await expect(page.getByRole('heading', { name: j.label, level: 1 })).toBeVisible();
    await expect(page.getByText('No sheet is made for this month yet.')).toBeVisible();

    // What to look at first, by name, with the way to settle it.
    const first = page.getByRole('list', { name: 'What to look at before the sheet is made' });
    await expect(first).toContainText(`A correction ${j.person} asked for waits`);
    await expect(
      first.getByRole('link', { name: `Decide on the correction for ${j.person}` }),
    ).toBeVisible();
    const person = rowOf(people(page), j.person);
    await expect(person).toHaveCount(1);
    for (const said of [
      `Joined on ${shownDate(j.days.first)}`,
      '1 late day',
      '1 holiday',
      '1 day of paid leave',
      '1 day of unpaid leave',
      '₹1,500.00',
      '₹750.00',
      '1 claim',
    ]) {
      await expect(person, said).toContainText(said);
    }
    await expectNoAxeViolations(page);
    // The person's figures; the joining day and the counts that follow the month's length (its
    // working days, Sundays and the days absent) move with the clock.
    await snap(page, 'salary-sheet-check-person', {
      element: person,
      mask: [
        person.getByText(/Joined on /),
        person.getByText(/working days/),
        person.getByText(/absent/),
      ],
    });

    await (await hydrated(page.getByRole('button', { name: 'Make the sheet' }))).click();
    const question = page.getByRole('alertdialog', { name: `Make the sheet for ${j.label}?` });
    // Whom and what the sheet takes, and what is still open: the correction that waits.
    await expect(question).toContainText(
      /\d+ (person|people), ₹[\d,.]+ of incentives released and ₹[\d,.]+ of paid claims\. \d+ things? (is|are) still open\./,
    );
    await expectNoAxeViolations(page);
    // The month's name moves with the clock.
    await snap(page, 'salary-sheet-make-dialog', {
      element: question,
      mask: [question.getByRole('heading')],
    });
    await question.getByRole('button', { name: 'Make the sheet' }).click();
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

  test('nobody else is given the sheet, whatever its address', async ({ page, browser }) => {
    const j = journey();
    await openMonth(page);
    const link = page.getByRole('link', { name: 'Download version 1' }).filter({ visible: true });
    const file = (await link.getAttribute('href')) ?? '';
    expect((await page.request.get(file)).status()).toBe(200);
    // Accounts is of company 1 alone, and the team lead of companies 1 and 2.
    for (const role of [
      'gm',
      'journeyManager',
      'accounts',
      'teamLead',
      'teleCaller',
      'inventoryManager',
    ] as const) {
      const other = await browser.newContext({ storageState: storageStatePath(role) });
      const answer = await other.request.get(new URL(file, page.url()).href);
      expect(answer.status(), role).toBe(404);
      expect(await answer.text(), role).not.toContain(j.person);
      await other.close();
    }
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

    await openMonth(page);
    const row = rowOf(people(page), j.person);
    await expect(row).toContainText('Changed since version 1');
    await expect(page.getByText('1 person has changed since version 1')).toBeVisible();
    await expectNoAxeViolations(page);

    await (await hydrated(page.getByRole('button', { name: 'Make version 2' }))).click();
    const make = page.getByRole('alertdialog', { name: `Make version 2 for ${j.label}?` });
    // The CA reads why, so a word that says nothing is not enough.
    await make.getByLabel('What changed').fill('ab');
    await make.getByRole('button', { name: 'Make the sheet' }).click();
    await expect(make.getByText('Write what changed in 3 to 300 characters.')).toBeVisible();
    await make.getByLabel('What changed').fill(reason);
    await expectNoAxeViolations(page);
    await make.getByRole('button', { name: 'Make the sheet' }).click();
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
    await (
      await hydrated(page.getByRole('searchbox', { name: 'Find a person by name' }))
    ).fill(j.person);
    await rowOf(dataGrid(page, 'Everyone who works here'), j.person)
      .getByRole('link', { name: j.person })
      .click();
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

    await expect(page).toHaveURL(new RegExp(`/hr/salary-sheets/${j.month}`));
    const row = rowOf(people(page), j.person);
    await expect(row).toContainText('Changed since version 2');
    await expect(row).toContainText('1 day of unpaid leave');
    await expect(row).not.toContainText('1 day of paid leave');
  });
});

test.describe('a Sales Lead', () => {
  test.use(signedInAs('teamLead'));

  test('has no Salary sheets and is shown the not-found screen', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Salary sheets', exact: true })).toHaveCount(0);
    await page.goto('/hr/salary-sheets');
    await expect(notFound(page)).toBeVisible();
    await expectNoAxeViolations(page);
  });
});
