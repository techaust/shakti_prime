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
import { scheduleOf, visitAt } from './support/schedule';
import { seededUsers, VISIT_JOURNEY } from './support/users';

// J9 visit booking and the customer's messages (docs/03-roadmap-appendix/phase4.md §8.2, PRD
// PRJ-04). The seed gives each journey project, in company 1, a customer who writes on WhatsApp
// with a project waiting for a visit, and a second project whose visit the WhatsApp assistant
// proposed from the time the customer picked, for the Field Engineer on the journey's day from
// 12:00 to 14:00 (`e2e/setup/visits.ts`); the company's `visit_booked` template is approved and
// mapped. The Project Manager finds the waiting project under Book a visit, chooses one of its free
// times and books it in the one press; the schedule holds the assistant's proposal, still waiting
// for a person; the customer's chat then holds the confirmation once, and the assistant's offer
// with the customer's pick. The Project Manager then cancels the booked visit: the question says
// that the customer is told on WhatsApp, and the chat holds that message once. No name or number
// here is client data.

const COMPANY = VISIT_JOURNEY.entityId;

test.describe.configure({ mode: 'serial' });

/** The page of the visit the first journey books, which a later one cancels. */
let bookedVisit = '';

test.describe('as the Project Manager, booking a visit', () => {
  test.use(signedInAs('projectManager'));

  test('finds the project, books one of its free times; the assistant’s proposal waits on its day', async ({
    page,
  }) => {
    const project = projectName();
    const day = VISIT_JOURNEY.day[project];
    const customer = VISIT_JOURNEY.customers[project];

    // Book a visit asks for the project first: the finder has it by the customer's name.
    await page.goto(scheduleOf(COMPANY, day));
    await (await hydrated(page.getByRole('link', { name: 'Book a visit', exact: true }))).click();
    await expect(page.getByRole('heading', { name: 'Book a visit', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);
    const finder = page.getByRole('combobox', { name: 'Find the project' });
    await (await hydrated(finder)).fill(customer.name);
    const found = page
      .getByRole('option')
      .filter({ hasText: customer.name })
      .filter({ hasText: VISIT_JOURNEY.waiting[project] });
    await expect(found).toBeVisible();
    await expectNoAxeViolations(page);
    await found.click();

    // Its free times, the first one chosen; two hours are looked for again.
    await expect(
      page.getByText(`${customer.name}, ${VISIT_JOURNEY.village}`).first(),
    ).toBeVisible();
    await (await hydrated(page.getByLabel('How long'))).selectOption({ label: '2 hours' });
    const times = page.getByRole('group', { name: 'Free times' }).getByRole('radio');
    await expect(times.first()).toBeChecked();
    await expect(
      page.getByText(/^Booking tells .+ in the app\. Keeping the time tells nobody\.$/),
    ).toBeVisible();
    await expect(page.getByText('The customer is told on WhatsApp.')).toBeVisible();
    await expectNoAxeViolations(page);
    // The times offered start today, so their words are covered, and so is whose day stands beside.
    await expect(times).toHaveCount(4);
    await snap(page, 'visit-book-free-times', {
      element: page.getByRole('main'),
      mask: [
        page.getByRole('group', { name: 'Free times' }).locator('label > span:last-child'),
        page.getByRole('heading', { name: / on \d{2}-\d{2}-\d{4}$/ }),
        page.getByText(/^Booking tells .+ in the app\./),
      ],
    });
    await page.getByRole('button', { name: 'Book the visit' }).click();
    await expect(page.getByText('The visit is booked.')).toBeVisible();
    await expect(page.getByText('Booked', { exact: true })).toBeVisible();
    bookedVisit = page.url();

    // The assistant's proposal, on the customer's day, not booked until a person confirms it.
    await page.goto(scheduleOf(COMPANY, day));
    const proposal = visitAt(page, customer.name, '12:00', '14:00');
    await expect(proposal).toContainText('Not confirmed yet');
    await expectNoAxeViolations(page);
    await (await hydrated(proposal)).click();
    await expect(
      page.getByRole('heading', {
        name: `${customer.name}, ${VISIT_JOURNEY.village}`,
        level: 1,
      }),
    ).toBeVisible();
    await expect(
      page.getByText(VISIT_JOURNEY.picked[project], { exact: false }).first(),
    ).toBeVisible();
    await expect(page.getByText('The customer, on WhatsApp', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm the visit' })).toBeVisible();
    // The customer's number, for a Project Manager, who reads the company's customers.
    await expect(page.getByRole('link', { name: `Call ${customer.name}` })).toHaveAttribute(
      'href',
      `tel:+91${customer.phone.replaceAll(' ', '')}`,
    );
    await expectNoAxeViolations(page);
    await snap(page, 'visit-assistant-proposal', { element: page.getByRole('main') });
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
    const company = String(COMPANY);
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
    await expect(confirmation(page)).toContainText(/\d{2}-\d{2}-\d{4}, \d{1,2}:\d{2} (am|pm)/);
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
    await page.goto(bookedVisit);
    const more = await hydrated(page.getByRole('button', { name: /^More for the visit to / }));
    await more.click();
    await page.getByRole('menuitem', { name: 'Cancel the visit' }).click();
    const cancel = page.getByRole('alertdialog', { name: /^Cancel the visit to / });
    await expect(cancel.getByText('The customer is told on WhatsApp.')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'visit-cancel-customer-told', { element: cancel, screenHeight: 1400 });
    await cancel.getByLabel('Why is it cancelled?').fill('The engineer is on leave');
    await cancel.getByRole('button', { name: 'Cancel the visit' }).click();
    await expect(page.getByText('The visit is cancelled.')).toBeVisible();
    await expect(page.getByText('This visit is cancelled')).toBeVisible();
    await expect(more).toHaveCount(0);
  });
});

test.describe('as an Executive, the customer’s chat after it', () => {
  test.use(signedInAs('executive'));

  test('holds the cancellation once, with the visit’s day and never the reason', async ({
    page,
  }) => {
    const threadId = seededUsers().visits.threads[projectName()];
    const chat = `/messages?company=${String(COMPANY)}&thread=${threadId}`;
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
    await expect(cancellation).toContainText(/\d{2}-\d{2}-\d{4}, \d{1,2}:\d{2} (am|pm)/);
    await expect(cancellation).not.toContainText('on leave');
  });
});
