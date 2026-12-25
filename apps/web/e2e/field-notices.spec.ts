import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { onProject } from './support/projects';
import { FIELD_NOTICES_JOURNEY, storageStatePath } from './support/users';

// F5 (docs/03-roadmap-appendix/phase4.md §9.2, PRD RPT-04): a visit the Project Manager confirms
// reaches its Field Engineer as a notice, in Notifications on the website as on the phone, and
// opens the project. The seed gives each journey project a visit proposed for the Field Engineer
// (Ravi Meena) on the journey's own day from 09:00 to 10:00 (`e2e/setup/field-notices.ts`).
// Without a queue the app delivers each update to the notify worker in its own process right after
// the change is saved; no phone gets an alert here (no FCM settings), and none is needed to see it.

function boardOf(day: string): string {
  const company = String(FIELD_NOTICES_JOURNEY.entityId);
  return `/projects/schedule?company=${company}&tab=board&day=${day}&range=day&view=engineer`;
}

test.describe('a visit confirmed for a Field Engineer', () => {
  test.use(signedInAs('projectManager'));

  test('reaches the engineer’s notifications and opens the project', async ({ page, browser }) => {
    test.slow();
    const project = projectName();
    const projectNo = FIELD_NOTICES_JOURNEY.projectNo[project];
    const projectId = FIELD_NOTICES_JOURNEY.projectId[project];

    // The Project Manager confirms the proposed visit on the board.
    await page.goto(boardOf(FIELD_NOTICES_JOURNEY.day[project]));
    const board = page
      .getByRole('region', { name: 'Visit board' })
      .or(page.getByRole('list', { name: 'Visit board' }));
    const visit = board.getByRole('button', { name: new RegExp(`09:00 to 10:00 ${projectNo} `) });
    await (await hydrated(visit)).click();
    const details = page.getByRole('dialog', { name: new RegExp(`^${projectNo}`) });
    await details.getByRole('button', { name: 'Confirm visit' }).click();
    await expect(page.getByText('Visit booked.')).toBeVisible();

    // The engineer finds the notice in the notification centre; it links to the project.
    const context = await browser.newContext({ storageState: storageStatePath('fieldEngineer') });
    const engineer = await context.newPage();
    await engineer.goto('/home');
    const bell = engineer.getByRole('button', {
      name: /^Notifications, (\d+|more than 99) unread$/,
    });
    const href = `/projects/${String(FIELD_NOTICES_JOURNEY.entityId)}/${projectId}`;
    const centre = engineer.getByRole('dialog', { name: 'Notifications' });
    const link = centre.locator(`a[href="${href}"]`);
    await expect(async () => {
      await engineer.reload();
      await (await hydrated(bell)).click({ timeout: 2_000 });
      await expect(link.first()).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 45_000 });
    const notice = centre
      .getByRole('listitem')
      .filter({ has: engineer.locator(`a[href="${href}"]`) })
      .first();
    await expect(notice.getByRole('link', { name: 'A visit was booked for you' })).toBeVisible();
    // New, and whose visit it is.
    await expect(notice.getByRole('button', { name: /^Mark as read: / })).toBeVisible();
    await expect(notice).toContainText(`Project ${projectNo}`);
    await expectNoAxeViolations(engineer, { include: '[role="dialog"]' });
    // The notice alone: the centre lists whatever other journeys left. Its time is masked.
    await snap(engineer, 'field-notice-visit', { element: notice, mask: [notice.locator('time')] });

    await notice.getByRole('link', { name: 'A visit was booked for you' }).click();
    await expect(engineer).toHaveURL(new RegExp(`/projects/1/${projectId}`));
    await onProject(engineer, FIELD_NOTICES_JOURNEY.customer, projectNo);
    await context.close();
  });
});
