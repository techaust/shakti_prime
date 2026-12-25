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
import { runLetters } from './support/run-letters';
import { chooseFromMore } from './support/settings';
import { storageStatePath, type SignedInRole } from './support/users';

// A person leaves (docs/03-roadmap-appendix/phase5.md §6.4). The person, their role and their staff
// record are made through the screens alone, in RCREF, where no journey counts people and no
// picture of Home is taken. HR gives a last day still to come, which leaves them at work, gives it
// another day and takes it back with one press; then one that has passed. The Executive reads on
// Home who can still sign in and closes it there, and HR puts the person back on the staff list. On
// the way each question is asked with no signal once, and Home is read before HR changes its mind.

test.describe.configure({ mode: 'serial' });

const COMPANY = 'RCREF';

/** `DD-MM-YYYY` of the day `n` days from today in India. */
function day(n: number): string {
  const at = new Date(Date.now() + 330 * 60_000 + n * 86_400_000);
  const [y = '', m = '', d = ''] = at.toISOString().slice(0, 10).split('-');
  return `${d}-${m}-${y}`;
}

async function asRole(browser: Browser, role: SignedInRole): Promise<Page> {
  const context = await browser.newContext({ storageState: storageStatePath(role) });
  return context.newPage();
}

/** The person of one try, whose name no other journey or run has. */
let name = '';

/** The question asked under that title. */
const question = (page: Page, title: string): Locator =>
  page.getByRole('alertdialog', { name: title });

/** Axe on the open question alone. Each is on the page first, since axe waits only for what is there. */
const QUESTION_ONLY = { include: '[role="alertdialog"]' };

/** A finger's room on a phone (docs/08-design-system.md §2, rule 5). */
async function touchable(target: Locator): Promise<void> {
  if (projectName() !== 'phone') return;
  expect((await target.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
}

/**
 * Presses with no signal: the part does not open and says so, and the page is still there with the
 * button on it. The next press, with signal, opens it.
 */
async function pressedWithoutSignal(page: Page, button: Locator, opens: Locator): Promise<void> {
  await hydrated(button);
  await page.context().setOffline(true);
  await button.click();
  await expect(page.getByText('This did not open. Check your connection')).toBeVisible();
  await expect(button).toBeVisible();
  await expect(opens).toHaveCount(0);
  await page.context().setOffline(false);
  await savedMessagesGone(page);
  await button.click();
  await expect(opens).toBeVisible();
}

/** The person's row on the staff list, under Working here or Left. */
async function listed(page: Page, view: 'here' | 'left'): Promise<Locator> {
  await page.goto(`/hr/people?view=${view}`);
  await (await hydrated(page.getByRole('searchbox', { name: 'Find a person by name' }))).fill(name);
  const list = view === 'left' ? 'People who have left' : 'Everyone who works here';
  return rowOf(dataGrid(page, list), name);
}

/** Opens a person's page from the staff list. */
async function openPerson(page: Page, view: 'here' | 'left' = 'here'): Promise<void> {
  await (await listed(page, view)).getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

/** An act of HR's under More on the person's page, once its menu is open. */
async function inMore(page: Page, item: string): Promise<Locator> {
  await (await hydrated(page.getByRole('button', { name: `More about ${name}` }))).click();
  return page.getByRole('menuitem', { name: item });
}

/** The person is on the staff, with no last day given. */
async function onTheStaff(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: `More about ${name}` })).toBeVisible();
  await expect(page.getByText(/^(Leaves|Left) on /)).toHaveCount(0);
}

test.describe('HR and an Executive', () => {
  test.use(signedInAs('hrAdmin'));

  test('a last day still to come leaves the person at work, and one that passed leaves their sign-in to an Executive', async ({
    page,
    browser,
  }) => {
    test.setTimeout(240_000);
    const tag = runLetters(String(Date.now()).slice(-7));
    name = `Leaver ${projectName().replace('-', ' ')} ${tag}`;
    const email = `${name.toLowerCase().replaceAll(' ', '-')}@shakti.test`;

    // The Executive invites them.
    const exec = await asRole(browser, 'executive');
    await exec.goto('/admin/users?invite=1');
    await (await hydrated(exec.getByLabel('Full name'))).fill(name);
    await exec.getByLabel('Work email').fill(email);
    await exec.getByLabel(COMPANY, { exact: true }).selectOption({ label: 'Store Manager' });
    await exec.getByRole('button', { name: 'Send invitation' }).click();
    await expect(exec.getByText(`Invitation sent to ${email}.`)).toBeVisible();

    // HR puts them on the staff list with that sign-in.
    await page.goto('/hr/people/new');
    await (
      await hydrated(page.getByLabel('Company', { exact: true }))
    ).selectOption({ label: COMPANY });
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByLabel('Works under').selectOption({ label: 'Nobody' });
    await page.getByLabel('Shift', { exact: true }).selectOption({ label: 'No shift yet' });
    await page.getByLabel('Their sign-in').selectOption({ label: name });
    await page.getByLabel('Joined on').fill('01-04-2024');
    await page.getByRole('button', { name: 'Add the person' }).click();
    await expect(page.getByText(`${name} is on the staff list.`)).toBeVisible();
    await openPerson(page);
    await onTheStaff(page);

    // A last day a month from now: they are at work until it is over. The question is asked with no
    // signal first: the page stays and says that it did not open.
    const leave = question(page, `Mark ${name} as left?`);
    const mark = await inMore(page, 'Mark as left');
    await expect(mark).toBeVisible();
    await page.context().setOffline(true);
    await mark.click();
    await expect(page.getByText('This did not open. Check your connection')).toBeVisible();
    await expect(leave).toHaveCount(0);
    await page.context().setOffline(false);
    await savedMessagesGone(page);
    await (await inMore(page, 'Mark as left')).click();
    await expect(leave).toBeVisible();
    await expect(leave).toContainText('Until their last day is over they work as before.');
    await expect(leave).toContainText('This does not close their sign-in.');
    await expectNoAxeViolations(page, QUESTION_ONLY);
    await snap(page, 'mark-as-left', { element: leave, mask: [leave.getByRole('heading')] });
    await leave.getByRole('button', { name: 'Mark as left' }).click();
    await expect(leave.getByText('Type their last day.')).toBeVisible();
    await leave.getByLabel('Last day on the staff').fill(day(30));
    await leave.getByRole('button', { name: 'Mark as left' }).click();
    await expect(leave).toHaveCount(0);
    await expect(page.getByText(`Leaves on ${day(30)}`)).toBeVisible();
    await expect(page.getByText('Until that day is over they work as before.')).toBeVisible();
    await touchable(page.getByRole('button', { name: 'Take it back' }));
    await savedMessagesGone(page);
    await expectNoAxeViolations(page);

    // Another day, and then none at all.
    await (await inMore(page, 'Change last day')).click();
    const change = question(page, `Change the last day of ${name}?`);
    await expect(change.getByLabel('Last day on the staff')).toHaveValue(day(30));
    await change.getByLabel('Last day on the staff').fill(day(20));
    await change.getByRole('button', { name: 'Change last day' }).click();
    await expect(change).toHaveCount(0);
    await expect(page.getByText(`Leaves on ${day(20)}`)).toBeVisible();
    await expect(await listed(page, 'here')).toContainText(`Leaves on ${day(20)}`);
    await openPerson(page);
    await (await hydrated(page.getByRole('button', { name: 'Take it back' }))).click();
    await expect(page.getByText(`${name} stays on the staff list.`)).toBeVisible();
    await onTheStaff(page);
    // The band went with its button: the focus is at the top of the page, on the name.
    await expect(page.locator('h1 :focus')).toHaveText(name);

    // Yesterday was the last one: off the list, and their sign-in is still open.
    const leftYesterday = async () => {
      await (await inMore(page, 'Mark as left')).click();
      await leave.getByLabel('Last day on the staff').fill(day(-1));
      await leave.getByRole('button', { name: 'Mark as left' }).click();
      await expect(page.getByText(`Left on ${day(-1)}`)).toBeVisible();
    };
    const putBack = page.getByRole('button', { name: 'Put back on the list' });
    await leftYesterday();
    await expect(page.getByRole('button', { name: `More about ${name}` })).toHaveCount(0);
    // The pressed button is gone: the focus is on what undoes it.
    await expect(putBack).toBeFocused();

    // Home names them to the Executive, who closes it from there.
    await exec.goto('/home');
    const waiting = exec.getByRole('list', { name: 'Left, and can still sign in' });
    const line = waiting.getByRole('listitem').filter({ hasText: name });
    await expect(line).toContainText(`${name} left on ${day(-1)}`);
    await expect(line).toContainText(`They still have a role in ${COMPANY}.`);
    await expectNoAxeViolations(exec);
    const theirs = (await line.getByRole('link').getAttribute('href')) ?? '';
    expect(theirs).toMatch(/^\/admin\/users\/[0-9a-f-]{36}$/);
    // The name and the day are this run's.
    await snap(exec, 'home-left-sign-in', { element: line, mask: [line.getByRole('link')] });
    await touchable(line.getByRole('link'));
    const close = question(exec, `Suspend ${name}`);
    const suspend = line.getByRole('button', { name: `Suspend ${name}` });
    await pressedWithoutSignal(exec, suspend, close);
    // The question is fetched when it is asked, so axe would find the page still before it fades in.
    await expect(close).toBeVisible();
    await expectNoAxeViolations(exec, QUESTION_ONLY);

    // HR has them back while the question is open: the press is refused in plain words, and the
    // person can still sign in.
    const back = question(page, `Put ${name} back on the staff list?`);
    await pressedWithoutSignal(page, putBack, back);
    await back.getByLabel('Back on the staff list from').fill(day(0));
    await back.getByLabel('Reason').fill('Marked as left by mistake');
    await back.getByRole('button', { name: 'Put back' }).click();
    await onTheStaff(page);
    await close.getByRole('button', { name: 'Suspend', exact: true }).click();
    await expect(close).toContainText('This changed while it was open on your screen');
    await expect(close).toContainText('They are on it again');
    await expectNoAxeViolations(exec, QUESTION_ONLY);
    await close.getByRole('button', { name: 'Cancel' }).click();
    await exec.goto('/home');
    await expect(exec.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(line).toHaveCount(0);

    // They leave after all. Their page in People says so, and what the tab counts is who it names.
    await savedMessagesGone(page);
    await leftYesterday();
    await exec.goto(theirs);
    await expect(exec.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(exec.getByText(`${name} left on ${day(-1)}`)).toBeVisible();
    await expectNoAxeViolations(exec);
    const askThere = exec.getByRole('main').getByRole('button', { name: 'Suspend', exact: true });
    await (await hydrated(askThere)).click();
    await expect(close).toBeVisible();
    await close.getByRole('button', { name: 'Cancel' }).click();
    await expect(askThere).toBeFocused();
    const only = `q=${encodeURIComponent(name)}`;
    await exec.goto(`/admin/users?view=needs_you&${only}`);
    await expect(exec.getByRole('link', { name: /^Needs you 1/ })).toBeVisible();
    await expect(line).toContainText(`${name} left on ${day(-1)}`);
    await expect(exec.getByText('Nobody matches.', { exact: false })).toHaveCount(0);
    await touchable(line.getByRole('link'));
    await expectNoAxeViolations(exec);

    // Closed there: the line goes, and so does the number.
    await (await hydrated(suspend)).click();
    await close.getByRole('button', { name: 'Suspend', exact: true }).click();
    await expect(exec.getByText(`${name} is suspended.`)).toBeVisible();
    await expect(line).toHaveCount(0);
    await expect(exec.getByRole('link', { name: /^Needs you/ })).not.toContainText('1');
    // Under Left they are listed, and their page says how they stand.
    await exec.goto(`/admin/users?view=left&${only}`);
    const inPeople = rowOf(dataGrid(exec, 'People'), name);
    await expect(inPeople).toContainText('Left');
    await inPeople.getByRole('link', { name, exact: true }).click();
    await expect(exec.getByRole('heading', { name, level: 1 })).toBeVisible();
    const stands = (word: string) => exec.getByRole('main').getByText(word, { exact: true });
    await expect(stands('Left')).toBeVisible();
    await expect(exec.getByRole('link', { name: 'Change roles' })).toBeVisible();
    const gone = 'If they are back at work, ask HR to put them back on the staff list too.';
    const reactivate = async (says: boolean) => {
      await chooseFromMore(exec, 'Reactivate');
      const asked = question(exec, `Reactivate ${name}?`);
      await expect(asked).toBeVisible();
      await expect(asked.getByText(gone)).toHaveCount(says ? 1 : 0);
      await asked.getByRole('button', { name: 'Cancel' }).click();
      await expect(asked).toHaveCount(0);
    };
    await reactivate(true);
    // Back on the list: their sign-in is closed still, and nothing says that they have left.
    await savedMessagesGone(page);
    await putBack.click();
    await back.getByLabel('Back on the staff list from').fill(day(0));
    await back.getByLabel('Reason').fill('Marked as left by mistake');
    await back.getByRole('button', { name: 'Put back' }).click();
    await onTheStaff(page);
    await exec.goto(theirs);
    await expect(stands('Suspended')).toBeVisible();
    await expect(stands('Left')).toHaveCount(0);
    await reactivate(false);
    await exec.goto(`/admin/users?view=suspended&${only}`);
    await expect(inPeople).toContainText('Suspended');
    await exec.context().close();
    // For the journey after this one.
    await savedMessagesGone(page);
    await leftYesterday();
  });

  test('HR puts the person back on the staff list, with the day and why', async ({ page }) => {
    await openPerson(page, 'left');
    await (await hydrated(page.getByRole('button', { name: 'Put back on the list' }))).click();
    const back = question(page, `Put ${name} back on the staff list?`);
    await expect(back).toContainText('an Executive reactivates it in People');
    await expectNoAxeViolations(page, QUESTION_ONLY);
    // The day it names is yesterday's.
    await snap(page, 'put-back', {
      element: back,
      mask: [back.getByRole('heading'), back.getByText(`after their last day on ${day(-1)}`)],
    });
    await back.getByRole('button', { name: 'Put back' }).click();
    await expect(back.getByText('Say why they are back on the staff list.')).toBeVisible();
    await back.getByLabel('Back on the staff list from').fill(day(0));
    await back.getByLabel('Reason').fill('Marked as left by mistake');
    await back.getByRole('button', { name: 'Put back' }).click();
    await expect(page.getByText(`${name} is back on the staff list.`)).toBeVisible();
    await onTheStaff(page);
    await expect(await inMore(page, 'Mark as left')).toBeVisible();
  });
});
