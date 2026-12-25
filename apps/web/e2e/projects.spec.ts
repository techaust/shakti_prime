import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  savedMessagesGone,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { PROJECT_JOURNEY, PROJECTS, SNAPSHOT_COMPANY } from './support/users';

// J1's project screens (docs/03-roadmap-appendix/phase4.md §6.1). The seed gives each journey
// project, in company 1, two projects of the journeys' customer with the five standard steps all
// open (`e2e/setup/projects.ts`): the Project Manager's, which the Project Manager takes through
// its first steps, puts on hold and resumes; and one the Field Engineer is on, which nobody moves,
// so the engineer's list shows the same rows every run. A third order per journey project, of a
// customer of its own, has no project: the Project Manager starts one from the order page and
// finds it on Account 360. No name or number here is client data.

const NOT_FOUND = /^We couldn[’']t find this screen$/;

function projectHref(id: string): string {
  return `/projects/${String(PROJECT_JOURNEY.entityId)}/${id}`;
}

test.describe('as the Project Manager, a drafted project', () => {
  test.use(signedInAs('projectManager'));

  test('is found in the list, its steps done in order, put on hold and resumed', async ({
    page,
  }) => {
    const project = projectName();
    const projectNo = PROJECT_JOURNEY.managed[project];
    await page.goto('/projects');
    await expect(page.getByRole('heading', { name: 'Projects', level: 1 })).toBeVisible();
    const list = dataGrid(page, 'Projects');
    await expect(rowOf(list, projectNo)).toBeVisible();
    await expectNoAxeViolations(page);

    await rowOf(list, projectNo).getByRole('link', { name: projectNo }).click();
    await expect(page.getByRole('heading', { name: projectNo, level: 1 })).toBeVisible();
    await expect(page.getByText(PROJECT_JOURNEY.customer)).toBeVisible();
    const steps = page.getByRole('list').filter({ hasText: 'Site survey' });
    await expect(steps).toContainText('Material dispatched');
    await expectNoAxeViolations(page);
    await snap(page, 'project-page');

    // The steps are done in order: only the next one offers Mark done.
    await expect(page.getByRole('button', { name: 'Mark done' })).toHaveCount(1);
    // It asks first, for a step marked done is not opened again: Cancel leaves it as it was.
    await (await hydrated(page.getByRole('button', { name: 'Mark done' }))).click();
    const survey = page.getByRole('dialog', { name: 'Mark Site survey as done' });
    await expect(survey).toContainText("It can't be opened again.");
    await expect(survey).toContainText('A visit still booked for this step stays booked.');
    await expect(survey).not.toContainText('WhatsApp');
    await expectNoAxeViolations(page);
    await survey.getByRole('button', { name: 'Cancel' }).click();
    await expect(survey).toBeHidden();
    await expect(
      steps.getByRole('listitem').filter({ hasText: 'Site survey' }).getByText('Next step'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Mark done' }).click();
    await survey.getByRole('button', { name: 'Mark done' }).click();
    await expect(page.getByText('Step marked done.')).toBeVisible();
    await expect(
      steps
        .getByRole('listitem')
        .filter({ hasText: 'Site survey' })
        .getByText('Done', { exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Mark done' }).click();
    await page
      .getByRole('dialog', { name: 'Mark Material dispatched as done' })
      .getByRole('button', { name: 'Mark done' })
      .click();
    await expect(
      steps
        .getByRole('listitem')
        .filter({ hasText: 'Material dispatched' })
        .getByText('Done', { exact: true }),
    ).toBeVisible();

    // Installation tells the customer, so its question says so; it is left open here.
    await page.getByRole('button', { name: 'Mark done' }).click();
    const installation = page.getByRole('dialog', { name: 'Mark Installation as done' });
    await expect(installation).toContainText(
      'The customer is then told on WhatsApp, if that message is set up.',
    );
    await expectNoAxeViolations(page);
    await installation.getByRole('button', { name: 'Cancel' }).click();
    await expect(installation).toBeHidden();

    // On hold with a reason, then resumed. The steps marked done above can leave the page scrolled
    // down, where the masked times of the steps would lie across the dialog in its picture.
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await savedMessagesGone(page);
    await page.getByRole('button', { name: 'Put on hold' }).click();
    const hold = page.getByRole('dialog', { name: `Put ${projectNo} on hold` });
    await expect(hold).toBeVisible();
    await hold.getByRole('button', { name: 'Put on hold' }).click();
    await expect(hold.getByText('Write the reason.')).toBeVisible();
    await hold.getByLabel('Reason').fill('Waiting for the borewell to be cleaned');
    // Once a reason is typed, nothing says one is missing.
    await expect(hold.getByText('Write the reason.')).toBeHidden();
    await expect(hold).toContainText('The project keeps its visits while it is on hold.');
    await snap(page, 'project-hold-dialog', { element: hold });
    await expectNoAxeViolations(page);
    await hold.getByRole('button', { name: 'Put on hold' }).click();
    await expect(page.getByText('Project put on hold.')).toBeVisible();
    await expect(
      page.getByText('On hold because: Waiting for the borewell to be cleaned'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark done' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect(page.getByText('Project resumed.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark done' })).toHaveCount(1);

    // Cancel asks first and says what becomes of its visits; it is kept here.
    await page.getByRole('button', { name: 'Cancel project' }).click();
    const cancel = page.getByRole('dialog', { name: `Cancel ${projectNo}` });
    await expect(cancel.getByText('The project has no visits still to come.')).toBeVisible();
    await expectNoAxeViolations(page);
    await cancel.getByRole('button', { name: 'Keep the project' }).click();
    await expect(cancel).toBeHidden();
  });
});

test.describe('as the Project Manager, an order with no project', () => {
  test.use(signedInAs('projectManager'));

  test('starts its project from the order page, then finds it on Account 360', async ({ page }) => {
    const project = projectName();
    const start = PROJECT_JOURNEY.start;
    const soNo = start.soNo[project];
    const customerPage = `/customers/${start.accountIds[project]}?company=${String(PROJECT_JOURNEY.entityId)}`;

    // Account 360 before: no project with this company yet.
    await page.goto(customerPage);
    const section = page.getByRole('region', { name: 'Projects' });
    await expect(section.getByText('No projects with this company yet.')).toBeVisible();

    await page.goto(`/orders/${String(PROJECT_JOURNEY.entityId)}/${start.orderIds[project]}`);
    await expect(page.getByRole('heading', { name: soNo, level: 1 })).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Start project' }))).click();
    const dialog = page.getByRole('dialog', { name: `Start a project for ${soNo}` });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Business line').selectOption({ label: 'Farmer pumps' });
    await expectNoAxeViolations(page);
    await snap(page, 'project-start-dialog', { element: dialog });
    await dialog.getByRole('button', { name: 'Start project' }).click();
    await expect(page.getByText('Project started.')).toBeVisible();
    // The new project's page, with its number from the company's series.
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText(/\/PRJ\//);
    const projectNo = (await heading.textContent())?.trim() ?? '';
    await expect(page.getByText('Farmer pumps', { exact: true }).first()).toBeVisible();

    // The order now links its project.
    await page.goto(`/orders/${String(PROJECT_JOURNEY.entityId)}/${start.orderIds[project]}`);
    await expect(page.getByRole('link', { name: `Project ${projectNo}` })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start project' })).toHaveCount(0);

    // Account 360 lists it with its status and current step.
    await page.goto(customerPage);
    await expect(section.getByRole('link', { name: projectNo })).toBeVisible();
    await expect(section).toContainText('In progress');
    await expectNoAxeViolations(page);
    await snap(page, 'account-projects', {
      element: section,
      mask: [section.getByRole('link', { name: projectNo })],
    });
  });
});

test.describe('as the Field Engineer', () => {
  test.use(signedInAs('fieldEngineer'));

  test('sees only the projects they are on, and no other', async ({ page }) => {
    const project = projectName();
    await page.goto('/projects');
    await expect(page.getByRole('heading', { name: 'Projects', level: 1 })).toBeVisible();
    const list = dataGrid(page, 'Projects');
    for (const each of PROJECTS) {
      await expect(rowOf(list, PROJECT_JOURNEY.engineered[each])).toBeVisible();
      await expect(rowOf(list, PROJECT_JOURNEY.managed[each])).toHaveCount(0);
    }
    await expectNoAxeViolations(page);
    await snap(page, 'projects-engineer');

    const mine = PROJECT_JOURNEY.engineered[project];
    await rowOf(list, mine).getByRole('link', { name: mine }).click();
    await expect(page.getByRole('heading', { name: mine, level: 1 })).toBeVisible();
    await expect(page.getByText(PROJECT_JOURNEY.customer)).toBeVisible();
    await expect(page.getByText(PROJECT_JOURNEY.village, { exact: false })).toBeVisible();
    // The engineer marks steps done, and makes none of a manager's moves.
    await expect(page.getByRole('button', { name: 'Mark done' })).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Put on hold' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Change people' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'project-page-engineer');

    // A project they are not on is not there for them.
    await page.goto(projectHref(PROJECT_JOURNEY.ids.managed[project]));
    await expect(page.getByRole('heading', { name: NOT_FOUND })).toBeVisible();
  });
});

test.describe('as the Executive, Settings › Project steps', () => {
  test.use(signedInAs('executive'));

  test('shows each business line’s steps and opens the editor', async ({ page }) => {
    await page.goto(`/settings/project-steps?company=${String(SNAPSHOT_COMPANY.entityId)}`);
    await expect(page.getByRole('heading', { name: 'Project steps', level: 1 })).toBeVisible();
    const pumps = page.getByRole('region', { name: 'Farmer pumps' });
    await expect(pumps).toContainText('Site survey');
    await expectNoAxeViolations(page);
    await snap(page, 'project-steps');
    // Nobody has set this line's steps in the seed, so the link asks to set them.
    await (
      await hydrated(pumps.getByRole('link', { name: 'Set the steps of Farmer pumps' }))
    ).click();
    await expect(
      page.getByRole('heading', { name: 'Steps for farmer pumps', level: 1 }),
    ).toBeVisible();
    const step = (n: number) => page.getByLabel(`Name of step ${String(n)}`, { exact: true });
    await expect(step(1)).toHaveValue('Site survey');
    await (await hydrated(page.getByRole('button', { name: 'Add a step' }))).click();
    await expect(step(6)).toBeFocused();
    // A step with no name is said under its box, and nothing is asked or saved.
    await page.getByRole('button', { name: 'Use these steps' }).click();
    await expect(page.getByText('Give every step a name.')).toBeVisible();
    await expect(step(6)).toBeFocused();
    await step(6).fill('Motor, panel and earthing checked by a second engineer before handover');
    await expect(page.getByText('Give every step a name.')).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'project-steps-edit');
    await page.getByRole('button', { name: 'Use these steps' }).click();
    const question = page.getByRole('alertdialog', { name: 'Use these steps for new projects?' });
    await expect(question).toContainText('Projects already running keep the steps they have.');
    await expect(question).not.toContainText('sign for the handover');
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Keep editing' }).click();
    // Without the step Handover the customer has nowhere to sign, whatever the new one is called.
    await page.getByRole('button', { name: 'Remove Handover', exact: true }).click();
    await page.getByRole('button', { name: 'Use these steps' }).click();
    await expect(question).toContainText(
      'Handover is not among them, so the customer cannot sign for the handover in these projects.',
    );
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await page.getByRole('link', { name: 'Cancel' }).click();
    await page
      .getByRole('dialog', { name: 'Leave without saving?' })
      .getByRole('button', { name: 'Leave' })
      .click();
    await expect(pumps.getByRole('link', { name: 'Set the steps of Farmer pumps' })).toBeVisible();
  });
});
