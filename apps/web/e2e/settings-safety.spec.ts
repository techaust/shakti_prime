import type { Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  test,
} from './support/fixtures';
import { holdReads, stopReads } from './support/reads';

// Settings save what the person sees (docs/runs/phase7/fu-settings-safety.md, the audit of
// 23-12-2026): Add never replaces a requirement, and a company's list that is still being read, or
// whose read failed, shows and saves nothing of the company before it.

const LOADING = 'Loading the list';
const NOT_LOADED = 'The list is not shown because it did not load.';

/** What every list says while the chosen company's own is being read. */
function loading(page: Page) {
  return page.getByRole('status').filter({ hasText: LOADING });
}

/** What every list says when its read failed. */
function notLoaded(page: Page) {
  return page.getByText(NOT_LOADED);
}

test.describe('Settings › Document requirements, for the Executive', () => {
  test.use(signedInAs('executive'));

  test('Add offers only the documents the step does not list yet', async ({ page }) => {
    await page.goto('/settings/document-requirements');
    const survey = page.getByRole('region', { name: 'Survey' });
    await expect(survey.getByRole('button', { name: 'Edit Electricity bill' })).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Add a requirement' }))).click();
    const dialog = page.getByRole('dialog');
    const offered = dialog.getByLabel('Requirement', { exact: true }).getByRole('option');
    await expect(dialog.getByLabel('Step', { exact: true })).toHaveValue('survey');
    // The survey lists the bill already, so it is changed with Edit, never added again.
    await expect(offered.filter({ hasText: 'Bank proof' })).toHaveCount(1);
    await expect(offered.filter({ hasText: 'Electricity bill' })).toHaveCount(0);
    // Another step has documents of its own, so what is offered follows the step.
    await dialog.getByLabel('Step', { exact: true }).selectOption({ label: 'Dispatch' });
    await expect(offered.filter({ hasText: 'Electricity bill' })).toHaveCount(1);
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
  });

  test('a company whose list does not load shows nothing of the one before', async ({ page }) => {
    await page.goto('/settings/document-requirements');
    const edits = page.getByRole('button', { name: /^Edit / });
    await expect(edits.first()).toBeVisible();
    const company = await hydrated(page.locator('#requirements-company'));
    const letThrough = await stopReads(page);
    await company.selectOption({ label: 'Shakti Motor Pumps' });
    await expect(edits).toHaveCount(0);
    await expect(notLoaded(page)).toBeVisible();
    await expect(page.getByText('This step asks for no documents.')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add a requirement' })).toBeDisabled();
    await expectNoAxeViolations(page);

    await letThrough();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(edits.first()).toBeVisible();
    await expect(notLoaded(page)).toHaveCount(0);
    await expect(company).toHaveValue('2');
  });

  test('an answer for a company left meanwhile is dropped', async ({ page }) => {
    await page.goto('/settings/document-requirements');
    const edits = page.getByRole('button', { name: /^Edit / });
    await expect(edits.first()).toBeVisible();
    const company = await hydrated(page.locator('#requirements-company'));
    const answer = await holdReads(page);
    await company.selectOption({ label: 'Shakti Motor Pumps' });
    await expect(edits).toHaveCount(0);
    await expect(loading(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add a requirement' })).toBeDisabled();
    // The third company is chosen while the second one's list is on its way, and its own read fails.
    await company.selectOption({ label: 'Agro Solar Hub' });
    await page.unroute('**/*');
    await stopReads(page);
    await answer();
    await expect(notLoaded(page)).toBeVisible();
    await expect(edits).toHaveCount(0);
  });
});

test.describe('Settings › Pipelines, for the Executive', () => {
  test.use(signedInAs('executive'));

  test('call outcomes of a company that do not load cannot be saved over it', async ({ page }) => {
    await page.goto('/settings/pipelines');
    const outcomes = page.getByRole('region', { name: 'Call outcomes' });
    const names = outcomes.getByLabel('Call outcome', { exact: true });
    await expect(names.first()).toBeVisible();
    const company = await hydrated(outcomes.getByLabel('Company', { exact: true }));
    const letThrough = await stopReads(page);
    await company.selectOption({ label: 'Shakti Motor Pumps' });
    await expect(names).toHaveCount(0);
    await expect(outcomes.getByText(NOT_LOADED)).toBeVisible();
    await expect(outcomes.getByText(/There is no list here/)).toHaveCount(0);
    await expect(outcomes.getByRole('button', { name: 'Save outcomes' })).toBeDisabled();
    await expect(outcomes.getByRole('button', { name: 'Add outcome' })).toBeDisabled();
    await expectNoAxeViolations(page);

    await letThrough();
    await outcomes.getByRole('button', { name: 'Try again' }).click();
    await expect(outcomes.getByText(NOT_LOADED)).toHaveCount(0);
    await expect(outcomes.getByRole('button', { name: 'Save outcomes' })).toBeEnabled();
  });

  test('score rules of a company that do not load cannot be saved over it', async ({ page }) => {
    await page.goto('/settings/pipelines');
    const scores = page.getByRole('region', { name: 'Lead score' });
    await (await hydrated(scores.getByRole('button', { name: 'Add rule' }))).click();
    const points = scores.getByLabel('Points');
    await expect(points).toHaveCount(1);
    const answer = await holdReads(page);
    await scores.getByLabel('Company', { exact: true }).selectOption({ label: 'RCREF' });
    await expect(points).toHaveCount(0);
    await expect(scores.getByRole('status').filter({ hasText: LOADING })).toBeVisible();
    await expect(scores.getByRole('button', { name: 'Save rules' })).toBeDisabled();
    await page.unroute('**/*');
    await stopReads(page);
    await scores.getByLabel('Company', { exact: true }).selectOption({ label: 'Agro Solar Hub' });
    await answer();
    await expect(scores.getByText(NOT_LOADED)).toBeVisible();
    await expect(points).toHaveCount(0);
    await expect(scores.getByText(/There are no rules here/)).toHaveCount(0);
    await expect(scores.getByRole('button', { name: 'Save rules' })).toBeDisabled();
    await expect(scores.getByRole('button', { name: 'Add rule' })).toBeDisabled();
  });
});

test.describe('the other settings kept for each company, for the Executive', () => {
  test.use(signedInAs('executive'));

  test('Lenders: a list that does not load shows none of the lenders before', async ({ page }) => {
    const name = `Safety lender ${projectName()} ${String(Date.now()).slice(-6)}`;
    await page.goto('/settings/lenders');
    await (await hydrated(page.getByRole('button', { name: 'Add lender' }))).click();
    const add = page.getByRole('dialog', { name: 'Add a lender' });
    await add.getByLabel("Lender's name").fill(name);
    await add.getByRole('button', { name: 'Add lender' }).click();
    const row = page.getByRole('listitem').filter({ hasText: name });
    await expect(row).toBeVisible();

    const company = page.getByLabel('Company', { exact: true });
    const answer = await holdReads(page);
    await company.selectOption({ label: 'Shakti Motor Pumps' });
    await expect(row).toHaveCount(0);
    await expect(loading(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add lender' })).toBeDisabled();
    await answer();
    await expect(loading(page)).toHaveCount(0);
    await page.unroute('**/*');

    await company.selectOption({ label: 'Shakti Supreme' });
    await expect(row).toBeVisible();
    const letThrough = await stopReads(page);
    await company.selectOption({ label: 'RCREF' });
    await expect(row).toHaveCount(0);
    await expect(notLoaded(page)).toBeVisible();
    await expect(page.getByText(/No lenders are listed for this company yet/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add lender' })).toBeDisabled();
    await expectNoAxeViolations(page);

    // The lender is left switched off, so no later journey is offered it.
    await letThrough();
    await company.selectOption({ label: 'Shakti Supreme' });
    await row.getByRole('button', { name: `Switch off ${name}` }).click();
    await expect(row.getByText('Switched off')).toBeVisible();
  });

  test('Payment terms: nothing can be changed until the company chosen is shown', async ({
    page,
  }) => {
    await page.goto('/settings/payment-terms');
    const company = await hydrated(page.getByLabel('Company', { exact: true }));
    const change = page.getByRole('button', { name: 'Change terms' });
    await expect(change).toBeVisible();
    const answer = await holdReads(page);
    await company.selectOption({ label: 'Shakti Motor Pumps' });
    await expect(change).toHaveCount(0);
    await expect(company).toHaveValue('2');
    await expect(loading(page)).toBeVisible();
    await answer();
    await expect(change).toBeVisible();
    await page.unroute('**/*');
    await stopReads(page);
    await company.selectOption({ label: 'RCREF' });
    await expect(notLoaded(page)).toBeVisible();
    await expect(change).toHaveCount(0);
  });

  test('Lead sources: a list that does not load is asked for again', async ({ page }) => {
    await page.goto('/settings/lead-sources');
    const company = await hydrated(page.getByLabel('Company', { exact: true }));
    const forms = page.getByRole('heading', { name: 'Forms and websites' });
    await expect(forms).toBeVisible();
    const letThrough = await stopReads(page);
    await company.selectOption({ label: 'Shakti Motor Pumps' });
    await expect(notLoaded(page)).toBeVisible();
    await expect(forms).toHaveCount(0);
    // Another company is being read again, so the sentence of the last one goes.
    await letThrough();
    const answer = await holdReads(page);
    await company.selectOption({ label: 'Agro Solar Hub' });
    await expect(loading(page)).toBeVisible();
    await expect(notLoaded(page)).toHaveCount(0);
    await answer();
    await expect(forms).toBeVisible();
  });

  for (const { path, title, edit, publish } of [
    {
      path: '/settings/project-steps',
      title: 'Project steps',
      edit: 'Change steps',
      publish: 'Publish steps',
    },
    {
      path: '/settings/checklists',
      title: 'Quality checklists',
      edit: 'Edit checklist',
      publish: 'Publish checklist',
    },
  ]) {
    test(`${title}: an open editor goes as soon as another company is chosen`, async ({ page }) => {
      await page.goto(path);
      await (await hydrated(page.getByRole('button', { name: edit }).first())).click();
      await expect(page.getByRole('button', { name: publish })).toBeVisible();
      const answer = await holdReads(page);
      await page
        .getByLabel('Company', { exact: true })
        .selectOption({ label: 'Shakti Motor Pumps' });
      await expect(page.getByRole('button', { name: publish })).toHaveCount(0);
      await expect(loading(page)).toBeVisible();
      await answer();
      await expect(page.getByRole('button', { name: edit }).first()).toBeVisible();
      await expect(page).toHaveURL(/company=2/);
      await expect(page.getByRole('button', { name: publish })).toHaveCount(0);
    });
  }
});
