import { AGENT_TRACES } from './agent-traces-fixtures';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  rowOf,
  showCompany,
  signedInAs,
  snap,
  tableOrCards,
  test,
} from './support/fixtures';
import { companyBox } from './support/assistants';
import { expectAllInSight } from './support/in-sight';
import { pickMore } from './support/more';

// G6 the traces an Executive reads (docs/runs/phase6/g6-phase6-exit.md point 10). The seed records
// one run of the Sizing & Quote agent in the snapshot company through the agent runtime, with a
// recorded model answer its checks refused (`setup/agent-traces.ts`); no journey writes there, so
// the list filtered to that agent and ending shows the seed's run alone. The Executive finds it
// from Admin › Agents and reads what the agent gave the AI, its phone number masked, and what the
// AI answered. A General Manager, who holds the agent switches but not the audit trail with the
// autonomy, sees no link and cannot open any of the addresses.

const NOT_FOUND = /^We couldn[’']t find this screen$/;

test.describe('the agents’ runs, as an Executive', () => {
  test.use(signedInAs('executive'));

  test('finds the refused run and reads its masked question and the answer', async ({ page }) => {
    await page.goto('/admin/agents');
    await showCompany(page, AGENT_TRACES.company.name);
    await pickMore(page, 'More for the assistants', 'What they did');
    await expect(
      page.getByRole('heading', { name: 'What the assistants did', level: 1 }),
    ).toBeVisible();
    // The list is of the company chosen at the top, and each choice applies at once.
    await expect(companyBox(page)).toHaveCount(0);
    await page.getByLabel('Assistant', { exact: true }).selectOption({ label: 'Draft quotes' });
    await expect(page).toHaveURL(/agent=/);
    await page
      .getByLabel('How it ended', { exact: true })
      .selectOption({ label: 'Refused by the checks' });
    await expect(page).toHaveURL(/outcome=filtered/);
    const runs = tableOrCards(page, 'What was done, newest first');
    const run = rowOf(runs, 'It gave a quantity outside what the sizing allows');
    await expect(run).toHaveCount(1);
    await expect(run).toContainText('Make a draft quote from a sizing');
    // Both choices and the way to clear them, on the smallest phone too.
    const filters = page.getByRole('search');
    await expect(filters.getByRole('button', { name: 'Clear them' })).toBeVisible();
    await expectAllInSight(page, filters);
    await expectNoAxeViolations(page);
    await snap(page, 'agent-runs', { element: page.locator('main') });

    await run.getByRole('link').click();
    // The page is named by what was done.
    await expect(
      page.getByRole('heading', { name: 'Make a draft quote from a sizing', level: 1 }),
    ).toBeVisible();
    // Why it ended as it did, in one sentence, over what it was for.
    await expect(
      page.getByText(
        'The checks refused it, and nothing was done. It gave a quantity outside what the sizing allows.',
      ),
    ).toBeVisible();
    await expect(page.locator('main')).toContainText('Draft quotes');
    // The texts themselves are folded until someone needs them.
    await expect(page.getByText('Question 1')).toBeHidden();
    await (await hydrated(page.getByText('The full text', { exact: true }))).click();
    const calls = page.getByRole('list', { name: 'What the AI was asked, in order' });
    await expect(calls.getByRole('listitem')).toHaveCount(1);
    await expect(calls).toContainText('Question 1');
    await expect(calls).toContainText(AGENT_TRACES.masked);
    await expect(calls).toContainText(AGENT_TRACES.answer);
    // Never unmasked, and the fixed instructions are left out.
    await expect(page.locator('main')).not.toContainText(AGENT_TRACES.phoneDigits);
    await expect(page.locator('main')).not.toContainText(AGENT_TRACES.system);
    await expect(
      page.getByText('Identity numbers and phone numbers were hidden before the AI saw them'),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'agent-run-trace', { element: page.locator('main') });

    await page.getByRole('link', { name: 'What it did', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Draft quotes', level: 1 })).toBeVisible();
  });
});

test.describe('the agents’ runs, as a General Manager', () => {
  test.use(signedInAs('gm'));

  test('shows no link to the runs and refuses their addresses', async ({ page }) => {
    await page.goto('/admin/agents');
    await expect(page.getByRole('heading', { name: 'Assistants', level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'More for the assistants' })).toHaveCount(0);
    for (const address of [
      '/admin/agents/draft-quotes?view=runs',
      '/admin/agents/runs',
      '/admin/agents/runs/01a6c0de-0000-7000-8000-0000000001ff?company=1',
    ]) {
      await page.goto(address);
      await expect(page.getByRole('heading', { name: NOT_FOUND })).toBeVisible();
    }
  });
});
