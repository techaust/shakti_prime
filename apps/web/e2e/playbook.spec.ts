import type { Locator, Page } from '@playwright/test';
import { SNAPSHOT_VAULT, SNAPSHOT_PLAYBOOK } from './support/users';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';

// The Playbook (docs/03-roadmap-appendix/phase2.md §5.4, PRD AI-01). The journeys' app runs with
// the fake AI transport (`AI_TRANSPORT=fake`): the conflict check embeds rules with the stand-in,
// which puts rules that share words close together, and the stand-in model answers nothing, so a
// close pair is left for a person to decide. Every rule is synthetic and for one company, so the
// snapshot company's screen lists only the seed's rules.

/** Words of this run's own, so a rule meets no earlier run's. */
function words(): string {
  const run = `${projectName().replace(/[^a-z]/g, '')}${Date.now().toString(36)}`;
  return `visit${run} borewell${run}`;
}

/** Writes a rule for Shakti Supreme in the form the button New rule opens. */
async function writeRule(page: Page, title: string, text: string): Promise<Locator> {
  await (await hydrated(page.getByRole('button', { name: 'New rule' }))).click();
  const dialog = page.getByRole('dialog', { name: 'New rule' });
  await dialog.getByLabel('Short name').fill(title);
  await dialog.getByLabel('The rule').fill(text);
  await dialog.getByLabel('Who follows it').selectOption('staff');
  const company = dialog.getByLabel('For', { exact: true });
  if (await company.isVisible()) await company.selectOption({ label: 'Shakti Supreme' });
  await expectNoAxeViolations(page);
  await dialog.getByRole('button', { name: 'Save the rule' }).click();
  await expect(dialog).toBeHidden();
  // It opens beside the rules to approve.
  const rule = page.getByRole('region', { name: title, exact: true });
  await expect(rule).toBeVisible();
  return rule;
}

/** Goes to one of the three lists of rules. */
async function goToList(page: Page, name: 'To approve' | 'In force' | 'Retired'): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Rules by where they stand' })
    .getByRole('link', { name: new RegExp(`^${name}`) })
    .click();
}

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('writes a rule, approves it, settles a second against it, and retires the first', async ({
    page,
  }) => {
    // Two rules, each checked in the app after it is saved, then the decisions.
    test.setTimeout(150_000);
    const shared = words();
    await page.goto('/knowledge/playbook');
    await expect(page.getByRole('heading', { name: 'Playbook', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);

    // The first rule: nothing in force is near it, so once checked it can be approved.
    const first = `Pump ${shared} visits`;
    const firstRule = `Book the ${shared} visit within two days of the call.`;
    const one = await writeRule(page, first, firstRule);
    const approve = one.getByRole('button', { name: 'Approve rule' });
    await expect(approve).toBeVisible({ timeout: 45_000 });
    await expect(one.getByText('It clashes with none of the rules in force.')).toBeVisible();
    await approve.click();
    let question = page.getByRole('alertdialog', { name: 'Approve this rule?' });
    await expect(question).toContainText(first);
    await question.getByRole('button', { name: 'Approve rule' }).click();
    await expect(
      page.getByText('The rule is in force. Staff and the assistants follow it now.'),
    ).toBeVisible();

    // The second rule says nearly the same: the check puts the first beside it, and the stand-in
    // model cannot tell, so approval waits for the Executive's decision.
    const second = `Pump ${shared} visits again`;
    const two = await writeRule(
      page,
      second,
      `Book the ${shared} visit within three days of the call.`,
    );
    await expect(two.getByText('Compare it with an approved rule first')).toBeVisible({
      timeout: 45_000,
    });
    await expect(two.getByText(firstRule)).toBeVisible();
    await expect(two.getByRole('button', { name: 'Approve rule' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await two.getByRole('button', { name: 'Both can hold' }).click();
    question = page.getByRole('alertdialog', { name: 'Can both rules hold?' });
    await question
      .getByLabel('Why can both be followed?')
      .fill('The second rule is for the busy season.');
    await question.getByRole('button', { name: 'Both can hold' }).click();
    await expect(page.getByText('The clash is settled.')).toBeVisible();
    await expect(
      two.getByText('Both can hold: The second rule is for the busy season.'),
    ).toBeVisible();
    // A asks about the rule that is open; only the question's own button approves it.
    await two.focus();
    await page.keyboard.press('a');
    question = page.getByRole('alertdialog', { name: 'Approve this rule?' });
    await expect(question).toContainText(second);
    await expectNoAxeViolations(page);
    await page.keyboard.press('a');
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    await two.getByRole('button', { name: 'Approve rule' }).click();
    await question.getByRole('button', { name: 'Approve rule' }).click();
    await expect(
      page.getByText('The rule is in force. Staff and the assistants follow it now.').first(),
    ).toBeVisible();

    // The first rule is retired with its reason, which its list keeps.
    await goToList(page, 'In force');
    await page
      .getByRole('list', { name: 'Rules in force' })
      .getByRole('link', { name: new RegExp(`^${first}(?! again)`) })
      .click();
    const inForce = page.getByRole('region', { name: first, exact: true });
    await inForce.getByRole('button', { name: 'Retire the rule' }).click();
    question = page.getByRole('alertdialog', { name: 'Retire this rule?' });
    await question
      .getByLabel('Why does it no longer hold?')
      .fill('Replaced by the busy season rule.');
    await question.getByRole('button', { name: 'Retire the rule' }).click();
    await expect(page.getByText('The rule is retired.')).toBeVisible();
    await goToList(page, 'Retired');
    await page
      .getByRole('list', { name: 'Retired rules' })
      .getByRole('link', { name: new RegExp(`^${first}(?! again)`) })
      .click();
    await expect(
      page
        .getByRole('region', { name: first, exact: true })
        .getByText('Replaced by the busy season rule.'),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('drafts from a file, which gives no rule while the model answers nothing', async ({
    page,
  }) => {
    await page.goto('/knowledge/playbook');
    await (await hydrated(page.getByRole('button', { name: 'Draft from a file' }))).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Draft rules from a file' })).toBeVisible();
    // The file is found by its name, whichever page of the list it is on.
    await dialog.getByLabel('Find a file by its name').fill(SNAPSHOT_VAULT.title);
    await expect(dialog.getByLabel('File', { exact: true })).toHaveValue(/.+/);
    await dialog.getByLabel('File', { exact: true }).selectOption({ label: SNAPSHOT_VAULT.title });
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Draft rules' }).click();
    await expect(dialog).toBeHidden({ timeout: 45_000 });
    await expect(page.getByText('The file states no rule we could draft.')).toBeVisible();
  });
});

test.describe('as a General Manager', () => {
  test.use(signedInAs('gm'));

  test('writes a rule but cannot approve it, and reads who does', async ({ page }) => {
    test.setTimeout(90_000);
    const shared = words();
    await page.goto('/knowledge/playbook');
    const rule = await writeRule(
      page,
      `Manager ${shared} rule`,
      `Call back ${shared} customers before noon.`,
    );
    await expect(rule.getByText('Ready to approve')).toBeVisible({ timeout: 45_000 });
    await expect(rule.getByText('An Executive approves it.')).toBeVisible();
    await expect(rule.getByRole('button', { name: 'Approve rule' })).toHaveCount(0);
    await expect(rule.getByRole('button', { name: 'Edit' })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('does not see the Playbook', async ({ page }) => {
    await page.goto('/knowledge/playbook');
    await expect(page.getByRole('heading', { name: 'Playbook', level: 1 })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Playbook' })).toHaveCount(0);
  });
});

test.describe('as the snapshot company’s Executive', () => {
  test.use(signedInAs('snapshotExecutive'));

  test('reads a rule to approve beside the approved rule it overlaps', async ({ page }) => {
    await page.goto('/knowledge/playbook');
    const list = page.getByRole('list', { name: 'Rules to approve' });
    await list.getByRole('link', { name: new RegExp(SNAPSHOT_PLAYBOOK.draft.title) }).click();
    const rule = page.getByRole('region', { name: SNAPSHOT_PLAYBOOK.draft.title, exact: true });
    await expect(rule.getByText(SNAPSHOT_PLAYBOOK.reason, { exact: false })).toBeVisible();
    await expect(rule.getByText(SNAPSHOT_PLAYBOOK.approved.text)).toBeVisible();
    await expect(rule.getByRole('button', { name: 'Approve rule' })).toHaveCount(0);
    await expect(rule.getByRole('button', { name: 'Retire the approved rule' })).toBeVisible();
    if (projectName() === 'phone') {
      // Alone on the page, with the way back above it.
      await expect(list).toBeHidden();
      await expect(rule.getByRole('link', { name: 'All rules' })).toBeVisible();
    }
    await expectNoAxeViolations(page);
    await snap(page, 'playbook', { mask: [page.locator('main time')] });
  });
});
