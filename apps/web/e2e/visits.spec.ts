import type { Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { seededUsers, VISIT_JOURNEY } from './support/users';

// J9 visit booking and the customer's messages (docs/03-roadmap-appendix/phase4.md §8.2, PRD
// PRJ-04). The seed gives each journey project, in company 1, a customer who writes on WhatsApp
// with a project waiting for a visit, and a second project whose visit the WhatsApp assistant
// proposed from the time the customer picked, for the Field Engineer on the journey's day from
// 12:00 to 14:00 (`e2e/setup/visits.ts`); the company's `visit_booked` template is approved and
// mapped. The Project Manager books the waiting project's visit from the slot finder's free times
// and confirms it in the one save; the board shows it booked beside the assistant's proposal,
// still waiting for a person; the customer's chat then holds the confirmation once, and the
// assistant's offer with the customer's pick. The Project Manager then cancels the booked visit: the
// question says that the customer is told on WhatsApp, and the chat holds that message once. No name
// or number here is client data.

function scheduleOf(day: string, tab: 'board' | 'queue') {
  const company = String(VISIT_JOURNEY.entityId);
  return `/projects/schedule?company=${company}&tab=${tab}&day=${day}&range=day&view=engineer`;
}

test.describe.configure({ mode: 'serial' });

test.describe('as the Project Manager, booking a visit', () => {
  test.use(signedInAs('projectManager'));

  test('books a visit from the free times and confirms it; the assistant’s proposal waits on the board', async ({
    page,
  }) => {
    const project = projectName();
    const day = VISIT_JOURNEY.day[project];
    const waiting = VISIT_JOURNEY.waiting[project];
    const picked = VISIT_JOURNEY.picked[project];

    await page.goto(scheduleOf(day, 'queue'));
    const queue = page.getByRole('table', { name: /waiting for a visit/ });
    const row = queue.getByRole('row').filter({ hasText: waiting });
    await (
      await hydrated(row.getByRole('button', { name: `Book a visit for ${waiting}` }))
    ).click();
    const form = page.getByRole('dialog', { name: 'Book a visit' });
    const typed = day.split('-').reverse().join('-');
    await form.getByLabel('Day').fill(typed);
    await form.getByLabel('How long').selectOption({ label: '120 minutes' });
    await form.getByRole('button', { name: 'Suggest free times' }).click();
    const times = form.getByRole('region', { name: 'Free times' }).getByRole('listitem');
    await expect(times.first()).toBeVisible();
    await times.first().getByRole('button').click();
    await expectNoAxeViolations(page);
    // A fixed screen, so where the dialog sits does not follow the length of the page behind it.
    await snap(page, 'visit-book-from-free-times', { element: form, screenHeight: 1400 });
    await form.getByRole('button', { name: 'Book visit' }).click();
    await expect(page.getByText('Visit booked.')).toBeVisible();

    // The board of that day: the booked visit, and the assistant's proposal, not yet booked.
    await page.goto(scheduleOf(day, 'board'));
    const board = page
      .getByRole('region', { name: 'Visit board' })
      .or(page.getByRole('list', { name: 'Visit board' }));
    await expect(
      board.getByRole('button', { name: new RegExp(`${waiting} .*Booked`) }),
    ).toBeVisible();
    const proposal = board.getByRole('button', {
      name: new RegExp(`12:00 to 14:00 ${picked} .*Proposed Picked by the customer on WhatsApp`),
    });
    await expect(proposal).toBeVisible();
    await expectNoAxeViolations(page);
    await (await hydrated(proposal)).click();
    const details = page.getByRole('dialog', { name: new RegExp(`^${picked}`) });
    await expect(details).toContainText('Proposed from');
    await expect(details).toContainText("The customer's pick on WhatsApp");
    await expect(details.getByRole('button', { name: 'Confirm visit' })).toBeVisible();
    // The customer's number, for a Project Manager, who reads the company's customers.
    const { phone } = VISIT_JOURNEY.customers[project];
    await expect(details.getByRole('link', { name: `+91 ${phone}` })).toHaveAttribute(
      'href',
      `tel:+91${phone.replaceAll(' ', '')}`,
    );
    await expectNoAxeViolations(page);
    await snap(page, 'visit-assistant-proposal', { element: details });
  });
});

/** The customer's messages made from one template, in their open chat. */
const chatOf = (page: Page) => page.getByRole('list', { name: /messages/i });
const sentOf = (page: Page, label: string) =>
  chatOf(page).getByRole('listitem').filter({ hasText: label });

test.describe('as an Executive, the customer’s chat', () => {
  test.use(signedInAs('executive'));

  test('holds the visit’s confirmation once, and the assistant’s offer with the customer’s pick', async ({
    page,
  }) => {
    const project = projectName();
    const threadId = seededUsers().visits.threads[project];
    const company = String(VISIT_JOURNEY.entityId);
    const chat = `/messages?company=${company}&thread=${threadId}`;
    const confirmation = (p: Page) => sentOf(p, VISIT_JOURNEY.template.label);
    // The confirmation is queued by the event worker after the booking's commit.
    await expect
      .poll(
        async () => {
          await page.goto(chat);
          // The chat comes after the frame, so an early count would find none.
          await expect(chatOf(page)).toBeVisible();
          return confirmation(page).count();
        },
        { timeout: 30_000 },
      )
      .toBe(1);
    // Who comes and when, as the template's values.
    await expect(confirmation(page)).toContainText(/\d{2}-\d{2}-2098, \d{1,2}:\d{2} (am|pm)/);
    const offers = page.getByRole('region', { name: 'Visit times offered by the assistant' });
    await expect(offers).toContainText('Picked by the customer');
    await expect(offers).toContainText('Waiting for a person');
    await expectNoAxeViolations(page);
    await snap(page, 'visit-chat-offer-and-confirmation', { element: offers });
  });
});

test.describe('as the Project Manager, cancelling it', () => {
  test.use(signedInAs('projectManager'));

  test('reads that the customer is told on WhatsApp, and cancels the visit', async ({ page }) => {
    const project = projectName();
    const waiting = VISIT_JOURNEY.waiting[project];
    await page.goto(scheduleOf(VISIT_JOURNEY.day[project], 'board'));
    const booked = page
      .getByRole('region', { name: 'Visit board' })
      .or(page.getByRole('list', { name: 'Visit board' }))
      .getByRole('button', { name: new RegExp(`${waiting} .*Booked`) });
    await (await hydrated(booked)).click();
    const details = page.getByRole('dialog', { name: new RegExp(`^${waiting}`) });
    await details.getByRole('button', { name: 'Cancel visit' }).click();
    await expect(details.getByText('The customer is told on WhatsApp.')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'visit-cancel-customer-told', { element: details, screenHeight: 1400 });
    await details.getByLabel('Why is the visit cancelled').fill('The engineer is on leave');
    await details.getByRole('button', { name: 'Cancel visit' }).click();
    await expect(page.getByText('Visit cancelled.')).toBeVisible();
    await expect(booked).toHaveCount(0);
  });
});

test.describe('as an Executive, the customer’s chat after it', () => {
  test.use(signedInAs('executive'));

  test('holds the cancellation once, with the visit’s day and never the reason', async ({
    page,
  }) => {
    const threadId = seededUsers().visits.threads[projectName()];
    const chat = `/messages?company=${String(VISIT_JOURNEY.entityId)}&thread=${threadId}`;
    const cancellation = sentOf(page, VISIT_JOURNEY.cancelTemplate.label);
    await expect
      .poll(
        async () => {
          await page.goto(chat);
          // The chat comes after the frame, so an early count would find none.
          await expect(chatOf(page)).toBeVisible();
          return cancellation.count();
        },
        { timeout: 30_000 },
      )
      .toBe(1);
    await expect(cancellation).toContainText(/\d{2}-\d{2}-2098, \d{1,2}:\d{2} (am|pm)/);
    await expect(cancellation).not.toContainText('on leave');
  });
});
