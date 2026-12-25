import type { Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  savedMessagesGone,
  snap,
  test,
} from './support/fixtures';
import { linesOf } from './support/lists';
import { columnOf, dragTo, scheduleOf, visitAt, visitsOf } from './support/schedule';
import { SCHEDULE_JOURNEY } from './support/users';

// The visit schedule (docs/03-roadmap-appendix/phase4.md §7.2, PRD PRJ-04). The seed gives each
// journey project, in company 1, a project that waits for a visit and a visit already booked for
// the Field Engineer (Ravi Meena) on the journey's own day from 10:00 to 11:00
// (`e2e/setup/schedule.ts`), both of one customer.
// The Project Manager keeps a time for the waiting project over the clash with that visit, moves
// it to the time its page offers, confirms it, and moves it once more; on a computer by the mouse
// and by the keyboard alone, on the phone by its page, without dragging. Then time away and a crew.
// No name or number here is client data.

const ENGINEER = 'Ravi Meena';
const COMPANY = SCHEDULE_JOURNEY.entityId;
/** Said before a booking or a move is saved: the seed's customer has no WhatsApp chat. */
const TO_BE_CALLED =
  'The customer is not told: they have no WhatsApp chat with this company. Please call them.';
const VISIT = `${SCHEDULE_JOURNEY.customer}, ${SCHEDULE_JOURNEY.village}`;

/** Nothing on the page is wider than the screen. */
async function expectNoSideScroll(page: Page): Promise<void> {
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over, `${page.url()} is wider than the screen`).toBeLessThanOrEqual(0);
}

test.describe.configure({ mode: 'serial' });

test.describe('as the Project Manager, the visit schedule', () => {
  test.use(signedInAs('projectManager'));

  test('keeps a time over a clash, moves it to the time offered, confirms it and moves it again', async ({
    page,
  }) => {
    test.slow();
    const project = projectName();
    const phone = project === 'phone';
    const day = SCHEDULE_JOURNEY.day[project];
    const inWords = SCHEDULE_JOURNEY.dayInWords[project];
    const { customer } = SCHEDULE_JOURNEY;

    await page.goto(scheduleOf(COMPANY, day));
    await expect(page.getByRole('heading', { name: 'Visit schedule', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: inWords })).toBeVisible();
    await expect(visitAt(page, customer, '10:00', '11:00')).toBeVisible();
    await expectNoAxeViolations(page);

    // The project that waits: dragged on to 10:30 on a computer; on the phone, Book.
    const book = page
      .getByRole('region', { name: 'Waiting for a visit' })
      .locator(`a[href*="${SCHEDULE_JOURNEY.waitingIds[project]}"]`);
    await expect(book).toHaveAccessibleName(`Book a visit to ${VISIT}`);
    await hydrated(book);
    if (phone) {
      await book.click();
      await page.getByRole('radio', { name: 'Choose another time' }).check();
      await page.getByLabel('Who goes').selectOption({ label: ENGINEER });
      await page
        .getByRole('textbox', { name: 'Day', exact: true })
        .fill(SCHEDULE_JOURNEY.typedDay[project]);
      await page.getByLabel('Starts at').fill('10:30');
      await page.getByRole('button', { name: 'Only keep the time' }).click();
    } else {
      const card = page
        .getByRole('region', { name: 'Waiting for a visit' })
        .getByRole('listitem')
        .filter({ has: page.locator(`a[href*="${SCHEDULE_JOURNEY.waitingIds[project]}"]`) });
      await card.scrollIntoViewIfNeeded();
      await dragTo(page, card, ENGINEER, '10:30', async () => {
        await expect(columnOf(page, ENGINEER).getByText('10:30 to 11:30')).toBeVisible();
      });
    }
    await expect(page.getByRole('heading', { name: 'Book a visit', level: 1 })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Choose another time' })).toBeChecked();
    await expect(page.getByLabel('Starts at')).toHaveValue('10:30');
    // The clash is named before anything is saved, and asks for a reason.
    await expect(
      page.getByText(`${ENGINEER} already has a visit for`, { exact: false }),
    ).toContainText(customer);
    await page.getByRole('button', { name: 'Only keep the time' }).click();
    await expect(page.getByText('Say why, or choose another time.')).toBeVisible();
    await expectNoAxeViolations(page);
    // The free times are the next days', whatever day the journey runs on.
    await snap(page, 'schedule-book-clash', {
      element: page.getByRole('main'),
      mask: [
        page
          .getByRole('group', { name: 'Free times' })
          .locator('label > span:last-child')
          .filter({ hasText: /\d{2}-\d{2}-\d{4}/ }),
      ],
    });
    await page.getByLabel('Why this time anyway').fill('The customer can only meet in the morning');
    await page.getByRole('button', { name: 'Only keep the time' }).click();
    await expect(
      page.getByText('The time is kept. Confirm it on its page to book it.'),
    ).toBeVisible();

    // One visit: it clashes, and the first time without a clash is one press and one answer away.
    await expect(page.getByRole('heading', { name: VISIT, level: 1 })).toBeVisible();
    await expect(page.getByText('This visit clashes with another booking')).toBeVisible();
    await expect(page.getByText('Not confirmed yet', { exact: true })).toBeVisible();
    await expectNoAxeViolations(page);
    await savedMessagesGone(page);
    await snap(page, 'schedule-visit-clash', { element: page.getByRole('main') });
    // The day with its clash, for the engineer alone: the others' visits are other journeys', and
    // so are the projects that wait beside it.
    const kept = page.url();
    await page.goto(scheduleOf(COMPANY, day));
    await (await hydrated(page.getByLabel('Whose visits'))).selectOption({ label: ENGINEER });
    await expect(visitsOf(page).getByRole('link')).toHaveCount(2);
    await expect(page.getByText('2 visits clash with another booking')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'schedule-day-clash', { element: visitsOf(page) });
    await page.goto(kept);
    await (await hydrated(page.getByRole('button', { name: /^Move it to / }))).click();
    const question = page.getByRole('alertdialog', { name: /^Move to / });
    await expect(question).toContainText(ENGINEER);
    await expect(question).toContainText('is not confirmed yet, so nobody is told');
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Move the visit' }).click();
    await expect(page.getByText('The visit is moved.')).toBeVisible();
    await expect(page.getByText('The time is kept, and nobody is told yet')).toBeVisible();

    // Confirming says who is told.
    await page.getByRole('button', { name: 'Confirm the visit' }).click();
    const confirm = page.getByRole('alertdialog', { name: `Confirm the visit to ${VISIT}?` });
    await expect(confirm.getByText(TO_BE_CALLED)).toBeVisible();
    await expect(confirm).toContainText(ENGINEER);
    await expect(confirm).toContainText('told in the app');
    await expectNoAxeViolations(page);
    await confirm.getByRole('button', { name: 'Confirm it' }).click();
    await expect(page.getByText('The visit is confirmed.')).toBeVisible();
    await expect(page.getByText('Booked', { exact: true })).toBeVisible();

    // The keyboard's move, from the visit's page to a time of its own: no mouse is used.
    const move = await hydrated(page.getByRole('link', { name: 'Move the visit' }));
    await move.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Move the visit', level: 1 })).toBeVisible();
    const other = await hydrated(page.getByRole('radio', { name: 'Choose another time' }));
    if (!(await other.isChecked())) {
      await other.focus();
      await page.keyboard.press('Space');
    }
    await expect(page.getByLabel('Who goes')).toHaveValue(/^e:/);
    await page
      .getByRole('textbox', { name: 'Day', exact: true })
      .fill(SCHEDULE_JOURNEY.typedDay[project]);
    await page.getByLabel('Starts at').fill('15:00');
    await expect(page.getByText('This visit is booked, so', { exact: false })).toBeVisible();
    await expect(page.getByText(TO_BE_CALLED)).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByLabel('Starts at').press('Enter');
    await expect(page.getByText('The visit is moved.')).toBeVisible();
    await expect(page.getByText(`${inWords}, 15:00 to 16:00`)).toBeVisible();

    // The way back is the visit's own day, where it stands at its new hour.
    await page.goto(scheduleOf(COMPANY, day));
    const visit = visitAt(page, customer, '15:00', '16:00');
    await expect(visit).toBeVisible();
    // The map is off unless the company's switch is on: none is offered here.
    await (await hydrated(page.getByRole('button', { name: 'More for the schedule' }))).click();
    await expect(page.getByRole('menuitem', { name: 'Record time away' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Show the map' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    if (phone) return;

    // By the mouse: a drop asks first, and moves nothing until it is answered.
    await dragTo(page, visit, ENGINEER, '13:00');
    const drop = page.getByRole('alertdialog', {
      name: `Move to ${inWords}, 13:00 with ${ENGINEER}?`,
    });
    await expect(drop).toContainText(`is booked, so ${ENGINEER} is told in the app`);
    await expect(drop.getByText(TO_BE_CALLED)).toBeVisible();
    await expectNoAxeViolations(page);
    await savedMessagesGone(page);
    await snap(page, 'schedule-drop-asks', { element: drop, screenHeight: 1400 });
    await drop.getByRole('button', { name: 'Go back' }).click();
    await expect(drop).toBeHidden();
    await expect(visit).toBeVisible();
    await dragTo(page, visit, ENGINEER, '13:00');
    await drop.getByRole('button', { name: 'Move the visit' }).click();
    await expect(page.getByText('The visit is moved.')).toBeVisible();
    await expect(visitAt(page, customer, '13:00', '14:00')).toBeVisible();
    // Dropped where it clashes, the form opens with the clash named; nothing is moved.
    await dragTo(page, visitAt(page, customer, '13:00', '14:00'), ENGINEER, '10:15');
    await expect(page.getByRole('heading', { name: 'Move the visit', level: 1 })).toBeVisible();
    await expect(page.getByLabel('Starts at')).toHaveValue('10:15');
    await expect(page.getByLabel('Why this time anyway')).toBeVisible();
  });

  test('the week, the crews and their pages', async ({ page }) => {
    const project = projectName();
    const day = SCHEDULE_JOURNEY.day[project];
    await page.goto(scheduleOf(COMPANY, day, 'week'));
    await expect(page.getByRole('link', { name: 'Week', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const booked = page
      .getByRole('link')
      .filter({ hasText: SCHEDULE_JOURNEY.customer })
      .filter({ hasText: '10:00' });
    await expect(booked.first()).toBeVisible();
    await expectNoAxeViolations(page);
    await (await hydrated(page.getByLabel('Whose visits'))).selectOption({ label: ENGINEER });
    await expect(page).toHaveURL(/[?&]who=e/);
    // The engineer's own line alone, with the three visits the seed gives this week.
    await expect(page.getByRole('rowheader')).toHaveCount(project === 'phone' ? 0 : 1);
    await expect(booked).toHaveCount(3);
    await snap(page, 'schedule-week', { element: page.getByRole('main') });

    await page.goto(scheduleOf(COMPANY, day, 'crews'));
    await (await hydrated(page.getByRole('link', { name: 'New crew' }))).click();
    await expect(page.getByRole('heading', { name: 'New crew', level: 1 })).toBeVisible();
    const crew = `Journey crew ${project}, ${String(Date.now())}`;
    await hydrated(page.getByRole('button', { name: 'Save the crew' }));
    await page.getByRole('button', { name: 'Save the crew' }).click();
    await expect(page.getByText('Enter a name for the crew.')).toBeVisible();
    await page.getByLabel('Name of the crew').fill(crew);
    await page.getByLabel('Who leads it').selectOption({ label: ENGINEER });
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Save the crew' }).click();
    await expect(page.getByText('The crew is saved.')).toBeVisible();
    const mine = page.getByRole('link', { name: `Change ${crew}` });
    await expect(mine).toBeVisible();
    await expectNoAxeViolations(page);

    // Archiving asks first, under More.
    await (await hydrated(mine)).click();
    await (await hydrated(page.getByRole('button', { name: `More for ${crew}` }))).click();
    await page.getByRole('menuitem', { name: 'Archive the crew' }).click();
    const question = page.getByRole('alertdialog', { name: `Archive ${crew}?` });
    await expect(question).toContainText('It has no visit still to come.');
    await question.getByRole('button', { name: 'Archive the crew' }).click();
    await expect(page.getByText('The crew is archived.')).toBeVisible();
    await expect(mine).toHaveCount(0);
  });

  test('time away is recorded, kept through a lost signal, and removed after a question', async ({
    page,
    context,
  }) => {
    const project = projectName();
    const awayDay = SCHEDULE_JOURNEY.awayDay[project];
    await page.goto(scheduleOf(COMPANY, SCHEDULE_JOURNEY.day[project], 'away'));
    await expectNoAxeViolations(page);
    await (await hydrated(page.getByRole('link', { name: 'Record time away' }))).click();
    await expect(page.getByRole('heading', { name: 'Record time away', level: 1 })).toBeVisible();
    await hydrated(page.getByLabel('Who is away'));
    await page.getByLabel('Who is away').selectOption({ label: ENGINEER });
    // Leave is not typed here: it comes by itself once HR approves it.
    await expect(page.getByRole('radio')).toHaveCount(2);
    await page.getByRole('radio', { name: 'Training' }).check({ force: true });
    await page.getByLabel('First day').fill(awayDay);
    await page.getByLabel('Last day').fill(awayDay);
    await expectNoAxeViolations(page);
    await snap(page, 'schedule-time-away', { element: page.getByRole('main') });

    // Leaving asks before what was typed is lost.
    await page.getByRole('button', { name: 'Go back' }).click();
    const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
    await leave.getByRole('button', { name: 'Keep editing' }).click();
    // With no signal it says so and keeps every box; the next press saves it.
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Record time away' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      'There is no signal, so nothing was saved.',
    );
    await expect(page.getByLabel('First day')).toHaveValue(awayDay);
    await context.setOffline(false);
    await page.getByRole('button', { name: 'Record time away' }).click();
    await expect(page.getByText('The time away is recorded.')).toBeVisible();

    // The engineer's time away of this journey's own day: the other journeys record theirs too.
    const recorded = linesOf(page, /^Time away, now and to come/)
      .filter({ hasText: ENGINEER })
      .filter({ hasText: awayDay });
    await expect(recorded).toContainText('Training');
    await savedMessagesGone(page);
    await snap(page, 'schedule-time-away-line', { element: recorded });
    const remove = recorded.getByRole('button', { name: `Remove the time away of ${ENGINEER}` });
    await (await hydrated(remove)).click();
    const question = page.getByRole('alertdialog', {
      name: `Remove the time away of ${ENGINEER}?`,
    });
    await expect(question).toContainText(`Training, ${awayDay}.`);
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Go back' }).click();
    await expect(question).toBeHidden();
    await expect(recorded).toHaveCount(1);
    await remove.click();
    await question.getByRole('button', { name: 'Remove it' }).click();
    await expect(page.getByText('The time away is removed.')).toBeVisible();
    await expect(recorded).toHaveCount(0);
  });

  test('every page of it fits a phone 320 pixels wide', async ({ page }) => {
    test.skip(projectName() !== 'phone', 'a computer has the board, which slides under its names');
    const day = SCHEDULE_JOURNEY.day.phone;
    const waiting = SCHEDULE_JOURNEY.waitingIds.phone;
    await page.setViewportSize({ width: 320, height: 700 });
    for (const path of [
      scheduleOf(COMPANY, day),
      scheduleOf(COMPANY, day, 'week'),
      scheduleOf(COMPANY, day, 'away'),
      scheduleOf(COMPANY, day, 'crews'),
      `/projects/schedule/new?company=${String(COMPANY)}&project=${waiting}`,
      `/projects/schedule/away/new?company=${String(COMPANY)}`,
      `/projects/schedule/crews/new?company=${String(COMPANY)}`,
    ]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByText('The schedule is loading.')).toHaveCount(0);
      await expectNoSideScroll(page);
    }
    // One visit and its move, by the longest number a project has.
    await page.goto(scheduleOf(COMPANY, day));
    await visitAt(page, SCHEDULE_JOURNEY.customer, '10:00', '11:00').click();
    await expect(page.getByText(SCHEDULE_JOURNEY.booked.phone, { exact: false })).toBeVisible();
    await expectNoSideScroll(page);
    await page.getByRole('link', { name: 'Move the visit' }).click();
    await expect(page.getByRole('heading', { name: 'Move the visit', level: 1 })).toBeVisible();
    await expectNoSideScroll(page);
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
