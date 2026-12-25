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
// (`e2e/setup/orchestrator.ts`) gives each journey project, in company 1, one project of the
// Project Manager's with three suggestions of the Orchestrator about it waiting under Needs
// approval, recorded through `agents.run.record` with no model. The Project Manager approves the
// installation's visit, sees it proposed on the board and confirms it there; approves the request
// for the survey's papers, which J7 queues on the customer's chat; a General Manager approves the
// alert of the late survey, and the Project Manager finds its notice and marks it Not needed. No
// name or number here is client data.

test.describe.configure({ mode: 'serial' });

/** The Agent Inbox's card of one kind of the Orchestrator's suggestions about the project. */
function cardIn(page: Page, heading: string) {
  return page
    .getByRole('list', { name: /Suggestions waiting for a decision/ })
    .getByRole('listitem')
    .filter({ hasText: `For project ${ORCHESTRATOR_JOURNEY.project[projectName()]}` })
    .filter({ has: page.getByRole('heading', { name: heading }) });
}

async function cardOf(page: Page, heading: string) {
  await page.goto('/inbox');
  const card = cardIn(page, heading);
  await expect(card).toBeVisible();
  return card;
}

const VISIT = 'Propose a site visit for a project step';
const DOCUMENTS = 'Ask the customer for missing documents';
const LATE = 'Tell a project manager a step is late';

function boardOf(day: string) {
  const company = String(ORCHESTRATOR_JOURNEY.entityId);
  return `/projects/schedule?company=${company}&tab=board&day=${day}&range=day&view=engineer`;
}

test.describe('as the Project Manager', () => {
  test.use(signedInAs('projectManager'));

  test('approves a visit, sees it proposed on the board and confirms it', async ({ page }) => {
    const project = projectName();
    const projectNo = ORCHESTRATOR_JOURNEY.project[project];
    const day = ORCHESTRATOR_JOURNEY.day[project];
    const card = await cardOf(page, VISIT);
    await expect(card).toContainText('Installation');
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
    // The details load when a visit is opened.
    await expect(details).toBeVisible();
    await expectNoAxeViolations(page);
    await details.getByRole('button', { name: 'Confirm visit' }).click();
    await expect(page.getByText('Visit booked.')).toBeVisible();
    await expect(
      board.getByRole('button', { name: new RegExp(`10:00 to 12:00 ${projectNo} .*Booked`) }),
    ).toBeVisible();
  });

  test('approves a request for the survey’s missing papers', async ({ page }) => {
    const card = await cardOf(page, DOCUMENTS);
    await expect(card).toContainText('Papers still needed');
    await expectNoAxeViolations(page);
    await snap(page, 'orchestrator-documents-card', { element: card });
    await (await hydrated(card.getByRole('button', { name: 'Approve' }))).click();
    await expect(page.getByText('Approved. The suggestion has been carried out.')).toBeVisible();
    await expect(cardIn(page, DOCUMENTS)).toHaveCount(0);
  });
});

test.describe('as a General Manager', () => {
  test.use(signedInAs('gm'));

  test('approves the alert of a late step', async ({ page }) => {
    const card = await cardOf(page, LATE);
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
