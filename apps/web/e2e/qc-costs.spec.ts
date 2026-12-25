import type { Browser, Page } from '@playwright/test';
import {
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
import {
  PROJECT_JOURNEY,
  QC_JOURNEY,
  SNAPSHOT_COMPANY,
  storageStatePath,
  type SignedInRole,
} from './support/users';

// J6's quality checks and project costs (docs/03-roadmap-appendix/phase4.md §7.3). The seed gives
// each journey project, in company 1, a commercial solar project whose first step, "Installation
// check", has a quality checklist with a photo (`e2e/setup/qc-costs.ts`). The Project Manager fills
// and submits it, and cannot mark the step done until the Executive, someone else, signs it off.
// Accounts adds a labour charge on the Costs tab and reverses it (projects.cost.write). The
// Project Manager and the Field Engineer, who hold no finance.cost.read, see no Costs tab, and its
// address is not found.
// No name or figure here is client data.

const NOT_FOUND = /^We couldn[’']t find this screen$/;

function qcProjectHref(tab: 'milestones' | 'qc' | 'costs'): string {
  return `/projects/${String(QC_JOURNEY.entityId)}/${QC_JOURNEY.ids[projectName()]}?tab=${tab}`;
}

/** Another person's page in the same browser, signed in as that role. */
async function asRole(browser: Browser, role: SignedInRole): Promise<Page> {
  const context = await browser.newContext({ storageState: storageStatePath(role) });
  return context.newPage();
}

test.describe('a quality check, submitted by the Project Manager and signed off by another', () => {
  test.use(signedInAs('projectManager'));

  test('is filled with a photo, holds the step until signed off, then lets it be done', async ({
    page,
    browser,
  }) => {
    const projectNo = QC_JOURNEY.projects[projectName()];
    await page.goto(qcProjectHref('qc'));
    await expect(page.getByRole('heading', { name: projectNo, level: 1 })).toBeVisible();
    const tabs = page.getByRole('navigation', { name: 'Project sections' });
    await expect(tabs.getByRole('link', { name: 'Quality checks' })).toBeVisible();
    // The Project Manager reads no costs, so has no Costs tab.
    await expect(tabs.getByRole('link', { name: 'Costs' })).toHaveCount(0);
    const step = page.getByRole('region', { name: QC_JOURNEY.stepTitle });
    await expect(step.getByText('Checklist version 1')).toBeVisible();
    await expectNoAxeViolations(page);

    await (await hydrated(step.getByRole('button', { name: 'Fill the checklist' }))).click();
    const form = page.getByRole('form', {
      name: `Quality checklist for ${QC_JOURNEY.stepTitle}`,
    });
    // Nothing answered: each item says so.
    await form.getByRole('button', { name: 'Submit for sign-off' }).click();
    await expect(form.getByText('Answer this item.').first()).toBeVisible();
    await form.getByLabel(QC_JOURNEY.items.earthing).selectOption({ label: 'Yes' });
    await form.getByLabel(QC_JOURNEY.items.voltage).fill('300');
    await form.locator('input[type="file"]').setInputFiles({
      name: 'Panels from the front.png',
      mimeType: 'image/png',
      buffer: solidPng(320, 200, [70, 110, 160]),
    });
    // The checks run in the app itself on this machine (no queue), then the uploader says so.
    await expect(form.getByText('Photo added.')).toBeVisible({ timeout: 45_000 });
    await form.getByRole('button', { name: 'Submit for sign-off' }).click();
    await expect(form.getByText('Enter a number in the range shown.')).toBeVisible();
    await form.getByLabel(QC_JOURNEY.items.voltage).fill('231');
    // A changed answer clears its error, so no sentence stays beside a value it no longer describes.
    await expect(form.getByText('Enter a number in the range shown.')).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'qc-form', { element: form });
    await form.getByRole('button', { name: 'Submit for sign-off' }).click();
    await expect(page.getByText('Quality check submitted.')).toBeVisible();
    await expect(step.getByText('Waiting for sign-off')).toBeVisible();
    await expect(
      step.getByText('You submitted this check, so a colleague signs it off.'),
    ).toBeVisible();
    await expect(step.getByRole('button', { name: 'Sign off' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    // The picture waits for the notice to leave (slice-integration §10, a floating notice).
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    await snap(page, 'qc-waiting');

    // The step waits for the sign-off.
    await page.goto(qcProjectHref('milestones'));
    await (await hydrated(page.getByRole('button', { name: 'Mark done' }))).click();
    const question = page.getByRole('dialog', { name: `Mark ${QC_JOURNEY.stepTitle} as done` });
    await question.getByRole('button', { name: 'Mark done' }).click();
    await expect(
      question.getByText(
        'This step has a quality checklist. It can be marked done once its quality check is signed off.',
      ),
    ).toBeVisible();

    // The Executive, who did not submit it, signs it off.
    const executive = await asRole(browser, 'executive');
    await executive.goto(qcProjectHref('qc'));
    const checked = executive.getByRole('region', { name: QC_JOURNEY.stepTitle });
    await expect(checked.getByText('Waiting for sign-off')).toBeVisible();
    await expect(checked.getByRole('button', { name: 'Open photo' })).toBeVisible();
    await expect(checked.getByText('231', { exact: true })).toBeVisible();
    await expectNoAxeViolations(executive);
    await (await hydrated(checked.getByRole('button', { name: 'Sign off' }))).click();
    await expect(executive.getByText('Quality check signed off.')).toBeVisible();
    await expect(checked.getByText('Signed off', { exact: true })).toBeVisible();
    await executive.context().close();

    // Now the Project Manager marks the step done.
    await page.reload();
    await (await hydrated(page.getByRole('button', { name: 'Mark done' }))).click();
    await question.getByRole('button', { name: 'Mark done' }).click();
    await expect(page.getByText('Step marked done.')).toBeVisible();
  });
});

// Accounts adds and reverses charges with projects.cost.write (the owner's answer to question 1, (a)).
test.describe('as Accounts, a project’s costs', () => {
  test.use(signedInAs('accounts'));

  test('a labour charge is added, its amount worked out, then reversed', async ({ page }) => {
    await page.goto(qcProjectHref('costs'));
    const tabs = page.getByRole('navigation', { name: 'Project sections' });
    await expect(tabs.getByRole('link', { name: 'Costs' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByText('No charges have been added to this project.')).toBeVisible();
    await expect(page.getByText('Total of all charges: ₹0.00')).toBeVisible();

    await (await hydrated(page.getByRole('button', { name: 'Add a charge' }))).click();
    const form = page.getByRole('form', { name: 'Add a charge to this project' });
    await form.getByLabel('Quantity').fill('0');
    await form.getByRole('button', { name: 'Add charge' }).click();
    await expect(
      form.getByText('Enter a quantity above zero, with at most three decimals.'),
    ).toBeVisible();
    await form.getByLabel('Kind of charge').selectOption({ label: 'Labour' });
    await form.getByLabel('Quantity').fill('2.5');
    await expect(
      form.getByText('Enter a quantity above zero, with at most three decimals.'),
    ).toHaveCount(0);
    await form.getByLabel('Rate in rupees').fill('1200');
    await form.getByLabel('Note').fill('Two and a half days of fitters');
    await expectNoAxeViolations(page);
    await snap(page, 'costs-form', { element: form });
    await form.getByRole('button', { name: 'Add charge' }).click();
    await expect(page.getByText('Charge added.')).toBeVisible();
    // A table on wider screens, a card per charge on a phone: whichever is shown.
    const table = page
      .getByRole('table', { name: 'Charges on this project' })
      .or(page.getByRole('list', { name: 'Charges on this project' }));
    await expect(table).toContainText('₹3,000.00');
    await expect(page.getByText('Total of all charges: ₹3,000.00')).toBeVisible();
    await expectNoAxeViolations(page);
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    await snap(page, 'costs-tab');

    await table.getByRole('button', { name: 'Reverse' }).click();
    const reverse = page.getByRole('form', { name: 'Reverse this charge' });
    await reverse.getByLabel('Why it is reversed').fill('Entered against the wrong project');
    await expectNoAxeViolations(page);
    await reverse.getByRole('button', { name: 'Reverse charge' }).click();
    await expect(page.getByText('Charge reversed.')).toBeVisible();
    await expect(table).toContainText('-₹3,000.00');
    await expect(table.getByText('Reversed', { exact: true })).toBeVisible();
    await expect(table.getByRole('button', { name: 'Reverse' })).toHaveCount(0);
    await expect(page.getByText('Total of all charges: ₹0.00')).toBeVisible();
  });
});

test.describe('as the Field Engineer, a project they are on', () => {
  test.use(signedInAs('fieldEngineer'));

  test('shows no Costs tab, and the Costs address is not found', async ({ page }) => {
    const mine = PROJECT_JOURNEY.ids.engineered[projectName()];
    const href = `/projects/${String(PROJECT_JOURNEY.entityId)}/${mine}`;
    await page.goto(`${href}?tab=qc`);
    await expect(
      page.getByRole('heading', { name: PROJECT_JOURNEY.engineered[projectName()], level: 1 }),
    ).toBeVisible();
    const tabs = page.getByRole('navigation', { name: 'Project sections' });
    await expect(tabs.getByRole('link', { name: 'Quality checks' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(tabs.getByRole('link', { name: 'Costs' })).toHaveCount(0);
    await expect(page.getByText('No step of this project has a quality checklist.')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'qc-engineer');

    await page.goto(`${href}?tab=costs`);
    await expect(page.getByRole('heading', { name: NOT_FOUND })).toBeVisible();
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
    await expect(page.getByText('Enter numbers, the lowest not above the highest.')).toBeVisible();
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
