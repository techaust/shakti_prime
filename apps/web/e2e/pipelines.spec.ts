import type { Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  showCompany,
  signedInAs,
  snap,
  tableOrCards,
  test,
} from './support/fixtures';
import { ADDED_PARTNERS, REFERRAL_PARTNER } from './support/users';

// The settings of the sales work (docs/runs/phase7/vs-settings-work.md, points 1, 3 and 4): the
// pipelines read, call results and scores, referral partners and what they earn. A pipeline is
// changed in settings-pipeline-save.spec.ts.

/** The leads of a stage change with every other journey, so a picture shows one figure for all. */
async function sameCounts(page: Page): Promise<void> {
  await page.locator('main [data-dynamic]').evaluateAll((counts) => {
    for (const count of counts) count.textContent = '12';
  });
}

test.describe('Settings › Pipelines and stages as an Executive', () => {
  test.use(signedInAs('executive'));

  test('shows one business line at a time, with what each stage needs', async ({ page }) => {
    await page.goto('/settings/pipelines');
    await expect(
      page.getByRole('heading', { name: 'Pipelines and stages', level: 1 }),
    ).toBeVisible();
    const lines = page.getByRole('navigation', { name: 'Pipelines' });
    // Each with its open leads; a company's own pipeline has the company after the line.
    const line = (name: string) =>
      lines.getByRole('link', { name: new RegExp(`^${name} [\\d,]+$`) });
    for (const name of ['Home rooftop solar', 'Commercial solar projects', 'Dealers']) {
      await expect(line(name)).toBeVisible();
    }
    await expect(line('Farmer pumps')).toHaveAttribute('aria-current', 'page');
    const stages = tableOrCards(page, 'Stages of Farmer pumps');
    for (const stage of ['New', 'Contacted', 'Qualified', 'Quoted']) {
      await expect(rowOf(stages, stage).first()).toBeVisible();
    }
    await expect(rowOf(stages, 'Won')).toContainText('Closes the lead');
    await expect(page.getByText('Every company shares this pipeline.')).toBeVisible();
    await expect(page.getByText('48 hours')).toBeVisible();
    await expectNoAxeViolations(page);
    await sameCounts(page);
    await snap(page, 'settings-pipelines');

    // The business line stands in the address, so a refresh shows it again.
    await (await hydrated(line('Home rooftop solar'))).click();
    await expect(tableOrCards(page, 'Stages of Home rooftop solar')).toBeVisible();
    await expect(page).toHaveURL(/pipeline=residential_rooftop/);
    await page.goBack();
    await expect(tableOrCards(page, 'Stages of Farmer pumps')).toBeVisible();
  });

  test('from one company it says who can change what all share, and offers no change', async ({
    page,
  }) => {
    await page.goto('/settings/pipelines');
    await expect(page.getByRole('link', { name: 'Change this pipeline' })).toBeVisible();
    await showCompany(page, 'RCREF');
    const note = page.getByRole('note');
    await expect(note).toContainText('choose All companies at the top');
    await expect(page.getByRole('link', { name: 'Change this pipeline' })).toHaveCount(0);
    // The leads counted under a pipeline all share are this company's alone, and it says so.
    await expect(page.getByText('The open leads shown are those of RCREF.')).toBeVisible();
    await expectNoAxeViolations(page);
    // Its address says the same in place of a form whose save would be refused.
    await page.goto('/settings/pipelines/farmer_pumps/edit');
    await expect(note).toContainText('choose All companies at the top');
    await expect(page.getByRole('button', { name: 'Save changes' })).toHaveCount(0);

    await page.goto('/settings/call-results?company=shared');
    await expect(note).toBeVisible();
    await expect(page.getByRole('link', { name: 'Change call results' })).toHaveCount(0);
    // The company's own list is changed from the company itself.
    await page.goto('/settings/call-results');
    await expect(page.getByRole('link', { name: 'Change call results' })).toBeVisible();
    await page.goto('/settings/referrals?view=commission');
    await expect(note).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add a rule' })).toHaveCount(0);
    await showCompany(page, 'All companies');
    await expect(note).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add a rule' })).toBeVisible();
    await page.goto('/settings/pipelines');
    await expect(tableOrCards(page, /^Stages of /)).toBeVisible();
    await expect(page.getByText('The open leads shown are those of')).toHaveCount(0);
  });

  test('a pipeline that does not exist is not found', async ({ page }) => {
    await page.goto('/settings/pipelines/no_such_line/edit');
    await expect(page.getByRole('heading', { name: /We couldn.t find this screen/ })).toBeVisible();
  });
});

test.describe('Settings › Call results and scores as an Executive', () => {
  test.use(signedInAs('executive'));

  test('shows the list callers really get, for all and for one company', async ({ page }) => {
    await page.goto('/settings/call-results');
    await expect(
      page.getByRole('heading', { name: 'Call results and scores', level: 1 }),
    ).toBeVisible();
    const results = tableOrCards(page, 'Call results');
    await expect(rowOf(results, 'Interested').first()).toBeVisible();
    await expect(page.getByText('Callers in every company use this list.')).toBeVisible();
    await expect(page.getByText('Every lead starts at 50.')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'settings-call-results');

    await (
      await hydrated(
        page.getByRole('navigation', { name: 'Companies' }).getByRole('link', { name: 'RCREF' }),
      )
    ).click();
    await expect(page).toHaveURL(/company=4/);
    // It has no list of its own: the page says so and shows the one its callers use.
    await expect(page.getByText('RCREF has no list of its own.')).toBeVisible();
    await expect(rowOf(results, 'Interested').first()).toBeVisible();
    await (
      await hydrated(page.getByRole('radio', { name: 'Home rooftop solar' }))
    ).check({ force: true });
    await expect(page).toHaveURL(/line=residential_rooftop/);
    await expect(
      page.getByText('RCREF has no list of its own for home rooftop solar.'),
    ).toBeVisible();
  });

  test('a call result with a name used twice is not saved, and leaving asks', async ({ page }) => {
    await page.goto('/settings/call-results?company=4');
    await (await hydrated(page.getByRole('link', { name: 'Change call results' }))).click();
    await expect(page.getByRole('heading', { name: 'Call results', level: 1 })).toBeVisible();
    await expect(page.getByText('RCREF, every business line.')).toBeVisible();
    const add = await hydrated(page.getByRole('button', { name: 'Add a call result' }));
    await expect(page.getByText('No list of its own')).toBeVisible();
    await add.click();
    await page.keyboard.type('Call me tomorrow');
    await add.click();
    await page.keyboard.type('call me tomorrow');
    const names = page.getByLabel('Call result', { exact: true });
    await expect(names).toHaveCount(2);
    // What happens next has room for its words, under the name on a phone.
    const next = await page.getByLabel('What happens next').first().boundingBox();
    expect(next?.width).toBeGreaterThan(150);
    await page.getByRole('button', { name: 'Save call results' }).click();
    await expect(page.getByText('Another call result has this name.')).toBeVisible();
    await expect(names.last()).toBeFocused();
    await expectNoAxeViolations(page);
    await snap(page, 'settings-call-results-edit');
    await page.getByRole('link', { name: 'Cancel' }).click();
    const question = page.getByRole('dialog', { name: 'Leave without saving?' });
    await question.getByRole('button', { name: 'Leave' }).click();
    await expect(page).toHaveURL(/settings\/call-results\?company=4$/);
    await expect(page.getByText('RCREF has no list of its own.')).toBeVisible();
  });
});

test.describe('Settings › Referral partners as an Executive', () => {
  test.use(signedInAs('executive'));
  // The picture is taken before the add journey of the same project puts its partner on the list.
  test.describe.configure({ mode: 'serial' });

  test('lists the partners with their codes, and checks a commission rule before saving', async ({
    page,
  }) => {
    await page.goto('/settings/referrals');
    const partners = tableOrCards(page, 'Referral partners');
    const partner = rowOf(partners, REFERRAL_PARTNER.name);
    await expect(partner).toContainText(REFERRAL_PARTNER.code);
    await expect(partner).toContainText('Code accepted');
    await expectNoAxeViolations(page);
    // The projects run side by side, so another one's partner may be on the list already. Those
    // rows leave the picture, so it shows the seeded partners alone whichever runs first.
    await partners
      .getByRole('row')
      .or(partners.getByRole('listitem'))
      .filter({ hasText: new RegExp(Object.values(ADDED_PARTNERS).join('|')) })
      .evaluateAll((rows) => {
        for (const row of rows) row.remove();
      });
    await snap(page, 'settings-referrals');

    // The code dialog opens with the partner's code and closes without a change.
    await page.reload();
    const setCode = partner.getByRole('button', { name: `Set code for ${REFERRAL_PARTNER.name}` });
    await (await hydrated(setCode)).click();
    const dialog = page.getByRole('dialog', { name: 'Set a referral code' });
    await expect(dialog.getByLabel('Referral code')).toHaveValue(REFERRAL_PARTNER.code);
    await expect(dialog.getByLabel('Accept this code on new leads')).toBeChecked();
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(setCode).toBeFocused();

    // A date that does not exist is answered on the form, and no rule is saved.
    await page.getByRole('link', { name: 'Commission rules' }).click();
    await expect(page).toHaveURL(/view=commission/);
    await (await hydrated(page.getByRole('button', { name: 'Add a rule' }))).click();
    const rule = page.getByRole('dialog', { name: 'Add a commission rule' });
    await expect(
      rule.getByLabel('Partner').locator('option', { hasText: REFERRAL_PARTNER.name }),
    ).toHaveCount(1);
    await expect(rule.getByLabel('Last day')).toHaveAccessibleDescription(/This day still counts/);
    await rule.getByLabel('Amount').fill('500');
    await rule.getByLabel('From').fill('31022031');
    await expect(rule.getByText('Enter a real date as DD-MM-YYYY.')).toBeVisible();
    await rule.getByRole('button', { name: 'Save rule' }).click();
    await expect(page.getByText('The commission rule is saved.')).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('adds a partner with no lead, and refuses a number that is a customer already', async ({
    page,
  }) => {
    const name = ADDED_PARTNERS[projectName()];
    // A number and a code of this attempt alone, so a retry never meets the first attempt's.
    const stamp = String(Date.now());
    const mobile = `9${stamp.slice(-9)}`;
    const code = `GM${stamp.slice(-8)}`;
    await page.goto('/settings/referrals');
    const add = page.getByRole('button', { name: 'Add a partner' });
    await (await hydrated(add)).click();
    const dialog = page.getByRole('dialog', { name: 'Add a referral partner' });
    await expect(dialog.getByLabel('Company')).toBeVisible();
    await expectNoAxeViolations(page);

    // The seeded partner's number belongs to a customer already: the form says so under the box.
    await dialog.getByLabel('Name', { exact: true }).fill(name);
    await dialog.getByLabel('Mobile number').fill(REFERRAL_PARTNER.phone);
    await dialog.getByRole('button', { name: 'Add partner' }).click();
    const phoneBox = dialog.getByLabel('Mobile number');
    await expect(phoneBox).toHaveAttribute('aria-invalid', 'true');
    await expect(
      dialog.getByText('This number already belongs to a customer.', { exact: false }),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    await phoneBox.fill(mobile);
    await dialog.getByLabel('Referral code').fill(code.toLowerCase());
    await dialog.getByRole('button', { name: 'Add partner' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(`${name} is added as a referral partner.`)).toBeVisible();
    await expect(add).toBeFocused();
    const partner = rowOf(tableOrCards(page, 'Referral partners'), name);
    await expect(partner).toContainText(code);
    await expect(partner).toContainText('Code accepted');
    // The new partner can be chosen for a commission rule.
    await page.getByRole('link', { name: 'Commission rules' }).click();
    await (await hydrated(page.getByRole('button', { name: 'Add a rule' }))).click();
    await expect(
      page.getByRole('dialog').getByLabel('Partner').locator('option', { hasText: name }),
    ).toHaveCount(1);
  });
});

test.describe('the settings of the sales work as a General Manager', () => {
  test.use(signedInAs('gm'));

  for (const path of [
    '/settings/pipelines',
    '/settings/pipelines/farmer_pumps/edit',
    '/settings/call-results',
    '/settings/referrals',
  ]) {
    test(`${path} is not a screen the role may open`, async ({ page }) => {
      await page.goto(path);
      await expect(
        page.getByRole('heading', { name: /We couldn.t find this screen/ }),
      ).toBeVisible();
      await expect(page.getByRole('link', { name: 'Pipelines and stages' })).toHaveCount(0);
    });
  }
});
