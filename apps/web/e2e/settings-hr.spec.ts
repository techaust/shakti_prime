import type { Browser, Locator, Page, Response } from '@playwright/test';
import { ATTENDANCE_JOURNEY } from './support/attendance';
import { browserHistory } from './support/browser-history';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { HR_JOURNEY, SNAPSHOT_COMPANY, seededUsers, type ProjectName } from './support/users';

// HR's five settings (docs/03-roadmap-appendix/phase5.md §5, §7.4 and §8.3): shifts, kinds of
// leave, holidays, offices and incentive rules. Each journey makes rows of its own, named with a
// word of the run, and takes them out of use or off the list again, so a later run finds the
// lists as they were. Every hour, day, place and rate is a test value, never a client's.

test.use(signedInAs('hrAdmin'));

/** `YYYY-MM-DD` as people type it, DD-MM-YYYY. */
function dmy(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d ?? ''}-${m ?? ''}-${y ?? ''}`;
}

/** The weekday and the day, "Tue 02-03-2027", or "Tuesday 02-03-2027" in full. */
function named(iso: string, weekday: 'short' | 'long' = 'short'): string {
  const day = new Date(`${iso}T00:00:00Z`);
  return `${day.toLocaleDateString('en-GB', { weekday, timeZone: 'UTC' })} ${dmy(iso)}`;
}

/** "March 2027", of a day or a month. */
const monthOf = (iso: string) =>
  new Date(`${iso.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** This month in India, `2026-12`, and those after it. */
function monthLater(months: number): string {
  const [year = 0, month = 1] = new Date(Date.now() + 5.5 * 3_600_000)
    .toISOString()
    .split('-')
    .map(Number);
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 7);
}

const heading = (page: Page, name: string) => page.getByRole('heading', { name, level: 1 });
const main = (page: Page) => page.getByRole('main');

/** Opens a setting's form by the page's one button. */
async function open(page: Page, button: string, title: string) {
  await (await hydrated(main(page).getByRole('button', { name: button }).first())).click();
  await expect(heading(page, title)).toBeVisible();
}

/** Chooses from the More menu of a row, and gives back the menu's button. */
async function chooseMore(page: Page, name: string, item: string): Promise<Locator> {
  const more = await hydrated(
    page
      .getByRole('button', { name: `Actions for ${name}`, exact: true })
      .filter({ visible: true }),
  );
  await more.click();
  await page.getByRole('menuitem', { name: item }).click();
  return more;
}

/** Takes a row out of use once asked, and answers its question. */
async function takeOut(page: Page, name: string) {
  await chooseMore(page, name, 'Take out of use');
  const question = page.getByRole('alertdialog', { name: `Take ${name} out of use?` });
  await question.getByRole('button', { name: 'Take out of use' }).click();
  await expect(question).toHaveCount(0);
}

/** The notice closes before a picture (slice-integration §10). */
const noNotice = (page: Page) =>
  expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });

const saysNothingIsSaved = (page: Page) =>
  page.getByRole('dialog', { name: 'Leave without saving?' });

/** Another person's own browser: the Executive's, who may change these settings too. */
async function another(browser: Browser): Promise<Page> {
  const context = await browser.newContext(signedInAs('executive'));
  return context.newPage();
}

/** Shows the rows not in use, or those in use again. */
async function showNotInUse(page: Page, on: boolean) {
  const filter = await hydrated(page.getByRole('button', { name: /^Not in use/ }));
  if ((await filter.getAttribute('aria-pressed')) !== String(on)) await filter.click();
}

/** Nothing of the page's own reaches past its side, but what slides in a box of its own. */
async function expectNothingPastTheSide(page: Page) {
  const past = await main(page).evaluate((el) => {
    const side = document.documentElement.clientWidth;
    const slides = (part: Element): boolean =>
      part !== el &&
      (getComputedStyle(part).overflowX === 'auto' ||
        (part.parentElement !== null && slides(part.parentElement)));
    return [...el.querySelectorAll('*')]
      .filter((part) => part.getClientRects().length > 0 && !part.closest('.sr-only'))
      .filter((part) => !slides(part))
      .filter((part) => part.getBoundingClientRect().right > side + 1)
      .map((part) => `${part.tagName} ${part.textContent.slice(0, 40)}`);
  });
  expect(past).toEqual([]);
}

test('the tabs of the line lead from Shifts to Kinds of leave and Holidays by keyboard', async ({
  page,
}) => {
  await page.goto('/hr/shifts');
  await expect(heading(page, 'Shifts')).toBeVisible();
  const tabs = page.getByRole('navigation', { name: 'Pages of Shifts, leave and holidays' });
  for (const [from, to] of [
    ['Shifts', 'Kinds of leave'],
    ['Kinds of leave', 'Holidays'],
  ] as const) {
    await (await hydrated(tabs.getByRole('link', { name: from, exact: true }))).focus();
    await page.keyboard.press('Tab');
    await expect(tabs.getByRole('link', { name: to, exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(heading(page, to)).toBeVisible();
    await expect(tabs.locator('[aria-current="page"]')).toHaveText(to);
  }
});

test('adds a shift, changes it, takes it out of use and uses it again', async ({ page }) => {
  const name = `Journey shift ${String(Date.now()).slice(-8)}`;
  await page.goto('/hr/shifts');
  await expect(heading(page, 'Shifts')).toBeVisible();
  await expectNoAxeViolations(page);

  await open(page, 'Add a shift', 'Add a shift');
  const save = page.getByRole('button', { name: 'Save' });
  await save.click();
  await expect(page.getByText('Choose who it is for.')).toBeVisible();
  await expect(page.getByLabel('For', { exact: true })).toBeFocused();
  await page.getByLabel('For', { exact: true }).selectOption({ label: SNAPSHOT_COMPANY.name });
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Starts at').fill('08:00');
  await page.getByLabel('Ends at').fill('16:30');
  await page.getByLabel('Saturday').check();
  await page.getByLabel('Sunday').check();
  await expectNoAxeViolations(page);

  // Leaving asks while something is not saved, and Keep editing keeps what was typed.
  await main(page).getByRole('link', { name: 'Shifts' }).click();
  await saysNothingIsSaved(page).getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(name);

  await save.click();
  await expect(page.getByText('Shift saved.')).toBeVisible();
  await expect(page).toHaveURL(/\/hr\/shifts$/);
  const row = rowOf(dataGrid(page, 'Shifts in use'), name);
  await expect(row).toContainText('08:00 to 16:30');
  await expect(row).toContainText('Saturday, Sunday');
  await expect(row).toContainText(SNAPSHOT_COMPANY.name);
  await expect(row).toContainText('Nobody');
  await expectNoAxeViolations(page);
  await noNotice(page);
  await snap(page, 'settings-shifts-row', {
    element: row,
    mask: [row.getByText(name, { exact: true })],
  });

  const change = row.getByRole('button', { name: `Change ${name}` });
  await change.click();
  await expect(heading(page, `Change ${name}`)).toBeVisible();
  await page.getByLabel('Ends at').fill('17:00');
  await expect(page.getByText('1 change not saved').filter({ visible: true })).toBeVisible();
  await save.click();
  await expect(row).toContainText('08:00 to 17:00');
  await expect(change).toBeFocused();

  const more = await chooseMore(page, name, 'Take out of use');
  const question = page.getByRole('alertdialog', { name: `Take ${name} out of use?` });
  await expect(question).toContainText('Nobody works it now.');
  await expectNoAxeViolations(page);
  await question.getByRole('button', { name: 'Keep in use' }).click();
  await expect(more).toBeFocused();
  await takeOut(page, name);
  await expect(row).toHaveCount(0);

  await page.getByRole('button', { name: /^Not in use/ }).click();
  const out = rowOf(dataGrid(page, 'Shifts not in use'), name);
  await expect(out).toContainText('Not in use');
  await expectNoAxeViolations(page);
  await chooseMore(page, name, 'Use again');
  await expect(out).toHaveCount(0);
  const filter = page.getByRole('button', { name: /^Not in use/ });
  if ((await filter.count()) > 0 && (await filter.getAttribute('aria-pressed')) === 'true') {
    await filter.click();
  }
  await expect(row).toContainText('08:00 to 17:00');
  await takeOut(page, name);
  await expect(row).toHaveCount(0);
});

test('a shift’s form stays inside a phone at twice the text', async ({ page }) => {
  await page.goto('/hr/shifts');
  await open(page, 'Add a shift', 'Add a shift');
  await expectRoomAtTwiceTheText(page);
});

test('with no signal a shift keeps what was typed, and a refusal goes with its question', async ({
  page,
  context,
}) => {
  const name = `Journey shift ${String(Date.now()).slice(-8)}`;
  await page.goto('/hr/shifts');
  await open(page, 'Add a shift', 'Add a shift');
  await page.getByLabel('For', { exact: true }).selectOption({ label: SNAPSHOT_COMPANY.name });
  await page.getByLabel('Name', { exact: true }).fill(name);
  const save = page.getByRole('button', { name: 'Save' });
  const lost = page.getByText('The answer did not arrive. Check your connection and try again.');
  await context.setOffline(true);
  await save.click();
  await expect(main(page).getByRole('alert').filter({ has: lost })).toBeVisible();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(name);
  await expectNoAxeViolations(page);
  await context.setOffline(false);
  await save.click();
  await expect(page.getByText('Shift saved.')).toBeVisible();
  const row = rowOf(dataGrid(page, 'Shifts in use'), name);
  await expect(row).toBeVisible();

  // A form opened, changed and left with no signal still asks, and still lets go (finding 7).
  await noNotice(page);
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  await open(page, 'Add a shift', 'Add a shift');
  await page.getByLabel('Name', { exact: true }).fill('Left behind');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await saysNothingIsSaved(page).getByRole('button', { name: 'Leave' }).click();
  await expect(heading(page, 'Shifts')).toBeVisible();
  await expect(main(page).getByRole('button', { name: 'Add a shift' }).first()).toBeFocused();
  await context.setOffline(false);

  // The question reads the list and the count of people again; the signal goes after both are in.
  let answers = 0;
  const count = (response: Response) => {
    if (response.request().method() === 'POST') answers += 1;
  };
  await expect(row).toContainText('Nobody');
  page.on('response', count);
  await chooseMore(page, name, 'Take out of use');
  const question = page.getByRole('alertdialog', { name: `Take ${name} out of use?` });
  await expect.poll(() => answers).toBe(2);
  page.off('response', count);
  await expect(question).toContainText('Nobody works it now.');
  await context.setOffline(true);
  await question.getByRole('button', { name: 'Take out of use' }).click();
  await expect(question).toContainText('The answer did not arrive.');
  await question.getByRole('button', { name: 'Keep in use' }).click();
  await expect(question).toHaveCount(0);
  await expect(lost).toHaveCount(0);
  await context.setOffline(false);
  await takeOut(page, name);
  await expect(row).toHaveCount(0);
});

test('a shift of all companies has no button while one company is viewed, and says why', async ({
  page,
}) => {
  const name = `Journey shared shift ${String(Date.now()).slice(-8)}`;
  await page.goto('/hr/shifts');
  await open(page, 'Add a shift', 'Add a shift');
  await page.getByLabel('For', { exact: true }).selectOption({ label: 'All companies' });
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Shift saved.')).toBeVisible();
  const row = rowOf(dataGrid(page, 'Shifts in use'), name);
  // Its form's address is kept, and the company then changed.
  await row.getByRole('button', { name: `Change ${name}` }).click();
  await expect(heading(page, `Change ${name}`)).toBeVisible();
  const kept = page.url();
  expect(kept).toContain('change=');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(row.getByRole('button', { name: `Change ${name}` })).toBeFocused();

  await showCompany(page, SNAPSHOT_COMPANY.name);
  await page.goto(kept);
  await expect(heading(page, 'Shifts')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
  await expect(row).toContainText('All companies');
  await expect(row.getByRole('button')).toHaveCount(0);
  await expect(
    page.getByText('Settings for all companies change only with All companies chosen at the top.'),
  ).toBeVisible();
  await expectNoAxeViolations(page);

  await showCompany(page, 'All companies');
  await page.goto('/hr/shifts');
  await takeOut(page, name);
  await expect(row).toHaveCount(0);
});

test('a shift another person changed meanwhile keeps their change', async ({ page, browser }) => {
  const name = `Journey two people ${String(Date.now()).slice(-8)}`;
  await page.goto('/hr/shifts');
  await open(page, 'Add a shift', 'Add a shift');
  await page.getByLabel('For', { exact: true }).selectOption({ label: SNAPSHOT_COMPANY.name });
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Save' }).click();
  const inUse = (on: Page) => rowOf(dataGrid(on, 'Shifts in use'), name);
  await expect(inUse(page)).toBeVisible();
  await takeOut(page, name);
  await expect(inUse(page)).toHaveCount(0);

  /** Changes the hour the shift ends at, and says no more. */
  const endAt = async (on: Page, time: string) => {
    await inUse(on)
      .getByRole('button', { name: `Change ${name}` })
      .click();
    await on.getByLabel('Ends at').fill(time);
    await on.getByRole('button', { name: 'Save' }).click();
  };

  // The other one's list was read while the shift was out of use. Meanwhile it is used again, ends
  // at another hour and is taken out again: Use again there keeps the new hour (finding 1).
  const other = await another(browser);
  await other.goto('/hr/shifts');
  await showNotInUse(other, true);
  await expect(rowOf(dataGrid(other, 'Shifts not in use'), name)).toBeVisible();
  await showNotInUse(page, true);
  await chooseMore(page, name, 'Use again');
  await expect(page.getByText(`${name} is in use again.`)).toBeVisible();
  if ((await page.getByRole('button', { name: /^Not in use/ }).count()) > 0) {
    await showNotInUse(page, false);
  }
  await endAt(page, '16:22');
  await expect(inUse(page)).toContainText('to 16:22');
  await takeOut(page, name);
  await expect(inUse(page)).toHaveCount(0);
  await chooseMore(other, name, 'Use again');
  await expect(other.getByText(`${name} is in use again.`)).toBeVisible();
  if ((await other.getByRole('button', { name: /^Not in use/ }).count()) > 0) {
    await showNotInUse(other, false);
  }
  await expect(inUse(other)).toContainText('to 16:22');

  // A form opened before the other's change is refused, and leads to what they changed (finding 9).
  await page.reload();
  await (await hydrated(inUse(page).getByRole('button', { name: `Change ${name}` }))).click();
  await page.getByLabel('Ends at').fill('15:00');
  await endAt(other, '16:33');
  await expect(inUse(other)).toContainText('to 16:33');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(main(page).getByRole('alert')).toContainText(
    'Someone else changed this while you had it open, so nothing was saved.',
  );
  await expect(page.getByLabel('Ends at')).toHaveValue('15:00');
  await expectNoAxeViolations(page);
  await main(page).getByRole('link', { name: 'Shifts' }).click();
  await saysNothingIsSaved(page).getByRole('button', { name: 'Leave' }).click();
  await expect(inUse(page)).toContainText('to 16:33');

  // On a slow line the question's button waits for the row, and takes it out as it is by then.
  await endAt(other, '16:11');
  await expect(inUse(other)).toContainText('to 16:11');
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/hr/shifts**', async (route) => {
    if (route.request().method() === 'POST') await held;
    await route.continue();
  });
  await chooseMore(page, name, 'Take out of use');
  const question = page.getByRole('alertdialog', { name: `Take ${name} out of use?` });
  const confirm = question.getByRole('button', { name: 'Take out of use' });
  await confirm.click();
  await expect(confirm).toHaveAttribute('aria-busy', 'true');
  release();
  await expect(question).toHaveCount(0);
  await showNotInUse(page, true);
  await expect(rowOf(dataGrid(page, 'Shifts not in use'), name)).toContainText('to 16:11');
  await other.context().close();
});

test('a form left by any way gives the row the keyboard, and Back then leaves the page', async ({
  page,
}) => {
  const name = `Journey way back ${String(Date.now()).slice(-8)}`;
  await page.goto('/hr/leave-types');
  await expect(heading(page, 'Kinds of leave')).toBeVisible();
  await (await hydrated(page.getByRole('link', { name: 'Shifts', exact: true }).first())).click();
  await expect(heading(page, 'Shifts')).toBeVisible();
  const history = await browserHistory(page);
  const before = await history.pages();
  await open(page, 'Add a shift', 'Add a shift');
  await page.getByLabel('For', { exact: true }).selectOption({ label: SNAPSHOT_COMPANY.name });
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Shift saved.')).toBeVisible();
  const change = rowOf(dataGrid(page, 'Shifts in use'), name).getByRole('button', {
    name: `Change ${name}`,
  });
  await expect(change).toBeFocused();
  expect((await history.pages()).at).toBe(before.at);

  const ways: (() => Promise<void>)[] = [
    () => page.getByRole('button', { name: 'Cancel' }).click(),
    () => main(page).getByRole('link', { name: 'Shifts' }).click(),
    () => history.back(),
  ];
  for (const typed of [false, true]) {
    for (const leave of ways) {
      await change.click();
      await expect(heading(page, `Change ${name}`)).toBeVisible();
      if (typed) await page.getByLabel('Name', { exact: true }).fill('Another name');
      await leave();
      if (typed) await saysNothingIsSaved(page).getByRole('button', { name: 'Leave' }).click();
      await expect(heading(page, 'Shifts')).toBeVisible();
      await expect(change).toBeFocused();
      expect((await history.pages()).at).toBe(before.at);
    }
  }
  await takeOut(page, name);
  await history.back();
  await expect(heading(page, 'Kinds of leave')).toBeVisible();
});

test('adds a kind of leave, takes it out of use and uses it again', async ({ page }) => {
  const name = `Journey kind ${String(Date.now()).slice(-8)}`;
  await page.goto('/hr/leave-types');
  await expect(heading(page, 'Kinds of leave')).toBeVisible();
  await expectNoAxeViolations(page);
  await open(page, 'Add a kind of leave', 'Add a kind of leave');
  await page.getByLabel('For', { exact: true }).selectOption({ label: SNAPSHOT_COMPANY.name });
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Days a year').fill('12');
  const save = page.getByRole('button', { name: 'Save' });
  // Paid or unpaid decides the salary sheet, so neither is chosen for the person.
  await save.click();
  await expect(page.getByText('Choose paid or unpaid.')).toBeVisible();
  await page.getByRole('radio', { name: 'Paid', exact: true }).check();
  await expectNoAxeViolations(page);
  await save.click();
  await expect(page.getByText('Kind of leave saved.')).toBeVisible();
  const row = rowOf(dataGrid(page, 'Kinds of leave in use'), name);
  await expect(row).toContainText('12 days');
  await expect(row).toContainText('Paid');
  await expectNoAxeViolations(page);
  await noNotice(page);
  await snap(page, 'settings-leave-kind-row', {
    element: row,
    mask: [row.getByText(name, { exact: true })],
  });

  await takeOut(page, name);
  await expect(row).toHaveCount(0);
  await page.getByRole('button', { name: /^Not in use/ }).click();
  const out = rowOf(dataGrid(page, 'Kinds of leave not in use'), name);
  await expect(out).toContainText('Not in use');
  await chooseMore(page, name, 'Use again');
  await expect(out).toHaveCount(0);
  const filter = page.getByRole('button', { name: /^Not in use/ });
  if ((await filter.count()) > 0 && (await filter.getAttribute('aria-pressed')) === 'true') {
    await filter.click();
  }
  await expect(row).toBeVisible();
  await takeOut(page, name);
  await expect(row).toHaveCount(0);
});

test('sets a holiday for one company, sees it in its year and takes it off again', async ({
  page,
}) => {
  const project = projectName();
  const year = new Date().getFullYear() + 1;
  const iso = `${String(year)}-${HR_JOURNEY.holiday.days[project]}`;
  // A second day of the project's own, ten days on.
  const secondIso = new Date(Date.parse(`${iso}T00:00:00Z`) + 10 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const name = `Journey holiday ${String(Date.now()).slice(-8)}`;
  const second = `${name} B`;
  const { company } = HR_JOURNEY.holiday;

  await page.goto('/hr/holidays');
  await expect(heading(page, 'Holidays')).toBeVisible();
  await expectNoAxeViolations(page);
  // Another year stays in the address, and Back leads to this one.
  await (await hydrated(page.getByLabel('Year', { exact: true }))).selectOption(String(year));
  await expect(page).toHaveURL(new RegExp(`year=${String(year)}`));

  await open(page, 'Add a holiday', 'Add a holiday');
  // Nobody is chosen for the person: a holiday for every company is never given by not looking.
  await expect(page.getByLabel('For', { exact: true })).toHaveValue('');
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await save.click();
  await expect(page.getByText('Choose who it is for.')).toBeVisible();
  await expect(page.getByText('Choose a day on the calendar')).toBeVisible();
  await page.getByLabel('For', { exact: true }).selectOption({ label: company });
  // The calendar follows the date typed, and the date the day pressed on the calendar.
  const date = page.getByLabel('Date', { exact: true });
  await date.fill(dmy(secondIso));
  await date.press('Tab');
  await expect(date).toHaveAccessibleDescription(named(secondIso, 'long'));
  const day = page.getByRole('button', { name: new RegExp(`^${named(iso, 'long')}`) });
  await day.click();
  await expect(day).toHaveAttribute('aria-pressed', 'true');
  await expect(date).toHaveValue(dmy(iso));
  await expectNoAxeViolations(page);
  // Next year's month moves with the year of the run: its days, its name and the day chosen.
  const month = page.getByRole('group', { name: 'Day' });
  await snap(page, 'settings-holiday-form', {
    element: main(page),
    mask: [
      month.getByRole('table'),
      month.getByText(monthOf(iso)),
      date,
      month.getByText(named(iso, 'long'), { exact: true }),
    ],
  });
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Save and add another' }).click();
  await expect(page.getByText('Holiday saved.')).toBeVisible();

  // The form stands ready for the next one, for the same company, with the first one marked.
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('');
  await expect(date).toHaveValue('');
  await expect(date).toBeFocused();
  await expect(page.getByLabel('For', { exact: true })).not.toHaveValue('');
  await expect(
    page.getByRole('button', { name: new RegExp(`^${named(iso, 'long')}.*${name}`) }),
  ).toBeVisible();
  await expectNoAxeViolations(page);
  await date.fill(dmy(secondIso));
  await page.getByLabel('Name', { exact: true }).fill(second);
  await save.click();
  await expect(heading(page, 'Holidays')).toBeVisible();

  const list = dataGrid(page, `Holidays in ${String(year)}`);
  const row = rowOf(list, new RegExp(`${name}(?! B)`));
  await expect(row).toContainText(company);
  await expect(row).toContainText(named(iso));
  await expect(rowOf(list, second)).toContainText(named(secondIso));
  await expectNoAxeViolations(page);

  // Taken off again, so the day is free for the next run: it asks first, saying whose day it is.
  const remove = await chooseMore(page, name, 'Remove');
  const question = page.getByRole('alertdialog', { name: `Remove ${name}?` });
  await expect(question).toContainText(
    `${name} on ${named(iso, 'long')} is a day off for everyone in ${company}.`,
  );
  await expect(question).toContainText('that day counts like any other for them');
  await expectNoAxeViolations(page);
  await question.getByRole('button', { name: 'Keep the holiday' }).click();
  await expect(remove).toBeFocused();
  await expect(row).toBeVisible();

  // With a holiday of the whole group on the same day, the day stays off, and it says so. The
  // group's is put into the answer alone: a real one would change every company's attendance.
  await page.route('**/hr/holidays**', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const response = await route.fetch();
    const group = {
      id: null,
      entityId: null,
      date: iso,
      updatedAt: null,
      name: `${name} of the group`,
    };
    const body = (await response.text()).replace(
      new RegExp(`"holidays":\\[(?=.*"${name}")`),
      `"holidays":[${JSON.stringify(group)},`,
    );
    return route.fulfill({ response, body });
  });
  await chooseMore(page, name, 'Remove');
  await expect(question).toContainText(
    'The whole group has a holiday on that day too, so it stays a day off for them.',
  );
  await expect(question).not.toContainText('counts like any other');
  await question.getByRole('button', { name: 'Keep the holiday' }).click();
  await page.unroute('**/hr/holidays**');

  await chooseMore(page, name, 'Remove');
  await expect(question).toContainText('that day counts like any other for them');
  await question.getByRole('button', { name: 'Remove the holiday' }).click();
  await expect(page.getByText('Holiday removed.')).toBeVisible();
  await expect(row).toHaveCount(0);
  await chooseMore(page, second, 'Remove');
  await page
    .getByRole('alertdialog', { name: `Remove ${second}?` })
    .getByRole('button', { name: 'Remove the holiday' })
    .click();
  await expect(rowOf(list, second)).toHaveCount(0);
  // The keyboard stays among the holidays: on the button of the one beside it, or on Add a holiday.
  await expect(page.locator('button:focus')).toHaveAccessibleName(/^(Rename |Add a holiday$)/);
});

test('next year entered from this year’s list loses no day', async ({ page }) => {
  const year = new Date().getFullYear() + 1;
  // A third day of the project's own, twenty days on.
  const iso = new Date(
    Date.parse(`${String(year)}-${HR_JOURNEY.holiday.days[projectName()]}T00:00:00Z`) +
      20 * 86_400_000,
  )
    .toISOString()
    .slice(0, 10);
  const name = `Journey first name ${String(Date.now()).slice(-8)}`;
  await page.goto('/hr/holidays');
  await open(page, 'Add a holiday', 'Add a holiday');
  await page.getByLabel('For', { exact: true }).selectOption({ label: HR_JOURNEY.holiday.company });
  const date = page.getByLabel('Date', { exact: true });
  const already = main(page).getByText(`This day is already ${name}`);
  await date.fill(dmy(iso));
  await page.getByLabel('Name', { exact: true }).fill(name);
  await expect(already).toHaveCount(0);
  await page.getByRole('button', { name: 'Save and add another' }).click();
  await expect(page.getByText('Holiday saved.')).toBeVisible();
  await expect(date).toHaveValue('');
  await expect(
    page.getByRole('button', { name: new RegExp(`^${named(iso, 'long')}.*${name}`) }),
  ).toBeVisible();
  await date.fill(dmy(iso));
  await expect(already).toBeVisible();
  // It stays said when the calendar is stepped to another year.
  for (let i = 0; i < 4; i++) {
    await page.getByRole('button', { name: /^The month before/ }).click();
  }
  await expect(page.getByRole('table', { name: /to choose the day/ })).toHaveAccessibleName(
    new RegExp(String(year - 1)),
  );
  await expect(already).toBeVisible();
  await expectNoAxeViolations(page);

  // At twice the text on a phone the form and the list stay inside the page (finding 8).
  await expectRoomAtTwiceTheText(page);
  await main(page).getByRole('link', { name: 'Holidays' }).click();
  await saysNothingIsSaved(page).getByRole('button', { name: 'Leave' }).click();
  await page.goto(`/hr/holidays?year=${String(year)}`);
  const row = rowOf(dataGrid(page, `Holidays in ${String(year)}`), name);
  await expect(row).toContainText(named(iso));
  await expectRoomAtTwiceTheText(page);
  await chooseMore(page, name, 'Remove');
  await page
    .getByRole('alertdialog', { name: `Remove ${name}?` })
    .getByRole('button', { name: 'Remove the holiday' })
    .click();
  await expect(row).toHaveCount(0);
});

test('a day another person names meanwhile keeps their holiday', async ({ page, browser }) => {
  const year = new Date().getFullYear() + 1;
  // A fourth day of the project's own, thirty days on.
  const iso = new Date(
    Date.parse(`${String(year)}-${HR_JOURNEY.holiday.days[projectName()]}T00:00:00Z`) +
      30 * 86_400_000,
  )
    .toISOString()
    .slice(0, 10);
  const tag = String(Date.now()).slice(-8);
  const [theirs, mine] = [`Journey theirs ${tag}`, `Journey mine ${tag}`];
  const address = `/hr/holidays?year=${String(year)}`;
  const fill = async (on: Page, name: string) => {
    await on.goto(address);
    await open(on, 'Add a holiday', 'Add a holiday');
    await on.getByLabel('For', { exact: true }).selectOption({ label: HR_JOURNEY.holiday.company });
    await on.getByLabel('Date', { exact: true }).fill(dmy(iso));
    await on.getByLabel('Name', { exact: true }).fill(name);
  };
  const save = (on: Page) => on.getByRole('button', { name: 'Save', exact: true }).click();
  const rowIn = (on: Page, name: string) =>
    rowOf(dataGrid(on, `Holidays in ${String(year)}`), name);

  // Both have the form open for one day that is no holiday yet; the other one saves first.
  const other = await another(browser);
  await fill(page, mine);
  await fill(other, theirs);
  await save(other);
  await expect(rowIn(other, theirs)).toBeVisible();
  await save(page);
  await expect(main(page).getByRole('alert')).toContainText(
    'Someone else changed the holiday of this day a moment ago, so nothing was saved.',
  );
  await expect(
    main(page).getByText(`This day is already ${theirs} for ${HR_JOURNEY.holiday.company}.`),
  ).toBeVisible();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(mine);
  await expectNoAxeViolations(page);

  // The other one begins to rename it. Meanwhile it gets its new name here, said and chosen, and
  // the older form does not give it another.
  await rowIn(other, theirs)
    .getByRole('button', { name: `Rename ${theirs}` })
    .click();
  await save(page);
  await expect(rowIn(page, mine)).toBeVisible();
  await other.getByLabel('Name', { exact: true }).fill(`${theirs} again`);
  await save(other);
  await expect(main(other).getByRole('alert')).toContainText(
    'Go back to the list to see their change, then make yours again.',
  );
  await other.context().close();

  await chooseMore(page, mine, 'Remove');
  await page
    .getByRole('alertdialog', { name: `Remove ${mine}?` })
    .getByRole('button', { name: 'Remove the holiday' })
    .click();
  await expect(rowIn(page, mine)).toHaveCount(0);
});

test.describe('offices', () => {
  const J = ATTENDANCE_JOURNEY;

  test('adds an office from pasted numbers, and takes it out of use', async ({ page }) => {
    // The office is the run's own, taken out at once so no check-in is measured from it; the seed
    // removes the journeys' offices before the next run.
    const name = `${J.officePrefix}${String(Date.now()).slice(-8)}`;
    await page.goto(`/hr/offices?company=${String(J.entityId)}`);
    await expect(heading(page, 'Offices')).toBeVisible();
    await expectNoAxeViolations(page);

    const save = page.getByRole('button', { name: 'Save' });
    const place = page.getByLabel('Location', { exact: true });
    const fill = async (called: string) => {
      await open(page, 'Add an office', 'Add an office or hub');
      await page.getByLabel('Name', { exact: true }).fill(called);
      await page.getByLabel('Counts within', { exact: true }).fill('150');
    };
    await fill(name);
    // A link is refused in words, and numbers the wrong way round are put right with one press.
    await place.fill('https://maps.app.goo.gl/example');
    await expect(page.getByText('A map link does not work here.')).toBeVisible();
    await place.fill('73.311900, 28.022900');
    await expect(page.getByText('These look the wrong way round')).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Swap them' }).click();
    await expect(place).toHaveValue('28.022900, 73.311900');
    await expect(place).toBeFocused();
    const map = page.getByRole('link', { name: 'See it on a map' });
    await expect(map).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(map).toHaveAttribute('href', /query=28\.022900,73\.311900$/);
    await expectNoAxeViolations(page);
    await snap(page, 'settings-office-form', {
      element: main(page),
      mask: [page.getByLabel('Name', { exact: true })],
    });
    await save.click();
    await expect(page.getByText('Office saved.')).toBeVisible();

    const office = rowOf(dataGrid(page, /^Offices and hubs of .* in use$/), name);
    await expect(office).toContainText('150 metres');
    await expect(office).toContainText('Office');
    const more = await chooseMore(page, name, 'Take out of use');
    const question = page.getByRole('alertdialog', { name: `Take ${name} out of use?` });
    await expect(question).toContainText(`are no longer measured from ${name}.`);
    await expectNoAxeViolations(page);
    await snap(page, 'settings-office-question', {
      element: question,
      mask: [question.getByText(name)],
    });
    await question.getByRole('button', { name: 'Keep in use' }).click();
    await expect(more).toBeFocused();
    await expect(office).toBeVisible();
    await takeOut(page, name);
    await expect(office).toHaveCount(0);

    // An office brought back answers late: the question about another office stays open.
    const second = name.replace(J.officePrefix, `${J.officePrefix}B `);
    await fill(second);
    await place.fill('28.022900, 73.311900');
    await save.click();
    await expect(rowOf(dataGrid(page, /^Offices and hubs of .* in use$/), second)).toBeVisible();
    const filter = page.getByRole('button', { name: /^Not in use/ });
    await filter.click();
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/hr/offices**', async (route) => {
      if (route.request().method() === 'POST') await held;
      await route.continue();
    });
    await chooseMore(page, name, 'Use again');
    await filter.click();
    await chooseMore(page, second, 'Take out of use');
    const other = page.getByRole('alertdialog', { name: `Take ${second} out of use?` });
    await expect(other).toContainText(`are no longer measured from ${second}.`);
    release();
    await expect(page.getByText(`${name} is in use again.`)).toBeVisible();
    await expect(other).toContainText(`are no longer measured from ${second}.`);
    // Both taken out again, so no check-in is measured from the run's own offices.
    await other.getByRole('button', { name: 'Take out of use' }).click();
    await expect(other).toHaveCount(0);
    await takeOut(page, name);
    await expect(office).toHaveCount(0);
  });
});

/** Each project publishes for a role of its own, so no two publish the same rule at once. */
const RULE_ROLES: Record<ProjectName, string> = {
  'desktop-light': 'Tele-Caller (Cold Calling)',
  'desktop-dark': 'Store Manager',
  phone: 'Field Engineer',
};

/** At twice the text on a phone nothing runs past the side (findings 8 and N3). */
async function expectRoomAtTwiceTheText(page: Page) {
  const before = page.viewportSize();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  for (const width of [320, 400]) {
    await page.setViewportSize({ width, height: 800 });
    await expectNothingPastTheSide(page);
  }
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '';
  });
  if (before !== null) await page.setViewportSize(before);
}

test('publishes an incentive rule on its page, reads it back in words and stops it', async ({
  page,
  browser,
}) => {
  const { entityId } = seededUsers().incentives;
  const role = RULE_ROLES[projectName()];
  const thisMonth = monthOf(monthLater(0));
  await page.goto(`/hr/incentive-rules?company=${String(entityId)}`);
  await expect(heading(page, 'Incentive rules')).toBeVisible();
  await expectNoAxeViolations(page);
  // The seed's own rule, in force since a month of 2025, is read as sentences.
  const seeded = page.getByRole('region', { name: 'Tele-Caller (Lead Calling)' });
  await expect(seeded).toContainText('Since June 2025');
  await snap(page, 'settings-incentive-rule', { element: seeded });

  await main(page).getByRole('link', { name: 'New rule' }).first().click();
  await expect(heading(page, 'New incentive rule')).toBeVisible();
  const publish = page.getByRole('button', { name: 'Publish' });
  // Nothing is chosen for the person, and the first thing missing takes the keyboard.
  await (await hydrated(publish)).click();
  await expect(page.getByText('Choose the role the rule is for.')).toBeVisible();
  await expect(page.getByLabel('Role', { exact: true })).toBeFocused();
  await expect(
    page.getByText('It is written out here once every choice above is made.'),
  ).toBeVisible();
  await expectNoAxeViolations(page);
  await page.getByLabel('Role', { exact: true }).selectOption({ label: role });
  // Calls cannot wait for a payment, so the choice is not offered.
  await page.getByText('Calls', { exact: true }).click();
  await expect(
    page.getByText("A customer's payment can release only orders and kW."),
  ).toBeVisible();
  await page.getByText('Orders', { exact: true }).click();
  await page.getByLabel('From % of the target').fill('80');
  await page.getByLabel('Rupees for each order').fill('500');
  await page.getByRole('button', { name: 'Add a level' }).click();
  await expect(page.getByLabel('From % of the target').nth(1)).toBeFocused();
  await page.getByLabel('From % of the target').nth(1).fill('80');
  await page.getByLabel('Rupees for each order').nth(1).fill('750');
  await page.getByRole('radio', { name: 'Each level pays only for the orders inside it' }).check();
  await page.getByRole('radio', { name: 'Once the order is paid in full' }).check();
  await publish.click();
  await expect(page.getByText('Another level starts here. Give each its own.')).toBeVisible();
  await page.getByLabel('From % of the target').nth(1).fill('100');
  const words = page.getByRole('region', { name: 'The rule in words' });
  await expect(words).toContainText(`${role}, from ${thisMonth}`);
  await expect(words).toContainText('From 80 % of the target, ₹500.00 for each order');
  await expect(words).toContainText('From 100 % of the target, ₹750.00 for each order');
  await expect(words).toContainText('Those below the first level pay nothing.');
  await expectNoAxeViolations(page);
  // The month is this one, and what the rule replaces goes by the runs before.
  await snap(page, 'settings-incentive-form', {
    element: main(page),
    mask: [page.getByLabel('Starts in'), words],
  });

  // Another person writes a rule for the same role and work, before this one is published.
  const other = await another(browser);
  await other.goto(`/hr/incentive-rules/new?company=${String(entityId)}`);
  await (await hydrated(other.getByLabel('Role', { exact: true }))).selectOption({ label: role });
  await main(other).getByText('Orders', { exact: true }).click();
  await other.getByLabel('From % of the target').fill('90.123');
  await other.getByLabel('Rupees for each order').fill('600');
  await other.getByRole('radio', { name: 'The level reached pays for every order' }).check();
  await other.getByRole('radio', { name: 'Once HR confirms the month' }).check();
  const theirs = other.getByRole('button', { name: 'Publish' });
  await theirs.click();
  await expect(other.getByText('Give at most two digits after the point.')).toBeVisible();
  await other.getByLabel('From % of the target').fill('90.12');

  await publish.click();
  await expect(page.getByText('Rule published.')).toBeVisible();

  // Theirs is refused, keeps what was typed and says what it would do now (findings 9 and 14).
  await theirs.click();
  await expect(main(other).getByRole('alert')).toContainText(
    'Someone else changed the rules of this role a moment ago, so nothing was saved.',
  );
  await expect(other.getByLabel('From % of the target')).toHaveValue('90.12');
  await expect(other.getByRole('region', { name: 'The rule in words' })).toContainText(
    `It takes the place of the rule from ${thisMonth}.`,
  );
  await other.context().close();

  const section = page.getByRole('region', { name: role });
  await expect(section).toContainText('In force');
  await expect(section).toContainText(`Since ${thisMonth}`);
  await expect(section).toContainText('From 80 % of the target, ₹500.00 for each order');
  await expect(section).toContainText('Each level pays only for the orders inside it.');
  await expect(section).toContainText('Paid out once the order is paid in full.');
  await expectNoAxeViolations(page);

  // The notice would lie over the menu.
  await noNotice(page);

  // A change starts from the rule there is, and says what it takes the place of.
  await section.getByRole('link', { name: `Change Orders for ${role}` }).click();
  await expect(heading(page, 'Change an incentive rule')).toBeVisible();
  await expect(page.getByLabel('From % of the target').nth(1)).toHaveValue('100');
  const next = monthLater(2);
  await page.getByLabel('Rupees for each order').first().fill('600');
  await page.getByLabel('Starts in').selectOption(next);
  await expect(words).toContainText(`It takes the place of the rule from ${thisMonth}.`);
  await publish.click();
  await expect(section).toContainText(`From ${monthOf(next)}`);
  await expect(section).toContainText('Coming');
  await noNotice(page);

  // While a stop is still to come it can be taken back, and not stopped again (finding 3). The rule
  // that was to begin after it comes back too, and is not named as gone (finding N1).
  const between = monthLater(1);
  await chooseMore(page, `Orders for ${role}`, 'Stop');
  const stopping = page.getByRole('alertdialog', { name: `Stop the rule of ${role} for orders?` });
  await stopping.getByLabel('Stop from').selectOption(between);
  await expect(stopping).toContainText(
    `The rule coming in ${monthOf(next)} will then never begin.`,
  );
  await stopping.getByRole('button', { name: 'Stop the rule' }).click();
  await expect(section).toContainText(`Stops from ${monthOf(between)}`);
  await noNotice(page);
  const more = page.getByRole('button', { name: `Actions for Orders for ${role}` });
  await (await hydrated(more)).click();
  await expect(page.getByRole('menuitem')).toHaveText(['Do not stop']);
  await expectNoAxeViolations(page);
  await page.getByRole('menuitem', { name: 'Do not stop' }).click();
  await expect(page.locator('[data-sonner-toast]')).toContainText(
    `The stop is taken back, and all is as it was before. From ${monthOf(between)} it pays ₹500.00 to ₹750.00 for each order. From ${monthOf(next)} it pays ₹600.00 to ₹750.00 for each order.`,
  );
  await expect(section).not.toContainText(`Stops from ${monthOf(between)}`);
  await expect(section).toContainText(`Since ${thisMonth}`);
  await expect(section).toContainText(`From ${monthOf(next)}`);
  // Each is there once: the one in force, and the one coming.
  for (const amount of ['₹500.00', '₹600.00']) {
    await expect(
      section.getByText(`From 80 % of the target, ${amount} for each order`),
    ).toHaveCount(1);
  }
  await expect(more).toBeFocused();
  await expectRoomAtTwiceTheText(page);
  await noNotice(page);

  // Stopping it from this month names the role and what is counted, and what never begins.
  await chooseMore(page, `Orders for ${role}`, 'Stop');
  const question = page.getByRole('alertdialog', { name: `Stop the rule of ${role} for orders?` });
  await expect(question).toContainText(`From ${thisMonth} it pays nothing.`);
  await expect(question).toContainText('Months already worked out keep what they earned.');
  await expect(question).toContainText(
    `The rule coming in ${monthOf(next)} will then never begin.`,
  );
  await expectNoAxeViolations(page);
  await question.getByRole('button', { name: 'Keep the rule' }).click();
  await chooseMore(page, `Orders for ${role}`, 'Stop');
  await question.getByRole('button', { name: 'Stop the rule' }).click();
  await expect(page.getByText('Rule stopped.')).toBeVisible();
  await expect(section).toContainText('Stopped');
  await expect(section).toContainText('It pays nothing.');
  await expect(section).not.toContainText('Coming');
  await section.getByText('Earlier versions').click();
  await expect(section).toContainText('Replaced before it began');
  await expectNoAxeViolations(page);
});

test.describe('as the Lead Converter', () => {
  test.use(signedInAs('converter'));

  test('the rules and the page of a new one are not found', async ({ page }) => {
    const { entityId } = seededUsers().incentives;
    for (const path of ['/hr/incentive-rules', '/hr/incentive-rules/new']) {
      await page.goto(`${path}?company=${String(entityId)}`);
      await expect(
        page
          .getByRole('heading', { name: 'We couldn’t find this screen' })
          .or(page.getByRole('heading', { name: "We couldn't find this screen" })),
      ).toBeVisible();
      await expect(main(page).getByRole('button', { name: 'Publish' })).toHaveCount(0);
    }
  });
});
