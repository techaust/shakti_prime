import type { Locator, Page } from '@playwright/test';
import { PHASE6_REPORTS } from './phase6-reports-fixtures';
import {
  expect,
  expectNoAxeViolations,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';

// G6 the Sizing & Quote agent's and the Project Orchestrator's shadow reports
// (docs/runs/phase6/g6-phase6-exit.md point 11). The Executive opens each report from Admin ›
// Agents at one week of July 2025 in RCREF, where the seed keeps the journey's own customers,
// project and the agents' suggestions on them (`setup/phase6-reports.ts`), which no other journey
// reads or writes: the figures per kind and the spending per lead are the seed's alone, so they are
// read and pictured whole. Then the suggestions to review of that week, each beside what the team
// did.

/** Opens an agent's report from Admin › Agents, at the journey's week of RCREF. */
async function openReport(page: Page, link: 'Draft quotes report' | 'Project follow-up report') {
  await page.goto('/admin/agents');
  await showCompany(page, PHASE6_REPORTS.company.name);
  await page.getByRole('link', { name: link, exact: true }).click();
  await page.getByLabel('From', { exact: true }).fill(PHASE6_REPORTS.from);
  await page.getByLabel('To', { exact: true }).fill(PHASE6_REPORTS.to);
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(page.getByRole('heading', { name: period, level: 2 })).toBeVisible();
}

const period = `${PHASE6_REPORTS.company.name}, ${PHASE6_REPORTS.from} to ${PHASE6_REPORTS.to}`;

/** The figures of one kind of suggestion in the report's list of kinds. */
function kind(kinds: Locator, name: string): Locator {
  return kinds.locator('dl > div').filter({ has: kinds.page().getByText(name, { exact: true }) });
}

test.describe('the Phase 6 agents’ reports, as an Executive', () => {
  test.use(signedInAs('executive'));

  test('shows the Sizing and Quote agent’s figures and its draft quotes to review', async ({
    page,
  }) => {
    await openReport(page, 'Draft quotes report');
    await expect(
      page.getByRole('heading', { name: 'Draft quotes report', level: 1 }),
    ).toBeVisible();
    const kinds = page.getByRole('region', { name: 'Suggestions by kind' });
    // Two draft quotes in Shadow: one the team made with the same lines, one not quoted yet; one
    // the checks refused.
    const quotes = kind(kinds, 'Make a draft quote from a sizing');
    await expect(quotes).toContainText(
      '2 recorded while practising, 0 waiting, 0 approved, 0 rejected',
    );
    await expect(quotes).toContainText(
      '1 agreed, 0 approved after an edit, 0 differed, 1 not known yet',
    );
    await expect(quotes).toContainText('1 refused by the checks');
    const spend = page.getByRole('region', { name: 'Spending per lead' });
    await expect(spend).toContainText('₹5.00 a lead, over 2 leads');
    await expect(spend).toContainText('₹10.00 on 3 runs');
    await expectNoAxeViolations(page);
    await snap(page, 'sizing-report-kinds', { element: kinds });
    await snap(page, 'sizing-report-spend', { element: spend });

    await page.getByRole('link', { name: 'Suggestions to review' }).click();
    await expect(
      page.getByRole('heading', {
        name: 'Draft quotes to review',
        level: 1,
      }),
    ).toBeVisible();
    const sheet = page.getByTestId('shadow-review');
    await expect(sheet.getByRole('heading', { name: period })).toBeVisible();
    await expect(sheet.getByText('2 of 2 suggestions in this period')).toBeVisible();
    const items = sheet
      .getByRole('list', { name: 'Suggestions, oldest first' })
      .getByRole('listitem')
      .filter({ hasText: 'Compared with the team' });
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText(PHASE6_REPORTS.customers[0]);
    await expect(items.nth(0)).toContainText(`${PHASE6_REPORTS.items.pump}: 1`);
    await expect(items.nth(0)).toContainText(`${PHASE6_REPORTS.items.cable}: 30`);
    await expect(items.nth(0)).toContainText('Agreed');
    await expect(items.nth(1)).toContainText(PHASE6_REPORTS.customers[1]);
    await expect(items.nth(1)).toContainText('Nothing yet');
    await expect(items.nth(1)).toContainText('Not known yet');
    await expectNoAxeViolations(page);
    await snap(page, 'sizing-review', { element: sheet });
  });

  test('shows the Project Orchestrator’s figures and its suggestions to review', async ({
    page,
  }) => {
    await openReport(page, 'Project follow-up report');
    await expect(
      page.getByRole('heading', { name: 'Project follow-up report', level: 1 }),
    ).toBeVisible();
    const kinds = page.getByRole('region', { name: 'Suggestions by kind' });
    // A survey visit the crew was booked for the same day (agreed); papers nobody asked for yet and
    // a late-step alert, both not known.
    const visits = kind(kinds, 'Propose a site visit for a project step');
    await expect(visits).toContainText(
      '1 recorded while practising, 0 waiting, 0 approved, 0 rejected',
    );
    await expect(visits).toContainText(
      '1 agreed, 0 approved after an edit, 0 differed, 0 not known yet',
    );
    for (const name of [
      'Ask the customer for missing documents',
      'Tell a project manager a step is late',
    ]) {
      await expect(kind(kinds, name)).toContainText(
        '0 agreed, 0 approved after an edit, 0 differed, 1 not known yet',
      );
    }
    await expect(
      page.getByText('A late-step alert stays not known yet: there is nothing the team does'),
    ).toBeVisible();
    // The Orchestrator works on projects, so it has no spending per lead.
    await expect(page.getByRole('region', { name: 'Spending per lead' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'orchestrator-report-kinds', { element: kinds });

    await page.getByRole('link', { name: 'Suggestions to review' }).click();
    await expect(
      page.getByRole('heading', {
        name: 'Project follow-up: suggestions to review',
        level: 1,
      }),
    ).toBeVisible();
    const sheet = page.getByTestId('shadow-review');
    await expect(sheet.getByRole('heading', { name: period })).toBeVisible();
    await expect(sheet.getByText('3 of 3 suggestions in this period')).toBeVisible();
    const items = sheet
      .getByRole('list', { name: 'Suggestions, oldest first' })
      .getByRole('listitem')
      .filter({ hasText: 'Compared with the team' });
    await expect(items).toHaveCount(3);
    await expect(items.nth(0)).toContainText(`By ${PHASE6_REPORTS.crew}`);
    await expect(items.nth(0)).toContainText('Agreed');
    await expect(items.nth(1)).toContainText('Ask the customer for the papers of');
    await expect(items.nth(1)).toContainText('Not known yet');
    await expect(items.nth(2)).toContainText("Tell the project's owner that");
    await expect(sheet.getByRole('link', { name: 'Open the project' }).first()).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'orchestrator-review', { element: sheet });
  });

  test('says what is wrong with a period it cannot show', async ({ page }) => {
    await page.goto(
      `/admin/agents/sizing?company=${String(PHASE6_REPORTS.company.entityId)}&from=${PHASE6_REPORTS.toIso}&to=${PHASE6_REPORTS.fromIso}`,
    );
    await expect(page.getByText('The end date is before the start date.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Suggestions by kind' })).toHaveCount(0);
  });
});
