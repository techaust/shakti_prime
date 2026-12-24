import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { SCHEDULE_JOURNEY } from './support/users';

// J5's scheduling board (docs/03-roadmap-appendix/phase4.md §7.2, PRD PRJ-04). The seed gives each
// journey project, in company 1, a project waiting in the queue and a visit already booked for the
// Field Engineer (Ravi Meena) on the journey's own day from 10:00 to 11:00 (`e2e/setup/schedule.ts`).
// A visit's button is named by what it shows: its time, project number, village and status.
// The Project Manager books a visit for the waiting project at 10:30 that day, sees the clash
// named and books it over the clash with a reason, confirms it on the board, naming the clash
// again, and records the engineer away the week after. No name or number here is client data.

const ENGINEER = 'Ravi Meena';

function boardOf(day: string, tab: 'board' | 'queue' | 'away', range: 'day' | 'week' = 'day') {
  const company = String(SCHEDULE_JOURNEY.entityId);
  return `/projects/schedule?company=${company}&tab=${tab}&day=${day}&range=${range}&view=engineer`;
}

test.describe('as the Project Manager, the visit schedule', () => {
  test.use(signedInAs('projectManager'));

  test('books a visit from the queue over a named clash, confirms it, and records time away', async ({
    page,
  }) => {
    const project = projectName();
    const day = SCHEDULE_JOURNEY.day[project];
    const waiting = SCHEDULE_JOURNEY.waiting[project];
    const booked = SCHEDULE_JOURNEY.booked[project];

    // The queue: the waiting project's first step, with Book a visit.
    await page.goto(boardOf(day, 'queue'));
    await expect(page.getByRole('heading', { name: 'Visit schedule', level: 1 })).toBeVisible();
    const queue = page.getByRole('table', { name: /waiting for a visit/ });
    const row = queue.getByRole('row').filter({ hasText: waiting });
    await expect(row).toContainText('Site survey');
    // The dates of the queue hold no page wider than the screen, where a form's buttons lose their
    // place under a finger.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await expectNoAxeViolations(page);
    await (
      await hydrated(row.getByRole('button', { name: `Book a visit for ${waiting}` }))
    ).click();

    // The visit form: the engineer, the day, 10:30 for an hour; the clash is named first.
    const form = page.getByRole('dialog', { name: 'Book a visit' });
    await expect(form).toBeVisible();
    await form.getByLabel('Engineer or crew').selectOption({ label: ENGINEER });
    await form.getByLabel('Day').fill(SCHEDULE_JOURNEY.typedDay[project]);
    await form.getByLabel('Starts at').fill('10:30');
    await form.getByLabel('How long').selectOption({ label: '60 minutes' });
    await form.getByRole('button', { name: 'Propose visit' }).click();
    await expect(
      form.getByText(`${ENGINEER} already has a visit for ${booked} at this time.`),
    ).toBeVisible();
    await form.getByRole('button', { name: 'Propose anyway' }).click();
    await expect(form.getByText('Give a reason to book over the clash')).toBeVisible();
    await form.getByLabel('Why book it anyway').fill('The customer can only meet in the morning');
    await expectNoAxeViolations(page);
    // A fixed screen, so where the dialog sits does not follow the length of the page behind it.
    await snap(page, 'schedule-visit-clash', { element: form, screenHeight: 1400 });
    await form.getByRole('button', { name: 'Propose anyway' }).click();
    await expect(page.getByText('Visit proposed. Confirm it to book it.')).toBeVisible();

    // The board of that day: both visits under the engineer, the new one proposed.
    await page.goto(boardOf(day, 'board'));
    const board = page
      .getByRole('region', { name: 'Visit board' })
      .or(page.getByRole('list', { name: 'Visit board' }));
    const visit = board.getByRole('button', { name: new RegExp(`10:30 to 11:30 ${waiting} `) });
    await expect(visit).toBeVisible();
    await expect(
      board.getByRole('button', { name: new RegExp(`10:00 to 11:00 ${booked} `) }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'schedule-board-day');

    // Confirming checks the clash again and asks the reason once more.
    await (await hydrated(visit)).click();
    const details = page.getByRole('dialog', { name: new RegExp(`^${waiting}`) });
    await expect(details).toContainText('Booked over a clash because');
    await details.getByRole('button', { name: 'Confirm visit' }).click();
    await expect(details.getByText(`${ENGINEER} already has a visit`)).toBeVisible();
    await details.getByLabel('Why book it anyway').fill('Agreed with the engineer by phone');
    await details.getByRole('button', { name: 'Book anyway' }).click();
    await expect(page.getByText('Visit booked.')).toBeVisible();
    await expect(
      board.getByRole('button', { name: new RegExp(`10:30 to 11:30 ${waiting} .*Booked`) }),
    ).toBeVisible();

    // The keyboard's move: focus the visit, Enter opens it, Move, a later time, saved with no
    // clash (the 10:00 visit is over by then).
    const booked1030 = board.getByRole('button', {
      name: new RegExp(`10:30 to 11:30 ${waiting} .*Booked`),
    });
    await (await hydrated(booked1030)).focus();
    await page.keyboard.press('Enter');
    const opened = page.getByRole('dialog', { name: new RegExp(`^${waiting}`) });
    await opened.getByRole('button', { name: 'Move' }).press('Enter');
    const moveForm = page.getByRole('dialog', { name: 'Move this visit' });
    await expect(moveForm.getByLabel('Engineer or crew')).toHaveValue(/^e:/);
    await moveForm.getByLabel('Starts at').fill('15:00');
    await moveForm.getByRole('button', { name: 'Move visit' }).press('Enter');
    await expect(page.getByText('Visit moved.')).toBeVisible();
    await expect(
      board.getByRole('button', { name: new RegExp(`15:00 to 16:00 ${waiting} .*Booked`) }),
    ).toBeVisible();
    // The map is off unless the company's schedule_map flag is on: no map is offered here.
    await expect(page.getByRole('button', { name: /^Show map/ })).toHaveCount(0);

    // The week view shows the same visits, with the keyboard's way to move one.
    await page.goto(boardOf(day, 'board', 'week'));
    await expect(page.getByText(/open a visit and choose Move/)).toBeVisible();
    await expectNoAxeViolations(page);

    // Time away: the engineer away on a day of the following week.
    await page.goto(boardOf(day, 'away'));
    await (await hydrated(page.getByRole('button', { name: 'Record time away' }))).click();
    const away = page.getByRole('dialog', { name: 'Record time away' });
    await away.getByLabel('Person').selectOption({ label: ENGINEER });
    await away.getByLabel('Kind').selectOption({ label: 'Training' });
    await away.getByLabel('First day').fill(SCHEDULE_JOURNEY.awayDay[project]);
    await away.getByLabel('Last day').fill(SCHEDULE_JOURNEY.awayDay[project]);
    await expectNoAxeViolations(page);
    // The list behind the dialog also holds the time away of other journeys (the leave hr.spec.ts
    // approves), whose masked times would be drawn over the picture: its rows are hidden meanwhile.
    // A fixed screen, so where the dialog sits does not follow the length of the page behind it.
    const rowsBehind = page.locator('main tbody tr');
    const hideRows = (hidden: boolean) =>
      rowsBehind.evaluateAll((rows, hide) => {
        for (const row of rows) row.toggleAttribute('hidden', hide);
      }, hidden);
    await hideRows(true);
    await snap(page, 'schedule-time-away', { element: away, screenHeight: 1400 });
    await hideRows(false);
    await away.getByRole('button', { name: 'Record time away' }).click();
    await expect(page.getByText('Time away recorded.')).toBeVisible();
    const list = page.getByRole('table', { name: /Time away from now on/ });
    // The engineer's row of this journey project's own day: the other projects record theirs too.
    const recorded = list
      .getByRole('row')
      .filter({ hasText: ENGINEER })
      .filter({ hasText: SCHEDULE_JOURNEY.awayDay[project] });
    await expect(recorded).toContainText('Training');

    // Removing it asks first: it stays until the question is answered.
    const remove = recorded.getByRole('button', { name: `Remove time away for ${ENGINEER}` });
    await remove.click();
    const question = page.getByRole('dialog', { name: `Remove time away for ${ENGINEER}` });
    await expect(question).toContainText(`Training from ${SCHEDULE_JOURNEY.awayDay[project]}`);
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(question).toBeHidden();
    await expect(recorded).toHaveCount(1);
    await remove.click();
    await question.getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByText('Time away removed.')).toBeVisible();
    await expect(recorded).toHaveCount(0);
  });
});

test.describe('the visit schedule for people who do not book visits', () => {
  test.use(signedInAs('fieldEngineer'));

  test('is not offered to a Field Engineer', async ({ page }) => {
    await page.goto('/projects/schedule');
    await expect(
      page.getByRole('heading', { name: /^We couldn[’']t find this screen$/ }),
    ).toBeVisible();
  });
});
