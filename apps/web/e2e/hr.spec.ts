import type { Browser, Page } from '@playwright/test';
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
import { SALARY_SHEET_JOURNEY } from './support/salary-sheet';
import {
  HR_JOURNEY,
  SNAPSHOT_COMPANY,
  seededUsers,
  storageStatePath,
  type SignedInRole,
} from './support/users';

// HR1's screens (docs/03-roadmap-appendix/phase5.md §5, PRD HR-01 and HR-02). The seed puts the
// tele-caller on company 1's staff, reporting to the team lead, with a leave type of each project's
// own and her balance of it topped up (`e2e/setup/hr.ts`): she asks for a day of leave, her team
// lead approves it and her balance falls by that day. HR asks for a person with no sign-in, whose
// manager, the team lead, decides it. HR cuts the tele-caller's approved leave short, the Executive
// cancels the rest, and HR takes back a request made for a person. HR sets a holiday for RCREF, a company no
// leave journey asks in, and takes it off again. The snapshot company's Executive reads the staff
// the seed alone writes there. Each run's notes and names carry a word of their own, so a row is
// found by its own text on a database earlier runs used.

// In order, one at a time: two journeys take and give back days of the tele-caller's one balance,
// and each compares it with what it read at its start.
test.describe.configure({ mode: 'default' });

/** `YYYY-MM-DD` as people type it, DD-MM-YYYY. */
function dmy(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d ?? ''}-${m ?? ''}-${y ?? ''}`;
}

/** The day `n` days after `iso`. */
function plusDays(iso: string, n: number): string {
  const day = new Date(`${iso}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + n);
  return day.toISOString().slice(0, 10);
}

/** "8 days", "1 day": a number of days as the HR screens write it. */
function daysText(n: number): string {
  return `${String(n)} ${n === 1 ? 'day' : 'days'}`;
}

/** Another person's page in the same browser, signed in as that role. */
async function asRole(browser: Browser, role: SignedInRole): Promise<Page> {
  const context = await browser.newContext({ storageState: storageStatePath(role) });
  return context.newPage();
}

/** The weekday and the day as the lists write them, "Mon 02-01-2040". */
function named(iso: string): string {
  const day = new Date(`${iso}T00:00:00Z`);
  return `${day.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })} ${dmy(iso)}`;
}

/** The days of leave as the lists write them: one day alone, or from the first to the last. */
const spanOf = (from: string, to: string) =>
  from === to ? named(from) : `${named(from)} to ${named(to)}`;

/** The tele-caller's own leave, and what is left of one kind there. */
const OWN_LEAVE = 'The leave you asked for, newest first';
async function balanceOf(page: Page, type: string): Promise<number> {
  const left = page
    .getByRole('region', { name: 'Leave left' })
    .locator('dt')
    .filter({ hasText: type })
    .locator('xpath=following-sibling::dd[1]');
  const days = /^(-?[\d.]+) days?$/.exec(((await left.textContent()) ?? '').trim());
  if (!days?.[1]) throw new Error(`no balance of ${type}`);
  return Number(days[1]);
}

/** Leave to decide, as whoever decides it opens it. */
const TO_DECIDE = 'Leave that waits for an answer, by its first day';
async function openQueue(page: Page) {
  await page.goto('/hr/leave');
  await expect(page.getByRole('heading', { name: 'Leave to decide', level: 1 })).toBeVisible();
  return dataGrid(page, TO_DECIDE);
}

/** Approves on its row the one person's leave of these days. */
async function approveInQueue(page: Page, name: string, span: string) {
  const request = rowOf(await openQueue(page), span).filter({ hasText: name });
  await (
    await hydrated(request.getByRole('button', { name: `Approve the leave of ${name}` }))
  ).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Approve the leave' }).click();
  await expect(page.getByText('Leave approved.')).toBeVisible();
  await expect(request).toHaveCount(0);
}

/** Opens a person's page from Staff, found by name. */
async function openPerson(page: Page, name: string) {
  await page.goto('/hr/people');
  await (await hydrated(page.getByRole('searchbox', { name: 'Find a person by name' }))).fill(name);
  await rowOf(dataGrid(page, 'Everyone who works here'), name).getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

/** What HR does under a person's More. */
async function fromMore(page: Page, name: string, item: string) {
  await (await hydrated(page.getByRole('button', { name: `More about ${name}` }))).click();
  await page.getByRole('menuitem', { name: item }).click();
}

/** The leave a person asked for, and the days left of each kind, on their page. */
const askedBy = (page: Page, name: string) =>
  dataGrid(page, `Leave ${name} asked for, newest first`);
const leaveLeft = (page: Page) =>
  page
    .locator('dt')
    .filter({ hasText: /^Leave left$/ })
    .locator('xpath=..');

test.describe('as a tele-caller and her team lead, leave', () => {
  test.use(signedInAs('teleCaller'));

  test('she asks for a day of leave, her team lead approves it and her balance falls by that day', async ({
    page,
    browser,
  }, testInfo) => {
    const project = projectName();
    const type = HR_JOURNEY.leaveTypes[project];
    // A day after any this project asked for before; a retry moves on a day, past the first try's.
    const day = plusDays(seededUsers().hr.leaveDays[project], testInfo.retry);
    const note = `Family visit, walk ${String(Date.now()).slice(-8)}`;
    const span = spanOf(day, day);
    const { name } = HR_JOURNEY.asker;

    await page.goto('/my-work/leave');
    await expect(page.getByRole('heading', { name: 'My work', level: 1 })).toBeVisible();
    await expect(page).toHaveTitle(/^My leave · /);
    const before = await balanceOf(page, type);
    await expectNoAxeViolations(page);

    await page.getByRole('link', { name: 'Ask for leave' }).filter({ visible: true }).click();
    await expect(page.getByRole('heading', { name: 'Ask for leave', level: 1 })).toBeVisible();
    // Nothing is sent before the days are chosen.
    const send = page.getByRole('button', { name: /^Ask for (leave|\d+ days?)$/ });
    await (await hydrated(send)).click();
    await expect(page.getByText('Choose the days of your leave.')).toBeVisible();
    await expect(page.getByLabel('First day')).toBeFocused();
    const kind = `${type}, ${String(before)} left`;
    await page.getByText(kind, { exact: true }).click();
    await expect(page.getByRole('radio', { name: kind })).toBeChecked();
    await page.getByLabel('First day').fill(dmy(day));
    await page.getByLabel('Last day').fill(dmy(day));
    await expect(page.getByText(`1 working day, ${span}.`)).toBeVisible();
    await expect(
      page.getByText(`${daysText(before - 1)} of your ${daysText(before)} of ${type} then remain.`),
    ).toBeVisible();
    await page.getByLabel('Note for your manager').fill(note);
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Ask for 1 day' }).click();
    await expect(page.getByText('You asked for 1 day of leave.')).toBeVisible();
    await expect(page).toHaveURL(/\/my-work\/leave$/);
    const mine = dataGrid(page, OWN_LEAVE);
    await expect(rowOf(mine, span)).toContainText('Waits for an answer');
    await expect(rowOf(mine, span)).toContainText(type);
    await expectNoAxeViolations(page);

    // Her team lead finds it waiting for him with what then remains, opens it and approves it.
    const lead = await asRole(browser, 'teamLead');
    const request = rowOf(await openQueue(lead), span).filter({ hasText: name });
    await expect(request).toContainText(type);
    await expect(request).toContainText(`${String(before - 1)} of ${String(before)}`);
    await expectNoAxeViolations(lead);
    await (await hydrated(request.getByRole('link', { name }))).click();
    await expect(lead.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(lead.getByText(note)).toBeVisible();
    await expect(lead.getByText('Nobody else is away on these days.')).toBeVisible();
    await expectNoAxeViolations(lead);
    const approve = lead.getByRole('button', { name: 'Approve 1 day' });
    await approve.click();
    const question = lead.getByRole('alertdialog', {
      name: `Approve 1 day of leave for ${name}?`,
    });
    await expect(question).toContainText(
      `${type}, ${span}. ${daysText(before - 1)} of ${String(before)} then remain.`,
    );
    // The dates and the balance change with every run.
    await snap(lead, 'leave-approve-dialog', {
      element: question,
      mask: [question.getByText(/then remain/)],
    });
    await expectNoAxeViolations(lead);
    await question.getByRole('button', { name: 'Not now' }).click();
    await expect(approve).toBeFocused();
    await approve.click();
    await question.getByRole('button', { name: 'Approve the leave' }).click();
    await expect(lead.getByText('Leave approved.')).toBeVisible();
    await expect(lead).toHaveURL(/\/hr\/leave$/);
    await expect(rowOf(dataGrid(lead, TO_DECIDE), span).filter({ hasText: name })).toHaveCount(0);
    await lead.context().close();

    // Back with her: approved, and the day is off her balance.
    await page.reload();
    await expect(rowOf(mine, span)).toContainText('Approved');
    await expect.poll(() => balanceOf(page, type)).toBe(before - 1);

    // Her own page lists the same balance and the movement that took the day.
    await page.getByRole('link', { name: 'Your staff record' }).click();
    await expect(
      page.getByRole('heading', { name: HR_JOURNEY.asker.name, level: 1 }),
    ).toBeVisible();
    await expect(leaveLeft(page)).toContainText(`${type}: ${String(before - 1)}`);
    await expect(page.getByText(HR_JOURNEY.lead.name).first()).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('as HR, leave for a person with no sign-in', () => {
  test.use(signedInAs('hrAdmin'));

  test('HR asks for a day of leave on the person’s page and their manager approves it', async ({
    page,
    browser,
  }, testInfo) => {
    const project = projectName();
    const { name } = HR_JOURNEY.noSignIn;
    const type = HR_JOURNEY.leaveTypes[project];
    const day = plusDays(seededUsers().hr.noSignInLeaveDays[project], testInfo.retry);
    const note = `Asked by phone, call ${String(Date.now()).slice(-8)}`;
    const span = spanOf(day, day);

    await openPerson(page, name);
    await expect(
      page.getByText('Uses this system').locator('xpath=following-sibling::dd'),
    ).toHaveText('No');

    const more = page.getByRole('button', { name: `More about ${name}` });
    await fromMore(page, name, 'Ask for leave for them');
    const dialog = page.getByRole('dialog', { name: `Ask for leave for ${name}` });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Leave type', { exact: true })).toBeFocused();
    await dialog.getByLabel('Leave type', { exact: true }).selectOption({ label: type });
    await expectNoAxeViolations(page);
    await snap(page, 'leave-ask-for-person-dialog', { element: dialog });

    // Both days are asked for before anything is sent, and Cancel leads back to More.
    await dialog.getByLabel('First day').fill(dmy(day));
    await dialog.getByRole('button', { name: 'Ask for leave' }).click();
    await expect(dialog.getByText('Type a date as DD-MM-YYYY.')).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(more).toBeFocused();

    await fromMore(page, name, 'Ask for leave for them');
    await dialog.getByLabel('Leave type', { exact: true }).selectOption({ label: type });
    await dialog.getByLabel('First day').fill(dmy(day));
    await dialog.getByLabel('Last day').fill(dmy(day));
    await dialog.getByLabel('Note', { exact: true }).fill(note);
    await dialog.getByRole('button', { name: 'Ask for leave' }).click();
    await expect(page.getByText('Leave asked for: 1 working day.')).toBeVisible();
    await expect(dialog).toHaveCount(0);
    const asked = askedBy(page, name);
    await expect(rowOf(asked, span)).toContainText('Waiting');
    await expect(rowOf(asked, span)).toContainText(type);
    await expectNoAxeViolations(page);

    // The manager finds it in Leave to decide, approves it on its row, and sees no way to ask for
    // the person themselves.
    const lead = await asRole(browser, 'teamLead');
    await approveInQueue(lead, name, spanOf(day, day));
    await lead.goto(new URL(page.url()).pathname);
    await expect(lead.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(lead.getByRole('button', { name: /^More about/ })).toHaveCount(0);
    await lead.context().close();

    // Back with HR: approved.
    await page.reload();
    await expect(rowOf(asked, span)).toContainText('Approved');
  });
});

test.describe('approved leave cancelled, and a request taken back', () => {
  test.use(signedInAs('hrAdmin'));

  /** HR asks for leave for the person whose page is open. */
  async function askFor(page: Page, name: string, type: string, from: string, to: string) {
    await fromMore(page, name, 'Ask for leave for them');
    const dialog = page.getByRole('dialog', { name: `Ask for leave for ${name}` });
    await dialog.getByLabel('Leave type', { exact: true }).selectOption({ label: type });
    await dialog.getByLabel('First day').fill(dmy(from));
    await dialog.getByLabel('Last day').fill(dmy(to));
    await dialog.getByRole('button', { name: 'Ask for leave' }).click();
    await expect(dialog).toHaveCount(0);
  }

  test('HR cuts approved leave short, the Executive cancels the rest, and the person sees both', async ({
    page,
    browser,
  }, testInfo) => {
    const project = projectName();
    const { name } = HR_JOURNEY.asker;
    const type = HR_JOURNEY.leaveTypes[project];
    // After the day the first journey takes, a fresh week for each try.
    const first = plusDays(seededUsers().hr.leaveDays[project], 10 + testInfo.retry * 7);
    const [kept, last] = [plusDays(first, 1), plusDays(first, 4)];
    const word = String(Date.now()).slice(-8);
    const asked = askedBy(page, name);
    const cancelButton = (on: Page) =>
      on.getByRole('button', { name: `Cancel leave from ${dmy(first)}` });

    await openPerson(page, name);
    const held = (await leaveLeft(page).innerText()).split(`${type}: `)[1];
    const before = Number.parseFloat(held ?? '');
    expect(before).toBeGreaterThan(5);
    await askFor(page, name, type, first, last);
    await expect(rowOf(asked, spanOf(first, last))).toContainText('Waiting');
    await expect(cancelButton(page)).toHaveCount(0);

    // Whoever asked for it does not approve it, and reads who can.
    const hr = await asRole(browser, 'hrAdmin');
    const mine = rowOf(await openQueue(hr), spanOf(first, last)).filter({ hasText: name });
    await expect(mine).toContainText('You asked for them, so somebody else approves it.');
    await expect(mine.getByRole('button')).toHaveCount(0);
    // The dates and the balance change with every run.
    await snap(hr, 'leave-asked-by-approver', {
      element: mine,
      mask: [mine.getByText(/^\d+(\.5)? of \d+(\.5)?$/)],
    });
    await expectNoAxeViolations(hr);
    // Turning it down is still theirs, on its own page.
    await (await hydrated(mine.getByRole('link', { name }))).click();
    await expect(hr.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(hr.getByRole('button', { name: 'Turn down' })).toBeVisible();
    await expect(hr.getByRole('button', { name: /^Approve/ })).toHaveCount(0);
    await hr.context().close();

    const lead = await asRole(browser, 'teamLead');
    await approveInQueue(lead, name, spanOf(first, last));
    // The approver reads the leave, and cancelling it is not theirs.
    await lead.goto(new URL(page.url()).pathname);
    await expect(lead.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(cancelButton(lead)).toHaveCount(0);
    await lead.context().close();

    await page.reload();
    await expect(leaveLeft(page)).toContainText(`${type}: ${String(before - 5)}`);
    // With no signal the question does not open, and says so; the page stays, and the next press
    // with signal opens it.
    await hydrated(cancelButton(page));
    // What shows a message is fetched once the page is at rest; without it nothing could say so.
    await page.waitForLoadState('networkidle');
    await page.context().setOffline(true);
    await cancelButton(page).click();
    await expect(page.getByText('This did not open. Check your connection')).toBeVisible();
    await page.context().setOffline(false);
    await cancelButton(page).click();
    const dialog = page.getByRole('dialog', { name: `Cancel ${name}'s leave` });
    await expect(dialog).toContainText(
      `Days given back: 5 days. The balance of ${type} is then ${daysText(before)}.`,
    );
    await expect(dialog).toContainText(`Cancelled: ${dmy(first)} to ${dmy(last)}.`);
    await expect(dialog).toContainText(
      'The person, their manager, the General Manager, HR and the Executive can read it.',
    );
    // The leave is still to come, of somebody who goes on no visits.
    await expect(dialog).not.toContainText('Absent');
    await expect(dialog).not.toContainText('visits');
    await dialog.getByRole('radio', { name: 'The days after a date' }).check();
    await expect(dialog).toContainText('Type the last day to keep to see what is given back.');
    await dialog.getByRole('button', { name: 'Cancel leave' }).click();
    await expect(dialog.getByText('Type the last day that stays leave')).toBeVisible();
    // The leave's own last day keeps all of it: refused in words, and nothing can be sent.
    await dialog.getByLabel('Last day of leave to keep').fill(dmy(last));
    await expect(
      dialog.getByText('Choose a last day before the one the leave has now.'),
    ).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cancel leave' })).toBeDisabled();
    // Figures that cannot be read are asked for again with one press.
    await page.context().setOffline(true);
    await dialog.getByLabel('Last day of leave to keep').fill(dmy(kept));
    const again = dialog.getByRole('button', { name: 'Try again' });
    await expect(again).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cancel leave' })).toBeDisabled();
    await page.context().setOffline(false);
    await again.click();
    await expect(dialog).toContainText(
      `Days given back: 3 days. The balance of ${type} is then ${daysText(before - 2)}.`,
    );
    await expect(dialog).toContainText(`Cancelled: ${dmy(plusDays(kept, 1))} to ${dmy(last)}.`);
    await expect(dialog).toContainText('Days that stay leave: 2 days.');
    // The dates and the balance change with every run.
    await snap(page, 'leave-cancel-dialog', {
      element: dialog,
      mask: [
        dialog.getByText(/already approved/),
        dialog.getByLabel('Last day of leave to keep'),
        dialog.getByText(/^As DD-MM-YYYY, from/),
        dialog.getByText(/^Days given back/),
        dialog.getByText(/^Cancelled: /),
      ],
      screenHeight: 1400,
    });
    await expectNoAxeViolations(page);
    // Keep the leave leads back to its button, with nothing changed.
    await dialog.getByRole('button', { name: 'Keep the leave' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(cancelButton(page)).toBeFocused();

    await cancelButton(page).click();
    await dialog.getByRole('radio', { name: 'The days after a date' }).check();
    await dialog.getByLabel('Last day of leave to keep').fill(dmy(kept));
    await expect(dialog).toContainText('Days given back: 3 days.');
    await dialog.getByRole('button', { name: 'Cancel leave' }).click();
    await expect(dialog.getByText('Say why the leave is cancelled.')).toBeVisible();
    await dialog.getByLabel('Why').fill(`Back at work ${word}`);
    await dialog.getByRole('button', { name: 'Cancel leave' }).click();
    await expect(page.getByText('Leave cancelled. Days given back: 3 days.')).toBeVisible();
    const short = spanOf(first, kept);
    await expect(rowOf(asked, short)).toContainText('Approved');
    await expect(rowOf(asked, short)).toContainText(
      new RegExp(`Ended early, it was to ${dmy(last)}\\. .*Back at work ${word}`),
    );
    await expect(leaveLeft(page)).toContainText(`${type}: ${String(before - 2)}`);
    await (await hydrated(page.getByText('Changes to the leave left', { exact: true }))).click();
    await expect(
      rowOf(dataGrid(page, 'Changes to the leave left, newest first'), `Back at work ${word}`),
    ).toContainText('Days given back');
    await expectNoAxeViolations(page);
    // The notice closes before the picture (slice-integration §10); the dates and the reason carry
    // this run's own.
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    await snap(page, 'person-leave-cut-short', {
      element: rowOf(asked, short),
      mask: [rowOf(asked, short).locator('time'), rowOf(asked, short).getByText(/^Ended early/)],
    });

    // The person reads what became of their leave, and cancels nothing.
    const person = await asRole(browser, 'teleCaller');
    await person.goto('/my-work/leave');
    const own = rowOf(dataGrid(person, OWN_LEAVE), spanOf(first, kept));
    await expect(own).toContainText(`Ended early on ${dmy(kept)}, it was to ${dmy(last)}.`);
    await expect(own).toContainText(`Back at work ${word}`);
    await person.goto(new URL(page.url()).pathname);
    await expect(rowOf(askedBy(person, name), short)).toContainText(`Back at work ${word}`);
    await expect(cancelButton(person)).toHaveCount(0);

    // The Executive cancels what is left, and the balance is the one it began with.
    const executive = await asRole(browser, 'executive');
    await executive.goto(new URL(page.url()).pathname);
    await (await hydrated(cancelButton(executive))).click();
    const rest = executive.getByRole('dialog', { name: `Cancel ${name}'s leave` });
    await expect(rest).toContainText('Days given back: 2 days.');
    await rest.getByLabel('Why').fill(`Not needed ${word}`);
    await rest.getByRole('button', { name: 'Cancel leave' }).click();
    await expect(executive.getByText('Leave cancelled. Days given back: 2 days.')).toBeVisible();
    await expect(cancelButton(executive)).toHaveCount(0);
    // The button went with the leave: the list has the focus, never the page.
    await expect(executive.getByRole('group', { name: 'Leave asked for' })).toBeFocused();
    await executive.context().close();

    await person.goto('/my-work/leave');
    await expect(own).toContainText('Cancelled');
    await expect(own).toContainText(`Not needed ${word}`);
    expect(await balanceOf(person, type)).toBe(before);
    await person.context().close();
  });

  test('HR takes back a request made for a person, once asked', async ({ page }, testInfo) => {
    const project = projectName();
    const { name } = HR_JOURNEY.noSignIn;
    const type = HR_JOURNEY.leaveTypes[project];
    const day = plusDays(seededUsers().hr.noSignInLeaveDays[project], 10 + testInfo.retry);
    const span = spanOf(day, day);
    await openPerson(page, name);
    await askFor(page, name, type, day, day);
    const asked = askedBy(page, name);
    await expect(rowOf(asked, span)).toContainText('Waiting');

    const takeBack = page.getByRole('button', { name: `Take back the leave from ${dmy(day)}` });
    await (await hydrated(takeBack)).click();
    const dialog = page.getByRole('dialog', { name: 'Take back this leave' });
    await expect(dialog).toContainText(
      `${type} for ${name}, ${dmy(day)} to ${dmy(day)}, is still waiting`,
    );
    await expectNoAxeViolations(page);
    // The day changes with every run.
    await snap(page, 'leave-take-back-dialog', {
      element: dialog,
      mask: [dialog.getByText(/is still waiting/)],
    });
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(takeBack).toBeFocused();
    await expect(rowOf(asked, span)).toContainText('Waiting');

    await takeBack.click();
    await dialog.getByRole('button', { name: 'Take back' }).click();
    await expect(page.getByText('Leave taken back.')).toBeVisible();
    await expect(rowOf(asked, span)).toContainText('Taken back');
    await expect(takeBack).toHaveCount(0);
    await expect(page.getByRole('group', { name: 'Leave asked for' })).toBeFocused();
  });
});

test.describe('as HR, holidays', () => {
  test.use(signedInAs('hrAdmin'));

  test('sets a holiday for one company, sees it in its year and takes it off again', async ({
    page,
  }) => {
    const project = projectName();
    const year = new Date().getFullYear() + 1;
    const iso = `${String(year)}-${HR_JOURNEY.holiday.days[project]}`;
    const name = `Journey holiday ${String(Date.now()).slice(-8)}`;

    await page.goto('/hr/holidays');
    await expect(page.getByRole('heading', { name: 'Holidays', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);

    await (await hydrated(page.getByRole('button', { name: 'Add a holiday' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Add a holiday' });
    await expect(dialog).toBeVisible();
    await snap(page, 'holiday-add-dialog', { element: dialog });
    // Nobody is chosen for the person: a holiday for every company is never given by not looking.
    await expect(dialog.getByLabel('For')).toHaveValue('');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText('Choose who the holiday is for.')).toBeVisible();
    await dialog.getByLabel('For').selectOption({ label: HR_JOURNEY.holiday.company });
    await dialog.getByLabel('Date', { exact: true }).fill(dmy(iso));
    await dialog.getByLabel('Name', { exact: true }).fill(name);
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Holiday saved.')).toBeVisible();

    const list = dataGrid(page, `Holidays in ${String(year)}`);
    const row = rowOf(list, name);
    await expect(row).toContainText(HR_JOURNEY.holiday.company);
    await expect(row).toContainText(dmy(iso));
    await expectNoAxeViolations(page);

    // Taken off again, so the day is free for the next run: it asks first, saying whose day it is.
    const remove = row.getByRole('button', { name: `Remove the holiday on ${dmy(iso)}` });
    await remove.click();
    const question = page.getByRole('dialog', { name: 'Remove this holiday' });
    await expect(question).toContainText(
      `${name} on ${dmy(iso)} is a day off for everyone in ${HR_JOURNEY.holiday.company}.`,
    );
    await expectNoAxeViolations(page);
    await expect(question).toContainText('that day counts like any other for them');
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(remove).toBeFocused();
    await expect(row).toBeVisible();

    // With a holiday of the whole group on the same day, the day stays off, and it says so. The
    // group's is put into the answer alone: a real one would change every company's attendance.
    const shownYear = page.getByLabel('Year');
    const ofGroup = rowOf(list, `${name} of the group`);
    const awayAndBack = async () => {
      await shownYear.selectOption(String(year - 1));
      // The other year's answer is in once this year's holiday has left the list.
      await expect(rowOf(dataGrid(page, `Holidays in ${String(year - 1)}`), name)).toHaveCount(0);
      const answered = page.waitForResponse((r) => r.request().method() === 'POST');
      await shownYear.selectOption(String(year));
      await answered;
    };
    await page.route('**/hr/holidays**', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      const response = await route.fetch();
      const group = { id: null, entityId: null, date: iso, name: `${name} of the group` };
      const body = (await response.text()).replace(
        // The company's own holiday is in the answer of its year alone.
        new RegExp(`"holidays":\\[(?=.*"${name}")`),
        `"holidays":[${JSON.stringify(group)},`,
      );
      return route.fulfill({ response, body });
    });
    await awayAndBack();
    await expect(ofGroup).toBeVisible();
    await rowOf(list, HR_JOURNEY.holiday.company)
      .filter({ hasText: name })
      .getByRole('button', { name: `Remove the holiday on ${dmy(iso)}` })
      .click();
    await expect(question).toContainText(
      'The whole group has a holiday on that day too, so it stays a day off for them.',
    );
    await expect(question).not.toContainText('counts like any other');
    await question.getByRole('button', { name: 'Cancel' }).click();
    await page.unroute('**/hr/holidays**');
    await awayAndBack();
    await expect(row).toBeVisible();
    await expect(ofGroup).toHaveCount(0);
    await remove.click();
    await question.getByRole('button', { name: 'Remove holiday' }).click();
    await expect(page.getByText('Holiday removed.')).toBeVisible();
    await expect(rowOf(list, name)).toHaveCount(0);
    // The keyboard stays among the holidays: on the next one, or on Add a holiday.
    await expect(page.locator('button:focus')).toHaveAccessibleName(
      /^(Rename the holiday on |Add a holiday$)/,
    );
  });
});

test.describe('as HR, somebody new on the staff', () => {
  test.use(signedInAs('hrAdmin'));

  test('is added, given a manager from what is missing, and recorded as left', async ({
    page,
    browser,
  }) => {
    const name = `Journey joiner ${String(Date.now()).slice(-8)}`;
    // RCREF's own staff: the seed gives it one person, and no leave journey asks there.
    const { company, person: manager } = SALARY_SHEET_JOURNEY.phone;
    const today = dmy(new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10));

    await page.goto('/hr/people');
    await page.getByRole('link', { name: 'Add a person' }).click();
    await expect(
      page.getByRole('heading', { name: 'Add a person to the staff', level: 1 }),
    ).toBeVisible();
    await (
      await hydrated(page.getByLabel('Company', { exact: true }))
    ).selectOption({ label: company });
    await expect(
      page.getByLabel('Works under').getByRole('option', { name: manager }),
    ).toBeAttached();
    await expectNoAxeViolations(page);
    await snap(page, 'person-new');

    // Nothing is guessed: who they work under and their shift are asked for.
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Add the person' }).click();
    await expect(page.getByText('Choose who they work under, or Nobody.')).toBeVisible();
    await expect(page.getByText('Choose a shift, or No shift yet.')).toBeVisible();
    await expect(page.getByText('Type the day the person joined.')).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByLabel('Works under').selectOption({ label: 'Nobody' });
    await page.getByLabel('Shift', { exact: true }).selectOption({ label: 'No shift yet' });
    await page.getByLabel('Joined on').fill(today);
    await page.getByRole('button', { name: 'Add the person' }).click();

    // Their page says what is missing, and its button opens the form on that box.
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(page.getByText(`Nobody is set as ${name}'s manager`)).toBeVisible();
    await expect(page.getByText(`No shift is set for ${name}`)).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('link', { name: `Choose a manager for ${name}` }).click();
    const under = page.getByLabel('Works under');
    await expect(under).toBeFocused();
    await under.selectOption({ label: manager });
    // Leaving asks first, and keeps what was chosen.
    await page.getByRole('link', { name: 'Cancel' }).click();
    const leaving = page.getByRole('dialog', { name: 'Leave without saving?' });
    await leaving.getByRole('button', { name: 'Keep editing' }).click();
    await page.getByRole('button', { name: 'Save the details' }).click();
    await expect(page.getByText('Details saved.')).toBeVisible();
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(page.getByText(`Nobody is set as ${name}'s manager`)).toHaveCount(0);

    // The Executive saves a phone number on a form of their own while HR's is open: HR's save says
    // so, and undoes nothing.
    await page.getByRole('link', { name: 'Change their details' }).click();
    await hydrated(page.getByLabel('Name', { exact: true }));
    const other = await asRole(browser, 'executive');
    await other.goto(page.url());
    await (await hydrated(other.getByLabel(/^Phone number/))).fill('98290 11223');
    await other.getByRole('button', { name: 'Save the details' }).click();
    await expect(other.getByText('Details saved.')).toBeVisible();
    await other.context().close();
    await page.getByLabel('Name', { exact: true }).fill(`${name} Vyas`);
    await page.getByRole('button', { name: 'Save the details' }).click();
    const news = page.getByRole('group', { name: 'This changed while it was open on your screen' });
    await expect(news).toBeFocused();
    await expect(news).toContainText('+91 98290 11223');
    await expect(page.getByLabel(/^Phone number/)).toHaveValue(/9829011223/);
    await expectNoAxeViolations(page);
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Save the details' }).click();
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(page.getByText('+91 98290 11223')).toBeVisible();

    // Their last day is asked for, and they stand under Left from then on.
    await fromMore(page, name, 'Has left');
    const question = page.getByRole('alertdialog', { name: `Has ${name} left?` });
    await question.getByRole('button', { name: 'Yes, has left' }).click();
    await expect(question.getByText('Type their last day.')).toBeVisible();
    // A last day still to come is not taken: until it has passed the person works as before.
    const tomorrow = dmy(new Date(Date.now() + 29.5 * 3_600_000).toISOString().slice(0, 10));
    await question.getByLabel('Last day on the staff').fill(tomorrow);
    await question.getByRole('button', { name: 'Yes, has left' }).click();
    await expect(question.getByText('Enter this on or after the last day.')).toBeVisible();
    await question.getByLabel('Last day on the staff').fill(today);
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Yes, has left' }).click();
    await expect(page.getByText(`${name} is under Left from now on.`)).toBeVisible();
    await page.goto('/hr/people?view=left');
    await (
      await hydrated(page.getByRole('searchbox', { name: 'Find a person by name' }))
    ).fill(name);
    await expect(rowOf(dataGrid(page, 'People who have left'), name)).toContainText(today);
    await expectNoAxeViolations(page);
  });
});

test.describe('as the snapshot company’s Executive, the staff list', () => {
  test.use(signedInAs('snapshotExecutive'));

  test('lists the staff by name with their manager and office, and opens a person’s page', async ({
    page,
  }) => {
    const { helper, lead } = HR_JOURNEY.snapshot;
    await page.goto('/hr/people');
    await expect(page.getByRole('heading', { name: 'Staff', level: 1 })).toBeVisible();
    // Only the seed's staff of the snapshot company carry this word in their names.
    const search = await hydrated(page.getByRole('searchbox', { name: 'Find a person by name' }));
    await search.fill('Snapshot');
    const list = dataGrid(page, 'Everyone who works here');
    const row = rowOf(list, helper.name);
    await expect(row).toContainText(lead.name);
    await expect(row).toContainText(helper.office);
    await expect(list.getByRole('link')).toHaveCount(3);
    await expectNoAxeViolations(page);
    await snap(page, 'hr-people');

    // Nobody by that name: the list says so and what to try.
    await search.fill('Snapshot nobody');
    await expect(page.getByText('Nobody by that name here')).toBeVisible();
    await expect(list).toHaveCount(0);
    await expectNoAxeViolations(page);
    await search.fill('Snapshot');
    await expect(list.getByRole('link')).toHaveCount(3);

    await row.getByRole('link', { name: helper.name }).click();
    await expect(page.getByRole('heading', { name: helper.name, level: 1 })).toBeVisible();
    await expect(page.getByText(lead.name).first()).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('as HR, shifts, leave types and a balance', () => {
  test.use(signedInAs('hrAdmin'));

  // Review finding 3: HR's settings and the person page's balance dialog, each with axe. The shift
  // and the leave type are the snapshot company's, which no leave journey asks in, and carry a word
  // of this run's own; both are archived again at the end, so a later run's lists stay the same.
  test('adds a shift and archives it, adds a leave type and gives a person days of it', async ({
    page,
  }) => {
    const word = String(Date.now()).slice(-8);
    const shift = `Journey shift ${word}`;
    const leaveType = `Journey leave type ${word}`;
    const reason = `Opening days ${word}`;
    const { helper } = HR_JOURNEY.snapshot;

    // Shifts: add one with two days off, then archive it.
    await page.goto('/hr/shifts');
    await expect(page.getByRole('heading', { name: 'Shifts', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);
    await (await hydrated(page.getByRole('button', { name: 'Add a shift' }))).click();
    const add = page.getByRole('dialog', { name: 'Add a shift' });
    await add.getByLabel('For', { exact: true }).selectOption({ label: SNAPSHOT_COMPANY.name });
    await add.getByLabel('Name', { exact: true }).fill(shift);
    await add.getByLabel('Starts at').fill('08:00');
    await add.getByLabel('Ends at').fill('16:30');
    await add.getByLabel('Saturday').check();
    await add.getByLabel('Sunday').check();
    await expectNoAxeViolations(page);
    await add.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Shift saved.')).toBeVisible();
    const shifts = dataGrid(page, 'Shifts');
    const shiftRow = rowOf(shifts, shift);
    await expect(shiftRow).toContainText('08:00 to 16:30');
    await expect(shiftRow).toContainText('Saturday, Sunday');
    await expect(shiftRow).toContainText(SNAPSHOT_COMPANY.name);
    await expectNoAxeViolations(page);
    // The notice closes before the picture (slice-integration §10), and before the archiving below
    // shows the same words again: two on the page at once leave `getByText` unable to choose.
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    // The shift's name carries this run's word: a table cell on desktop, a card's title on phone.
    await snap(page, 'hr-shifts', {
      mask: [shiftRow.getByRole('cell').first(), shiftRow.getByText(shift, { exact: true })],
    });
    await shiftRow.getByRole('button', { name: `Change the shift ${shift}` }).click();
    const change = page.getByRole('dialog', { name: `Change the shift ${shift}` });
    await change.getByLabel('Archived: no longer offered for new people').check();
    await expectNoAxeViolations(page);
    await change.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Shift saved.')).toBeVisible();
    await expect(rowOf(shifts, shift)).toHaveCount(0);

    // Leave types: add one for the snapshot company.
    await page.goto('/hr/leave-types');
    await expect(page.getByRole('heading', { name: 'Leave types', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);
    await (await hydrated(page.getByRole('button', { name: 'Add a leave type' }))).click();
    const addType = page.getByRole('dialog', { name: 'Add a leave type' });
    await addType.getByLabel('For', { exact: true }).selectOption({ label: SNAPSHOT_COMPANY.name });
    await addType.getByLabel('Name', { exact: true }).fill(leaveType);
    await addType.getByLabel('Days a year').fill('12');
    await addType.getByLabel('Paid leave').check();
    await expectNoAxeViolations(page);
    await addType.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Leave type saved.')).toBeVisible();
    const types = dataGrid(page, 'Leave types');
    const typeRow = rowOf(types, leaveType);
    await expect(typeRow).toContainText('12 days');
    await expectNoAxeViolations(page);
    // The notice closes before the picture (slice-integration §10).
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    // The type's name carries this run's word: a table cell on desktop, a card's title on phone.
    await snap(page, 'hr-leave-types', {
      mask: [typeRow.getByRole('cell').first(), typeRow.getByText(leaveType, { exact: true })],
    });

    // A person's page: give the snapshot company's helper two days of it.
    await openPerson(page, helper.name);
    await expectNoAxeViolations(page);
    await fromMore(page, helper.name, 'Change the leave left');
    const balance = page.getByRole('dialog', { name: `Change the leave ${helper.name} has left` });
    await balance.getByLabel('Leave', { exact: true }).selectOption({ label: leaveType });
    await balance.getByLabel('Days', { exact: true }).fill('2');
    await balance.getByLabel('Why').fill(reason);
    await expectNoAxeViolations(page);
    await balance.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('The leave left is changed.')).toBeVisible();
    await expect(leaveLeft(page)).toContainText(`${leaveType}: 2`);
    await (await hydrated(page.getByText('Changes to the leave left', { exact: true }))).click();
    await expect(
      rowOf(dataGrid(page, 'Changes to the leave left, newest first'), reason),
    ).toContainText('2');
    await expectNoAxeViolations(page);

    // The leave type is archived again, so it is offered to no one after this run.
    await page.goto('/hr/leave-types');
    await (
      await hydrated(
        rowOf(dataGrid(page, 'Leave types'), leaveType).getByRole('button', {
          name: `Change the leave type ${leaveType}`,
        }),
      )
    ).click();
    const changeType = page.getByRole('dialog', { name: `Change the leave type ${leaveType}` });
    await changeType.getByLabel('Archived: no longer offered for new leave').check();
    await changeType.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Leave type saved.')).toBeVisible();
    await expect(rowOf(dataGrid(page, 'Leave types'), leaveType)).toHaveCount(0);
  });
});
