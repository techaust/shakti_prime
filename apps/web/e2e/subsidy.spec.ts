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
import { linesOf, WAITING } from './support/lists';
import { moreOf, noticeGone, onProject, projectHref, tabsOf } from './support/projects';
import { storageStatePath, SUBSIDY_JOURNEY } from './support/users';

// A PM Surya Ghar project's approval, from the papers sent to the answer recorded
// (docs/runs/phase7/vs-projects.md, points 12 to 15; PRD PRJ-02). The seed gives each journey
// project, in company 1, a project whose flow is at feasibility, with the portal registration
// approved, the sanctioned load recorded and the load letter filed (`e2e/setup/subsidy.ts`). The
// Project Manager sends the papers with the day they were handed in; the General Manager finds the
// approval among those waiting and records that it came back, with the reason; the Project Manager
// sends it again; the General Manager records the approval with its day and the allowed load in one
// save, which moves the project to the agreement and fixes the load. The steps hand the project
// from one person to the other, so they run in order. No name or number here is client data.
test.describe.configure({ mode: 'serial' });

const J = SUBSIDY_JOURNEY;
const NAME = `${J.customer}, ${J.village}`;
const LOAD = String(Number(J.load));

const here = () => projectHref(J.entityId, J.projectIds[projectName()]);
const opened = (page: Page) => onProject(page, NAME, J.projectNo[projectName()]);

/** Who sent the papers and on what day, under the answer's title: the day moves with the run. */
const handedIn = (page: Page) => page.getByText(/, handed in on \d{2}-\d{2}-\d{4}$/);

/** A day in India as the forms take it, so many days from today. */
function dayInIndia(days: number): string {
  const at = new Date(Date.now() + (330 + days * 1440) * 60_000).toISOString();
  return at.slice(0, 10).split('-').reverse().join('-');
}

/** What the step needs, each once. */
const needs = (page: Page) => page.getByRole('list', { name: 'What Feasibility needs' });

test.describe('as the Project Manager, the feasibility approval', () => {
  test.use(signedInAs('projectManager'));

  test('is sent from its own page with the day, and its answer is left to someone else', async ({
    page,
    context,
  }) => {
    // The address of the tab that is gone opens the steps, which hold what it held.
    await page.goto(`${here()}?tab=subsidy`);
    await opened(page);
    await expect(tabsOf(page).getByRole('link', { name: 'Steps' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(tabsOf(page).getByRole('link', { name: 'Subsidy' })).toHaveCount(0);
    await expect(page.getByText('The papers for Feasibility can be sent')).toBeVisible();
    await expect(needs(page)).toContainText('No paper is missing for this step');
    await expect(needs(page)).toContainText('The papers go to the electricity company');
    await expect(page.getByRole('region', { name: 'On the portal and the bill' })).toContainText(
      `${LOAD} kW`,
    );
    // The portal registration was approved before, with its day.
    await expect(page.getByRole('list', { name: 'What has happened' })).toContainText(
      'Answer recorded for the portal registration: approved',
    );
    await expectNoAxeViolations(page);
    await snap(page, 'subsidy-steps');

    // What Cancel ends is said in its question: the project, not its steps alone.
    await (await moreOf(page)).getByRole('menuitem', { name: 'Cancel the project' }).click();
    const cancel = page.getByRole('alertdialog', { name: `Cancel the project of ${NAME}?` });
    await expect(cancel).toContainText('The whole project ends with its subsidy steps.');
    await expect(cancel.getByText('The project has no visits still to come.')).toBeVisible();
    await cancel.getByRole('button', { name: 'Cancel the project' }).click();
    await expect(cancel.getByText('Write the reason.')).toBeVisible();
    await cancel.getByLabel('Why is it cancelled?').fill('The customer moved away');
    await expect(cancel.getByText('Write the reason.')).toBeHidden();
    await expectNoAxeViolations(page);
    await cancel.getByRole('button', { name: 'Go back' }).click();
    await expect(cancel).toBeHidden();

    // Three parts in the order of the work: the papers, the pack, the day they were handed in.
    await page.getByRole('link', { name: 'Send for approval' }).click();
    await expect(
      page.getByRole('heading', { name: 'Send to the electricity company', level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole('list', { name: 'Papers of this approval' })).toContainText(
      'Sanctioned load letter',
    );
    const day = page.getByLabel('Handed in on');
    await (await hydrated(day)).fill(dayInIndia(2));
    const send = page.getByRole('button', { name: 'Send for approval' });
    await send.click();
    await expect(page.getByText('The day cannot be later than today.')).toBeVisible();
    await expectNoAxeViolations(page);
    await day.fill(dayInIndia(-1));
    await expect(page.getByText('The day cannot be later than today.')).toHaveCount(0);

    // With no signal nothing is saved and the day stays; the same button sends it afterwards.
    await context.setOffline(true);
    await send.click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText('nothing was saved');
    await expect(day).toHaveValue(dayInIndia(-1));
    await context.setOffline(false);
    await send.click();
    await expect(page.getByText('Recorded as sent.')).toBeVisible();

    await opened(page);
    await expect(page.getByText('The electricity company has our papers')).toBeVisible();
    await expect(page.getByText(`Handed in on ${dayInIndia(-1)}`).first()).toBeVisible();
    // The sender records no approval of their own.
    await expect(
      page.getByText('You sent them, so someone else records the answer.'),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Record the answer' })).toHaveCount(0);
    await needs(page).getByRole('link', { name: 'Record what came back' }).click();
    await expect(page.getByRole('radio', { name: 'Approved' })).toBeDisabled();
    await expect(page.getByRole('radio', { name: 'Sent back' })).toBeChecked();

    // The load the papers went with is frozen until they are answered.
    await page.goto(`${here()}/details`);
    await expect(page.getByLabel('Sanctioned load (kW)')).toHaveAttribute('readonly', '');
    await expect(
      page.getByText(
        'Sent with the feasibility approval. It can change only if the approval is returned.',
      ),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('as the General Manager, the approvals waiting', () => {
  test.use(signedInAs('gm'));

  test('list the feasibility approval, which came back with a reason', async ({ page }) => {
    const projectNo = J.projectNo[projectName()];
    await page.goto(
      `/projects/approvals?side=waiting&kind=approval&q=${encodeURIComponent(projectNo)}`,
    );
    await expect(
      page.getByRole('heading', { name: 'Papers and approvals', level: 1 }),
    ).toBeVisible();
    const row = linesOf(page, WAITING).filter({ hasText: projectNo });
    await expect(row).toContainText('Feasibility');
    await expectNoAxeViolations(page);

    await row.getByRole('link', { name: J.customer }).first().click();
    await opened(page);
    await (await hydrated(page.getByRole('link', { name: 'Record the answer' }))).click();
    await expect(page.getByRole('heading', { name: 'Record the answer', level: 1 })).toBeVisible();
    await (await hydrated(page.getByRole('radio', { name: 'Sent back' }))).check();
    // What only an approval asks for is not there.
    await expect(page.getByLabel('Approved on')).toHaveCount(0);
    const save = page.getByRole('button', { name: 'Record the return' });
    await save.click();
    const missing = page.getByText('Write what they said, at least 3 characters.');
    await expect(missing).toBeVisible();
    await page.getByLabel('What did they say?').fill(J.returnReason);
    await expect(missing).toBeHidden();
    await expectNoAxeViolations(page);
    await snap(page, 'project-answer-returned', { mask: [handedIn(page)] });
    await save.click();
    await expect(page.getByText('It is recorded that the papers came back.')).toBeVisible();
    await opened(page);
    await expect(page.getByText('The papers for Feasibility were sent back')).toBeVisible();
    await expect(needs(page)).toContainText(J.returnReason);
  });
});

test.describe('as the Project Manager again, the papers that came back', () => {
  test.use(signedInAs('projectManager'));

  test('are sent again, the reason kept in what has happened', async ({ page }) => {
    await page.goto(here());
    const putRight = await hydrated(page.getByRole('link', { name: 'Put it right' }));
    await snap(page, 'subsidy-sent-back');
    await putRight.click();
    await expect(page.getByText(`They came back last time: ${J.returnReason}`)).toBeVisible();
    await expectNoAxeViolations(page);
    await (await hydrated(page.getByRole('button', { name: 'Send again' }))).click();
    await expect(page.getByText('Recorded as sent.')).toBeVisible();
    await opened(page);
    // No day was changed, so it was handed in today.
    await expect(page.getByText(`Handed in on ${dayInIndia(0)}`).first()).toBeVisible();
    const happened = page.getByRole('list', { name: 'What has happened' });
    await expect(happened).toContainText('Papers sent again for the feasibility approval');
    await expect(happened).toContainText('Papers sent back for the feasibility approval');
    await expect(happened).toContainText(J.returnReason);
  });
});

test.describe('as the General Manager again, the approval', () => {
  test.use(signedInAs('gm'));

  test('is recorded with its day and load in one save, and the project moves on', async ({
    page,
  }) => {
    await page.goto(`${here()}/answer`);
    // The load is typed from their letter; another than the papers went with is not taken.
    const load = page.getByLabel('Load they allow (kW)');
    await expect(load).toHaveValue('');
    await expect(page.getByText(`The papers were sent with ${LOAD} kW.`)).toBeVisible();
    await (await hydrated(load)).fill('7');
    const save = page.getByRole('button', { name: 'Record the approval' });
    await save.click();
    await expect(
      page.getByText(`The papers were sent with ${LOAD} kW. For another load, record that`),
    ).toBeVisible();
    // The keyboard goes to the box that is wrong.
    await expect(load).toBeFocused();
    await expectNoAxeViolations(page);
    await load.fill(LOAD);
    await savedMessagesGone(page);
    await snap(page, 'project-answer', {
      mask: [page.getByLabel('Approved on'), handedIn(page)],
    });

    // Leaving with something typed asks first.
    await page.getByLabel('Approved on').fill(dayInIndia(-1));
    await page.getByRole('button', { name: 'Go back' }).click();
    const lost = page.getByRole('dialog', { name: 'Leave without saving?' });
    await lost.getByRole('button', { name: 'Keep editing' }).click();
    await expect(page.getByLabel('Approved on')).toHaveValue(dayInIndia(-1));
    // The papers went today, so an answer of yesterday is a mistyped day: refused at its own box.
    await save.click();
    await expect(
      page.getByText("The answer can't be dated before the day the papers were handed in.", {
        exact: false,
      }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByLabel('Approved on').fill(dayInIndia(0));
    await save.click();
    await expect(page.getByText('The approval is recorded. The project moved on.')).toBeVisible();
    await opened(page);
    await expect(page.getByRole('heading', { name: 'Agreement', level: 2 })).toBeVisible();
    const facts = page.getByRole('region', { name: 'On the portal and the bill' });
    await expect(facts).toContainText(dayInIndia(0));
    await expect(page.getByRole('list', { name: 'What has happened' })).toContainText(
      'Answer recorded for the feasibility approval: approved',
    );

    // The load can no longer be changed: its field is read only and says why.
    await page.goto(`${here()}/details`);
    const fixed = page.getByLabel('Sanctioned load (kW)');
    await expect(fixed).toHaveValue(LOAD);
    await expect(fixed).toHaveAttribute('readonly', '');
    await expect(
      page.getByText('Fixed when feasibility was approved. It can no longer change.'),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    // Nothing is with the electricity company now, and the page of the answer says so.
    await page.goto(`${here()}/answer`);
    await expect(page.getByText('No answer is waited for')).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('as the Project Manager while the General Manager has the same forms open', () => {
  test.use(signedInAs('projectManager'));

  test('neither puts back what the other saved, and what was typed stays', async ({
    page,
    browser,
  }) => {
    test.slow();
    const size = page.viewportSize() ?? { width: 1280, height: 800 };
    const theirs = await browser.newContext({
      storageState: storageStatePath('gm'),
      viewport: size,
    });
    const other = await theirs.newPage();
    const told = page.getByRole('group', { name: 'This changed while it was open on your screen' });
    /** The words are read whole, at every width, and nothing runs off the side. */
    const readsWell = async () => {
      await expect(told).toBeFocused();
      await expect(told).toContainText('by Sanjay Rathi.');
      await expectNoAxeViolations(page);
      for (const width of [size.width, 400, 320]) {
        await page.setViewportSize({ width, height: size.height });
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBeLessThanOrEqual(0);
      }
      await page.setViewportSize(size);
    };

    // What the portal and the bill say, open on both screens.
    const consumer = (on: Page) => on.getByLabel('Electricity consumer number');
    const company = (on: Page) => on.getByLabel('Electricity company', { exact: true });
    for (const on of [page, other]) {
      await on.goto(`${here()}/details`);
      await hydrated(consumer(on));
    }
    await company(other).fill('Journey power company');
    await other.getByRole('button', { name: 'Save details' }).click();
    await opened(other);
    await consumer(page).fill('JRN-4417');
    const save = page.getByRole('button', { name: 'Save details' });
    await save.click();
    await readsWell();
    await expect(told).toContainText('Journey power company');
    // What was typed stays; the box nobody touched here shows what stands now.
    await expect(consumer(page)).toHaveValue('JRN-4417');
    await expect(company(page)).toHaveValue('Journey power company');
    await save.click();
    await opened(page);
    const facts = page.getByRole('region', { name: 'On the portal and the bill' });
    await expect(facts).toContainText('JRN-4417');
    await expect(facts).toContainText('Journey power company');

    // Who works on it: each puts one person on, and both stay.
    const people = (on: Page) => on.getByRole('group', { name: 'Who works on it' });
    const find = async (on: Page, name: string) => {
      await (await hydrated(on.getByLabel('Find a person'))).fill(name.split(' ')[0] ?? name);
      return people(on).getByRole('checkbox', { name: new RegExp(`^${name}`) });
    };
    for (const on of [page, other]) await on.goto(`${here()}/people`);
    await (await find(other, 'Harish Saini')).check();
    await other.getByRole('button', { name: 'Save people' }).click();
    await opened(other);
    await (await find(page, 'Mahesh Kumawat')).check();
    const savePeople = page.getByRole('button', { name: 'Save people' });
    await savePeople.click();
    await readsWell();
    await expect(told).toContainText('Harish Saini');
    for (const name of ['Harish Saini', 'Mahesh Kumawat']) {
      await expect(
        people(page).getByRole('checkbox', { name: new RegExp(`^${name}`) }),
      ).toBeChecked();
    }
    await savePeople.click();
    await opened(page);
    const on = page.getByRole('region', { name: 'People' });
    await expect(on).toContainText('Harish Saini');
    await expect(on).toContainText('Mahesh Kumawat');
    await theirs.close();
  });
});
