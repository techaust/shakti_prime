import type { Browser, Page } from '@playwright/test';
import { ATTENDANCE_JOURNEY as J } from './support/attendance';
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
import { HR_JOURNEY, seededUsers, storageStatePath, type SignedInRole } from './support/users';

// HR2 attendance review and regularisation (docs/03-roadmap-appendix/phase5.md §7.4, PRD HR-01).
// The seed (`e2e/setup/attendance.ts`) gives the HR journeys' asker, Neha, on recent past days of
// each project's own: a late day, an absent day and a check-in away from the office waiting for
// review; and her team lead a check-in of his own waiting on that day, sent with no place. In order: she sees the three
// days on her month and asks to correct the absent one; her team lead accepts it and her check-in, with
// no photo shown him and no decision on his own; she sees the day present, corrected; HR turns
// down a second request with a reason, which she reads; HR adds an office in HR › Offices and
// archives it; a Field Engineer has no Attendance of others and is shown the not-found screen. Each
// run's reasons and office carry a word of their own.

test.describe.configure({ mode: 'serial' });

const ASKER = HR_JOURNEY.asker.name;
const LEAD = HR_JOURNEY.lead.name;

/** `YYYY-MM-DD` as the screens write it, DD-MM-YYYY. */
function dmy(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d ?? ''}-${m ?? ''}-${y ?? ''}`;
}

/** Another person's page in the same browser, signed in as that role. */
async function asRole(browser: Browser, role: SignedInRole): Promise<Page> {
  const context = await browser.newContext({ storageState: storageStatePath(role) });
  return context.newPage();
}

const notFound = (page: Page) =>
  page
    .getByRole('heading', { name: 'We couldn’t find this screen' })
    .or(page.getByRole('heading', { name: "We couldn't find this screen" }));

/** The weekday and the day, "Fri 18-12-2026", or "Friday 18-12-2026" in full. */
function named(iso: string, weekday: 'short' | 'long' = 'short'): string {
  const day = new Date(`${iso}T00:00:00Z`);
  return `${day.toLocaleDateString('en-GB', { weekday, timeZone: 'UTC' })} ${dmy(iso)}`;
}

/** Her month in My work, with `day` chosen on it: its button and the box of its times. */
async function myDay(page: Page, day: string) {
  await page.goto(`/my-work/attendance?month=${day.slice(0, 7)}`);
  await expect(page.getByRole('heading', { name: 'My work', level: 1 })).toBeVisible();
  const square = page.getByRole('button', { name: new RegExp(`^${named(day, 'long')}, `) });
  await (await hydrated(square)).click();
  await expect(square).toHaveAttribute('aria-pressed', 'true');
  return { square, times: page.getByRole('region', { name: named(day, 'long'), exact: true }) };
}

/** What waits in Attendance of company 1. */
const QUEUE = 'What waits for you, oldest first';
async function openQueue(page: Page) {
  await page.goto(`/hr/attendance/team?company=${String(J.entityId)}`);
  await expect(page.getByRole('heading', { name: 'Attendance', level: 1 })).toBeVisible();
  return dataGrid(page, QUEUE);
}

/** Asks to correct `day` with the times and a reason. */
async function askToCorrect(page: Page, day: string, times: [string, string], reason: string) {
  const { times: box } = await myDay(page, day);
  await box.getByRole('button', { name: `Correct ${named(day, 'long')}` }).click();
  const dialog = page.getByRole('dialog', { name: `Correct ${named(day, 'long')}` });
  await dialog.getByLabel('Came in at').fill(times[0]);
  await dialog.getByLabel('Left at').fill(times[1]);
  await dialog.getByLabel('Reason').fill(reason);
  return dialog;
}

test.describe('as a tele-caller, her team lead and HR', () => {
  test.use(signedInAs('teleCaller'));

  test('she asks to correct an absent day, her team lead accepts it and her check-in', async ({
    page,
    browser,
  }, testInfo) => {
    const days = seededUsers().attendance[projectName()];
    const word = String(Date.now()).slice(-8);
    const reason = `Forgot to check in, walk ${word}`;
    // A retry after a flaky step finds the days as the first attempt left them (the absent day
    // asked for or already corrected, her check-in perhaps accepted), and goes on from there.
    const retry = testInfo.retry > 0;

    // Her days: late, absent, and waiting, each as the server decided it.
    await expect((await myDay(page, days.late)).times).toContainText('Late');
    const waiting = await myDay(page, days.waiting);
    await expect(waiting.times).toContainText('away from the office');
    if (!retry) await expect(waiting.times).toContainText('Waits to be accepted');
    const absent = await myDay(page, days.absent);
    const before = (await absent.times.textContent()) ?? '';
    if (!retry) expect(before).toContain('Absent');
    const accepted = before.includes('corrected');
    const asked = accepted || before.includes('waits for an answer');
    await expect(
      page.getByText('seen only by you, HR and the Executive', { exact: false }),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    // Her correction of the absent day: the seed clears the asker's corrections of its days, so
    // there is one at most.
    const mine = () =>
      rowOf(dataGrid(page, 'The corrections you asked for, newest first'), dmy(days.absent));
    if (!asked) {
      // The arrow keys walk the month, and a day still to come is not chosen.
      await absent.square.press('ArrowLeft');
      await expect(absent.square).not.toBeFocused();
      const dialog = await askToCorrect(page, days.absent, ['0930', '18:00'], reason);
      await expect(dialog.getByLabel('Came in at')).toHaveValue('09:30');
      await expectNoAxeViolations(page);
      // The day in the title and the run's word in the reason change with every run.
      await snap(page, 'attendance-ask-dialog', {
        element: dialog,
        mask: [dialog.getByRole('heading'), dialog.getByLabel('Reason')],
      });
      // What is typed is not lost without asking.
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      const question = page.getByRole('dialog', { name: 'Leave without saving?' });
      await question.getByRole('button', { name: 'Keep editing' }).click();
      await expect(dialog.getByLabel('Reason')).toHaveValue(reason);
      await dialog.getByRole('button', { name: 'Ask to correct' }).click();
      await expect(page.getByText('Your correction was sent for an answer.')).toBeVisible();
      await expect(dialog).toHaveCount(0);
      await expect(absent.times).toContainText('Your correction of this day waits for an answer.');
      await expect(mine()).toContainText(word);
      await expect(mine()).toContainText('Waits for an answer');
    }

    // Her team lead decides it and her check-in, with no photo; his own waits for someone else.
    const lead = await asRole(browser, 'teamLead');
    const queue = await openQueue(lead);
    const of = (day: string) => rowOf(queue, dmy(day)).filter({ hasText: ASKER });
    await expect(rowOf(queue, LEAD)).toHaveCount(0);
    if (!retry) {
      await expect(of(days.absent)).toContainText(word);
      await expect(of(days.absent)).toContainText('Asks to count 09:30 to 18:00');
      await expect(of(days.waiting)).toContainText(`Came in at ${J.waitingAt}, 850 metres from`);
    }
    await expectNoAxeViolations(lead);

    if (!accepted) {
      await (await hydrated(of(days.absent).getByRole('link', { name: ASKER }))).click();
      await expect(lead.getByRole('heading', { name: ASKER, level: 1 })).toBeVisible();
      await expect(lead.getByRole('region', { name: 'The day now' })).toContainText('Absent');
      await expect(lead.getByRole('region', { name: 'If you accept' })).toContainText('Present');
      await expect(lead.getByText(reason)).toBeVisible();
      await expectNoAxeViolations(lead);
      const accept = lead.getByRole('button', { name: 'Accept', exact: true });
      await (await hydrated(accept)).click();
      const question = lead.getByRole('alertdialog');
      await expect(question).toContainText(`Correct ${named(days.absent)} for ${ASKER}?`);
      await question.getByRole('button', { name: 'Not now' }).click();
      await expect(accept).toBeFocused();
      await accept.click();
      await question.getByRole('button', { name: 'Accept' }).click();
      await expect(lead.getByText('Accepted. The day now counts with it.')).toBeVisible();
      await expect(lead).toHaveURL(/\/hr\/attendance\/team/);
      await expect(of(days.absent)).toHaveCount(0);
    }
    if (!retry || (await of(days.waiting).count()) > 0) {
      await (await hydrated(of(days.waiting).getByRole('link', { name: ASKER }))).click();
      await expect(lead.getByText('This check-in waits for you')).toBeVisible();
      await expect(lead.getByRole('region', { name: 'Where the phone was' })).toBeVisible();
      await expect(lead.getByRole('region', { name: 'Photo' })).toHaveCount(0);
      await expectNoAxeViolations(lead);
      await openQueue(lead);
      await (
        await hydrated(of(days.waiting).getByRole('button', { name: /^Accept / }))
      ).click();
      await lead.getByRole('alertdialog').getByRole('button', { name: 'Accept' }).click();
      await expect(lead.getByText('Accepted. The day now counts with it.')).toBeVisible();
      await expect(of(days.waiting)).toHaveCount(0);
    }

    // The day and the month of his people, from the addresses of before too.
    await lead.goto(`/hr/attendance/team?company=${String(J.entityId)}&date=${days.late}`);
    const people = dataGrid(lead, `The people on ${named(days.late, 'long')}`);
    await expect(rowOf(people, ASKER)).toContainText(J.lateAt);
    await expect(rowOf(people, ASKER)).toContainText('Late');
    await expectNoAxeViolations(lead);
    await lead
      .getByRole('navigation', { name: 'Attendance of the people you see' })
      .getByRole('link', { name: 'This month' })
      .click();
    await expect(rowOf(dataGrid(lead, /^Each person in /), ASKER)).toBeVisible();
    await expectNoAxeViolations(lead);
    await lead.context().close();

    // Back with her: the absent day is present, corrected; the one accepted no longer waits.
    const corrected = await myDay(page, days.absent);
    await expect(corrected.times).toContainText('Present');
    await expect(corrected.times).toContainText('corrected');
    await expect(mine()).toContainText('Approved');
    await expect((await myDay(page, days.waiting)).times).not.toContainText('Waits to be accepted');
  });

  test('HR turns down a second request with a reason, and she reads it', async ({
    page,
    browser,
  }) => {
    const days = seededUsers().attendance[projectName()];
    const word = String(Date.now()).slice(-8);
    const reason = `Came in on time, walk ${word}`;
    const note = `The office log shows 10:05, walk ${word}`;

    const dialog = await askToCorrect(page, days.late, ['09:30', '18:30'], reason);
    await dialog.getByRole('button', { name: 'Ask to correct' }).click();
    await expect(page.getByText('Your correction was sent for an answer.')).toBeVisible();

    const hr = await asRole(browser, 'hrAdmin');
    const request = rowOf(await openQueue(hr), word);
    await (await hydrated(request.getByRole('link', { name: ASKER }))).click();
    await (await hydrated(hr.getByRole('button', { name: 'Turn down', exact: true }))).click();
    const question = hr.getByRole('alertdialog', { name: `Turn this down for ${ASKER}?` });
    // Not without a reason.
    await question.getByRole('button', { name: 'Turn it down' }).click();
    await expect(question.getByText('Write a reason of at least 3 characters.')).toBeVisible();
    await question.getByLabel('Reason').fill(note);
    await expectNoAxeViolations(hr);
    await snap(hr, 'attendance-turn-down-dialog', {
      element: question,
      mask: [question.getByLabel('Reason')],
    });
    await question.getByRole('button', { name: 'Turn it down' }).click();
    await expect(hr.getByText('Turned down.', { exact: true })).toBeVisible();
    await expect(hr).toHaveURL(/\/hr\/attendance\/team/);
    // HR alone sees the photo of a check-in that waits.
    const his = rowOf(dataGrid(hr, QUEUE), dmy(days.waiting)).filter({ hasText: LEAD });
    await expect(his).toContainText('The phone sent no place.');
    await (await hydrated(his.getByRole('link', { name: LEAD }))).click();
    await expect(hr.getByRole('region', { name: 'Photo' })).toBeVisible();
    await expect(hr.getByText('so there is no distance to show', { exact: false })).toBeVisible();
    await expectNoAxeViolations(hr);
    await hr.context().close();

    await page.reload();
    const mine = rowOf(dataGrid(page, 'The corrections you asked for, newest first'), word);
    await expect(mine).toContainText('Turned down');
    await expect(mine).toContainText(note);
    await expect((await myDay(page, days.late)).times).toContainText('Late');
  });
});

test.describe('HR', () => {
  test.use(signedInAs('hrAdmin'));

  test('adds an office in HR › Offices, then archives it', async ({ page }) => {
    // The office is the run's own, archived at once so no check-in is measured from it; the seed
    // removes the journeys' offices before the next run.
    const name = `${J.officePrefix}${String(Date.now()).slice(-8)}`;
    await page.goto(`/hr/offices?company=${String(J.entityId)}`);
    await expect(page.getByRole('heading', { name: 'Offices', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);

    await (await hydrated(page.getByRole('button', { name: 'Add an office' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Add an office or hub' });
    await expect(dialog.getByLabel('Name')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'attendance-office-dialog', { element: dialog });
    const fillAndSave = async (called: string) => {
      await dialog.getByLabel('Name').fill(called);
      await dialog.getByLabel('Latitude').fill('28.022900');
      await dialog.getByLabel('Longitude').fill('73.311900');
      await dialog.getByLabel('Counts within (metres)').fill('150');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await expect(dialog).toHaveCount(0);
    };
    await fillAndSave(name);
    await expect(page.getByText('Office saved.')).toBeVisible();

    const office = rowOf(dataGrid(page, /^Offices and hubs of /), name);
    await expect(office).toContainText('150 metres');
    await expect(office).toContainText('In use');
    const archive = office.getByRole('button', { name: `Archive ${name}` });
    await (await hydrated(archive)).click();
    const question = page.getByRole('dialog', { name: 'Archive this office' });
    await expect(question).toContainText(`are no longer measured from ${name}.`);
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(archive).toBeFocused();
    await expect(office).toContainText('In use');
    await archive.click();
    await question.getByRole('button', { name: 'Archive' }).click();
    await expect(
      page.getByText('Office archived. Check-ins are no longer measured from it.'),
    ).toBeVisible();
    await expect(office).toContainText('Archived');
    const useAgain = office.getByRole('button', { name: `Use again: ${name}` });
    await expect(useAgain).toBeVisible();

    // An office brought back answers late: the question about another office stays open.
    const second = name.replace(J.officePrefix, `${J.officePrefix}B `);
    await page.getByRole('button', { name: 'Add an office' }).click();
    await fillAndSave(second);
    const archiveSecond = page
      .getByRole('button', { name: `Archive ${second}` })
      .filter({ visible: true });
    await expect(archiveSecond).toBeVisible();
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/hr/offices**', async (route) => {
      if (route.request().method() === 'POST') await held;
      await route.continue();
    });
    await useAgain.click();
    await archiveSecond.click();
    await expect(question).toContainText(`are no longer measured from ${second}.`);
    release();
    await expect(page.getByText('Office in use again.')).toBeVisible();
    await expect(question).toContainText(`are no longer measured from ${second}.`);
    // Both archived again, so no check-in is measured from the run's own offices.
    await question.getByRole('button', { name: 'Archive' }).click();
    await expect(question).toHaveCount(0);
    await office.getByRole('button', { name: `Archive ${name}`, exact: true }).click();
    await question.getByRole('button', { name: 'Archive' }).click();
    await expect(question).toHaveCount(0);
  });
});

test.describe('a Field Engineer', () => {
  test.use(signedInAs('fieldEngineer'));

  test('has no Attendance of others and is shown the not-found screen', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('a[href="/hr/attendance/team"]')).toHaveCount(0);
    await page.goto('/hr/attendance/team');
    await expect(notFound(page)).toBeVisible();
    await expectNoAxeViolations(page);
  });
});
