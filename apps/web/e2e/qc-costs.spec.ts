import type { Browser, Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
  rowOf,
  tableOrCards,
} from './support/fixtures';
import { solidPng } from './support/png';
import { noticeGone, onProject, projectHref, tabsOf } from './support/projects';
import {
  PROJECT_JOURNEY,
  QC_JOURNEY,
  SNAPSHOT_COMPANY,
  storageStatePath,
  type SignedInRole,
} from './support/users';

// J6's quality checks and project costs (docs/runs/phase7/vs-projects.md, points 17 and 18). The
// seed gives each journey project, in company 1, a commercial solar project whose first step,
// "Installation check", has a quality checklist with a photo (`e2e/setup/qc-costs.ts`). The Project
// Manager fills it in and cannot mark the step done until somebody else signs it off; the Executive
// sends it back, and signs the second one off, which closes the step in the same press. Accounts
// adds a labour charge on the Costs tab and reverses it (projects.cost.write). The Project Manager
// and the Field Engineer, who hold no finance.cost.read, see no Costs tab, and its address is not
// found. No name or figure here is client data.

// One after another in the file's order: they share a project, and the picture of its costs shows
// what the check waits for at that moment.
test.describe.configure({ mode: 'default' });

const NOT_HERE = "We couldn't find this project";
const NAME = `${QC_JOURNEY.customer}, Journey village`;

const here = (tab: 'steps' | 'checks' | 'costs') =>
  projectHref(QC_JOURNEY.entityId, QC_JOURNEY.ids[projectName()], tab);

/** Another person's page in the same browser, signed in as that role. */
async function asRole(browser: Browser, role: SignedInRole): Promise<Page> {
  const context = await browser.newContext({ storageState: storageStatePath(role) });
  return context.newPage();
}

/** The check of the step, as the Checks tab shows it. */
const checkOf = (page: Page) =>
  page.getByRole('region', { name: `${QC_JOURNEY.stepTitle}: the check` });
const formOf = (page: Page) => page.getByRole('form', { name: `Check of ${QC_JOURNEY.stepTitle}` });

async function addPhoto(page: Page): Promise<void> {
  const form = formOf(page);
  await form.locator('input[type="file"]').setInputFiles({
    name: 'Panels from the front.png',
    mimeType: 'image/png',
    buffer: solidPng(320, 200, [70, 110, 160]),
  });
  // The checks run in the app itself on this machine (no queue), then the uploader says so.
  await expect(form.getByText('Photo added.')).toBeVisible({ timeout: 45_000 });
}

test.describe('a quality check, filled in by the Project Manager and signed off by another', () => {
  test.use(signedInAs('projectManager'));

  test('is filled in with a photo, sent back, filled in again, and its sign-off closes the step', async ({
    page,
    browser,
    context,
  }) => {
    test.slow();
    await page.goto(here('checks'));
    await onProject(page, NAME, QC_JOURNEY.projects[projectName()]);
    await expect(tabsOf(page).getByRole('link', { name: /^Checks/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // The Project Manager reads no costs, so has no Costs tab.
    await expect(tabsOf(page).getByRole('link', { name: 'Costs' })).toHaveCount(0);
    const check = checkOf(page);
    await expect(check.getByText('Not filled in yet. It has 3 questions.')).toBeVisible();
    await expect(page.getByText('Checklist version')).toHaveCount(0);
    await expectNoAxeViolations(page);

    await (await hydrated(check.getByRole('button', { name: 'Fill in the check' }))).click();
    const form = formOf(page);
    const send = form.getByRole('button', { name: 'Send for sign-off' });
    // Nothing answered: each item says so.
    await send.click();
    await expect(form.getByText('Answer this item.').first()).toBeVisible();
    await form.getByLabel(QC_JOURNEY.items.earthing).selectOption({ label: 'Yes' });
    await form.getByLabel(QC_JOURNEY.items.voltage).fill('300');
    await addPhoto(page);
    await send.click();
    await expect(
      form.getByText('Enter a number in the range shown, with a point before any decimals.'),
    ).toBeVisible();
    await form.getByLabel(QC_JOURNEY.items.voltage).fill('231');
    // A changed answer clears its error, so no sentence stays beside a value it no longer describes.
    await expect(
      form.getByText('Enter a number in the range shown, with a point before any decimals.'),
    ).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'qc-form', { element: form });

    // Leaving asks first; with no signal nothing is saved and the answers stay.
    await form.getByRole('button', { name: 'Go back' }).click();
    const lost = page.getByRole('dialog', { name: 'Leave without saving?' });
    await lost.getByRole('button', { name: 'Keep editing' }).click();
    await context.setOffline(true);
    await send.click();
    await expect(form.getByRole('alert').filter({ hasText: 'nothing was saved' })).toBeVisible();
    await expect(form.getByLabel(QC_JOURNEY.items.voltage)).toHaveValue('231');
    await context.setOffline(false);
    await send.click();
    await expect(page.getByText('The check is sent for its sign-off.')).toBeVisible();
    await expect(check.getByText('Waiting for sign-off')).toBeVisible();
    await expect(
      check.getByText('You filled in this check, so someone else signs it off.'),
    ).toBeVisible();
    await expect(check.getByRole('button', { name: /^Sign off/ })).toHaveCount(0);

    // The step waits for the sign-off.
    await page.goto(here('steps'));
    await (await hydrated(page.getByRole('button', { name: 'Mark done' }))).click();
    const question = page.getByRole('alertdialog', {
      name: `Mark ${QC_JOURNEY.stepTitle} as done?`,
    });
    await question.getByRole('button', { name: 'Mark done' }).click();
    await expect(
      question.getByText(
        'This step has a quality checklist. It can be marked done once its quality check is signed off.',
      ),
    ).toBeVisible();

    // The Executive, who did not fill it in, finds every answer beside its limits and its photo.
    const executive = await asRole(browser, 'executive');
    await executive.goto(projectHref(QC_JOURNEY.entityId, QC_JOURNEY.ids[projectName()]));
    await expect(executive.getByText('The check waits for its sign-off')).toBeVisible();
    await (await hydrated(executive.getByRole('link', { name: 'Look at the check' }))).click();
    const checked = checkOf(executive);
    await expect(checked.getByText('Waiting for sign-off')).toBeVisible();
    await expect(checked.getByText('231', { exact: true })).toBeVisible();
    await expect(checked.getByText('Between 200 and 250')).toBeVisible();
    await expect(checked.getByRole('img', { name: QC_JOURNEY.items.panels })).toBeVisible();
    await expectNoAxeViolations(executive);
    await snap(executive, 'qc-waiting');
    await (await hydrated(checked.getByRole('button', { name: 'Send back' }))).click();
    const back = executive.getByRole('alertdialog', {
      name: 'Send this check back to Deepak Bhardwaj?',
    });
    await back.getByRole('button', { name: 'Send back' }).click();
    await expect(back.getByText('Say what needs to be put right.')).toBeVisible();
    await back.getByLabel('What needs to be put right').fill('The photo is too dark');
    await expectNoAxeViolations(executive);
    await back.getByRole('button', { name: 'Send back' }).click();
    await expect(executive.getByText('Quality check sent back.')).toBeVisible();

    // The Project Manager reads why, and fills it in again.
    await page.goto(here('checks'));
    await expect(page.getByText('The check was sent back')).toBeVisible();
    await expect(check.getByText('What to put right: The photo is too dark').first()).toBeVisible();
    await (await hydrated(check.getByRole('button', { name: 'Fill it in again' }))).click();
    await form.getByLabel(QC_JOURNEY.items.earthing).selectOption({ label: 'Yes' });
    await form.getByLabel(QC_JOURNEY.items.voltage).fill('229');
    await addPhoto(page);
    await send.click();
    await expect(check.getByText('Waiting for sign-off')).toBeVisible();
    await expect(check.getByText('Earlier checks')).toBeVisible();

    // Its papers are filed (this step asks for none), so one press signs it off and closes the step.
    await executive.goto(here('checks'));
    await expect(checked.getByText('229', { exact: true })).toBeVisible();
    await (
      await hydrated(checked.getByRole('button', { name: 'Sign off and close step' }))
    ).click();
    const sign = executive.getByRole('alertdialog', {
      name: `Sign off the check of ${QC_JOURNEY.stepTitle}?`,
    });
    await expect(sign).toContainText(
      `The step ${QC_JOURNEY.stepTitle} is done with this, and the next one can start.`,
    );
    await expectNoAxeViolations(executive);
    await sign.getByRole('button', { name: 'Sign off and close step' }).click();
    await expect(executive.getByText(`Signed off. ${QC_JOURNEY.stepTitle} is done.`)).toBeVisible();
    await expect(checked.getByText('Signed off', { exact: true })).toBeVisible();
    await executive.context().close();

    await page.goto(here('steps'));
    await expect(page.getByRole('heading', { name: 'Handover', level: 2 })).toBeVisible();
    await expect(page.getByRole('list', { name: 'What has happened' })).toContainText(
      `${QC_JOURNEY.stepTitle} done`,
    );
  });
});

// Accounts adds and reverses charges with projects.cost.write (the owner's answer to question 1, (a)).
test.describe('as Accounts, a project’s costs', () => {
  test.use(signedInAs('accounts'));

  test('a labour charge is added, its amount worked out, then reversed', async ({
    page,
    context,
  }) => {
    await page.goto(here('costs'));
    await expect(tabsOf(page).getByRole('link', { name: 'Costs' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // Accounts neither book visits nor move steps; what they most often do is open the order.
    await expect(page.getByRole('link', { name: 'Open the order' })).toBeVisible();
    await expect(page.getByText('No charges have been added to this project.')).toBeVisible();
    await expect(page.getByText('Total of all charges: ₹0.00')).toBeVisible();

    await (await hydrated(page.getByRole('button', { name: 'Add a charge' }))).click();
    const form = page.getByRole('form', { name: 'Add a charge to this project' });
    await form.getByLabel('Quantity').fill('0');
    const add = form.getByRole('button', { name: 'Add charge' });
    await add.click();
    await expect(form.getByText('Enter a quantity above zero, such as 3 or 2.5.')).toBeVisible();
    await form.getByLabel('Kind of charge').selectOption({ label: 'Labour' });
    await form.getByLabel('Quantity').fill('2.5');
    await expect(form.getByText('Enter a quantity above zero, such as 3 or 2.5.')).toHaveCount(0);
    await form.getByLabel('Rate in rupees').fill('1200');
    await form.getByLabel('Note').fill('Two and a half days of fitters');
    await expectNoAxeViolations(page);
    await snap(page, 'costs-form', { element: form });
    await context.setOffline(true);
    await add.click();
    await expect(form.getByRole('alert')).toContainText('nothing was saved');
    await expect(form.getByLabel('Rate in rupees')).toHaveValue('1200');
    await context.setOffline(false);
    await add.click();
    await expect(page.getByText('Charge added.')).toBeVisible();
    const table = dataGrid(page, 'Charges on this project');
    await expect(table).toContainText('₹3,000.00');
    await expect(page.getByText('Total of all charges: ₹3,000.00')).toBeVisible();
    await expectNoAxeViolations(page);
    await noticeGone(page);
    await snap(page, 'costs-tab');

    await table.getByRole('button', { name: /^Reverse: Labour/ }).click();
    const reverse = page.getByRole('alertdialog', { name: 'Take this charge back?' });
    await expect(reverse).toContainText('Both lines stay on record.');
    await reverse.getByLabel('Why is it taken back?').fill('Entered against the wrong project');
    await expectNoAxeViolations(page);
    await reverse.getByRole('button', { name: 'Reverse charge' }).click();
    await expect(page.getByText('Charge reversed.')).toBeVisible();
    await expect(table).toContainText('-₹3,000.00');
    await expect(table.getByText('Reversed', { exact: true })).toBeVisible();
    await expect(table.getByRole('button', { name: /^Reverse/ })).toHaveCount(0);
    await expect(page.getByText('Total of all charges: ₹0.00')).toBeVisible();
  });
});

test.describe('as the Field Engineer, a project they are on', () => {
  test.use(signedInAs('fieldEngineer'));

  test('shows no Costs tab, and the Costs address is not found', async ({ page }) => {
    const mine = PROJECT_JOURNEY.ids.engineered[projectName()];
    await page.goto(projectHref(PROJECT_JOURNEY.entityId, mine, 'checks'));
    await onProject(page, PROJECT_JOURNEY.customer, PROJECT_JOURNEY.engineered[projectName()]);
    await expect(tabsOf(page).getByRole('link', { name: 'Checks' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(tabsOf(page).getByRole('link', { name: 'Costs' })).toHaveCount(0);
    await expect(page.getByText('No step of this project has a quality checklist.')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'qc-engineer');

    await page.goto(projectHref(PROJECT_JOURNEY.entityId, mine, 'costs'));
    await expect(page.getByRole('heading', { name: NOT_HERE })).toBeVisible();
  });
});

test.describe('as the Executive, Settings › Checklists', () => {
  test.use(signedInAs('executive'));

  test('shows each business line’s steps and opens a step’s checklist editor', async ({ page }) => {
    await page.goto(`/settings/checklists?company=${String(SNAPSHOT_COMPANY.entityId)}`);
    await expect(page.getByRole('heading', { name: 'Checklists', level: 1 })).toBeVisible();
    const steps = tableOrCards(page, 'Checklists of Farmer pumps');
    const survey = rowOf(steps, 'Site survey');
    await expect(survey).toContainText('No checklist');
    await expectNoAxeViolations(page);
    await snap(page, 'checklists');
    await (await hydrated(survey.getByRole('link', { name: 'Site survey' }))).click();
    await expect(
      page.getByRole('heading', { name: 'Site survey, farmer pumps', level: 1 }),
    ).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Add an item' }))).click();
    await expect(page.getByLabel('Item 1', { exact: true })).toBeFocused();
    await page.getByLabel('Item 1', { exact: true }).fill('Depth of the water below the ground');
    await page.getByLabel('Answer for item 1').selectOption({ label: 'A number' });
    await page.getByLabel('Lowest number for item 1').fill('90');
    await page.getByLabel('Highest number for item 1').fill('10');
    await page.getByRole('button', { name: 'Use this checklist' }).click();
    await expect(
      page.getByText('Enter numbers such as 5 or 5.5, the lowest not above the highest.'),
    ).toBeVisible();
    await expect(page.getByLabel('Lowest number for item 1')).toBeFocused();
    await expectNoAxeViolations(page);
    await snap(page, 'checklists-edit');
    await page.getByRole('link', { name: 'Cancel' }).click();
    await page
      .getByRole('dialog', { name: 'Leave without saving?' })
      .getByRole('button', { name: 'Leave' })
      .click();
    await expect(survey).toContainText('No checklist');
  });
});
