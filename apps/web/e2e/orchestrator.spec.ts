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
import { ORCHESTRATOR_JOURNEY } from './support/users';

// AG2 the Project Orchestrator (docs/03-roadmap-appendix/phase6.md §5, PRD PRJ-04). The seed
// (`e2e/setup/orchestrator.ts`) gives each journey project, in company 1, three projects of the
// Project Manager's with a suggestion of the Orchestrator waiting under Needs approval, recorded
// through `agents.run.record` with no model. The Project Manager approves the visit, sees it
// proposed on the board and confirms it there; approves the request for the survey's papers,
// which J7 queues on the customer's chat; a General Manager approves the alert of a late step,
// and the Project Manager finds its notice and marks it Not needed. No name or number here is
// client data.

test.describe.configure({ mode: 'serial' });

/** The Agent Inbox's card of the Orchestrator's suggestion about one project. */
async function cardOf(page: Page, projectNo: string) {
  await page.goto('/inbox');
  const card = page
    .getByRole('list', { name: /Suggestions waiting for a decision/ })
    .getByRole('listitem')
    .filter({ hasText: `For project ${projectNo}` });
  await expect(card).toBeVisible();
  return card;
}

function boardOf(day: string) {
  const company = String(ORCHESTRATOR_JOURNEY.entityId);
  return `/projects/schedule?company=${company}&tab=board&day=${day}&range=day&view=engineer`;
}

test.describe('as the Project Manager', () => {
  test.use(signedInAs('projectManager'));

  test('approves a visit, sees it proposed on the board and confirms it', async ({ page }) => {
    const project = projectName();
    const projectNo = ORCHESTRATOR_JOURNEY.visit[project];
    const day = ORCHESTRATOR_JOURNEY.day[project];
    const card = await cardOf(page, projectNo);
    await expect(
      card.getByRole('heading', { name: 'Propose a site visit for a project step' }),
    ).toBeVisible();
    await expect(card).toContainText('Survey');
    await expect(card).toContainText('Ravi Meena');
    await expect(card.getByRole('link', { name: 'Open project' })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'orchestrator-visit-card', { element: card });
    await (await hydrated(card.getByRole('button', { name: 'Approve' }))).click();
    await expect(page.getByText('Approved. The suggestion has been carried out.')).toBeVisible();

    await page.goto(boardOf(day));
    const board = page
      .getByRole('region', { name: 'Visit board' })
      .or(page.getByRole('list', { name: 'Visit board' }));
    const visit = board.getByRole('button', {
      name: new RegExp(`10:00 to 12:00 ${projectNo} .*Proposed`),
    });
    await expect(visit).toBeVisible();
    await (await hydrated(visit)).click();
    const details = page.getByRole('dialog', { name: new RegExp(`^${projectNo}`) });
    await expectNoAxeViolations(page);
    await details.getByRole('button', { name: 'Confirm visit' }).click();
    await expect(page.getByText('Visit booked.')).toBeVisible();
    await expect(
      board.getByRole('button', { name: new RegExp(`10:00 to 12:00 ${projectNo} .*Booked`) }),
    ).toBeVisible();
  });

  test('approves a request for the survey’s missing papers', async ({ page }) => {
    const projectNo = ORCHESTRATOR_JOURNEY.documents[projectName()];
    const card = await cardOf(page, projectNo);
    await expect(
      card.getByRole('heading', { name: 'Ask the customer for missing documents' }),
    ).toBeVisible();
    await expect(card).toContainText('Papers still needed');
    await expectNoAxeViolations(page);
    await snap(page, 'orchestrator-documents-card', { element: card });
    await (await hydrated(card.getByRole('button', { name: 'Approve' }))).click();
    await expect(page.getByText('Approved. The suggestion has been carried out.')).toBeVisible();
    await expect(page.getByText(`For project ${projectNo}`)).toHaveCount(0);
  });
});

test.describe('as a General Manager', () => {
  test.use(signedInAs('gm'));

  test('approves the alert of a late step', async ({ page }) => {
    const projectNo = ORCHESTRATOR_JOURNEY.late[projectName()];
    const card = await cardOf(page, projectNo);
    await expect(
      card.getByRole('heading', { name: 'Tell a project manager a step is late' }),
    ).toBeVisible();
    await expect(card).toContainText('Late by');
    await expect(card).toContainText('Deepak Bhardwaj');
    await expectNoAxeViolations(page);
    await snap(page, 'orchestrator-late-card', { element: card });
    await (await hydrated(card.getByRole('button', { name: 'Approve' }))).click();
    await expect(page.getByText('Approved. The suggestion has been carried out.')).toBeVisible();
  });
});

test.describe('as the Project Manager told', () => {
  test.use(signedInAs('projectManager'));

  test('finds the late step’s notice and marks it Not needed', async ({ page }) => {
    const projectNo = ORCHESTRATOR_JOURNEY.late[projectName()];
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
  });
});
