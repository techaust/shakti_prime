import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  showCompany,
  signedInAs,
  test,
} from './support/fixtures';
import { ASSISTANTS, companyBox, openAssistant, workLine } from './support/assistants';
import { AUTONOMY } from './support/users';

// AU1 (docs/03-roadmap-appendix/phase6.md §5): an assistant's page shows each kind of work's figures
// beside what it may do, the Executive's Let it do this once the record meets the rule, and the
// last time a kind of work went back to asking by itself. The seed
// (setup/autonomy.ts) gives the Caller Co-pilot's facts a record that meets the rule and its
// follow-ups a demotion; the journey signs the facts off, then takes them back by hand.

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('lets a kind of work that earned it be done alone, then takes it back', async ({ page }) => {
    // A setting reaches every project's run, so one project alone works it.
    test.skip(projectName() !== AUTONOMY.project, 'one project works the sign-off');
    // The assistants' page says what was earned, with the way to the record behind it.
    await page.goto(ASSISTANTS);
    await showCompany(page, AUTONOMY.company.name);
    await expect(
      page.getByText(
        `${AUTONOMY.agent} may now do this on its own at ${AUTONOMY.company.name}: ${AUTONOMY.action}`,
      ),
    ).toBeVisible();
    await openAssistant(page, AUTONOMY.company.name, AUTONOMY.agent);
    const facts = workLine(page, AUTONOMY.action);
    await expect(
      facts.getByText(/^In 90 days people approved [\d,]+ of [\d,]+ as they were, changed/),
    ).toBeVisible();
    await expect(facts.getByText('It has earned the right to do this on its own')).toBeVisible();

    // The follow-ups went back to asking for approval after a person undid one.
    await expect(
      workLine(page, AUTONOMY.demoted).getByText(
        /^It went back to asking first on \d{2}-\d{2}-\d{4}: .+\.$/,
      ),
    ).toBeVisible();

    const box = facts.getByRole('combobox', {
      name: `What ${AUTONOMY.agent} may do: ${AUTONOMY.action}`,
    });
    const letIt = facts.getByRole('button', {
      name: `Let it do this on its own: ${AUTONOMY.action}`,
    });
    // What is typed and not saved comes first: the page is read again by the act.
    const before = await (await hydrated(box)).inputValue();
    await box.selectOption('suggest');
    await expect(facts.getByText('Save or undo your changes first.')).toBeVisible();
    await expect(letIt).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo changes' }).click();
    await expect(box).toHaveValue(before);

    await letIt.click();
    const dialog = page.getByRole('alertdialog', {
      name: `Let ${AUTONOMY.agent} do this on its own?`,
    });
    await expect(dialog).toContainText(`at ${AUTONOMY.company.name}, it does this without asking`);
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Keep it asking' }).click();
    await expect(dialog).toHaveCount(0);
    await letIt.click();
    await dialog.getByRole('button', { name: 'Let it do this' }).click();
    await expect(page.getByText(`${AUTONOMY.agent} now does this on its own here.`)).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect(
      facts.getByText('It does this on its own here, and tells the person it was for.'),
    ).toBeVisible();
    await expect(box).toHaveValue('automatic');
    await expect(letIt).toHaveCount(0);
    await expectNoAxeViolations(page);

    // Taken back by hand, with the page's one Save.
    await box.selectOption('needs_approval');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Saved. It works by this from its next step on.')).toBeVisible();
    await expect(box).toHaveValue('needs_approval');
    await expect(letIt).toBeVisible();
  });
});

test.describe('at the General Manager’s company', () => {
  const earned = 'It has earned the right to do this on its own';
  const letIt = `Let it do this on its own: ${AUTONOMY.action}`;

  test.describe('as a General Manager', () => {
    test.use(signedInAs('gm'));

    test('sees the figures, and that an Executive decides', async ({ page }) => {
      await page.goto('/admin/agents/call-notes');
      await expect(page.getByRole('heading', { name: AUTONOMY.agent, level: 1 })).toBeVisible();
      const facts = workLine(page, AUTONOMY.action);
      await expect(
        facts.getByText(/^In 90 days people approved [\d,]+ of [\d,]+ as they were/),
      ).toBeVisible();
      await expect(facts.getByText(earned)).toBeVisible();
      await expect(facts.getByText('An Executive decides')).toBeVisible();
      await expect(facts.getByRole('button', { name: letIt })).toHaveCount(0);
    });
  });

  test.describe('as an Executive', () => {
    test.use(signedInAs('executive'));

    test('sees the same figures, and may let it', async ({ page }) => {
      await page.goto(`/admin/agents/call-notes?company=${String(AUTONOMY.gmCompany.entityId)}`);
      await expect(companyBox(page)).toHaveValue(String(AUTONOMY.gmCompany.entityId));
      const facts = workLine(page, AUTONOMY.action);
      await expect(facts.getByText(earned)).toBeVisible();
      await expect(facts.getByRole('button', { name: letIt })).toBeVisible();
    });
  });
});
