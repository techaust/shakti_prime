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
// days and asks to correct the absent one; her team lead approves it and accepts her check-in, with
// no photo offered and no decision on his own; she sees the day present, marked Corrected; HR turns
// down a second request with a note, which she reads; HR adds an office in HR › Offices and
// archives it; a Field Engineer has no Team attendance and is shown the not-found screen. Each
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

/** My attendance in the month of `day`, and that day's row. */
async function myDay(page: Page, day: string) {
  await page.goto(`/hr/attendance?month=${day.slice(0, 7)}`);
  await expect(page.getByRole('heading', { name: 'My attendance', level: 1 })).toBeVisible();
  return rowOf(dataGrid(page, 'Your days this month'), dmy(day));
}

/** Team attendance of company 1 on `day`. */
async function teamOn(page: Page, day: string) {
  await page.goto(
    `/hr/attendance/team?company=${String(J.entityId)}&date=${day}&month=${day.slice(0, 7)}`,
  );
  await expect(page.getByRole('heading', { name: 'Team attendance', level: 1 })).toBeVisible();
}

/** Asks to correct `day` with the times and a reason. */
async function askToCorrect(page: Page, day: string, times: [string, string], reason: string) {
  const row = await myDay(page, day);
  await (await hydrated(row.getByRole('button', { name: `Ask to correct ${dmy(day)}` }))).click();
  const dialog = page.getByRole('dialog', { name: `Correct ${dmy(day)}` });
  await dialog.getByLabel('Check-in time').fill(times[0]);
  await dialog.getByLabel('Check-out time').fill(times[1]);
  await dialog.getByLabel('Reason').fill(reason);
  return dialog;
}

test.describe('as a tele-caller, her team lead and HR', () => {
  test.use(signedInAs('teleCaller'));

  test('she asks to correct an absent day, her team lead approves it and accepts her check-in', async ({
    page,
    browser,
  }, testInfo) => {
    const days = seededUsers().attendance[projectName()];
    const word = String(Date.now()).slice(-8);
    const reason = `Forgot to check in, walk ${word}`;
    // A retry after a flaky step finds the days as the first attempt left them (the absent day
    // asked for or already corrected, her check-in perhaps accepted), and goes on from there.
    const retry = testInfo.retry > 0;

    // Her days: late, absent, and waiting for review, each as the server decided it.
    await expect(await myDay(page, days.late)).toContainText('Late');
    const waiting = await myDay(page, days.waiting);
    await expect(waiting).toContainText('Away from the office');
    if (!retry) await expect(waiting).toContainText('Waiting for review');
    const absent = await myDay(page, days.absent);
    await expect(absent).toContainText(retry ? dmy(days.absent) : 'Absent');
    const before = (await absent.textContent()) ?? '';
    const approved = before.includes('Corrected');
    const asked = approved || before.includes('Correction waiting');
    await expect(
      page.getByText('seen only by you, HR and the Executive', { exact: false }),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    // Her correction of the absent day: the seed clears the asker's corrections of its days, so
    // there is one at most.
    const mine = () =>
      rowOf(dataGrid(page, 'Your corrections, newest day first'), dmy(days.absent));
    if (!asked) {
      const dialog = await askToCorrect(page, days.absent, ['09:30', '18:00'], reason);
      await expectNoAxeViolations(page);
      // The day in the title and the run's word in the reason change with every run.
      await snap(page, 'attendance-ask-dialog', {
        element: dialog,
        mask: [dialog.getByRole('heading'), dialog.getByLabel('Reason')],
      });
      await dialog.getByRole('button', { name: 'Ask to correct' }).click();
      await expect(page.getByText('Your correction was sent for a decision.')).toBeVisible();
      await expect(rowOf(dataGrid(page, 'Your days this month'), dmy(days.absent))).toContainText(
        'Correction waiting',
      );
      await expect(mine()).toContainText(word);
      await expect(mine()).toContainText('Waiting for a decision');
    }

    // Her team lead decides it and reviews her check-in; no photo is offered him, and his own
    // check-in waits for someone else.
    const lead = await asRole(browser, 'teamLead');
    await teamOn(lead, days.waiting);
    const requests = dataGrid(lead, 'Corrections waiting for a decision, oldest day first');
    const request = rowOf(requests, dmy(days.absent)).filter({ hasText: ASKER });
    const review = dataGrid(lead, 'Check-ins waiting for review, oldest first');
    const at = `${dmy(days.waiting)} ${J.waitingAt}`;
    const hers = rowOf(review, at).filter({ hasText: ASKER });
    const his = rowOf(review, at).filter({ hasText: LEAD });
    await expect(his).toBeVisible();
    await expect(his.getByRole('button')).toHaveCount(0);
    await expect(his).toContainText('No place was sent');
    await expect(his).not.toContainText('metre');
    await expect(lead.getByRole('button', { name: /photo/ })).toHaveCount(0);
    // And so says his day, where nobody knows that he was away.
    const hisDay = rowOf(dataGrid(lead, "Each person's day, by name"), `${LEAD} (you)`);
    await expect(hisDay).toContainText('No place was sent');
    await expect(hisDay).not.toContainText('Away from the office');
    if (!retry) {
      await expect(request).toContainText(word);
      await expect(hers).toContainText('850 metres');
    }
    await expectNoAxeViolations(lead);

    if (!approved) {
      await (
        await hydrated(request.getByRole('button', { name: `Approve ${ASKER}'s correction` }))
      ).click();
      await expect(
        lead.getByText('Correction approved. The day now counts with its times.'),
      ).toBeVisible();
      await expect(request).toHaveCount(0);
    }
    if (!retry || (await hers.count()) > 0) {
      await (
        await hydrated(hers.getByRole('button', { name: `Accept ${ASKER}'s check-in` }))
      ).click();
      await expect(lead.getByText('Check-in accepted.')).toBeVisible();
      await expect(hers).toHaveCount(0);
    }
    await lead.context().close();

    // Back with her: the absent day is present, marked Corrected; the reviewed one no longer waits.
    const corrected = await myDay(page, days.absent);
    await expect(corrected).toContainText('Present');
    await expect(corrected).toContainText('Corrected');
    await expect(await myDay(page, days.waiting)).not.toContainText('Waiting for review');
    await expect(mine()).toContainText('Approved');
  });

  test('HR turns down a second request with a note, and she reads it', async ({
    page,
    browser,
  }) => {
    const days = seededUsers().attendance[projectName()];
    const word = String(Date.now()).slice(-8);
    const reason = `Came in on time, walk ${word}`;
    const note = `The office log shows 10:05, walk ${word}`;

    const dialog = await askToCorrect(page, days.late, ['09:30', '18:30'], reason);
    await dialog.getByRole('button', { name: 'Ask to correct' }).click();
    await expect(page.getByText('Your correction was sent for a decision.')).toBeVisible();

    const hr = await asRole(browser, 'hrAdmin');
    await teamOn(hr, days.late);
    const request = rowOf(
      dataGrid(hr, 'Corrections waiting for a decision, oldest day first'),
      word,
    );
    await (
      await hydrated(request.getByRole('button', { name: `Turn down ${ASKER}'s correction` }))
    ).click();
    const turnDown = hr.getByRole('dialog', {
      name: `Turn down ${ASKER}'s correction of ${dmy(days.late)}`,
    });
    await turnDown.getByLabel('Note').fill(note);
    await expectNoAxeViolations(hr);
    await snap(hr, 'attendance-turn-down-dialog', {
      element: turnDown,
      mask: [turnDown.getByRole('heading'), turnDown.getByLabel('Note')],
    });
    await turnDown.getByRole('button', { name: 'Turn down' }).click();
    await expect(hr.getByText('Correction turned down.')).toBeVisible();
    // HR alone is offered the photo of a check-in waiting for review.
    await teamOn(hr, days.waiting);
    const his = rowOf(
      dataGrid(hr, 'Check-ins waiting for review, oldest first'),
      `${dmy(days.waiting)} ${J.waitingAt}`,
    ).filter({ hasText: LEAD });
    await expect(his.getByRole('button', { name: `See ${LEAD}'s check-in photo` })).toBeVisible();
    await hr.context().close();

    await page.reload();
    const mine = rowOf(dataGrid(page, 'Your corrections, newest day first'), word);
    await expect(mine).toContainText('Turned down');
    await expect(mine).toContainText(note);
    await expect(await myDay(page, days.late)).toContainText('Late');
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

  test('has no Team attendance and is shown the not-found screen', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Team attendance', exact: true })).toHaveCount(0);
    await page.goto('/hr/attendance/team');
    await expect(notFound(page)).toBeVisible();
    await expectNoAxeViolations(page);
  });
});
