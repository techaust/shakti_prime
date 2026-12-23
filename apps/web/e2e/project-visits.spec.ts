import type { Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  test,
} from './support/fixtures';
import { PROJECT_VISIT_JOURNEY, SCHEDULE_JOURNEY } from './support/users';

// A project's visits (docs/03-roadmap-appendix/phase4.md §7.2, PRD PRJ-04). A PM Surya Ghar project
// has stages in place of steps: the seed gives each journey project one at its survey with no
// visit, and a crew of its own (`e2e/setup/project-visits.ts`). The Project Manager takes its visit
// from the queue to done, then books a second one from the project's page, where a stage already
// visited can still be booked. The scheduling journeys' booked project (`e2e/setup/schedule.ts`),
// which no journey changes, shows what a project's page and a visit's details say. No name or
// number here is client data.

const MINUTE_MS = 60_000;

/** The day and time in India now, as the visit form takes them. */
function indiaNow(): { iso: string; day: string; time: string } {
  const at = new Date(Date.now() + 330 * MINUTE_MS).toISOString();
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

test.describe('as the Project Manager', () => {
  test.use(signedInAs('projectManager'));

  test('takes a PM Surya Ghar project’s visit from the queue to done, then books another from its page', async ({
    page,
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
    await expect(
      page.getByText(`Survey: a visit is booked for ${start.day}, ${start.time} to `),
    ).toContainText(`with ${crew}.`);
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
    await expect(page.getByText('No visit is booked.')).toBeVisible();
    await expect(
      page.getByText(`Survey: the last visit was on ${start.day}, ${start.time} to `),
    ).toContainText(`with ${crew}.`);
    await page.getByRole('link', { name: `Book a visit for ${projectNo}` }).click();
    await expect(form.getByText(`${projectNo} · Survey`)).toBeVisible();
    await expect(form.getByLabel('Engineer or crew')).toHaveValue('');
    const again = PROJECT_VISIT_JOURNEY.againDay[project];
    await form.getByLabel('Engineer or crew').selectOption({ label: crew });
    await form.getByLabel('Day').fill(again);
    await form.getByLabel('Starts at').fill('11:00');
    await form.getByRole('button', { name: 'Book visit' }).click();
    await expect(page.getByText('Visit booked.')).toBeVisible();

    // The project is cancelled; its page still names the visit left on the schedule.
    await page.goto(`${projectPage}?tab=subsidy`);
    await (await hydrated(page.getByRole('button', { name: 'Cancel project' }))).click();
    const cancel = page.getByRole('dialog', { name: `Cancel ${projectNo}` });
    await cancel.getByLabel('Reason').fill('The customer moved away');
    await cancel.getByRole('button', { name: 'Cancel project' }).click();
    await expect(page.getByText('Project cancelled.')).toBeVisible();
    await expect(
      page.getByText(`Survey: a visit is booked for ${again}, 11:00 to 12:00, with ${crew}.`),
    ).toBeVisible();
    await expect(
      page.getByText(
        'This project has ended, but its visits stay until they are cancelled on the visit schedule.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: `Book a visit for ${projectNo}` })).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('a project’s page says which visit is booked, and Book a visit opens with the project chosen', async ({
    page,
  }) => {
    const project = projectName();
    const company = SCHEDULE_JOURNEY.entityId;
    const projectNo = SCHEDULE_JOURNEY.booked[project];
    await page.goto(`/projects/${String(company)}/${SCHEDULE_JOURNEY.bookedIds[project]}`);
    await expect(page.getByRole('heading', { name: projectNo, level: 1 })).toBeVisible();
    await expect(
      page.getByText(
        `Site survey: a visit is booked for ${SCHEDULE_JOURNEY.typedDay[project]}, 10:00 to 11:00, with Ravi Meena.`,
      ),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('link', { name: `Book a visit for ${projectNo}` }).click();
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
    await expect(page.getByRole('heading', { name: projectNo, level: 1 })).toBeVisible();
  });
});
