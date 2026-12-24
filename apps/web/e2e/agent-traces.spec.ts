import { AGENT_TRACES } from './agent-traces-fixtures';
import {
  expect,
  expectNoAxeViolations,
  rowOf,
  showCompany,
  signedInAs,
  snap,
  tableOrCards,
  test,
} from './support/fixtures';

// G6 the traces an Executive reads (docs/runs/phase6/g6-phase6-exit.md point 10). The seed records
// one run of the Sizing & Quote agent in the snapshot company through the agent runtime, with a
// recorded model answer its checks refused (`setup/agent-traces.ts`); no journey writes there, so
// the list filtered to that agent and ending shows the seed's run alone. The Executive finds it
// from Admin › Agents and reads what the agent gave the AI, its phone number masked, and what the
// AI answered. A General Manager, who holds the agent switches but not the audit trail with the
// autonomy, sees no link and cannot open either address.

const NOT_FOUND = /^We couldn[’']t find this screen$/;

test.describe('the agents’ runs, as an Executive', () => {
  test.use(signedInAs('executive'));

  test('finds the refused run and reads its masked question and the answer', async ({ page }) => {
    await page.goto('/admin/agents');
    await showCompany(page, AGENT_TRACES.company.name);
    await page.getByRole('link', { name: 'Runs', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Assistant runs', level: 1 })).toBeVisible();
    await expect(
      page.getByText(
        `Each time an assistant worked for ${AGENT_TRACES.company.name} in the last 30 days`,
      ),
    ).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Assistant' })
      .getByRole('link', { name: 'Draft quotes', exact: true })
      .click();
    await expect(
      page
        .getByRole('navigation', { name: 'Assistant' })
        .getByRole('link', { name: 'Draft quotes', exact: true }),
    ).toHaveAttribute('aria-current', 'true');
    await page
      .getByRole('navigation', { name: 'How it ended' })
      .getByRole('link', { name: 'Refused by the checks', exact: true })
      .click();
    await expect(
      page
        .getByRole('navigation', { name: 'How it ended' })
        .getByRole('link', { name: 'Refused by the checks', exact: true }),
    ).toHaveAttribute('aria-current', 'true');
    const runs = tableOrCards(page, 'Assistant runs, newest first');
    const run = rowOf(runs, 'It gave a quantity outside what the sizing allows');
    await expect(run).toHaveCount(1);
    await expect(run).toContainText('Make a draft quote from a sizing');
    await expect(page.getByText('Read only')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'agent-runs', { element: page.locator('main') });

    await run.getByRole('link', { name: 'Read', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'What the assistant read and wrote', level: 1 }),
    ).toBeVisible();
    const run1 = page.getByRole('region', { name: 'The run' });
    await expect(run1).toContainText('Draft quotes');
    await expect(run1).toContainText('Refused by the checks');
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

    await page.getByRole('link', { name: 'Back to the runs' }).click();
    await expect(page.getByRole('heading', { name: 'Assistant runs', level: 1 })).toBeVisible();
  });
});

test.describe('the agents’ runs, as a General Manager', () => {
  test.use(signedInAs('gm'));

  test('shows no link to the runs and refuses both addresses', async ({ page }) => {
    await page.goto('/admin/agents');
    await expect(page.getByRole('heading', { name: 'Assistants', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Runs', exact: true })).toHaveCount(0);
    for (const address of [
      '/admin/agents/runs',
      '/admin/agents/runs/01a6c0de-0000-7000-8000-0000000001ff?company=1',
    ]) {
      await page.goto(address);
      await expect(page.getByRole('heading', { name: NOT_FOUND })).toBeVisible();
    }
  });
});
