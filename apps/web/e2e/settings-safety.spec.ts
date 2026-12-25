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
  snap,
  tableOrCards,
  rowOf,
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

test.describe('Settings › Papers to collect, for the Executive', () => {
  test.use(signedInAs('executive'));

  test('a paper the step asks for already cannot be added, and leads to its change', async ({
    page,
  }) => {
    await page.goto('/settings/document-requirements');
    await (await hydrated(page.getByRole('link', { name: 'Ask for another paper' }))).click();
    const step = await hydrated(page.getByLabel('Which step waits for it?'));
    const offered = page.getByLabel('Paper', { exact: true }).getByRole('option');
    await expect(step).toHaveValue('survey');
    await expect(offered.filter({ hasText: /^Bank proof$/ })).toBeEnabled();
    await expect(
      offered.filter({ hasText: 'Electricity bill (already asked for)' }),
    ).toBeDisabled();
    // Another step has papers of its own, so what is offered follows the step.
    await step.selectOption({ label: 'Material dispatched' });
    await expect(offered.filter({ hasText: /^Electricity bill$/ })).toBeEnabled();
    await expectNoAxeViolations(page);
    await step.selectOption({ label: 'Site survey' });
    await snap(page, 'document-requirements-new');
    await page.getByRole('main').getByRole('link', { name: 'Electricity bill' }).click();
    // A step chosen and put back is no change, so nothing is asked.
    await expect(page.getByRole('heading', { name: 'Electricity bill', level: 1 })).toBeVisible();
  });

  test('a paper moves up and down in its step, and a move never changes a rule', async ({
    page,
    context,
  }) => {
    // Each project moves the papers of a company of its own, and puts them back.
    const company = { 'desktop-light': 2, 'desktop-dark': 3, phone: 4 }[projectName()];
    await page.goto(`/settings/document-requirements?company=${String(company)}`);
    const survey = tableOrCards(page, 'Papers of Site survey');
    const papers = () => survey.getByRole('link').allTextContents();
    await hydrated(survey.getByRole('link').first());
    const before = await papers();
    const [first = '', second = ''] = before;
    for (const [way, after] of [
      ['Move up', [second, first, ...before.slice(2)]],
      ['Move down', before],
    ] as const) {
      const more = survey.getByRole('button', { name: `Actions for ${second}` });
      await more.click();
      await page.getByRole('menuitem', { name: way }).click();
      await expect.poll(papers, { timeout: 30_000 }).toEqual(after);
    }

    // On a page read before a rule changed, a move leaves the new rule as it is.
    const other = await context.newPage();
    await other.goto(`/settings/document-requirements?company=${String(company)}`);
    const there = tableOrCards(other, 'Papers of Site survey');
    await hydrated(there.getByRole('link').first());
    const setRule = async (mustHave: boolean) => {
      await survey.getByRole('link', { name: second }).click();
      await (
        await hydrated(page.getByLabel('The step cannot finish without it'))
      ).setChecked(mustHave);
      await page.getByRole('button', { name: 'Save changes' }).click();
      await expect(page.getByText(`${second} is saved.`)).toBeVisible();
    };
    const must = (await rowOf(survey, second).textContent())?.includes('Must have') === true;
    await setRule(!must);
    const rule = must ? 'Good to have' : 'Must have';
    await expect(rowOf(there, second)).not.toContainText(rule);
    await there.getByRole('button', { name: `Actions for ${second}` }).click();
    await other.getByRole('menuitem', { name: 'Move up' }).click();
    await expect(other.getByText(`${second} has its new place.`)).toBeVisible();
    await expect(rowOf(there, second)).toContainText(rule);

    // This page still shows the old order, so its own move is refused, and says so.
    await survey.getByRole('button', { name: `Actions for ${second}` }).click();
    await page.getByRole('menuitem', { name: 'Move up' }).click();
    await expect(page.getByText('You changed the order of these papers')).toBeVisible();
    await expect.poll(papers, { timeout: 30_000 }).toEqual([second, first, ...before.slice(2)]);
    await survey.getByRole('button', { name: `Actions for ${second}` }).click();
    await page.getByRole('menuitem', { name: 'Move down' }).click();
    await expect.poll(papers, { timeout: 30_000 }).toEqual(before);
    await setRule(must);
    await other.close();
  });

  test('with no signal the page stays, and says so', async ({ page, context }) => {
    await page.goto('/settings/document-requirements');
    const companies = page.getByRole('navigation', { name: 'Companies' });
    const survey = tableOrCards(page, 'Papers of Site survey');
    await hydrated(companies.getByRole('link', { name: 'Shakti Motor Pumps' }));
    // What says it comes with the page, and is here before the signal goes.
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    await companies.getByRole('link', { name: 'Shakti Motor Pumps' }).click();
    const said = page.getByText('You are not connected to the internet, so this page stays open.');
    await expect(said).toBeVisible();
    await expect(companies.getByRole('link', { name: 'Shakti Supreme' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(survey).toBeVisible();
    await context.setOffline(false);
    await companies.getByRole('link', { name: 'Shakti Motor Pumps' }).click();
    await expect(page).toHaveURL(/company=2/);
    await expect(companies.getByRole('link', { name: 'Shakti Motor Pumps' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});

for (const { path, what } of [
  { path: '/settings/document-requirements', what: 'papers' },
  { path: '/settings/lead-sources', what: 'lead sources' },
  { path: '/settings/project-steps', what: 'project steps' },
  { path: '/settings/checklists', what: 'checklists' },
]) {
  test.describe(`${what} of a company on its way`, () => {
    test.use(signedInAs('executive'));

    test('stand under no other name: the tab changes with what is shown', async ({ page }) => {
      const reads = await screenReads(page);
      await page.goto(path);
      const tab = (name: string) =>
        page.getByRole('navigation', { name: 'Companies' }).getByRole('link', { name });
      await hydrated(tab('RCREF'));
      const answer = reads.hold();
      await tab('RCREF').click();
      await expect(tab('RCREF')).not.toHaveAttribute('aria-current', 'page');
      // The press is seen at once, however long the answer takes.
      const words = tab('RCREF').getByText('RCREF');
      await expect(words).toHaveClass(/text-accent-text/);
      answer();
      await expect(words).not.toHaveClass(/text-accent-text/);
      await expect(tab('RCREF')).toHaveAttribute('aria-current', 'page');
      await expect(page).toHaveURL(/company=4/);
    });
  });
}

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
});

test.describe('names on a phone, for the Executive', () => {
  test.use(signedInAs('executive'));

  for (const { path, box, add } of [
    { path: 'pipelines/farmer_pumps/edit', box: 'Name of stage 1', add: 'Add a stage' },
    {
      path: 'project-steps/edit?company=1&line=farmer_pumps',
      box: 'Name of step 1',
      add: 'Add a step',
    },
    {
      path: 'checklists/edit?company=1&line=farmer_pumps&step=survey',
      box: 'Item 1',
      add: 'Add an item',
    },
  ]) {
    test(`${path}: the name's box is wide enough to read and type in`, async ({ page }) => {
      await page.goto(`/settings/${path}`);
      const more = await hydrated(page.getByRole('button', { name: add }));
      const name = page.getByLabel(box, { exact: true });
      // A checklist nobody has written yet has no item to rename.
      if ((await name.count()) === 0) await more.click();
      const long = 'Structure bolted, levelled and earthed on both sides';
      await name.fill(long);
      await expect(name).toHaveValue(long);
      const line = page.getByRole('main').getByRole('list').getByRole('listitem').first();
      const at = await name.boundingBox();
      const button = await line.getByRole('button', { name: /down$/ }).boundingBox();
      const row = await line.boundingBox();
      if (at === null || button === null || row === null) throw new Error('nothing is drawn');
      if (projectName() === 'phone') {
        // The box has the whole line but for its number, and the buttons go under it, each wide
        // enough for a thumb.
        expect(at.width).toBeGreaterThan(row.width - 40);
        expect(button.y).toBeGreaterThanOrEqual(at.y + at.height);
        expect(button.width).toBeGreaterThanOrEqual(44);
        expect(button.height).toBeGreaterThanOrEqual(44);
      } else {
        expect(at.width).toBeGreaterThan(280);
        expect(button.y).toBeLessThan(at.y + at.height);
      }
      await expectNoAxeViolations(page);
      await page.getByRole('link', { name: 'Cancel' }).click();
      await page
        .getByRole('dialog', { name: 'Leave without saving?' })
        .getByRole('button', { name: 'Leave' })
        .click();
    });
  }
});

test.describe('large text on a phone, for the Executive', () => {
  test.use(signedInAs('executive'));

  for (const width of [400, 320]) {
    test(`the standard steps can be read whole in their boxes at ${String(width)} px`, async ({
      page,
    }) => {
      test.skip(projectName() !== 'phone', 'the rows of a phone');
      await page.setViewportSize({ width, height: 860 });
      await page.goto('/settings/project-steps/edit?company=1&line=farmer_pumps');
      await hydrated(page.getByRole('button', { name: 'Add a step' }));
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      const names = page.getByLabel(/^Name of step \d+$/);
      await expect(names).toHaveCount(5);
      const cut = await names.evaluateAll((boxes) =>
        (boxes as HTMLInputElement[])
          .filter((b) => b.scrollWidth > b.clientWidth || b.scrollHeight > b.clientHeight)
          .map((b) => `${b.value}: ${String(b.scrollWidth)} in ${String(b.clientWidth)}`),
      );
      expect(cut).toEqual([]);
      // The rows with their buttons, not the whole page: the bar at the top is as wide as its counts.
      const right = await page
        .getByRole('main')
        .getByRole('listitem')
        .locator('textarea, button')
        .evaluateAll((parts) => Math.max(...parts.map((e) => e.getBoundingClientRect().right)));
      expect(right).toBeLessThanOrEqual(width);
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

  test('points typed while the score is being saved are kept, and still to be saved', async ({
    page,
  }) => {
    // Each project saves the score of a business line of its own, and takes it out again.
    const line = {
      'desktop-light': 'farmer_pumps',
      'desktop-dark': 'residential_rooftop',
      phone: 'commercial_epc',
    }[projectName()];
    const reads = await screenReads(page);
    await page.goto(`/settings/call-results/score?company=4&line=${line}`);
    const save = page.getByRole('button', { name: 'Save the score' });
    const rules = page.getByRole('group', { name: /^Line \d+$/ });
    const add = await hydrated(page.getByRole('button', { name: 'Add a line' }));
    const count = await rules.count();
    await add.click();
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
    await expect(page.getByText(/^The score is saved\./)).toBeVisible();
    await expect(points).toHaveValue('12');
    // What was typed since is not saved yet, so the form stays and leaving it asks.
    await page.getByRole('link', { name: 'Cancel' }).click();
    const question = page.getByRole('dialog', { name: 'Leave without saving?' });
    await question.getByRole('button', { name: 'Keep editing' }).click();
    reads.pass();
    await rule.getByRole('button', { name: /^Remove / }).click();
    await expect(rules).toHaveCount(count);
    await save.click();
    // All of it is saved, so the person is back where the score is read.
    await expect(page).toHaveURL(/settings\/call-results\?/);
  });

  test('a form opened again by Back after a save is as it was saved, and saves again', async ({
    page,
  }) => {
    test.skip(projectName() !== 'desktop-light', 'one project saves the score of this line');
    await page.goto('/settings/call-results/score?company=4&line=dealer_wholesale');
    const save = page.getByRole('button', { name: 'Save the score' });
    const rules = page.getByRole('group', { name: /^Line \d+$/ });
    const add = await hydrated(page.getByRole('button', { name: 'Add a line' }));
    const count = await rules.count();
    await add.click();
    const rule = rules.last();
    await rule
      .getByLabel('Looks at', { exact: true })
      .selectOption({ label: 'Days since the lead was added' });
    await rule.getByLabel('From day', { exact: true }).fill('900');
    await rule.getByLabel('Points', { exact: true }).fill('3');
    await save.click();
    await expect(page).toHaveURL(/settings\/call-results\?/);

    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Lead score', level: 1 })).toBeVisible();
    await expect(rules).toHaveCount(count + 1);
    await expect(rules.last().getByLabel('From day', { exact: true })).toHaveValue('900');
    await rules
      .last()
      .getByRole('button', { name: /^Remove / })
      .click();
    await save.click();
    // Nobody is told off for their own change: it is saved, and the page is left.
    await expect(page).toHaveURL(/settings\/call-results\?/);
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

  test('call results ask before the page is left', async ({ page }) => {
    await page.goto('/settings/call-results/edit?company=shared');
    const first = await hydrated(page.getByLabel('Call result', { exact: true }).first());
    const question = page.getByRole('dialog', { name: QUESTION });
    const before = await first.inputValue();
    await first.fill('Spoke to the family');
    const back = page.getByRole('main').getByRole('link', { name: 'Call results and scores' });
    await back.focus();
    await back.press('Enter');
    await expect(question).toBeVisible();
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(question).toHaveCount(0);
    await expect(back).toBeFocused();
    await expect(first).toHaveValue('Spoke to the family');

    await back.click();
    await question.getByRole('button', { name: 'Leave' }).click();
    // With nothing typed there is nothing to ask, and what was left behind was never saved.
    const results = tableOrCards(page, 'Call results');
    await expect(rowOf(results, before).first()).toBeVisible();
    await expect(results.getByText('Spoke to the family')).toHaveCount(0);
  });

  test('the lead score asks while a line is not saved, and not once it is gone', async ({
    page,
  }) => {
    await page.goto('/settings/call-results/score?company=shared');
    const rules = page.getByRole('group', { name: /^Line \d+$/ });
    await (await hydrated(page.getByRole('button', { name: 'Add a line' }))).click();
    const count = await rules.count();
    const cancel = page.getByRole('link', { name: 'Cancel' });
    await cancel.click();
    const question = page.getByRole('dialog', { name: QUESTION });
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(rules).toHaveCount(count);
    // The line taken out again leaves nothing to save, so nothing is asked.
    await rules
      .last()
      .getByRole('button', { name: /^Remove / })
      .click();
    await cancel.click();
    await expect(page).toHaveURL(/call-results\?company=shared$/);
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
    const companies = page.getByRole('navigation', { name: 'Companies' });
    await expect(companies.getByRole('link', { name: 'Shakti Supreme' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await showCompany(page, 'Agro Solar Hub');
    // One company has nothing to choose, so no tabs; what is added is added to it.
    await expect(companies).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Add a source' }).first()).toHaveAttribute(
      'href',
      /company=3$/,
    );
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
