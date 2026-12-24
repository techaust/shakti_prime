import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { openAssistant, openView, workLine } from './support/assistants';
import { SNAPSHOT_COMPANY } from './support/users';
import { TRIAGE_JOURNEY } from './setup/triage-journey';

// The Triage agent in shadow (docs/03-roadmap-appendix/phase1.md §9, A1). The seed made a lead in
// the snapshot company and ran the real agent on it through the fake transport
// (setup/triage.ts): its proposals are recorded in Shadow. Here the report shows them beside what
// people did, nothing of them reaches the Agent Inbox, and the details of the connections show
// the agent's spend.

const REPORT = 'Proposals recorded while practising, newest first';

/** A grid's rows: the table's on wider screens, the cards on a phone. */
const rowsOf = (grid: ReturnType<typeof dataGrid>) =>
  grid.getByRole('row').or(grid.getByRole('listitem'));

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('a new lead’s proposals show on the report and nothing reaches the inbox', async ({
    page,
  }) => {
    await openAssistant(page, SNAPSHOT_COMPANY.name, 'Lead sorting');
    // The pipeline and the score are practised only, with no box; who takes the lead has one.
    await expect(workLine(page, 'Practises only')).toHaveCount(2);
    await expect(
      page.getByRole('combobox', {
        name: 'What Lead sorting may do: Choose who takes a new lead',
      }),
    ).toContainText('Practises');

    await openView(page, 'Its record');
    const grid = dataGrid(page, REPORT);
    const rows = rowsOf(grid).filter({ hasText: TRIAGE_JOURNEY.customer });
    await expect(rows.filter({ hasText: 'Who takes the lead' })).toContainText('Geeta Kumari');
    await expect(rows.filter({ hasText: 'Who takes the lead' })).toContainText('Differed');
    await expect(rows.filter({ hasText: 'Pipeline' })).toContainText('Farmer Pumps');
    await expect(rows.filter({ hasText: 'Pipeline' })).toContainText('Agreed');
    await expect(rows.filter({ hasText: 'Score' })).toContainText('+5 points');
    await expect(rows.filter({ hasText: 'Score' })).toContainText(TRIAGE_JOURNEY.scoreNote);
    // What decides whether it may work on its own, in words.
    await expect(page.getByText('Not enough yet to work on its own.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Is it getting better?' })).toBeVisible();
    await expectNoAxeViolations(page);
    // The period runs to today, so its dates are masked, and with them the line of weeks at the
    // chart's foot, whole: its first and last week move every Monday, and so does how many it names.
    const weeks = page
      .getByRole('figure')
      .getByText(/^\d{2}-\d{2}$/)
      .filter({ visible: true })
      .first()
      .locator('..');
    await expect(weeks).toBeVisible();
    await snap(page, 'triage-proposals', {
      mask: [
        page.getByLabel('From', { exact: true }),
        page.getByLabel('To', { exact: true }),
        weeks,
      ],
    });

    // A period the report refuses is named under the dates, not sent.
    await page.getByLabel('From').fill('01-01-2026');
    await page.getByRole('button', { name: 'Show', exact: true }).click();
    // Too long a period is named under both dates; an end before the start under the end.
    await expect(page.getByText('Choose 92 days or less.')).toHaveCount(2);
    await page.getByLabel('From').fill('01-01-2099');
    await page.getByRole('button', { name: 'Show', exact: true }).click();
    await expect(page.getByText('The end date is before the start date.')).toHaveCount(1);
    await expect(page.getByRole('textbox', { name: 'To', exact: true })).toHaveAttribute(
      'aria-invalid',
      'true',
    );

    // Nothing of it reached the Agent Inbox.
    await page.goto('/inbox');
    await expect(page.getByRole('heading', { name: 'Agent Inbox', level: 1 })).toBeVisible();
    await expect(
      page
        .getByRole('listitem')
        .filter({ hasText: 'Lead sorting: a suggestion' })
        .filter({ hasText: TRIAGE_JOURNEY.customer }),
    ).toHaveCount(0);
  });

  test('the details of the connections show the AI spend per agent and company', async ({
    page,
  }) => {
    await page.goto('/admin/integrations/details');
    await expect(page.getByRole('heading', { name: 'AI spend' })).toBeVisible();
    const grid = dataGrid(page, 'AI spend by assistant and company');
    await expect(
      rowsOf(grid).filter({ hasText: 'Lead sorting' }).filter({ hasText: SNAPSHOT_COMPANY.name }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('as a General Manager', () => {
  test.use(signedInAs('gm'));

  test('the record opens for the company the GM works in, from its old address too', async ({
    page,
  }) => {
    await page.goto('/admin/agents/shadow');
    await expect(page).toHaveURL(/\/admin\/agents\/lead-sorting\?.*view=record/);
    await expect(page.getByRole('heading', { name: 'Lead sorting', level: 1 })).toBeVisible();
    // The GM works in one company, so there is no box to choose it, and it has nothing yet.
    await expect(page.getByLabel('Company', { exact: true })).toHaveCount(0);
    await expect(page.getByText('No proposals in this period.', { exact: false })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('the record is not there', async ({ page }) => {
    await page.goto('/admin/agents/lead-sorting?view=record');
    await expect(
      page.getByRole('heading', { name: /^We couldn[’']t find this screen$/ }),
    ).toBeVisible();
  });
});
