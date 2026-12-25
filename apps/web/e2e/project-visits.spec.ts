import type { Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  signedOut,
  savedMessagesGone,
  snap,
  test,
} from './support/fixtures';
import { moreOf, onProject } from './support/projects';
import { scheduleOf, visitAt } from './support/schedule';
import { signInThroughScreens } from './support/sign-in';
import { standInForTurnstile } from './support/turnstile';
import { emailFor, PROJECT_VISIT_JOURNEY, SCHEDULE_JOURNEY } from './support/users';

// A project's visits (docs/03-roadmap-appendix/phase4.md §7.2, PRD PRJ-04). A PM Surya Ghar project
// has stages in place of steps: the seed gives each journey project one at its survey with no
// visit, and a crew of its own (`e2e/setup/project-visits.ts`). The Project Manager takes its visit
// from the waiting list to done, then books a second one from the project's page, where a stage
// already visited can still be booked, and cancels it: its question names the visits it cancels, the
// schedule shows them no more and the crew is told. The scheduling journeys' booked project (`e2e/setup/schedule.ts`),
// which no journey changes, shows the way between a project's page and its visit's. The customer has
// no WhatsApp chat, so both questions that cancel their visits say to call them: the project's end,
// and, for the General Manager, Cancel the visit on its page, who then gets the notice to call. No name or
// number here is client data.

const MINUTE_MS = 60_000;
const NO_CHAT =
  'The customer is not told: they have no WhatsApp chat with this company. Please call them.';

/** The day and time in India now, or so many days from now, as the visit form takes them. */
function indiaNow(days = 0): { iso: string; day: string; time: string } {
  const at = new Date(Date.now() + (330 + days * 1440) * MINUTE_MS).toISOString();
  const iso = at.slice(0, 10);
  return { iso, day: iso.split('-').reverse().join('-'), time: at.slice(11, 16) };
}

/**
 * Waits for a minute's first half: a visit may start now, and a start more than a minute old is
 * refused, so the time typed is sent well within its own minute.
 */
async function earlyInTheMinute(page: Page): Promise<void> {
  const into = Date.now() % MINUTE_MS;
  if (into > MINUTE_MS / 2) await page.waitForTimeout(MINUTE_MS - into);
}

/** The next visit, beside the project's tabs. */
const nextVisit = (page: Page) => page.getByRole('region', { name: 'Next visit' });

/** Book a visit: in the band while the step waits for one, else in the header. */
const bookLink = (page: Page) =>
  page.getByRole('main').getByRole('link', { name: 'Book a visit' }).filter({ visible: true });

/** Fills the booking's page for a time of one's own, and books it in the one press. */
async function bookAt(
  page: Page,
  who: string,
  day: string,
  time: string,
  length?: string,
): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Book a visit', level: 1 })).toBeVisible();
  await (await hydrated(page.getByRole('radio', { name: 'Choose another time' }))).check();
  if (length !== undefined) await page.getByLabel('How long').selectOption({ label: length });
  await page.getByLabel('Who goes').selectOption({ label: who });
  await page.getByRole('textbox', { name: 'Day', exact: true }).fill(day);
  await page.getByLabel('Starts at').fill(time);
  await page.getByRole('button', { name: 'Book the visit' }).click();
  await expect(page.getByText('The visit is booked.')).toBeVisible();
}

test.describe('as the Project Manager', () => {
  test.use(signedInAs('projectManager'));

  test('takes a PM Surya Ghar project’s visit from the schedule to done, then books another from its page, and cancels it', async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    const project = projectName();
    const company = PROJECT_VISIT_JOURNEY.entityId;
    const projectId = PROJECT_VISIT_JOURNEY.projectIds[project];
    const crew = PROJECT_VISIT_JOURNEY.crews[project];
    const { customer } = PROJECT_VISIT_JOURNEY;
    const projectPage = `/projects/${String(company)}/${projectId}`;
    const visitCard = nextVisit(page);

    // It waits for its survey, a stage of its subsidy. The three journeys' customers have one name.
    await page.goto(scheduleOf(company, indiaNow().iso));
    const waits = page
      .getByRole('region', { name: 'Waiting for a visit' })
      .getByRole('listitem')
      .filter({ has: page.locator(`a[href*="${projectId}"]`) });
    await expect(waits).toContainText('Survey');
    await (await hydrated(waits.getByRole('link', { name: /^Book a visit to / }))).click();

    // Booked for this minute, so it has started and can be recorded as done.
    await expect(
      page.getByText(PROJECT_VISIT_JOURNEY.village, { exact: false }).first(),
    ).toBeVisible();
    await hydrated(page.getByRole('button', { name: 'Book the visit' }));
    await earlyInTheMinute(page);
    const start = indiaNow();
    await bookAt(page, crew, start.day, start.time, '30 minutes');

    // On its own page it is recorded as done, with a note.
    await expect(page.getByText(`${start.day}, ${start.time} to`, { exact: false })).toBeVisible();
    await expect(page.getByText(crew, { exact: false }).first()).toBeVisible();
    await expectNoAxeViolations(page);
    await (await hydrated(page.getByRole('button', { name: 'Record it as done' }))).click();
    const finish = page.getByRole('alertdialog', { name: /^Is the visit to .* done\?$/ });
    await finish.getByLabel('What was done').fill('Roof measured, two shadows noted');
    await finish.getByRole('button', { name: 'Record as done' }).click();
    await expect(page.getByText('The visit is recorded as done.')).toBeVisible();
    await expect(page.getByText('This visit is done')).toBeVisible();
    await expect(page.getByText('Roof measured, two shadows noted')).toBeVisible();

    // The survey is visited, so it no longer waits; the project's page books a second.
    await page.goto(scheduleOf(company, start.iso));
    await expect(visitAt(page, customer, start.time, '\\d\\d:\\d\\d').first()).toContainText(
      'Done',
    );
    await expect(waits).toHaveCount(0);
    await page.goto(projectPage);
    await expect(visitCard.getByText('No visit is booked.')).toBeVisible();
    await expect(
      visitCard.getByText(`Survey: the last visit was on ${start.day}, ${start.time} to `),
    ).toContainText(`with ${crew}.`);
    await expectNoAxeViolations(page);
    // The day after tomorrow, with the same crew. Not tomorrow: a visit booked in the last half hour
    // of a day in India ends on the next, whose board shows it too.
    const later = indiaNow(2);
    await (await hydrated(bookLink(page))).click();
    await bookAt(page, crew, later.day, '20:00');
    await page.goto(scheduleOf(company, later.iso));
    const booked = visitAt(page, customer, '20:00', '21:00');
    await expect(booked).toHaveCount(1);
    await page.goto(projectPage);
    await expect(visitCard.getByText(`${later.day}, 20:00`)).toBeVisible();

    // The project is cancelled. Its question names the visit still to come and who is told.
    await (await moreOf(page)).getByRole('menuitem', { name: 'Cancel the project' }).click();
    const cancel = page.getByRole('alertdialog', { name: /^Cancel the project of / });
    await expect(cancel).toContainText(
      'The one visit still to come is cancelled. It is confirmed, and the people of that visit who can sign in are told.',
    );

    await expect(cancel.getByText(NO_CHAT)).toBeVisible();

    // One more is booked meanwhile, so the answer is refused and the question says what is so.
    const other = await page.context().newPage();
    await other.goto(projectPage);
    await (await hydrated(bookLink(other))).click();
    await bookAt(other, crew, PROJECT_VISIT_JOURNEY.againDay[project], '11:00');
    await other.close();
    await cancel.getByLabel('Why is it cancelled?').fill('The customer moved away');
    await cancel.getByRole('button', { name: 'Cancel the project' }).click();
    await expect(
      cancel.getByText('The visits of this project changed while the question was open'),
    ).toBeVisible();
    await expect(
      cancel.getByText(
        'The 2 visits still to come are cancelled. All are confirmed, and the people of those visits who can sign in are told.',
      ),
    ).toBeVisible();
    await expect(cancel.getByLabel('Why is it cancelled?')).toHaveValue('The customer moved away');
    await expect(cancel.getByText(NO_CHAT)).toBeVisible();
    await expectNoAxeViolations(page);
    await savedMessagesGone(page);
    await snap(page, 'project-cancel-visits-dialog', { element: cancel, screenHeight: 1400 });
    await cancel.getByRole('button', { name: 'Cancel the project' }).click();
    await expect(page.getByText('Project cancelled.')).toBeVisible();

    // Nothing is left on its page, nor on the day.
    await expect(page.getByText('This project was cancelled')).toBeVisible();
    await expect(nextVisit(page)).toHaveCount(0);
    await expect(bookLink(page)).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.goto(scheduleOf(company, later.iso));
    await expect(page.getByRole('heading', { name: 'Visit schedule', level: 1 })).toBeVisible();
    await expect(page.getByText('The schedule is loading.')).toHaveCount(0);
    await expect(booked).toHaveCount(0);

    // The crew's member is told, once for each of the two visits.
    const signedOutBrowser = await browser.newContext(signedOut);
    if (process.env.E2E_REAL_TURNSTILE !== '1') await standInForTurnstile(signedOutBrowser);
    const told = await signedOutBrowser.newPage();
    await signInThroughScreens(told, emailFor(PROJECT_VISIT_JOURNEY.crewLeads[project]));
    const centre = told.getByRole('dialog', { name: 'Notifications' });
    const notices = centre.locator(
      `a[href="/projects/${String(company)}/${PROJECT_VISIT_JOURNEY.projectIds[project]}"]`,
      { hasText: 'A visit of yours was cancelled' },
    );
    await expect(async () => {
      await told.reload();
      await (
        await hydrated(told.getByRole('button', { name: /^Notifications, / }))
      ).click({ timeout: 2_000 });
      await expect(notices).toHaveCount(2, { timeout: 2_000 });
    }).toPass({ timeout: 45_000 });
    await signedOutBrowser.close();
  });

  test('a project’s page leads to its visit’s day, and the visit’s page back to the project', async ({
    page,
  }) => {
    const project = projectName();
    const company = SCHEDULE_JOURNEY.entityId;
    const projectNo = SCHEDULE_JOURNEY.booked[project];
    const name = `${SCHEDULE_JOURNEY.customer}, ${SCHEDULE_JOURNEY.village}`;
    await page.goto(`/projects/${String(company)}/${SCHEDULE_JOURNEY.bookedIds[project]}`);
    const visitCard = nextVisit(page);
    await expect(visitCard.getByText(`${SCHEDULE_JOURNEY.typedDay[project]}, 10:00`)).toBeVisible();
    await expect(visitCard.getByText('Ravi Meena', { exact: false }).first()).toBeVisible();
    await expectNoAxeViolations(page);
    await (await hydrated(visitCard.getByRole('link', { name: 'See the schedule' }))).click();
    await expect(
      page.getByRole('heading', { name: SCHEDULE_JOURNEY.dayInWords[project] }),
    ).toBeVisible();

    await (await hydrated(visitAt(page, SCHEDULE_JOURNEY.customer, '10:00', '11:00'))).click();
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(page.getByText('No phone number is saved.')).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('link', { name: 'Open the project' }).click();
    await expect(page).toHaveURL(new RegExp(SCHEDULE_JOURNEY.bookedIds[project]));
    await expect(page.getByText(projectNo, { exact: false }).first()).toBeVisible();
  });
});

test.describe('as the General Manager', () => {
  test.use(signedInAs('gm'));

  test('cancels a booked visit whose customer cannot be told, and gets the notice to call them', async ({
    page,
  }) => {
    const project = projectName();
    const { entityId, noChat, crews, customer } = PROJECT_VISIT_JOURNEY;
    await page.goto(scheduleOf(entityId, noChat.day[project]));
    const booked = visitAt(page, customer, '10:00', '11:00');
    await (await hydrated(booked)).click();
    await expect(page.getByText(crews[project], { exact: false }).first()).toBeVisible();
    // Nothing is said before the question is asked, nor once it is taken back.
    await expect(page.getByText(NO_CHAT)).toHaveCount(0);
    const ask = async () => {
      await (await moreOf(page)).getByRole('menuitem', { name: 'Cancel the visit' }).click();
    };
    const cancel = page.getByRole('alertdialog', { name: /^Cancel the visit to / });
    await ask();
    await expect(cancel.getByText(NO_CHAT)).toBeVisible();
    await cancel.getByRole('button', { name: 'Go back' }).click();
    await expect(page.getByText(NO_CHAT)).toHaveCount(0);
    await ask();
    await expect(cancel.getByText(NO_CHAT)).toBeVisible();
    await expectNoAxeViolations(page);
    await savedMessagesGone(page);
    await snap(page, 'visit-cancel-customer-not-told', { element: cancel, screenHeight: 1400 });
    await cancel.getByLabel('Why is it cancelled?').fill('The crew is on another site');
    await cancel.getByRole('button', { name: 'Cancel the visit' }).click();
    await expect(page.getByText('This visit is cancelled')).toBeVisible();

    // Whoever cancelled is told to call, once, and the notice leads to the project.
    const notice = page
      .getByRole('dialog', { name: 'Notifications' })
      .locator(`a[href="/projects/${String(entityId)}/${noChat.projectIds[project]}"]`, {
        hasText: 'Call a customer about a cancelled visit',
      });
    await expect(async () => {
      await page.reload();
      await (
        await hydrated(page.getByRole('button', { name: /^Notifications, / }))
      ).click({ timeout: 2_000 });
      await expect(notice).toHaveCount(1, { timeout: 2_000 });
    }).toPass({ timeout: 45_000 });
    await notice.click();
    await onProject(page, customer, noChat.projectNo[project]);
  });
});
