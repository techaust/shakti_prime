import type { Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  signedOut,
  snap,
  test,
} from './support/fixtures';
import { moreOf, onProject } from './support/projects';
import { signInThroughScreens } from './support/sign-in';
import { standInForTurnstile } from './support/turnstile';
import { emailFor, PROJECT_VISIT_JOURNEY, SCHEDULE_JOURNEY } from './support/users';

// A project's visits (docs/03-roadmap-appendix/phase4.md §7.2, PRD PRJ-04). A PM Surya Ghar project
// has stages in place of steps: the seed gives each journey project one at its survey with no
// visit, and a crew of its own (`e2e/setup/project-visits.ts`). The Project Manager takes its visit
// from the queue to done, then books a second one from the project's page, where a stage already
// visited can still be booked, and cancels it: its question names the visits it cancels, the board
// shows them no more and the crew is told. The scheduling journeys' booked project (`e2e/setup/schedule.ts`),
// which no journey changes, shows what a project's page and a visit's details say. The customer has no
// WhatsApp chat, so both questions that cancel their visits say to call them: the project's end, and,
// for the General Manager, Cancel visit on the board, who then gets the notice to call. No name or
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

function schedule(company: number, day: string, tab: 'board' | 'queue'): string {
  return `/projects/schedule?company=${String(company)}&tab=${tab}&day=${day}&range=day&view=crew`;
}

/** Book a visit: in the band while the step waits for one, else in the header. */
const bookLink = (page: Page) =>
  page.getByRole('main').getByRole('link', { name: 'Book a visit' }).filter({ visible: true });

/** The next visit, beside the project's tabs. */
const nextVisit = (page: Page) => page.getByRole('region', { name: 'Next visit' });

/** Books a visit of the project from its page, which opens the form with the project chosen. */
async function bookFromPage(
  page: Page,
  projectNo: string,
  who: string,
  day: string,
  time: string,
): Promise<void> {
  await bookLink(page).click();
  const form = page.getByRole('dialog', { name: 'Book a visit' });
  await expect(form.getByText(`${projectNo} · Survey`)).toBeVisible();
  await expect(form.getByLabel('Engineer or crew')).toHaveValue('');
  await form.getByLabel('Engineer or crew').selectOption({ label: who });
  await form.getByLabel('Day').fill(day);
  await form.getByLabel('Starts at').fill(time);
  await form.getByRole('button', { name: 'Book visit' }).click();
  await expect(page.getByText('Visit booked.')).toBeVisible();
}

test.describe('as the Project Manager', () => {
  test.use(signedInAs('projectManager'));

  test('takes a PM Surya Ghar project’s visit from the queue to done, then books another from its page, and cancels it', async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    const project = projectName();
    const company = PROJECT_VISIT_JOURNEY.entityId;
    const projectNo = PROJECT_VISIT_JOURNEY.projectNo[project];
    const crew = PROJECT_VISIT_JOURNEY.crews[project];
    const projectPage = `/projects/${String(company)}/${PROJECT_VISIT_JOURNEY.projectIds[project]}`;

    // It waits in the queue for its survey, a stage of its subsidy.
    await page.goto(schedule(company, indiaNow().iso, 'queue'));
    const row = page
      .getByRole('table', { name: /waiting for a visit/ })
      .getByRole('row')
      .filter({ hasText: projectNo });
    await expect(row).toContainText('Survey');
    await expectNoAxeViolations(page);
    await (
      await hydrated(row.getByRole('button', { name: `Book a visit for ${projectNo}` }))
    ).click();

    // Booked for this minute, so it has started and can be recorded as done.
    const form = page.getByRole('dialog', { name: 'Book a visit' });
    await expect(form.getByText(`${projectNo} · Survey`)).toBeVisible();
    await form.getByLabel('Engineer or crew').selectOption({ label: crew });
    await earlyInTheMinute(page);
    const start = indiaNow();
    await form.getByLabel('Day').fill(start.day);
    await form.getByLabel('Starts at').fill(start.time);
    await form.getByLabel('How long').selectOption({ label: '30 minutes' });
    await form.getByRole('button', { name: 'Book visit' }).click();
    await expect(page.getByText('Visit booked.')).toBeVisible();
    await expect(row).toHaveCount(0);

    // The project's page says who comes and when.
    await page.goto(projectPage);
    await expect(nextVisit(page)).toContainText(`${start.day}, ${start.time}`);
    await expect(nextVisit(page)).toContainText(`Survey, by ${crew}`);
    await expectNoAxeViolations(page);

    // On the board of the day its details open, and it is recorded as done.
    await page.goto(schedule(company, start.iso, 'board'));
    const board = page
      .getByRole('region', { name: 'Visit board' })
      .or(page.getByRole('list', { name: 'Visit board' }));
    await (
      await hydrated(board.getByRole('button', { name: new RegExp(`${projectNo} .*Booked`) }))
    ).click();
    const details = page.getByRole('dialog', { name: `${projectNo} · Survey` });
    await expect(details).toContainText(crew);
    await details.getByRole('button', { name: 'Record as done' }).click();
    await details.getByLabel('Note about the visit').fill('Roof measured, two shadows noted');
    await details.getByRole('button', { name: 'Record as done' }).click();
    await expect(page.getByText('Visit recorded as done.')).toBeVisible();
    await expect(
      board.getByRole('button', { name: new RegExp(`${projectNo} .*Done`) }),
    ).toBeVisible();

    // The survey is visited, so the queue no longer holds it; the project's page books a second.
    await page.goto(projectPage);
    await expect(nextVisit(page).getByText('No visit is booked.')).toBeVisible();
    await expect(
      nextVisit(page).getByText(`Survey: the last visit was on ${start.day}, ${start.time} to `),
    ).toContainText(`with ${crew}.`);
    // The day after tomorrow, with the same crew. Not tomorrow: a visit booked in the last half hour
    // of a day in India ends on the next, whose board shows it too.
    const later = indiaNow(2);
    await bookFromPage(page, projectNo, crew, later.day, '20:00');
    await page.goto(schedule(company, later.iso, 'board'));
    const booked = page
      .getByRole('region', { name: 'Visit board' })
      .or(page.getByRole('list', { name: 'Visit board' }))
      // By its time: the visit recorded above, booked for this minute, may run past midnight.
      .getByRole('button', { name: new RegExp(`20:00 to \\d\\d:\\d\\d ${projectNo} `) });
    await expect(booked).toHaveCount(1);

    // The project is cancelled. Its question names the visit still to come and who is told.
    await page.goto(projectPage);
    await (await moreOf(page)).getByRole('menuitem', { name: 'Cancel the project' }).click();
    const cancel = page.getByRole('alertdialog', { name: /^Cancel the project of / });
    await expect(
      cancel.getByText(
        'The one visit still to come is cancelled. It is confirmed, and the people of that visit who can sign in are told.',
      ),
    ).toBeVisible();

    await expect(cancel.getByText(NO_CHAT)).toBeVisible();

    // One more is booked meanwhile, so the answer is refused and the question says what is so.
    const other = await page.context().newPage();
    await other.goto(projectPage);
    const again = PROJECT_VISIT_JOURNEY.againDay[project];
    await bookFromPage(other, projectNo, crew, again, '11:00');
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
    await snap(page, 'project-cancel-visits-dialog', { element: cancel, screenHeight: 1400 });
    await cancel.getByRole('button', { name: 'Cancel the project' }).click();
    await expect(page.getByText('Project cancelled.')).toBeVisible();

    // Nothing is left on its page, nor on the board of the day.
    await expect(page.getByText('This project was cancelled')).toBeVisible();
    await expect(nextVisit(page)).toHaveCount(0);
    await expect(bookLink(page)).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.goto(schedule(company, later.iso, 'board'));
    await expect(page.getByRole('heading', { name: 'Visit schedule', level: 1 })).toBeVisible();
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

  test('a project’s page says which visit is booked, and Book a visit opens with the project chosen', async ({
    page,
  }) => {
    const project = projectName();
    const company = SCHEDULE_JOURNEY.entityId;
    const projectNo = SCHEDULE_JOURNEY.booked[project];
    await page.goto(`/projects/${String(company)}/${SCHEDULE_JOURNEY.bookedIds[project]}`);
    await onProject(page, SCHEDULE_JOURNEY.customer, projectNo);
    await expect(nextVisit(page)).toContainText(`${SCHEDULE_JOURNEY.typedDay[project]}, 10:00`);
    await expect(nextVisit(page)).toContainText('Site survey, by Ravi Meena');
    await expectNoAxeViolations(page);

    await bookLink(page).click();
    const form = page.getByRole('dialog', { name: 'Book a visit' });
    await expect(form.getByText(`${projectNo} · Site survey`)).toBeVisible();
    await expectNoAxeViolations(page);
    // Closed, the form stays closed when the page is read again.
    await (await hydrated(form.getByRole('button', { name: 'Cancel' }))).click();
    await expect(form).toBeHidden();
    await expect(page).not.toHaveURL(/[?&]project=/);
  });

  test('the day view says its day, and a visit’s details lead to its project', async ({ page }) => {
    const project = projectName();
    const projectNo = SCHEDULE_JOURNEY.booked[project];
    const day = SCHEDULE_JOURNEY.day[project];
    await page.goto(
      `/projects/schedule?company=${String(SCHEDULE_JOURNEY.entityId)}&tab=board&day=${day}&range=day&view=engineer`,
    );
    await expect(page.getByText(SCHEDULE_JOURNEY.dayInWords[project])).toBeVisible();
    const board = page
      .getByRole('region', { name: 'Visit board' })
      .or(page.getByRole('list', { name: 'Visit board' }));
    await (
      await hydrated(
        board.getByRole('button', { name: new RegExp(`10:00 to 11:00 ${projectNo} `) }),
      )
    ).click();
    const details = page.getByRole('dialog', { name: new RegExp(`^${projectNo}`) });
    await expect(details.getByText('No number saved')).toBeVisible();
    await expectNoAxeViolations(page);
    await details.getByRole('link', { name: projectNo }).click();
    await onProject(page, SCHEDULE_JOURNEY.customer, projectNo);
  });
});

test.describe('as the General Manager', () => {
  test.use(signedInAs('gm'));

  test('cancels a booked visit whose customer cannot be told, and gets the notice to call them', async ({
    page,
  }) => {
    const project = projectName();
    const { entityId, noChat, crews } = PROJECT_VISIT_JOURNEY;
    const projectNo = noChat.projectNo[project];
    await page.goto(schedule(entityId, noChat.day[project], 'board'));
    const booked = page
      .getByRole('region', { name: 'Visit board' })
      .or(page.getByRole('list', { name: 'Visit board' }))
      .getByRole('button', { name: new RegExp(`${projectNo} .*Booked`) });
    await (await hydrated(booked)).click();
    const details = page.getByRole('dialog', { name: new RegExp(`^${projectNo}`) });
    await expect(details).toContainText(crews[project]);
    // Nothing is said before the question is asked, nor once it is taken back.
    await expect(details.getByText(NO_CHAT)).toHaveCount(0);
    await details.getByRole('button', { name: 'Cancel visit' }).click();
    await expect(details.getByText(NO_CHAT)).toBeVisible();
    await details.getByRole('button', { name: 'Back' }).click();
    await expect(details.getByText(NO_CHAT)).toHaveCount(0);
    await details.getByRole('button', { name: 'Cancel visit' }).click();
    await expect(details.getByText(NO_CHAT)).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'visit-cancel-customer-not-told', { element: details, screenHeight: 1400 });
    await details.getByLabel('Why is the visit cancelled').fill('The crew is on another site');
    await details.getByRole('button', { name: 'Cancel visit' }).click();
    await expect(page.getByText('Visit cancelled.')).toBeVisible();
    await expect(booked).toHaveCount(0);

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
    await onProject(page, PROJECT_VISIT_JOURNEY.customer, projectNo);
  });
});
