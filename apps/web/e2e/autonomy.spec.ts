import type { Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  projectName,
  showCompany,
  signedInAs,
  test,
} from './support/fixtures';
import { AUTONOMY } from './support/users';

// AU1 (docs/03-roadmap-appendix/phase6.md §5): Admin › Agents shows each action type's promotion
// figures beside its autonomy, the Executive's Sign off once the record meets the rule, and the
// last time an action type went back to asking for approval by itself. The seed
// (setup/autonomy.ts) gives the Caller Co-pilot's facts a record that meets the rule and its
// follow-ups a demotion; the journey signs the facts off, then takes them back by hand.

/** The card of one of the Caller Co-pilot's action types, in its own section. */
function actionCard(page: Page, action: string) {
  return page
    .getByRole('region', { name: `What ${AUTONOMY.agent} may do` })
    .getByRole('listitem')
    .filter({ hasText: action });
}

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('signs off an action type whose record meets the rule, then takes it back', async ({
    page,
  }) => {
    // A setting reaches every project's run, so one project alone works it.
    test.skip(projectName() !== AUTONOMY.project, 'one project works the sign-off');
    await page.goto('/admin/agents');
    await showCompany(page, AUTONOMY.company.name);
    const facts = actionCard(page, AUTONOMY.action);
    await expect(
      facts.getByText(/^In the last 90 days, [\d,]+ of [\d,]+ decisions approved without changes/),
    ).toBeVisible();
    await expect(
      facts.getByText(
        'Its record meets the rule, so an Executive may let it do this on its own here.',
      ),
    ).toBeVisible();

    // The follow-ups went back to asking for approval after a person undid one.
    const followUps = actionCard(page, AUTONOMY.demoted);
    await expect(
      followUps.getByText(
        /^Went back to asking for approval on \d{2}-\d{2}-\d{4}: A person undid one of its actions\.$/,
      ),
    ).toBeVisible();

    await facts
      .getByRole('button', { name: `Let ${AUTONOMY.agent} do this on its own: ${AUTONOMY.action}` })
      .click();
    const dialog = page.getByRole('dialog', { name: `Let ${AUTONOMY.agent} act on its own` });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(`in ${AUTONOMY.company.name},`, { exact: false })).toBeVisible();
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Let it act on its own' }).click();
    await expect(page.getByText(`${AUTONOMY.agent} now does this on its own here.`)).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect(
      facts.getByText('The agent does this on its own here, and tells the person it was for.'),
    ).toBeVisible();
    const box = facts.getByRole('combobox', {
      name: `Autonomy of ${AUTONOMY.agent} for ${AUTONOMY.action}`,
    });
    await expect(box).toHaveValue('automatic');
    await expect(
      facts.getByRole('button', {
        name: `Let ${AUTONOMY.agent} do this on its own: ${AUTONOMY.action}`,
      }),
    ).toHaveCount(0);
    await expectNoAxeViolations(page);

    // Taken back by hand: Needs approval needs no sign-off.
    await box.selectOption('needs_approval');
    await expect(page.getByText(`The autonomy of ${AUTONOMY.agent} is saved.`)).toBeVisible();
    await expect(box).toHaveValue('needs_approval');
  });
});

test.describe('as a General Manager', () => {
  test.use(signedInAs('gm'));

  test('sees the figures but no Sign off', async ({ page }) => {
    await page.goto('/admin/agents');
    await expect(page.getByRole('heading', { name: 'Agents', level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Let .+ do this on its own: / })).toHaveCount(0);
  });
});
