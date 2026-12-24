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
import { storageStatePath, type SignedInRole } from './support/users';

// A person leaves (docs/03-roadmap-appendix/phase5.md §6.4). The person, their role and their staff
// record are made through the screens alone, in RCREF, where no journey counts people and no
// picture of Home is taken. HR gives a last day still to come, which leaves them at work, gives it
// another day and takes it back with one press; then one that has passed. The Executive reads on
// Home who can still sign in and closes it there, and HR puts the person back on the staff list.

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

/** Opens a person's page from the staff list, those who left included when asked. */
async function openPerson(page: Page, left = false): Promise<void> {
  await page.goto('/hr/people');
  if (left) await (await hydrated(page.getByLabel('Show people who have left'))).check();
  await (await hydrated(page.getByLabel('Search by name'))).fill(name);
  await rowOf(dataGrid(page, 'Staff'), name).getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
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
    await exec.goto('/admin/users');
    await (await hydrated(exec.getByRole('button', { name: 'Invite a person' }))).click();
    const invite = exec.getByRole('dialog', { name: 'Invite a person' });
    await invite.getByLabel('Full name').fill(name);
    await invite.getByLabel('Work email').fill(email);
    await invite.getByLabel(COMPANY, { exact: true }).selectOption({ label: 'Store Manager' });
    await invite.getByRole('button', { name: 'Send invitation' }).click();
    await expect(invite).toBeHidden();

    // HR puts them on the staff list with that sign-in.
    await page.goto('/hr/people');
    await (await hydrated(page.getByRole('button', { name: 'Add a person' }))).click();
    const add = page.getByRole('dialog', { name: 'Add a person to the staff' });
    await add.getByLabel('Company', { exact: true }).selectOption({ label: COMPANY });
    await add.getByLabel('Name', { exact: true }).fill(name);
    await add.getByLabel('Their sign-in').selectOption({ label: name });
    await add.getByLabel('Joined on').fill('01-04-2024');
    await add.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Details saved.')).toBeVisible();
    await openPerson(page);
    await expect(page.getByText('On the staff', { exact: true })).toBeVisible();

    // A last day a month from now: they are at work until it is over.
    await (await hydrated(page.getByRole('button', { name: 'Mark as left' }))).click();
    const leave = question(page, `Mark ${name} as left?`);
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
    await expect(page.getByRole('button', { name: 'Ask for leave' })).toBeVisible();
    await savedMessagesGone(page);
    await expectNoAxeViolations(page);

    // Another day, and then none at all.
    await page.getByRole('button', { name: 'Change last day' }).click();
    const change = question(page, `Change the last day of ${name}?`);
    await expect(change.getByLabel('Last day on the staff')).toHaveValue(day(30));
    await change.getByLabel('Last day on the staff').fill(day(20));
    await change.getByRole('button', { name: 'Change last day' }).click();
    await expect(change).toHaveCount(0);
    await expect(page.getByText(`Leaves on ${day(20)}`)).toBeVisible();
    await page.goto('/hr/people');
    await (await hydrated(page.getByLabel('Search by name'))).fill(name);
    await expect(rowOf(dataGrid(page, 'Staff'), name)).toContainText(`Leaves on ${day(20)}`);
    await openPerson(page);
    await (await hydrated(page.getByRole('button', { name: 'Take it back' }))).click();
    await expect(page.getByText(`${name} stays on the staff list.`)).toBeVisible();
    await expect(page.getByText('On the staff', { exact: true })).toBeVisible();

    // Yesterday was the last one: off the list, and their sign-in is still open.
    await page.getByRole('button', { name: 'Mark as left' }).click();
    await leave.getByLabel('Last day on the staff').fill(day(-1));
    await leave.getByRole('button', { name: 'Mark as left' }).click();
    await expect(page.getByText(`Left on ${day(-1)}`)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ask for leave' })).toHaveCount(0);

    // Home names them to the Executive, who closes it from there.
    await exec.goto('/home');
    const waiting = exec.getByRole('list', { name: 'Left, and can still sign in' });
    const line = waiting.getByRole('listitem').filter({ hasText: name });
    await expect(line).toContainText(`${name} left on ${day(-1)}`);
    await expect(line).toContainText(`They still have a role in ${COMPANY}.`);
    await expectNoAxeViolations(exec);
    const theirs = (await line.getByRole('link').getAttribute('href')) ?? '';
    expect(theirs).toContain('/admin/users?person=');
    // The name and the day are this run's.
    await snap(exec, 'home-left-sign-in', { element: line, mask: [line.getByRole('link')] });
    await (await hydrated(line.getByRole('button', { name: `Suspend ${name}` }))).click();
    const close = question(exec, `Suspend ${name}`);
    // The question is fetched when it is asked, so axe would find the page still before it fades in.
    await expect(close).toBeVisible();
    await expectNoAxeViolations(exec, QUESTION_ONLY);
    await close.getByRole('button', { name: 'Suspend', exact: true }).click();
    await expect(exec.getByText(`${name} is suspended.`)).toBeVisible();
    await expect(line).toHaveCount(0);
    // Their name led to them alone in Team members.
    await exec.goto(theirs);
    await expect(rowOf(dataGrid(exec, 'Team members'), name)).toContainText('Left');
    await exec.context().close();
  });

  test('HR puts the person back on the staff list, with the day and why', async ({ page }) => {
    await openPerson(page, true);
    await (await hydrated(page.getByRole('button', { name: 'Put back on the list' }))).click();
    const back = question(page, `Put ${name} back on the staff list?`);
    await expect(back).toContainText('an Executive reactivates it on Team members');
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
    await expect(page.getByText('On the staff', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark as left' })).toBeVisible();
  });
});
