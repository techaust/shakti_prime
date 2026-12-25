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
import { openInbox, openItem, tenSeconds } from './support/inbox';
import { scheduleOf, visitAt } from './support/schedule';
import { ORCHESTRATOR_JOURNEY } from './support/users';

// AG2 the Project Orchestrator (docs/03-roadmap-appendix/phase6.md §5, PRD PRJ-04). The seed
// (`e2e/setup/orchestrator.ts`) gives each journey project, in company 1, one project of the
// Project Manager's with three suggestions of the Orchestrator about it waiting under Needs
// approval, recorded through `agents.run.record` with no model. The Project Manager approves the
// installation's visit, sees it proposed on the schedule and confirms it there; approves the request
// for the survey's papers, which J7 queues on the customer's chat; a General Manager approves the
// alert of the late survey, and the Project Manager finds its notice and marks it Not needed. No
// name or number here is client data.

test.describe.configure({ mode: 'serial' });

const projectNoNow = () => ORCHESTRATOR_JOURNEY.project[projectName()];

/** Opens the Orchestrator's suggestion of one kind about the project, by the kind's heading. */
async function itemOf(page: Page, heading: string, label: string) {
  await openInbox(page);
  const row = page
    .getByRole('list', { name: heading })
    .getByRole('link', { name: new RegExp(`Project ${projectNoNow()}`) });
  await (await hydrated(row.first())).click();
  const item = openItem(page, `${label} project ${projectNoNow()}`);
  await expect(item).toBeVisible();
  return item;
}

test.describe('as the Project Manager', () => {
  test.use(signedInAs('projectManager'));

  test('approves a visit, sees it proposed on the schedule and confirms it', async ({ page }) => {
    const project = projectName();
    const projectNo = ORCHESTRATOR_JOURNEY.project[project];
    const day = ORCHESTRATOR_JOURNEY.day[project];
    const item = await itemOf(page, 'Visits to propose', 'Visit for');
    await expect(item).toContainText('Installation');
    await expect(item).toContainText('Ravi Meena');
    await expect(item.getByRole('link', { name: 'Open project' })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'orchestrator-visit-card', { element: item });
    await item.getByRole('button', { name: 'Propose visit' }).click();
    await tenSeconds(page);
    await expect(page.getByText('The visit is proposed.', { exact: true })).toBeVisible();

    const { entityId, customers } = ORCHESTRATOR_JOURNEY;
    await page.goto(scheduleOf(entityId, day));
    const visit = visitAt(page, customers[project].name, '10:00', '12:00');
    await expect(visit).toContainText('Not confirmed yet');
    await (await hydrated(visit)).click();
    await expect(page.getByText(projectNo, { exact: false }).first()).toBeVisible();
    await expectNoAxeViolations(page);
    await (await hydrated(page.getByRole('button', { name: 'Confirm the visit' }))).click();
    await page
      .getByRole('alertdialog', { name: /^Confirm the visit to / })
      .getByRole('button', { name: 'Confirm it' })
      .click();
    await expect(page.getByText('The visit is confirmed.')).toBeVisible();
    await expect(page.getByText('Booked', { exact: true })).toBeVisible();
  });

  test('approves a request for the survey’s missing papers', async ({ page }) => {
    const item = await itemOf(page, 'Papers to ask for', 'Papers for');
    await expect(item).toContainText('Papers still needed');
    await expectNoAxeViolations(page);
    await snap(page, 'orchestrator-documents-card', { element: item });
    await item.getByRole('button', { name: 'Send message' }).click();
    await tenSeconds(page);
    await expect(page.getByText('The message is sent.', { exact: true })).toBeVisible();
    await expect(
      page
        .getByRole('list', { name: 'Papers to ask for' })
        .getByRole('link', { name: new RegExp(`Project ${projectNoNow()}`) }),
    ).toHaveCount(0);
  });
});

test.describe('as a General Manager', () => {
  test.use(signedInAs('gm'));

  test('approves the alert of a late step', async ({ page }) => {
    const item = await itemOf(page, 'Late project steps', 'Late step of');
    await expect(item).toContainText('Late by');
    await expect(item).toContainText('Deepak Bhardwaj');
    await expectNoAxeViolations(page);
    await snap(page, 'orchestrator-late-card', { element: item });
    await item.getByRole('button', { name: 'Send reminder' }).click();
    await tenSeconds(page);
    await expect(page.getByText('The reminder is sent.', { exact: true })).toBeVisible();
  });
});

test.describe('as the Project Manager told', () => {
  test.use(signedInAs('projectManager'));

  test('finds the late step’s notice, marks it Not needed, and it is done', async ({ page }) => {
    const projectNo = ORCHESTRATOR_JOURNEY.project[projectName()];
    // The notice is written by the notify worker after the alert's commit.
    const bell = page.getByRole('button', { name: /^Notifications, (\d+|more than 99) unread$/ });
    await page.goto('/home');
    const notice = page
      .getByRole('dialog', { name: 'Notifications' })
      .getByRole('listitem')
      .filter({ hasText: `Project ${projectNo}` });
    await expect(async () => {
      await page.reload();
      await (await hydrated(bell)).click({ timeout: 2_000 });
      await expect(notice).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 45_000 });
    await expect(notice.getByRole('link', { name: 'A project step is late' })).toBeVisible();
    const notNeeded = notice.getByRole('group', { name: 'Not needed: tell us why' });
    await expect(notNeeded).toBeVisible();
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    await snap(page, 'orchestrator-late-notice', { element: notice });
    await notNeeded.getByRole('button', { name: 'In hand' }).click();
    await expect(page.getByText('Marked not needed.')).toBeVisible();
    await expect(notNeeded).toHaveCount(0);
    // The answer ended the notice: it stays, says Done, and asks for nothing more.
    await page.reload();
    await (await hydrated(page.getByRole('button', { name: /^Notifications/ }))).click();
    await expect(notice.getByText('Done', { exact: true })).toBeVisible();
    await expect(notice.getByRole('button')).toHaveCount(0);
  });
});
