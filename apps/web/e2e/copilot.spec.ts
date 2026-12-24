import type { CopilotPanelDto } from '@shakti/contracts';
import type { Locator, Page } from '@playwright/test';
import { COPILOT_JOURNEY, COPILOT_LEADS } from './copilot-fixtures';
import { CONVERTING_LEADS, converterKey, type ConvertingLead } from './converting-fixtures';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { heldSends } from './support/held-sends';
import { signInThroughScreens } from './support/sign-in';
import { emailFor, QUOTE_JOURNEY_COMPANY, type ProjectName } from './support/users';
import { serverAnswer } from './support/server-answer';

// A2 Caller Co-pilot (docs/03-roadmap-appendix/phase2.md §7.3, PRD TEL-03 and AI-04): the
// tele-caller opens the project's seeded lead in the Cold Caller workspace (`e2e/setup/copilot.ts`)
// and reads the Co-pilot's brief and the summary of her last call, whose suggested outcome is
// marked among the outcomes and not saved; A approves the first suggestion and R rejects the next,
// and a new brief is asked for. The Lead Converter sees the same panel on Converting. The
// Executive reads the Co-pilot report: the summaries written in Shadow, beside what was saved.

/** Another of the tele-caller's leads: the one of the next project. */
const OTHER_PROJECT: Record<ProjectName, ProjectName> = {
  'desktop-light': 'desktop-dark',
  'desktop-dark': 'phone',
  phone: 'desktop-light',
};

const panel = (page: Page) => page.getByRole('region', { name: 'Co-pilot' });

// In order, one test after the other: the report counts what the callers did with the
// suggestions, and the tele-caller's journey approves one and rejects another, so the report's
// picture is the same only when it always comes after that journey.
test.describe.configure({ mode: 'serial' });

/** Finds a lead through the workspace's search; answers the hit that opens it. */
async function searchFor(page: Page, name: string): Promise<Locator> {
  const search = await hydrated(page.getByRole('searchbox', { name: /Find a lead/ }));
  await search.fill(name);
  await search.press('Enter');
  const hit = page.getByRole('list', { name: 'Leads found' }).getByRole('button').first();
  await expect(hit).toContainText(name);
  return hit;
}

/** Opens a lead in the Cold Caller workspace through its search; the workspace has the keyboard. */
async function openInWorkspace(page: Page, name: string): Promise<void> {
  await page.goto('/calling');
  await expect(page.getByRole('heading', { name: 'Calling', level: 1 })).toBeVisible();
  const hit = await searchFor(page, name);
  await hit.focus();
  await page.keyboard.press('Enter');
  const heading = page.getByRole('heading', { name, level: 2 });
  await expect(heading).toBeVisible();
  await expect(heading).toBeFocused();
}

test.describe('the Caller Co-pilot as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));
  // The journey decides on its seeded suggestions once, so a retry can only fail.
  test.describe.configure({ retries: 0 });

  test('shows the brief and the call summary, marks the outcome, and A and R decide', async ({
    page,
  }) => {
    const sends = await heldSends(page, '/calling');
    await openInWorkspace(page, COPILOT_LEADS[projectName()]);
    const copilot = panel(page);
    await expect(copilot.getByText(COPILOT_JOURNEY.brief)).toBeVisible();
    await expect(copilot.getByText(COPILOT_JOURNEY.summary)).toBeVisible();
    // Heard on the call, in the summary and in the suggestion to record it.
    await expect(copilot.getByText('Pump depth (feet)')).toHaveCount(2);
    await expect(
      copilot.getByText(/^Suggested outcome: .+\. It is marked in the outcomes/),
    ).toBeVisible();

    // The suggested outcome is marked among the outcomes, and nothing is saved.
    const marked = page.getByText(
      'The highlighted outcome is the one the Co-pilot suggests. You choose.',
    );
    await expect(marked).toBeVisible();
    const noteId = await marked.getAttribute('id');
    if (noteId === null) throw new Error('the note has an id');
    await expect(
      page
        .getByRole('region', { name: 'How did the call go?' })
        .locator(`[aria-describedby="${noteId}"]`),
    ).toHaveCount(1);
    await expect(page.getByText(/Tries without an answer/)).toHaveCount(0);

    const suggestions = copilot.getByRole('listitem');
    await expect(suggestions).toHaveCount(2);
    await expect(copilot.getByText('Add a follow-up task')).toBeVisible();
    await expect(copilot.getByText(COPILOT_JOURNEY.followUp)).toBeVisible();
    await expect(copilot.getByText('Record details the customer gave')).toBeVisible();
    await expectNoAxeViolations(page);
    // The panel alone: the queue beside it lists other journeys' leads, whose names end in random
    // digits, and the lead's history shows today's times.
    await snap(page, 'copilot-panel', {
      element: copilot,
      mask: [copilot.getByText(/^Phone ending /)],
    });

    // Another lead is on its way: neither key decides on the lead being left, and the buttons are
    // off. It does not load, so the panel takes its keys back.
    const buttons = copilot.getByRole('button', { name: /^(Approve|Reject|Ask for a brief)/ });
    const toOther = await searchFor(page, COPILOT_LEADS[OTHER_PROJECT[projectName()]]);
    await expect(copilot.locator('button:enabled')).toHaveCount(5);
    sends.holdOtherLeads();
    await toOther.focus();
    await page.keyboard.press('Enter');
    await sends.held();
    await expect(buttons).toHaveCount(5);
    await expect(copilot.locator('button:enabled')).toHaveCount(0);
    await page.keyboard.press('a');
    await page.keyboard.press('r');
    await sends.drop();
    await expect(copilot.locator('button:enabled')).toHaveCount(5);
    await expect(suggestions).toHaveCount(2);

    // A approves the first suggestion (the follow-up), R rejects the next (the facts).
    await page.locator('body').press('a');
    await expect(page.getByText('Approved. The suggestion has been carried out.')).toBeVisible();
    await expect(suggestions).toHaveCount(1);
    await expect(copilot.getByText(COPILOT_JOURNEY.followUp)).toHaveCount(0);
    await page.locator('body').press('r');
    await expect(page.getByText('Rejected. Nothing was changed.')).toBeVisible();
    await expect(copilot.getByText('No suggestions are waiting.')).toBeVisible();
    // The page sends one thing after another, so a key taken on the lead being left would have been
    // sent before these two.
    expect(sends.decisions()).toHaveLength(2);

    // The brief is two hours old, so a new one may be asked for, once.
    const ask = copilot.getByRole('button', { name: 'Ask for a brief' });
    await expect(ask).toBeEnabled();
    await ask.click();
    await expect(page.getByText('The Co-pilot is writing a brief.', { exact: true })).toBeVisible();
    await expect(ask).toBeDisabled();
    await expectNoAxeViolations(page);
  });
});

test.describe('the Caller Co-pilot as a Lead Converter', () => {
  test('shows its panel beside the calls of a lead on Converting', async ({ page }) => {
    await signInThroughScreens(page, emailFor(converterKey(projectName())));
    await page.goto('/converting');
    const name = CONVERTING_LEADS.held.name;
    await page
      .getByRole('region', { name: 'Your leads' })
      .getByRole('button', { name: new RegExp(name) })
      .click();
    await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
    const copilot = panel(page);
    await expect(copilot.getByRole('heading', { name: 'Before you call' })).toBeVisible();
    await expect(copilot.getByText('No summary of a recorded call yet.')).toBeVisible();
    await expect(copilot.getByText('No suggestions are waiting.')).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('decides nothing on the lead being left while another is on its way', async ({ page }) => {
    // The seed gives the converter's leads no suggestion, since one would show in other journeys'
    // pictures: the panel's answer is given one here, which the server does not know. The approval
    // stops here too.
    const item = {
      id: '01990000-0000-7000-8000-00000000c0a1',
      entityId: QUOTE_JOURNEY_COMPANY.entityId,
      kind: 'agent_suggestion',
      agent: 'agent:copilot',
      actionType: 'crm.task.create',
      autonomy: 'needs_approval',
      subjectType: 'opportunity',
      subjectId: '01990000-0000-7000-8000-00000000c0a2',
      subjectName: null,
      accountId: null,
      assigneeId: null,
      refusalReason: null,
      visitEnded: false,
      project: null,
      summary: [],
      fields: [{ name: 'title', kind: 'text', value: COPILOT_JOURNEY.followUp, maxLength: 200 }],
      segment: null,
      note: null,
      consentChannel: null,
      answers: null,
      createdAt: new Date().toISOString(),
    } satisfies CopilotPanelDto['suggestions'][number];
    await signInThroughScreens(page, emailFor(converterKey(projectName())));
    await page.route('**/converting*', async (route) => {
      const body = route.request().method() === 'POST' ? (route.request().postData() ?? '') : '';
      if (body.includes(item.id)) return route.abort();
      if (!body.includes('"opportunityId"')) return route.fallback();
      const response = await serverAnswer(route);
      const answer = await response.text();
      return route.fulfill({
        response,
        body: answer.replace('"suggestions":[]', `"suggestions":[${JSON.stringify(item)}]`),
      });
    });
    const sends = await heldSends(page, '/converting');
    await page.goto('/converting');
    const lead = (key: ConvertingLead) =>
      page
        .getByRole('region', { name: 'Your leads' })
        .getByRole('button', { name: new RegExp(CONVERTING_LEADS[key].name) });
    const heading = (key: ConvertingLead) =>
      page.getByRole('heading', { name: CONVERTING_LEADS[key].name, level: 2 });
    await (await hydrated(lead('held'))).click();
    await expect(heading('held')).toBeFocused();
    const copilot = panel(page);
    const enabled = copilot.locator('button:enabled');
    await expect(copilot.getByText(COPILOT_JOURNEY.followUp)).toBeVisible();
    await expect(copilot.getByRole('button', { name: /^Approve/ })).toBeEnabled();

    sends.holdOtherLeads();
    await lead('expiring').click();
    await sends.held();
    await expect(heading('held')).toBeVisible();
    await expect(copilot.getByRole('button', { name: /^(Approve|Reject)/ })).toHaveCount(2);
    await expect(enabled).toHaveCount(0);
    await page.keyboard.press('a');
    await page.keyboard.press('r');
    await sends.drop();

    // The other lead did not load: the keys are the open lead's again. A key taken before would
    // have been sent before this one.
    await expect(copilot.getByRole('button', { name: /^Approve/ })).toBeEnabled();
    await page.keyboard.press('a');
    await expect.poll(() => sends.decisions().length).toBeGreaterThan(0);
    await expect(copilot.getByRole('alert')).toBeVisible();
    expect(sends.decisions()).toHaveLength(1);
    await expectNoAxeViolations(page);
  });
});

test.describe('the Co-pilot report as an Executive', () => {
  test.use(signedInAs('executive'));

  test('shows the summaries callers did not see, beside what they saved', async ({ page }) => {
    await page.goto('/admin/agents');
    await showCompany(page, 'Shakti Supreme');
    await page.getByRole('link', { name: 'Co-pilot report' }).click();
    await expect(
      page.getByRole('heading', { name: 'What the Co-pilot suggested', level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'How often callers agreed' })).toBeVisible();
    // The seed's summaries written under Needs approval were seen by the callers: left out.
    await expect(
      page.getByText(
        /summar(y|ies) whose suggestions (the caller|callers) saw (is|are) not counted/,
      ),
    ).toBeVisible();
    const grid = dataGrid(page, 'Call summaries, newest first');
    // The seed's summary in Shadow of this project's lead (the newest, should a database hold an
    // earlier run's too).
    const row = grid
      .getByRole('row')
      .or(grid.getByRole('listitem'))
      .filter({ hasText: COPILOT_LEADS[projectName()] })
      .filter({ hasText: 'Pump depth (feet): 150' })
      .first();
    await expect(row).toContainText('Not saved yet');
    await expect(row).toContainText('Not known yet');
    await expectNoAxeViolations(page);
    // The summaries alone, which only the seed writes: the counts of refused briefs and waiting
    // suggestions above them grow while other journeys assign leads in the company, so they are
    // read as text, never pictured. The summaries are days old, so their dates are masked.
    await snap(page, 'copilot-report', { element: grid, mask: [grid.locator('time')] });
  });
});
