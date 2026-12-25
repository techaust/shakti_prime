import type { Locator, Page } from '@playwright/test';
import { PHASE6_REPORTS } from './phase6-reports-fixtures';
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
import { lookAgain, lostPress, numberOnPage } from './support/sales';
import { moreOf, noticeGone, onProject, projectHref, tabsOf } from './support/projects';
import {
  FIELD_NOTICES_JOURNEY,
  HANDOVER_JOURNEY,
  PROJECT_JOURNEY,
  PROJECTS,
  SNAPSHOT_COMPANY,
  SUBSIDY_JOURNEY,
} from './support/users';

// The projects of docs/runs/phase7/vs-projects.md: the list's five views and a project's own page.
// The seed gives each journey project, in company 1, two projects of the journeys' customer with
// the five standard steps all open (`e2e/setup/projects.ts`): the Project Manager's, which the
// Project Manager finds, takes through its first steps, puts on hold and resumes; and one the Field
// Engineer is on, which nobody moves, so the engineer's list shows the same rows every run. A third
// order per journey project, of a customer of its own, has no project: the Project Manager starts
// one from the order page and finds it on Account 360. No name or number here is client data.

const NOT_HERE = "We couldn't find this project";
const NAME = `${PROJECT_JOURNEY.customer}, ${PROJECT_JOURNEY.village}`;
const company = PROJECT_JOURNEY.entityId;

/** The search of the list. */
const search = (page: Page) => page.getByRole('searchbox', { name: 'Customer, village or number' });

/** The tabs of the list, each a view of its own. */
const views = (page: Page) => page.getByRole('navigation', { name: 'Views of the projects' });

/** The step's own button, under what it needs. */
const markDone = (page: Page) => page.getByRole('button', { name: 'Mark done' });

async function find(page: Page, words: string): Promise<void> {
  await (await hydrated(search(page))).fill(words);
  await expect(page).toHaveURL(/[?&]q=/);
}

/** What has happened on the project, the newest first. */
const history = (page: Page): Locator => page.getByRole('list', { name: 'What has happened' });

test.describe('as the Project Manager, a drafted project', () => {
  test.use(signedInAs('projectManager'));

  test('is found in the list, its steps done in order, put on hold and resumed', async ({
    page,
  }) => {
    const project = projectName();
    const projectNo = PROJECT_JOURNEY.managed[project];
    await page.goto('/projects');
    await expect(page.getByRole('heading', { name: 'Projects', level: 1 })).toBeVisible();
    // The way in is what needs a person, and the search takes a project's number.
    await expect(views(page).getByRole('link', { name: /^Needs attention/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await find(page, projectNo);
    const list = dataGrid(page, 'Projects that need attention');
    await expect(rowOf(list, projectNo)).toHaveCount(1);
    await expect(rowOf(list, projectNo)).toContainText('Nobody is booked yet');
    await expect(
      rowOf(list, projectNo).getByRole('link', { name: `Book a visit: ${NAME}` }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'projects-attention', { mask: [views(page).locator('span')] });

    await rowOf(list, projectNo).getByRole('link', { name: NAME, exact: true }).click();
    await onProject(page, NAME, projectNo);
    await expect(page).toHaveTitle(new RegExp(`^${NAME} · `));
    await expect(page.getByText('Site survey needs a visit, and none is booked')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'project-page');

    // The steps are done in order: only the next one offers Mark done, and it asks first, for a
    // step marked done is not opened again. Go back leaves it as it was.
    await expect(markDone(page)).toHaveCount(1);
    await (await hydrated(markDone(page))).click();
    const survey = page.getByRole('alertdialog', { name: 'Mark Site survey as done?' });
    await expect(survey).toContainText("It can't be opened again.");
    await expect(survey).toContainText('A visit still booked for this step stays booked.');
    await expect(survey).not.toContainText('WhatsApp');
    await expectNoAxeViolations(page);
    await survey.getByRole('button', { name: 'Go back' }).click();
    await expect(survey).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Site survey', level: 2 })).toBeVisible();
    await markDone(page).click();
    await survey.getByRole('button', { name: 'Mark done' }).click();
    await expect(page.getByText('Step marked done.').first()).toBeVisible();
    await expect(history(page)).toContainText('Site survey done');
    await expect(
      page.getByRole('heading', { name: 'Material dispatched', level: 2 }),
    ).toBeVisible();
    await markDone(page).click();
    await page
      .getByRole('alertdialog', { name: 'Mark Material dispatched as done?' })
      .getByRole('button', { name: 'Mark done' })
      .click();
    await expect(history(page)).toContainText('Material dispatched done');
    await expect(page.getByRole('heading', { name: 'Installation', level: 2 })).toBeVisible();

    // Installation tells the customer, so its question says so; it is left open here.
    await markDone(page).click();
    const installation = page.getByRole('alertdialog', { name: 'Mark Installation as done?' });
    await expect(installation).toContainText(
      'The customer is then told on WhatsApp, if that message is set up.',
    );
    await expectNoAxeViolations(page);
    await installation.getByRole('button', { name: 'Go back' }).click();
    await expect(installation).toBeHidden();

    // On hold with a reason, from More, then resumed. The steps marked done above can leave the page
    // scrolled down, where the masked times of the steps would lie across the dialog in its picture.
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await savedMessagesGone(page);
    await (await moreOf(page)).getByRole('menuitem', { name: 'Put on hold' }).click();
    const hold = page.getByRole('alertdialog', { name: `Put the project of ${NAME} on hold?` });
    await expect(hold).toBeVisible();
    await hold.getByRole('button', { name: 'Put on hold' }).click();
    await expect(hold.getByText('Write the reason.')).toBeVisible();
    await hold.getByLabel('Why does the work wait?').fill('Waiting for the borewell to be cleaned');
    // Once a reason is typed, nothing says one is missing.
    await expect(hold.getByText('Write the reason.')).toBeHidden();
    await expect(hold).toContainText('Its visits stay booked.');
    await expectNoAxeViolations(page);
    await noticeGone(page);
    await snap(page, 'project-hold-dialog', { element: hold });
    await hold.getByRole('button', { name: 'Put on hold' }).click();
    await expect(page.getByText('Project put on hold.')).toBeVisible();
    await expect(page.getByText('This project is on hold')).toBeVisible();
    await expect(page.getByText(/: Waiting for the borewell to be cleaned/)).toBeVisible();
    await expect(markDone(page)).toHaveCount(0);

    // The list holds it apart, with its reason and the same button.
    await page.goto(`/projects?view=going&q=${encodeURIComponent(projectNo)}`);
    const held = page.getByRole('list', { name: 'Projects on hold' }).getByRole('listitem');
    await expect(held).toHaveCount(1);
    await expect(held).toContainText('Waiting for the borewell to be cleaned');
    await (await hydrated(held.getByRole('button', { name: `Resume: ${NAME}` }))).click();
    const resume = page.getByRole('alertdialog', { name: `Resume the project of ${NAME}?` });
    await expect(resume).toContainText('Installation');
    await expectNoAxeViolations(page);
    await resume.getByRole('button', { name: 'Resume the project' }).click();
    await expect(page.getByText('Project resumed.')).toBeVisible();
    await expect(rowOf(dataGrid(page, 'Projects going on'), projectNo)).toBeVisible();

    // Cancel asks first and says what becomes of its visits; the project is kept here.
    await page.goto(projectHref(company, PROJECT_JOURNEY.ids.managed[project]));
    await (await moreOf(page)).getByRole('menuitem', { name: 'Cancel the project' }).click();
    const cancel = page.getByRole('alertdialog', { name: `Cancel the project of ${NAME}?` });
    await expect(cancel.getByText('The project has no visits still to come.')).toBeVisible();
    await expectNoAxeViolations(page);
    await cancel.getByRole('button', { name: 'Go back' }).click();
    await expect(cancel).toBeHidden();
  });

  test('tells in words that nothing was saved with no signal, keeps the reason and works again', async ({
    page,
    context,
  }) => {
    const project = projectName();
    await page.goto(projectHref(company, PROJECT_JOURNEY.ids.engineered[project]));
    await onProject(page, NAME, PROJECT_JOURNEY.engineered[project]);
    await (await moreOf(page)).getByRole('menuitem', { name: 'Put on hold' }).click();
    const hold = page.getByRole('alertdialog', { name: `Put the project of ${NAME} on hold?` });
    const reason = hold.getByLabel('Why does the work wait?');
    await reason.fill('The road is closed by water');
    await context.setOffline(true);
    await hold.getByRole('button', { name: 'Put on hold' }).click();
    await expect(hold.getByRole('alert')).toContainText('nothing was saved');
    await expect(reason).toHaveValue('The road is closed by water');
    await expectNoAxeViolations(page);
    // The signal is back: the question answers again, with no reload. It is left unanswered, for
    // the engineer's list shows this project in progress every run.
    await context.setOffline(false);
    await reason.fill('');
    await hold.getByRole('button', { name: 'Put on hold' }).click();
    await expect(hold.getByText('Write the reason.')).toBeVisible();
    await hold.getByRole('button', { name: 'Go back' }).click();
    await expect(hold).toBeHidden();
  });

  test('is given its people on a page of its own, which asks before they are lost', async ({
    page,
    context,
  }) => {
    const project = projectName();
    const id = PROJECT_JOURNEY.ids.managed[project];
    await page.goto(projectHref(company, id));
    await (await hydrated(page.getByRole('link', { name: 'Change the people' }))).click();
    await expect(
      page.getByRole('heading', { name: 'People on the project', level: 1 }),
    ).toBeVisible();
    const people = page.getByRole('group', { name: 'Who works on it' });
    // Engineers until a name is searched, each with how many other projects they are on now.
    const engineer = people.getByRole('checkbox', { name: /^Ravi Meena/ });
    await expect(engineer).not.toBeChecked();
    await expect(
      people.getByText(/^Field Engineer, on (?:no|\d+) other projects?\.$/).first(),
    ).toBeVisible();
    await expect(people.getByRole('checkbox', { name: /^Kishan Verma/ })).toHaveCount(0);
    await (await hydrated(page.getByLabel('Find a person'))).fill('Kishan');
    await expect(people.getByRole('checkbox', { name: /^Kishan Verma/ })).toBeVisible();
    await expect(engineer).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'project-people');
    await page.getByLabel('Find a person').fill('');
    await engineer.check();

    // Something is typed, so leaving asks first.
    await page.getByRole('button', { name: 'Go back' }).click();
    const lost = page.getByRole('dialog', { name: 'Leave without saving?' });
    await expect(lost).toBeVisible();
    await expectNoAxeViolations(page);
    await lost.getByRole('button', { name: 'Keep editing' }).click();
    await expect(engineer).toBeChecked();

    // With no signal nothing is saved and the tick stays; the same button saves it afterwards.
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Save people' }).click();
    const unsaved = page.getByRole('main').getByRole('alert');
    await expect(unsaved).toContainText('nothing was saved');
    // The list of people is long, so the words come to where the button was pressed.
    await expect(unsaved).toBeInViewport();
    await expect(engineer).toBeChecked();
    await context.setOffline(false);
    await page.getByRole('button', { name: 'Save people' }).click();
    await expect(page.getByText('People saved.')).toBeVisible();
    await onProject(page, NAME, PROJECT_JOURNEY.managed[project]);
    await expect(page.getByRole('region', { name: 'People' })).toContainText('Ravi Meena');

    // Taken off again, as the seed leaves it: the engineer's list is of the other project.
    await page.getByRole('link', { name: 'Change the people' }).click();
    await (await hydrated(engineer)).uncheck();
    await page.getByRole('button', { name: 'Save people' }).click();
    await expect(page.getByRole('region', { name: 'People' })).toContainText('Nobody named yet');
  });
});

// Found by its number, a project of the seed that no journey moves: it stands alone in the picture.
test.describe('as the Executive, By step', () => {
  test.use(signedInAs('executive'));

  test('holds each step with its projects', async ({ page }) => {
    await page.goto(`/projects?view=steps&q=${encodeURIComponent(PHASE6_REPORTS.projectNo)}`);
    const pumps = page.getByRole('region', { name: 'Pumps and other projects' });
    await expect(pumps.getByText('1 project', { exact: true })).toBeVisible();
    await expect(pumps.getByText('Site survey')).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'PM Surya Ghar rooftops' }).getByText('No projects'),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'projects-steps', { mask: [views(page).locator('span')] });
  });

  test('keeps its words whole at twice the text, the lanes and a project alike', async ({
    page,
  }) => {
    const larger = () => page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    const widthOf = async (part: Locator) => (await part.boundingBox())?.width ?? 0;
    await page.goto(`/projects?view=steps&q=${encodeURIComponent(PHASE6_REPORTS.projectNo)}`);
    await larger();
    // The columns follow the room there is in the reader's own text size: one beside the other
    // would leave a letter a line.
    const pumps = page.getByRole('region', { name: 'Pumps and other projects' });
    const rooftops = page.getByRole('region', { name: 'PM Surya Ghar rooftops' });
    await expect
      .poll(async () => {
        const [above, below] = [await rooftops.boundingBox(), await pumps.boundingBox()];
        return above !== null && below !== null && above.y + above.height <= below.y;
      })
      .toBe(true);
    await expectNoAxeViolations(page);

    const id = PROJECT_JOURNEY.ids.managed[projectName()];
    await page.goto(projectHref(company, id));
    await larger();
    const tabs = tabsOf(page);
    const people = page.getByRole('region', { name: 'People' });
    // The tabs have the page's whole width, as what stands below them.
    await expect.poll(async () => (await widthOf(tabs)) >= (await widthOf(people)) - 1).toBe(true);
    await expectNoAxeViolations(page);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
  });
});

test.describe('as the Project Manager, the views of the list', () => {
  test.use(signedInAs('projectManager'));

  test('By step opens a step’s projects; a village is found, and so is nothing', async ({
    page,
  }) => {
    await page.goto('/projects');
    await (await hydrated(views(page).getByRole('link', { name: 'By step' }))).click();
    const rooftops = page.getByRole('region', { name: 'PM Surya Ghar rooftops' });
    await expect(rooftops.getByRole('heading', { level: 2 })).toBeVisible();
    // All ten stages stand there, whether or not a project does.
    for (const stage of ['Load increase', 'Feasibility', 'Agreement', 'Quality check']) {
      await expect(rooftops.getByText(stage, { exact: true })).toBeVisible();
    }
    await expect(
      page
        .getByRole('region', { name: 'Pumps and other projects' })
        .getByText('Site survey')
        .first(),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    // A lane is the way to its projects.
    await rooftops.getByRole('link', { name: /^Survey/ }).click();
    await expect(page).toHaveURL(/view=going/);
    const going = dataGrid(page, 'Projects going on');
    await expect(going).toContainText('Survey');
    await expect(going).not.toContainText('Farmer pumps');

    // By village.
    await page.goto('/projects?view=going');
    await find(page, FIELD_NOTICES_JOURNEY.village);
    await expect(going).toContainText(FIELD_NOTICES_JOURNEY.customer);
    await expect(going).not.toContainText(PROJECT_JOURNEY.customer);
    // By its number, one project and no other.
    await find(page, SUBSIDY_JOURNEY.projectNo[projectName()]);
    await expect(going).toContainText(SUBSIDY_JOURNEY.customer);
    await expect(going).not.toContainText(FIELD_NOTICES_JOURNEY.customer);

    await search(page).fill('No such village anywhere');
    await expect(page.getByText('No project matches')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'projects-nothing-found', {
      mask: [views(page).locator('span')],
    });
    await page.getByRole('link', { name: 'Clear the filters' }).click();
    await expect(going).toBeVisible();
    await expect(search(page)).toHaveValue('');
  });

  test('comes back to the view a project was opened from', async ({ page }) => {
    const projectNo = SUBSIDY_JOURNEY.projectNo[projectName()];
    await page.goto(`/projects?view=going&q=${encodeURIComponent(projectNo)}`);
    const name = rowOf(dataGrid(page, 'Projects going on'), projectNo)
      .getByRole('link', { name: new RegExp(`^${SUBSIDY_JOURNEY.customer}`) })
      .first();
    // On a phone the name is the way to the project, so it is as high as a finger needs.
    if ((page.viewportSize()?.width ?? 0) < 768) {
      expect((await (await hydrated(name)).boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    await name.click();
    await onProject(page, SUBSIDY_JOURNEY.customer, projectNo);
    await page.getByRole('main').getByRole('link', { name: 'Projects', exact: true }).click();
    await expect(views(page).getByRole('link', { name: /^Going on/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  test('a project that is not there leads back to Projects', async ({ page }) => {
    await page.goto(projectHref(company, '01990000-0000-7000-8000-0000e2ffffff'));
    await expect(page.getByRole('heading', { name: NOT_HERE })).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('link', { name: 'Go to Projects' }).click();
    await expect(page.getByRole('heading', { name: 'Projects', level: 1 })).toBeVisible();
  });
});

test.describe('as the Project Manager, an order with no project', () => {
  test.use(signedInAs('projectManager'));

  test('starts its project from the order page, then finds it on the customer’s page', async ({
    page,
  }) => {
    const project = projectName();
    const start = PROJECT_JOURNEY.start;
    const soNo = start.soNo[project];
    const customerPage = `/customers/${start.accountIds[project]}?company=${String(PROJECT_JOURNEY.entityId)}&view=orders`;

    // The customer's page before: no project with this company yet, so nothing is said of any.
    await page.goto(customerPage);
    const section = page.getByRole('region', { name: 'Projects' });
    await expect(rowOf(dataGrid(page, 'Quotes and orders'), soNo)).toBeVisible();
    await expect(section).toHaveCount(0);

    await page.goto(`/orders/${String(PROJECT_JOURNEY.entityId)}/${start.orderIds[project]}`);
    expect(await numberOnPage(page, 'order')).toBe(soNo);
    await (await hydrated(page.getByRole('button', { name: 'Start project' }))).click();
    const dialog = page.getByRole('dialog', { name: `Start a project for ${soNo}` });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Business line').selectOption({ label: 'Farmer pumps' });
    await expectNoAxeViolations(page);
    await snap(page, 'project-start-dialog', { element: dialog });
    // Its answer is lost: the page looks for the project and opens it, and starts no second one.
    const pressed = lostPress(page, '**/orders/*/*');
    await dialog.getByRole('button', { name: 'Start project' }).click();
    await pressed;
    await lookAgain(page, '**/orders/*/*', /^We don't know yet if that was saved$/);
    await expect(page.getByText('Project started.')).toBeVisible();
    // The new project's page, with its number from the company's series.
    await expect(page.getByRole('heading', { level: 1 })).toContainText(start.customer);
    const about = page.getByText(/project \S+\/PRJ\/\S+,/);
    await expect(about).toContainText('Farmer pumps');
    const projectNo =
      /project (\S+\/PRJ\/[^\s,]+)/.exec((await about.textContent()) ?? '')?.[1] ?? '';
    expect(projectNo).not.toBe('');

    // The order now links its project.
    await page.goto(`/orders/${String(PROJECT_JOURNEY.entityId)}/${start.orderIds[project]}`);
    await expect(page.getByRole('link', { name: `Project ${projectNo}` })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start project' })).toHaveCount(0);

    // The customer's page lists it with its status and current step.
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
    await page.goto('/projects?view=going');
    await expect(page.getByRole('heading', { name: 'Projects', level: 1 })).toBeVisible();
    // Their own projects have no lanes, and no contracts, which are the company's.
    await expect(views(page).getByRole('link', { name: /^Going on/ })).toBeVisible();
    await expect(views(page).getByRole('link', { name: 'By step' })).toHaveCount(0);
    await expect(views(page).getByRole('link', { name: /^Maintenance/ })).toHaveCount(0);
    const list = dataGrid(page, 'Projects going on');
    for (const each of PROJECTS) {
      await expect(rowOf(list, PROJECT_JOURNEY.engineered[each])).toBeVisible();
      await expect(rowOf(list, PROJECT_JOURNEY.managed[each])).toHaveCount(0);
    }
    await expectNoAxeViolations(page);
    await snap(page, 'projects-engineer');

    const mine = PROJECT_JOURNEY.engineered[project];
    await rowOf(list, mine).getByRole('link', { name: NAME, exact: true }).click();
    await onProject(page, NAME, mine);
    // The engineer marks steps done, and makes none of a manager's moves.
    await expect(markDone(page)).toHaveCount(1);
    await expect(page.getByRole('link', { name: 'Change the people' })).toHaveCount(0);
    await expect(tabsOf(page).getByRole('link', { name: 'Costs' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^More for / })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'project-page-engineer');

    // A project they are not on is not there for them, nor are a project's own forms.
    await page.goto(projectHref(company, PROJECT_JOURNEY.ids.managed[project]));
    await expect(page.getByRole('heading', { name: NOT_HERE })).toBeVisible();
    await page.goto(`${projectHref(company, PROJECT_JOURNEY.ids.managed[project])}/people`);
    await expect(page.getByRole('heading', { name: NOT_HERE })).toBeVisible();
  });
});

test.describe('as the Executive, over every company', () => {
  test.use(signedInAs('executive'));

  test('Maintenance contracts and the settings of the steps are one press away', async ({
    page,
  }) => {
    await page.goto('/projects?view=contracts');
    const contracts = dataGrid(page, 'Maintenance contracts');
    await expect(contracts).toContainText(HANDOVER_JOURNEY.endedCustomer);
    await expectNoAxeViolations(page);
    const menu = await moreOf(page);
    await expect(menu.getByRole('menuitem', { name: 'Change the papers asked for' })).toBeVisible();
    await menu.getByRole('menuitem', { name: 'Change the steps' }).click();
    await expect(page.getByRole('heading', { name: 'Project steps', level: 1 })).toBeVisible();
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
