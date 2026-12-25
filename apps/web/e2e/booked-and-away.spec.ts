import type { Browser, BrowserContext, Page } from '@playwright/test';
import { AWAY_JOURNEY } from './booked-and-away-fixtures';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  savedMessagesGone,
  signedInAs,
  signedOut,
  test,
} from './support/fixtures';
import { scheduleOf } from './support/schedule';
import { signInThroughScreens } from './support/sign-in';
import { standInForTurnstile } from './support/turnstile';
import { emailFor, storageStatePath } from './support/users';

// Booking somebody who is away (docs/runs/phase7/fu-booked-and-away.md): story 5 of the joined walk,
// what stands in a person's name. HR asks for leave for a Field Engineer; the Project Manager, who
// reads nobody's leave, is told that they asked to be away and books them all the same. The
// Executive reads the visit in the question before the leave is approved; the visit then waits
// under Somebody else has to go until the Project Manager gives it on. The one who has it next is
// taken off the project, and given a last day; the first one changes role with a visit in their
// name. Each question names the visit, and nothing the Project Manager is sent holds the kind of
// the leave or its reason.

test.describe.configure({ mode: 'serial' });

const J = AWAY_JOURNEY;
const VISIT = `${J.customer}, ${J.village}`;
const DAY = { hour: '10:00' };
const WITH_VISIT = '1 visit is booked on these days.';

/** The planner's own browser, with every answer the server gave it kept. */
async function plannerOf(
  browser: Browser,
): Promise<{ page: Page; answers: () => Promise<string> }> {
  const context: BrowserContext = await browser.newContext(signedOut);
  if (process.env.E2E_REAL_TURNSTILE !== '1') await standInForTurnstile(context);
  const page = await context.newPage();
  const kept: Promise<string>[] = [];
  // Documents, the RSC payload and server actions' answers, once whole: a page left while something
  // was still on its way never gets the rest of it, and waiting for that would never end.
  page.on('requestfinished', (request) => {
    kept.push(
      request.response().then(async (answer) => {
        const kind = answer?.headers()['content-type'] ?? '';
        // A redirect has no body to read.
        const read = answer !== null && answer.status() < 300 && /html|x-component|json/.test(kind);
        return read ? answer.text() : '';
      }),
    );
  });
  await signInThroughScreens(page, emailFor(J.planner.key));
  return { page, answers: async () => (await Promise.all(kept)).join('\n') };
}

/** Fills the visit's form for the journey's day, and presses `button`. */
async function choose(page: Page, who: string, button: string): Promise<void> {
  const other = page.getByRole('radio', { name: 'Choose another time' });
  await hydrated(page.getByRole('button', { name: button }));
  if ((await other.count()) > 0) await other.check();
  await page.getByLabel('Who goes').selectOption({ label: who });
  await page.getByRole('textbox', { name: 'Day', exact: true }).fill(J.typedDay[projectName()]);
  await page.getByLabel('Starts at').fill(DAY.hour);
  await page.getByRole('button', { name: button }).click();
}

/** The visits somebody else has to go on, above the board. */
const needing = (page: Page) =>
  page
    .getByRole('region', { name: /^Somebody else has to go on \d+ visits?$/ })
    .getByRole('listitem')
    .filter({ has: page.locator('a[href*="/move"]') });

test.describe('somebody booked who is away', () => {
  test.use(signedInAs('executive'));

  test('is told to whoever books, asked about before each decision, and given to somebody else', async ({
    page,
    browser,
  }) => {
    test.setTimeout(180_000);
    const project = projectName();
    const [first, second] = [J.engineers[project].name, J.others[project].name];
    const day = J.typedDay[project];
    const visitsOf = `/projects/schedule/new?company=${String(J.entityId)}&project=${J.projectId[project]}`;
    const peoplePage = `/projects/${String(J.entityId)}/${J.projectId[project]}/people`;

    // HR asks for leave for the first of them, with a reason.
    const hr = await (
      await browser.newContext({ storageState: storageStatePath('hrAdmin') })
    ).newPage();
    const openPerson = async (name: string) => {
      await hr.goto('/hr/people?view=here');
      await (
        await hydrated(hr.getByRole('searchbox', { name: 'Find a person by name' }))
      ).fill(name);
      await rowOf(dataGrid(hr, 'Everyone who works here'), name)
        .getByRole('link', { name })
        .click();
      await expect(hr.getByRole('heading', { name, level: 1 })).toBeVisible();
    };
    const inMore = async (name: string, item: string) => {
      await (await hydrated(hr.getByRole('button', { name: `More about ${name}` }))).click();
      await hr.getByRole('menuitem', { name: item }).click();
    };
    await openPerson(first);
    await inMore(first, 'Ask for leave for them');
    const ask = hr.getByRole('dialog', { name: `Ask for leave for ${first}` });
    await ask.getByLabel('Leave type', { exact: true }).selectOption({ label: J.leaveType });
    await ask.getByLabel('First day').fill(day);
    await ask.getByLabel('Last day').fill(day);
    await ask.getByLabel('Note', { exact: true }).fill(J.reason);
    await ask.getByRole('button', { name: 'Ask for leave' }).click();
    await expect(hr.getByText('Leave asked for: 1 working day.')).toBeVisible();

    // The planner books them: told that they asked, with no reason to give, and booked at the next
    // press.
    const { page: planner, answers } = await plannerOf(browser);
    await planner.goto(visitsOf);
    await choose(planner, first, 'Book the visit');
    await expect(planner.getByText('Somebody asked to be away then')).toBeVisible();
    await expect(
      planner.getByText(`${first} asked to be away on this day, not decided yet.`),
    ).toBeVisible();
    await expect(planner.getByLabel('Why this time anyway')).toHaveCount(0);
    await expectNoAxeViolations(planner);
    await planner.getByRole('button', { name: 'Book the visit' }).click();
    await expect(planner.getByText('The visit is booked.')).toBeVisible();
    await expect(planner.getByRole('heading', { name: VISIT, level: 1 })).toBeVisible();
    await expect(planner.getByText('Whoever goes asked to be away then')).toBeVisible();
    await expect(planner.getByText('This visit clashes with another booking')).toHaveCount(0);
    await expectNoAxeViolations(planner);
    await planner.goto(scheduleOf(J.entityId, J.day[project]));
    // Said in the day's lists and in the grid, of which one shows at a width.
    await expect(
      planner.getByText('Asked to be away').filter({ visible: true }).first(),
    ).toBeVisible();
    await expect(planner.getByText('need a look')).toHaveCount(0);
    await expectNoAxeViolations(planner);

    // Whoever decides the leave reads the visit on its page, and in the question.
    await page.goto('/hr/leave');
    await page.getByRole('link', { name: first, exact: true }).click();
    const visits = page.getByRole('region', { name: 'Visits on these days' });
    await expect(visits).toContainText(WITH_VISIT);
    await expect(visits).toContainText(`${VISIT}:`);
    await expect(visits).toContainText(`${day} at ${DAY.hour}`);
    await expectNoAxeViolations(page);
    await (await hydrated(page.getByRole('button', { name: 'Approve 1 day' }))).click();
    const approve = page.getByRole('alertdialog', { name: `Approve 1 day of leave for ${first}?` });
    await expect(approve).toContainText(WITH_VISIT);
    await expect(approve.getByRole('link', { name: new RegExp(`^${VISIT}`) })).toBeVisible();
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
    await approve.getByRole('button', { name: 'Approve the leave' }).click();
    await expect(page.getByText('Leave approved.')).toBeVisible();

    // The visit is not moved. It waits for somebody else, never why, and is said so on the project.
    await planner.goto(scheduleOf(J.entityId, J.day[project]));
    const waits = needing(planner).filter({ hasText: day });
    await expect(waits).toContainText(`${VISIT}:`);
    await expect(waits).toContainText(`${first}. The person on this visit cannot come.`);
    await expectNoAxeViolations(planner);
    await planner.goto(`/projects/${String(J.entityId)}/${J.projectId[project]}`);
    const next = planner.getByRole('region', { name: 'Next visit' });
    await expect(next).toContainText('Somebody else has to go on this visit.');
    await expect(next).not.toContainText(first);
    await expectNoAxeViolations(planner);

    // Given to the second one, whom approved leave does not keep.
    await planner.goto(scheduleOf(J.entityId, J.day[project]));
    await waits.getByRole('link', { name: `Choose who goes to ${VISIT}` }).click();
    await choose(planner, second, 'Move the visit');
    await expect(planner.getByText('The visit is moved.')).toBeVisible();
    await planner.goto(scheduleOf(J.entityId, J.day[project]));
    await expect(planner.getByRole('heading', { name: 'Visit schedule', level: 1 })).toBeVisible();
    await expect(waits).toHaveCount(0);

    // Taken off the project, the visit is named first, and stays theirs until it is given on.
    await planner.goto(peoplePage);
    await (await hydrated(planner.getByRole('checkbox', { name: second }))).uncheck();
    await planner.getByRole('button', { name: 'Save people' }).click();
    const off = planner.getByRole('alertdialog', { name: `Take ${second} off the project?` });
    await expect(off).toContainText('1 visit of this project is in their name.');
    await expectNoAxeViolations(planner, { include: '[role="alertdialog"]' });
    await off.getByRole('button', { name: 'Go back' }).click();
    await expect(off).toHaveCount(0);

    // A last day before it: HR may not read the visit, so it is counted.
    await openPerson(second);
    await inMore(second, 'Mark as left');
    const leaves = hr.getByRole('alertdialog', { name: `Mark ${second} as left?` });
    await leaves.getByLabel('Last day on the staff').fill(J.lastDay[project]);
    await expect(leaves).toContainText('1 visit after that day is in their name.');
    await expect(leaves).toContainText('You cannot open this visit.');
    await expect(leaves).not.toContainText(J.customer);
    await expectNoAxeViolations(hr, { include: '[role="alertdialog"]' });
    await leaves.getByRole('button', { name: 'Mark as left' }).click();
    await expect(hr.getByText(`Leaves on ${J.lastDay[project]}`)).toBeVisible();
    await planner.goto(scheduleOf(J.entityId, J.day[project]));
    await expect(waits).toContainText(`${second}. The person on this visit cannot come.`);

    // Back with them once HR takes the day back; then another role, which opens no project.
    await savedMessagesGone(hr);
    await (await hydrated(hr.getByRole('button', { name: 'Take it back' }))).click();
    await expect(hr.getByText(`${second} stays on the staff list.`)).toBeVisible();
    await planner.reload();
    await expect(planner.getByRole('heading', { name: 'Visit schedule', level: 1 })).toBeVisible();
    await expect(waits).toHaveCount(0);
    await page.goto('/admin/users?view=all');
    await (await hydrated(page.getByRole('searchbox'))).fill(second);
    await rowOf(dataGrid(page, 'People'), second).getByRole('link', { name: second }).click();
    await expect(page.getByRole('heading', { name: second, level: 1 })).toBeVisible();
    await page.getByRole('link', { name: 'Change roles' }).filter({ visible: true }).click();
    await (
      await hydrated(page.getByLabel(J.company, { exact: true }))
    ).selectOption({ label: 'Store Manager' });
    await page.getByRole('button', { name: 'Save roles' }).click();
    const role = page.getByRole('alertdialog', { name: `Change the roles of ${second}?` });
    await expect(role).toContainText('1 visit to come needs somebody else.');
    await expect(role).toContainText(`${VISIT}:`);
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
    await role.getByRole('button', { name: 'Save roles' }).click();
    await expect(page.getByText(`Roles changed for ${second}.`)).toBeVisible();
    await planner.reload();
    await expect(waits).toContainText(`${second}. The person on this visit cannot come.`);

    // Nothing the planner was sent holds the kind of the leave or its reason; HR's page holds both,
    // so the search finds them where they are.
    const sent = await answers();
    expect(sent).toContain(first);
    for (const secret of [J.leaveType, J.reason]) expect(sent).not.toContain(secret);
    await openPerson(first);
    const given = await hr.content();
    expect(given).toContain(J.leaveType);
  });
});
