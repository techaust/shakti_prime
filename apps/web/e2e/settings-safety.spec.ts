import type { Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { screenReads } from './support/reads';
import { companyTab, takeOutOfUse } from './support/settings';

// Settings save what the person sees (docs/runs/phase7/fu-settings-safety.md, the audit of
// 23-12-2026): Add never replaces a requirement, and a company's list that is still being read, or
// whose read failed, shows and saves nothing of the company before it. A strong action and the loss
// of unsaved changes ask first, Save always answers, and a screen opens at the company chosen at
// the top. The Tally connector's and a website key's questions are in tally.spec.ts and
// lead-sources.spec.ts, an incident's buttons in privacy.spec.ts.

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
    const reads = await screenReads(page);
    await page.goto('/settings/document-requirements');
    const edits = page.getByRole('button', { name: /^Edit / });
    await expect(edits.first()).toBeVisible();
    const company = await hydrated(page.locator('#requirements-company'));
    reads.stop();
    await company.selectOption({ label: 'Shakti Motor Pumps' });
    await expect(edits).toHaveCount(0);
    await expect(notLoaded(page)).toBeVisible();
    await expect(page.getByText('This step asks for no documents.')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add a requirement' })).toBeDisabled();
    await expectNoAxeViolations(page);

    reads.pass();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(edits.first()).toBeVisible();
    await expect(notLoaded(page)).toHaveCount(0);
    await expect(company).toHaveValue('2');
    // Try again goes with the failure, so the keyboard's place is the company it is about.
    await expect(company).toBeFocused();
  });

  test('an answer for a company left meanwhile is dropped', async ({ page }) => {
    const reads = await screenReads(page);
    await page.goto('/settings/document-requirements');
    const edits = page.getByRole('button', { name: /^Edit / });
    await expect(edits.first()).toBeVisible();
    const company = await hydrated(page.locator('#requirements-company'));
    const answer = reads.hold();
    await company.selectOption({ label: 'Shakti Motor Pumps' });
    await expect(edits).toHaveCount(0);
    await expect(loading(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add a requirement' })).toBeDisabled();
    // The third company is chosen while the second one's list is on its way, and its own read fails.
    await company.selectOption({ label: 'Agro Solar Hub' });
    reads.stop();
    answer();
    await expect(notLoaded(page)).toBeVisible();
    await expect(edits).toHaveCount(0);
  });
});

test.describe('Settings › Pipelines, for the Executive', () => {
  test.use(signedInAs('executive'));

  test('call outcomes of a company that do not load cannot be saved over it', async ({ page }) => {
    const reads = await screenReads(page);
    await page.goto('/settings/pipelines');
    const outcomes = page.getByRole('region', { name: 'Call outcomes' });
    const names = outcomes.getByLabel('Call outcome', { exact: true });
    await expect(names.first()).toBeVisible();
    const company = await hydrated(outcomes.getByLabel('Company', { exact: true }));
    reads.stop();
    await company.selectOption({ label: 'Shakti Motor Pumps' });
    await expect(names).toHaveCount(0);
    await expect(outcomes.getByText(NOT_LOADED)).toBeVisible();
    await expect(outcomes.getByText(/There is no list here/)).toHaveCount(0);
    await expect(outcomes.getByRole('button', { name: 'Save outcomes' })).toBeDisabled();
    await expect(outcomes.getByRole('button', { name: 'Add outcome' })).toBeDisabled();
    await expectNoAxeViolations(page);

    reads.pass();
    await outcomes.getByRole('button', { name: 'Try again' }).click();
    await expect(outcomes.getByText(NOT_LOADED)).toHaveCount(0);
    await expect(outcomes.getByRole('button', { name: 'Save outcomes' })).toBeEnabled();
    await expect(company).toBeFocused();
  });

  test('score rules of a company that do not load cannot be saved over it', async ({ page }) => {
    const reads = await screenReads(page);
    await page.goto('/settings/pipelines');
    const scores = page.getByRole('region', { name: 'Lead score' });
    await (await hydrated(scores.getByRole('button', { name: 'Add rule' }))).click();
    const points = scores.getByLabel('Points');
    await expect(points).toHaveCount(1);
    const answer = reads.hold();
    await scores.getByLabel('Company', { exact: true }).selectOption({ label: 'RCREF' });
    // The rule just added is not saved, so leaving it is asked first.
    await page.getByRole('dialog').getByRole('button', { name: 'Leave' }).click();
    await expect(points).toHaveCount(0);
    await expect(scores.getByRole('status').filter({ hasText: LOADING })).toBeVisible();
    await expect(scores.getByRole('button', { name: 'Save rules' })).toBeDisabled();
    reads.stop();
    await scores.getByLabel('Company', { exact: true }).selectOption({ label: 'Agro Solar Hub' });
    answer();
    await expect(scores.getByText(NOT_LOADED)).toBeVisible();
    await expect(points).toHaveCount(0);
    await expect(scores.getByText(/There are no rules here/)).toHaveCount(0);
    await expect(scores.getByRole('button', { name: 'Save rules' })).toBeDisabled();
    await expect(scores.getByRole('button', { name: 'Add rule' })).toBeDisabled();
  });
});

test.describe('the other settings kept for each company, for the Executive', () => {
  test.use(signedInAs('executive'));

  test('Lenders: one company’s lenders never stand under another’s name', async ({ page }) => {
    const name = `Safety lender ${projectName()} ${String(Date.now()).slice(-6)}`;
    const reads = await screenReads(page);
    await page.goto('/settings/lenders');
    await (await hydrated(page.getByRole('button', { name: 'Add a lender' }))).click();
    const add = page.getByRole('dialog', { name: 'Add a lender' });
    await add.getByLabel("Lender's name").fill(name);
    await add.getByRole('button', { name: 'Add the lender' }).click();
    const lender = page.getByRole('button', { name: `Change ${name}` });
    await expect(lender).toBeVisible();

    // While another company's page is on its way, what stands here is the company it was read for.
    const answer = reads.hold();
    await companyTab(page, 'Shakti Motor Pumps').click();
    await page.waitForTimeout(500);
    if (await lender.isVisible()) {
      await expect(companyTab(page, 'Shakti Supreme')).toHaveAttribute('aria-current', 'page');
    }
    answer();
    await expect(companyTab(page, 'Shakti Motor Pumps')).toHaveAttribute('aria-current', 'page');
    await expect(lender).toHaveCount(0);

    // A read that is cut off opens the page whole, at the company asked for.
    reads.stop();
    await companyTab(page, 'RCREF').click();
    await expect(companyTab(page, 'RCREF')).toHaveAttribute('aria-current', 'page');
    await expect(lender).toHaveCount(0);
    await expectNoAxeViolations(page);

    // The lender is left out of use, so no later journey is offered it.
    reads.pass();
    await companyTab(page, 'Shakti Supreme').click();
    await expect(lender).toBeVisible();
    await takeOutOfUse(page, name);
  });

  test('Payment terms: what is changed is the company the page shows', async ({ page }) => {
    const reads = await screenReads(page);
    await page.goto('/settings/payment-terms');
    const change = page.getByRole('link', { name: 'Change terms' });
    await expect(change).toHaveAttribute('href', /company=1&/);
    const answer = reads.hold();
    await companyTab(page, 'Shakti Motor Pumps').click();
    await page.waitForTimeout(500);
    if (await change.isVisible()) await expect(change).toHaveAttribute('href', /company=1&/);
    answer();
    await expect(change).toHaveAttribute('href', /company=2&/);
    await expect(companyTab(page, 'Shakti Motor Pumps')).toHaveAttribute('aria-current', 'page');
  });

  test('Lead sources: a list that does not load is asked for again', async ({ page }) => {
    const reads = await screenReads(page);
    await page.goto('/settings/lead-sources');
    const company = await hydrated(page.getByLabel('Company', { exact: true }));
    const forms = page.getByRole('heading', { name: 'Forms and websites' });
    await expect(forms).toBeVisible();
    reads.stop();
    await company.selectOption({ label: 'Shakti Motor Pumps' });
    await expect(notLoaded(page)).toBeVisible();
    await expect(forms).toHaveCount(0);
    // Another company is being read again, so the sentence of the last one goes.
    reads.pass();
    const answer = reads.hold();
    await company.selectOption({ label: 'Agro Solar Hub' });
    await expect(loading(page)).toBeVisible();
    await expect(notLoaded(page)).toHaveCount(0);
    answer();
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
      const reads = await screenReads(page);
      await page.goto(path);
      await (await hydrated(page.getByRole('button', { name: edit }).first())).click();
      await expect(page.getByRole('button', { name: publish })).toBeVisible();
      const answer = reads.hold();
      await page
        .getByLabel('Company', { exact: true })
        .selectOption({ label: 'Shakti Motor Pumps' });
      await expect(page.getByRole('button', { name: publish })).toHaveCount(0);
      await expect(loading(page)).toBeVisible();
      answer();
      await expect(page.getByRole('button', { name: edit }).first()).toBeVisible();
      await expect(page).toHaveURL(/company=2/);
      await expect(page.getByRole('button', { name: publish })).toHaveCount(0);
    });
  }
});

test.describe('names on a phone, for the Executive', () => {
  test.use(signedInAs('executive'));

  for (const { path, edit, box } of [
    { path: '/settings/project-steps', edit: 'Change steps', box: 'Step 1' },
    { path: '/settings/checklists', edit: 'Edit checklist', box: 'Item 1' },
  ]) {
    test(`${path}: the name's box is wide enough to read and type in`, async ({ page }) => {
      await page.goto(path);
      await (await hydrated(page.getByRole('button', { name: edit }).first())).click();
      const editor = page.getByRole('form');
      const name = editor.getByLabel(box, { exact: true });
      const up = editor.getByRole('button', { name: 'Move up' }).first();
      // A checklist nobody has written yet has no item to rename.
      if ((await name.count()) === 0) {
        await editor.getByRole('button', { name: 'Add an item' }).click();
      }
      await name.fill('Structure bolted and earthed');
      await expect(name).toHaveValue('Structure bolted and earthed');
      const at = await name.boundingBox();
      const button = await up.boundingBox();
      const line = await editor.getByRole('listitem').first().boundingBox();
      if (at === null || button === null || line === null) throw new Error('nothing is drawn');
      if (projectName() === 'phone') {
        // The box has the whole line (less its card's own edge), and the buttons go under it.
        expect(at.width).toBeGreaterThan(line.width - 30);
        expect(button.y).toBeGreaterThanOrEqual(at.y + at.height);
      } else {
        expect(at.width).toBeGreaterThan(300);
        expect(button.y).toBeLessThan(at.y + at.height);
      }
      await expectNoAxeViolations(page);
      await editor.getByRole('button', { name: 'Cancel' }).click();
    });
  }
});

test.describe('who can change what every company shares', () => {
  test.describe('as Accounts of one company', () => {
    test.use(signedInAs('accounts'));

    test('Prices and tax names who can change a rate, not a choice they do not have', async ({
      page,
    }) => {
      await page.goto('/settings/tax');
      const note = page.getByRole('note');
      await expect(note).toContainText('an Executive');
      await expect(note).not.toContainText('choose All companies');
      await expect(page.getByRole('button', { name: /Choose a company$/ })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Add a rate' })).toHaveCount(0);
    });
  });

  test.describe('as a General Manager of one company', () => {
    test.use(signedInAs('gm'));

    test('Agents names who changes the settings of the whole group', async ({ page }) => {
      await page.goto('/admin/agents');
      const level = page.getByText('These settings apply to Shakti Supreme only.');
      await expect(level).toContainText('A person who works in every company');
      await expect(level).not.toContainText('Choose All companies');
    });
  });

  test.describe('as an Executive of one company', () => {
    test.use(signedInAs('snapshotExecutive'));

    test('Prices and tax sends them to an Executive of every company, not to themselves', async ({
      page,
    }) => {
      await page.goto('/settings/tax');
      await expect(page.getByRole('note')).toContainText(
        'Someone in Accounts or an Executive can change them, if they work in every company.',
      );
      await expect(page.getByRole('button', { name: 'Add a rate' })).toHaveCount(0);
    });

    test('Tally connector says who looks after it, and offers no change to it', async ({
      page,
    }) => {
      await page.goto('/admin/integrations/tally');
      const note = page.getByRole('note');
      await expect(note).toContainText('Ask an Executive who works in every company');
      await expect(note).not.toContainText('choose All companies');
      await expect(page.getByRole('heading', { name: 'Connectors', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Set up connector' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Publish version' })).toHaveCount(0);
      await expectNoAxeViolations(page);
    });
  });

  test.describe('as an Executive of every company, narrowed to one', () => {
    test.use(signedInAs('executive'));

    test('Prices and tax and Tally connector say to choose All companies first', async ({
      page,
    }) => {
      await page.goto('/settings/tax');
      await showCompany(page, 'RCREF');
      await expect(page.getByRole('note')).toContainText('choose All companies');

      await page.goto('/admin/integrations/tally');
      await expect(page.getByRole('note')).toContainText('choose All companies');
      await expect(page.getByRole('button', { name: 'Set up connector' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Publish version' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Make a new key' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: /^Turn off/ })).toHaveCount(0);

      await showCompany(page, 'All companies');
      await expect(page.getByRole('note')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Set up connector' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Publish version' })).toBeVisible();
    });
  });
});

test.describe('Save always answers, for the Executive', () => {
  test.use(signedInAs('executive'));

  test('a pipeline saved with nothing changed says so', async ({ page }) => {
    await page.goto('/settings/pipelines');
    const farmer = page.getByRole('article', { name: 'Farmer Pumps' });
    await (await hydrated(farmer.getByRole('button', { name: 'Save pipeline' }))).click();
    await expect(page.getByText('Nothing has changed, so there is nothing to save.')).toBeVisible();
  });

  test('points typed while the rules are being saved are kept, and still to be saved', async ({
    page,
  }) => {
    // Each project saves the rules of a business line of its own, and takes them out again.
    const line = {
      'desktop-light': 'Farmer pumps',
      'desktop-dark': 'Home rooftop solar',
      phone: 'Commercial solar projects',
    }[projectName()];
    const reads = await screenReads(page);
    await page.goto('/settings/pipelines');
    const scores = page.getByRole('region', { name: 'Lead score' });
    await (
      await hydrated(scores.getByLabel('Company', { exact: true }))
    ).selectOption({ label: 'RCREF' });
    await scores.getByLabel('Business line', { exact: true }).selectOption({ label: line });
    const save = scores.getByRole('button', { name: 'Save rules' });
    await expect(save).toBeEnabled();
    const rules = scores.getByRole('group', { name: /^Rule \d+$/ });
    const count = await rules.count();
    await scores.getByRole('button', { name: 'Add rule' }).click();
    const rule = rules.last();
    await rule
      .getByLabel('Looks at', { exact: true })
      .selectOption({ label: 'Days since the lead was added' });
    await rule.getByLabel('From day', { exact: true }).fill('3');
    const points = rule.getByLabel('Points', { exact: true });
    await points.fill('11');
    const answer = reads.hold();
    await save.click();
    await points.fill('12');
    answer();
    const said = page.getByText(/^The rules are saved\./);
    await expect(said).toBeVisible();
    await expect(points).toHaveValue('12');
    // What was typed since is not saved yet, so it is asked about.
    await scores.getByLabel('Company', { exact: true }).selectOption({ label: 'Agro Solar Hub' });
    const question = page.getByRole('dialog', { name: 'Leave without saving?' });
    await question.getByRole('button', { name: 'Keep editing' }).click();
    reads.pass();
    await rule.getByRole('button', { name: /^Remove / }).click();
    await save.click();
    await expect(save).toBeEnabled();
    await expect(rules).toHaveCount(count);
    await scores.getByLabel('Company', { exact: true }).selectOption({ label: 'Agro Solar Hub' });
    await expect(question).toHaveCount(0);
  });

  test('a message with no template says it is not sent', async ({ page }) => {
    // Its template is approved for two values, as this message takes, and nobody has chosen one.
    await page.goto('/settings/whatsapp-templates/installed?company=2');
    await expect(page.getByRole('heading', { name: 'Installed', level: 1 })).toBeVisible();
    const template = await hydrated(page.getByLabel('Template', { exact: true }));
    await expect(template).toHaveValue('');
    const sends = page.getByLabel('Send this message to customers');
    const save = page.getByRole('button', { name: 'Save' });
    await save.click();
    const problem = page.getByText(
      'Choose a template, or switch this message off. Nothing was saved.',
    );
    await expect(problem).toBeVisible();
    await expect(template).toHaveAttribute('aria-invalid', 'true');
    await expect(template).toBeFocused();
    await expectNoAxeViolations(page);
    await snap(page, 'whatsapp-message-error');
    // Switching the message off answers it, since one that is off needs no template.
    await sends.uncheck();
    await expect(problem).toHaveCount(0);
    await sends.check();
    await expect(problem).toBeVisible();
    // Choosing one answers it too.
    await template.selectOption({ label: 'Order confirmed' });
    await expect(problem).toHaveCount(0);
    await sends.uncheck();
    await expect(page.getByText('2 changes not saved').filter({ visible: true })).toBeVisible();
    // Save now sends the choice with the tick as it was left. It is stopped on its way, since the
    // other journeys count on this company's messages as the seed left them.
    const sent: string[] = [];
    await page.route('**/settings/whatsapp-templates/installed**', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      sent.push(route.request().postData() ?? '');
      return route.abort();
    });
    await save.click();
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]).toMatch(/"templateId":"[0-9a-f-]{36}"/);
    expect(sent[0]).toContain('"isActive":false');
    // With no answer the page and what was chosen stay, and it says so.
    await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
    await expect(template).toHaveValue(/.+/);
  });
});

test.describe('unsaved changes are not thrown away, for the Executive', () => {
  test.use(signedInAs('executive'));

  const QUESTION = 'Leave without saving?';

  test('Call outcomes ask before another company or business line is shown', async ({ page }) => {
    await page.goto('/settings/pipelines');
    const outcomes = page.getByRole('region', { name: 'Call outcomes' });
    const company = await hydrated(outcomes.getByLabel('Company', { exact: true }));
    const first = outcomes.getByLabel('Call outcome', { exact: true }).first();
    const question = page.getByRole('dialog', { name: QUESTION });
    const before = await first.inputValue();
    await first.fill('Spoke to the family');
    await company.focus();
    await company.selectOption({ label: 'RCREF' });
    await expect(question).toBeVisible();
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(question).toHaveCount(0);
    await expect(company).toHaveValue('group');
    await expect(company).toBeFocused();
    await expect(first).toHaveValue('Spoke to the family');

    await outcomes
      .getByLabel('Business line', { exact: true })
      .selectOption({ label: 'Farmer pumps' });
    await question.getByRole('button', { name: 'Leave' }).click();
    await expect(outcomes.getByLabel('Business line', { exact: true })).toHaveValue('farmer_pumps');
    await expect(outcomes.getByRole('button', { name: 'Save outcomes' })).toBeEnabled();
    // With nothing typed there is nothing to ask, and the list left behind was never saved.
    await outcomes
      .getByLabel('Business line', { exact: true })
      .selectOption({ label: 'Every business line' });
    await expect(question).toHaveCount(0);
    await expect(first).toHaveValue(before);
  });

  test('Lead score asks before another company is shown', async ({ page }) => {
    await page.goto('/settings/pipelines');
    const scores = page.getByRole('region', { name: 'Lead score' });
    const rules = scores.getByRole('group', { name: /^Rule \d+$/ });
    const company = scores.getByLabel('Company', { exact: true });
    await (await hydrated(scores.getByRole('button', { name: 'Add rule' }))).click();
    const count = await rules.count();
    await company.selectOption({ label: 'RCREF' });
    const question = page.getByRole('dialog', { name: QUESTION });
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(company).toHaveValue('group');
    await expect(rules).toHaveCount(count);
    // The rule taken out again leaves nothing to save, so nothing is asked.
    await rules
      .last()
      .getByRole('button', { name: /^Remove / })
      .click();
    await company.selectOption({ label: 'RCREF' });
    await expect(company).toHaveValue('4');
    await expect(question).toHaveCount(0);
  });

  test("a role's changes ask before the page is left", async ({ page }) => {
    await page.goto('/admin/roles');
    await page.getByRole('link', { name: 'Store Manager', exact: true }).click();
    const seeLeads = await hydrated(page.getByLabel('See leads'));
    const before = await seeLeads.inputValue();
    const other = before === 'none' ? 'own' : 'none';
    const question = page.getByRole('dialog', { name: QUESTION });
    const address = page.url();
    await seeLeads.selectOption(other);

    // By a link on the page.
    await page
      .locator('[data-form-page]')
      .getByRole('link', { name: 'Roles', exact: true })
      .click();
    await expect(question).toBeVisible();
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(question).toHaveCount(0);
    await expect(seeLeads).toHaveValue(other);
    expect(page.url()).toBe(address);

    // By the browser's Back.
    await page.evaluate(() => {
      window.history.back();
    });
    await expect(question).toBeVisible();
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(seeLeads).toHaveValue(other);
    expect(page.url()).toBe(address);

    // By closing or reloading the tab, where the browser asks in its own words.
    let asked = 0;
    page.on('dialog', (dialog) => {
      asked += 1;
      void dialog.dismiss();
    });
    await page.evaluate(() => {
      window.location.reload();
    });
    await expect.poll(() => asked).toBe(1);
    await expect(seeLeads).toHaveValue(other);

    // Leaving goes where the person was going.
    await page
      .locator('[data-form-page]')
      .getByRole('link', { name: 'Roles', exact: true })
      .click();
    await question.getByRole('button', { name: 'Leave' }).click();
    await expect(page.getByRole('heading', { name: 'Roles', level: 1 })).toBeVisible();
  });

  test('a role with nothing changed is left at once', async ({ page }) => {
    await page.goto('/admin/roles');
    await page.getByRole('link', { name: 'Store Manager', exact: true }).click();
    const seeLeads = await hydrated(page.getByLabel('See leads'));
    const before = await seeLeads.inputValue();
    await seeLeads.selectOption(before === 'none' ? 'own' : 'none');
    await page.getByRole('button', { name: 'Undo changes' }).click();
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Roles', level: 1 })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

test.describe("a role's page by keyboard, for the Executive", () => {
  test.use(signedInAs('executive'));

  test("the keyboard's place is never behind the header or the bar", async ({ page }) => {
    await page.goto('/admin/roles/store_manager');
    const first = await hydrated(page.getByLabel('See leads'));
    // With a change made both say more, so they are as tall as they get.
    await first.selectOption((await first.inputValue()) === 'none' ? 'own' : 'none');
    const choices = page.getByRole('main').getByRole('combobox');
    const stops = await choices.count();
    expect(stops).toBeGreaterThan(15);
    await choices.first().focus();
    const hidden: string[] = [];
    for (const key of ['Tab', 'Shift+Tab']) {
      for (let i = 1; i < stops; i += 1) {
        const covered = await page.evaluate(() => {
          const at = document.activeElement;
          const form = document.querySelector('[data-form-page]');
          if (at === null || form === null || at.closest('li') === null) return undefined;
          const box = at.getBoundingClientRect();
          // The header stays at the top on a wide screen; on a phone the bar stands at the foot.
          const head = form.firstElementChild;
          const bar = form.querySelector('[data-action-bar]');
          const stays = (el: Element | null) =>
            el !== null && ['fixed', 'sticky'].includes(getComputedStyle(el).position);
          const under = bar !== null && stays(bar) && box.bottom > bar.getBoundingClientRect().top;
          const over =
            head !== null && stays(head) && box.top < head.getBoundingClientRect().bottom;
          return under || over ? at.id || at.tagName : undefined;
        });
        if (covered !== undefined) hidden.push(`${key} ${covered}`);
        await page.keyboard.press(key);
      }
    }
    expect(hidden).toEqual([]);
  });
});

test.describe('the company on the page, for the Executive', () => {
  test.use(signedInAs('executive'));

  test('Lead sources opens at the company chosen at the top', async ({ page }) => {
    await page.goto('/settings/lead-sources');
    const company = page.locator('main').getByLabel('Company', { exact: true });
    await expect(company).toHaveValue('1');
    await showCompany(page, 'Agro Solar Hub');
    await expect(company).toHaveValue('3');
    await expect(company.getByRole('option')).toHaveCount(1);
  });

  test('Lenders shows the list of the company chosen at the top', async ({ page }) => {
    const name = `Top lender ${projectName()} ${String(Date.now()).slice(-6)}`;
    await page.goto('/settings/lenders');
    await showCompany(page, 'RCREF');
    await (await hydrated(page.getByRole('button', { name: 'Add a lender' }))).click();
    const add = page.getByRole('dialog', { name: 'Add a lender' });
    await add.getByLabel("Lender's name").fill(name);
    await add.getByRole('button', { name: 'Add the lender' }).click();
    const row = page.getByRole('button', { name: `Change ${name}` });
    await expect(row).toBeVisible();
    // The page read afresh, still at RCREF, then at another company, then at RCREF again.
    await page.reload();
    await expect(row).toBeVisible();
    await showCompany(page, 'Shakti Supreme');
    await expect(row).toHaveCount(0);
    await showCompany(page, 'RCREF');
    await expect(row).toBeVisible();
    // The lender is left out of use, so no later journey is offered it.
    await takeOutOfUse(page, name);
  });

  test('Agent runs shows its company, and another can be chosen', async ({ page }) => {
    await page.goto('/admin/agents/runs');
    const companies = page.getByRole('navigation', { name: 'Company' });
    await expect(companies.getByRole('link')).toHaveCount(4);
    await expect(companies.getByRole('link', { name: 'Shakti Supreme' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    await companies.getByRole('link', { name: 'RCREF' }).click();
    await expect(companies.getByRole('link', { name: 'RCREF' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    await expect(page).toHaveURL(/company=4/);
    await expect(
      page.getByText('Each time an agent worked for RCREF', { exact: false }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });
});
