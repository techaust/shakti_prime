import { type Locator, type Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  openVoice,
  projectName,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import {
  EDITED_NOTE,
  INBOX_SUGGESTIONS,
  KILL_SWITCH,
  SNAPSHOT_COMPANY,
  SNAPSHOT_SUGGESTIONS,
} from './support/users';

// The Agent Inbox and Admin › Agents (docs/03-roadmap-appendix/phase1.md §7.1). The seed's stand-in agent
// (setup/stand-in-agent.ts) files suggestions through the real runtime; here a person approves,
// edits or rejects them, and the command runs as that person.

const INBOX = 'Suggestions waiting for a decision';
const AGENTS = 'Agents and their settings';

/** The card of one suggestion, by the note it carries. */
function suggestion(page: Page, note: string) {
  return page.getByRole('listitem').filter({ hasText: note });
}

/**
 * Whether a select box cuts its chosen option's label short: the label, set in the box's own font,
 * is wider than the room between the box's paddings (the right one holds the arrow).
 */
function cutShort(box: Locator): Promise<boolean> {
  return box.evaluate((element) => {
    const select = element as HTMLSelectElement;
    const style = getComputedStyle(select);
    const context = document.createElement('canvas').getContext('2d');
    if (context === null) return true;
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const label = select.selectedOptions[0]?.text ?? '';
    const room =
      select.clientWidth -
      Number.parseFloat(style.paddingLeft) -
      Number.parseFloat(style.paddingRight);
    return context.measureText(label).width > room;
  });
}

/** How many tasks with this note the customer's page lists. */
async function tasksWithNote(page: Page, note: string): Promise<number> {
  // The tasks stand under what is open, and only while there are any.
  await page.getByRole('heading', { name: /open$/, level: 2 }).waitFor();
  return page.getByText(`: ${note}`, { exact: false }).count();
}

test.describe('as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('approving a suggestion with the keyboard adds the follow-up as the caller', async ({
    page,
  }) => {
    const note = INBOX_SUGGESTIONS[projectName()].approve;
    await page.goto('/inbox');
    await expect(page.getByRole('heading', { name: 'Agent Inbox', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Agent Inbox, \d+ waiting$/ })).toBeVisible();
    const card = suggestion(page, note);
    await expect(card.getByText('Caller Co-pilot suggests')).toBeVisible();
    await expect(card.getByRole('heading', { name: 'Add a follow-up task' })).toBeVisible();
    // What the task would be, read-only: who it is for and its kind.
    await expect(card.getByText('Task for')).toBeVisible();
    await expect(card.getByText('Neha Saini')).toBeVisible();
    await expect(card.getByText('Follow up', { exact: true })).toBeVisible();

    // The customer's page before: how many tasks carry the note.
    const customer = card.getByRole('link', { name: 'Open customer' });
    const href = await customer.getAttribute('href');
    if (href === null) throw new Error('the suggestion links to its customer');
    const account = await page.context().newPage();
    await account.goto(href);
    const before = await tasksWithNote(account, note);

    // Keyboard first: focus the card, and A asks. Cancel holds the keyboard, so a second A, or
    // Escape, decides nothing (WCAG 2.2, 2.1.4).
    await (await hydrated(card)).focus();
    await page.keyboard.press('a');
    const question = page.getByRole('dialog', { name: 'Approve this suggestion?' });
    await expect(question.getByRole('button', { name: 'Cancel' })).toBeFocused();
    // This suggestion and no other: the list holds several of the same kind for this customer.
    await expect(question).toContainText('Add a follow-up task. For Kavita Saini.');
    await expect(question).toContainText(note);
    await expectNoAxeViolations(page);
    await page.keyboard.press('a');
    await expect(question).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    await expect(card).toBeFocused();
    // R asks about rejecting, as A does about approving.
    await page.keyboard.press('r');
    await expect(page.getByRole('dialog', { name: 'Reject this suggestion?' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(card).toBeFocused();
    await page.keyboard.press('a');
    await question.getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByText('Approved. The suggestion has been carried out.')).toBeVisible();
    await expect(card).toHaveCount(0);

    // The task is the caller's own, made by the approval.
    await account.reload();
    await expect.poll(() => tasksWithNote(account, note)).toBe(before + 1);
    await expect(
      account.getByText(note).first().locator('..').getByText('For Neha Saini'),
    ).toBeVisible();
    await account.close();
  });

  test('editing a suggestion changes it before it runs', async ({ page }) => {
    const note = INBOX_SUGGESTIONS[projectName()].edit;
    await page.goto('/inbox');
    const card = suggestion(page, note);
    await card.getByRole('button', { name: 'Edit' }).click();
    const dialog = page.getByRole('dialog', { name: 'Change before approving' });
    await expect(dialog).toBeVisible();
    await expectNoAxeViolations(page);
    await dialog.getByLabel('Note on the task').fill(EDITED_NOTE);
    await dialog.getByRole('button', { name: 'Approve with changes' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('Approved. The suggestion has been carried out.')).toBeVisible();
    await expect(card).toHaveCount(0);
  });
});

test.describe('as a tele-caller, a suggestion to act on herself', () => {
  test.use(signedInAs('teleCaller'));

  test('a Suggest item opens the customer or is dismissed, and never runs from the inbox', async ({
    page,
  }) => {
    const note = INBOX_SUGGESTIONS[projectName()].dismiss;
    await page.goto('/inbox');
    const card = suggestion(page, note);
    await expect(card.getByText('For you to act on yourself.', { exact: false })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Approve' })).toHaveCount(0);
    await expect(card.getByRole('link', { name: 'Open customer' })).toBeVisible();
    // Every server action the page sends from here on: A must send none, D only the dismissal.
    const sent: string[] = [];
    page.on('request', (request) => {
      const action = request.headers()['next-action'];
      if (request.method() === 'POST' && action !== undefined) sent.push(action);
    });
    await (await hydrated(card)).focus();
    await page.keyboard.press('a');
    await expect(card).toHaveCount(1);
    await page.keyboard.press('d');
    const question = page.getByRole('dialog', { name: 'Dismiss this suggestion?' });
    await expect(question).toContainText('For Kavita Saini.');
    await expect(question).toContainText(note);
    expect(sent).toHaveLength(0);
    await question.getByRole('button', { name: 'Dismiss' }).click();
    await expect(page.getByText('Dismissed. Nothing was changed.')).toBeVisible();
    await expect(card).toHaveCount(0);
    expect(sent).toHaveLength(1);
  });
});

test.describe('as the snapshot caller', () => {
  test.use(signedInAs('snapshotCaller'));

  // The snapshot company holds two suggestions the seed files afresh and no journey decides, so
  // the screenshot shows the same cards every run; times are masked.
  test('the inbox lists the suggestions with what they would do', async ({ page }) => {
    await page.goto('/inbox');
    const list = page.getByRole('list', { name: INBOX });
    for (const s of SNAPSHOT_SUGGESTIONS) {
      await expect(list.getByText(s.title)).toBeVisible();
    }
    await expect(
      page.getByText('Keys: J and K move between suggestions.', { exact: false }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'agent-inbox');
  });
});

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('the agents screen shows each agent with its switch, autonomy and limit', async ({
    page,
  }) => {
    await page.goto('/admin/agents');
    await expect(page.getByRole('heading', { name: 'Agents', level: 1 })).toBeVisible();
    await showCompany(page, SNAPSHOT_COMPANY.name);
    const grid = dataGrid(page, AGENTS);
    await expect(grid.getByText('Caller Co-pilot', { exact: true })).toBeVisible();
    // The journeys' server runs the stand-in AI service (`AI_TRANSPORT=fake`), so the screen does
    // not say the service is missing.
    await expect(
      page.getByText('The AI service is not connected yet, so agents make no calls.', {
        exact: false,
      }),
    ).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'What Caller Co-pilot may do' })).toBeVisible();
    // On a wide screen each action's autonomy box shows the whole of its chosen setting, the
    // longest being "As set for the agent for the group: …".
    if (projectName() !== 'phone') {
      const boxes = await page.getByRole('combobox', { name: /^Autonomy of .+ for / }).all();
      expect(boxes.length).toBeGreaterThan(0);
      for (const box of boxes) expect(await cutShort(box)).toBe(false);
    }
    // One company's voice spend leaves out talks across several, and says so.
    await expect(
      page.getByText('Talks across several companies are counted only under All companies.'),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'admin-agents');
  });

  test('a stopped agent’s suggestion cannot be approved until it may run again', async ({
    page,
  }) => {
    // The switch reaches every project's run, so one project alone works it.
    test.skip(projectName() !== KILL_SWITCH.project, 'one project works the kill switch');
    await page.goto('/admin/agents');
    await showCompany(page, KILL_SWITCH.company.name);
    const grid = dataGrid(page, AGENTS);
    await grid.getByRole('button', { name: 'Stop Caller Co-pilot' }).click();
    await expect(page.getByText('Caller Co-pilot is stopped.')).toBeVisible();
    await expect(grid.getByRole('button', { name: 'Let it run: Caller Co-pilot' })).toBeVisible();

    try {
      await page.goto('/inbox');
      const card = suggestion(page, KILL_SWITCH.title);
      await card.getByRole('button', { name: 'Approve' }).click();
      await expect(
        page.getByText('This agent is stopped, so its suggestions cannot be approved now.', {
          exact: false,
        }),
      ).toBeVisible();
      await expect(card).toHaveCount(1);
    } finally {
      await page.goto('/admin/agents');
      await showCompany(page, KILL_SWITCH.company.name);
      await dataGrid(page, AGENTS)
        .getByRole('button', { name: 'Let it run: Caller Co-pilot' })
        .click();
      await expect(page.getByText('Caller Co-pilot may run again.')).toBeVisible();
    }

    // Running again, the same suggestion goes through, as the Executive.
    await page.goto('/inbox');
    const card = suggestion(page, KILL_SWITCH.title);
    await card.getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByText('Approved. The suggestion has been carried out.')).toBeVisible();
    await expect(card).toHaveCount(0);
  });

  test('Talk to Shakti is stopped for everyone and started again', async ({ page, context }) => {
    // The switch is the whole group's, so one project alone works it, and it stays on for one page
    // load only: the talks' journeys may run beside this one (`openVoice`).
    test.skip(projectName() !== KILL_SWITCH.project, 'one project works the stop switch');
    await page.goto('/admin/agents');
    const voice = page.getByRole('region', { name: 'Talk to Shakti' });
    await expect(voice.getByText(/^Spent today: ₹[\d,.]+ in \d+ talks?\./)).toBeVisible();
    await (await hydrated(voice.getByRole('button', { name: 'Stop new talks' }))).click();
    await expect(voice.getByText('New talks are stopped for everyone.')).toBeVisible();
    const stopped = await context.newPage();
    try {
      await Promise.all([stopped.goto('/voice'), expectNoAxeViolations(page)]);
    } finally {
      await voice.getByRole('button', { name: 'Let talks start' }).click();
      await expect(voice.getByText('New talks may start.')).toBeVisible();
    }
    // The page as it was served while talks were stopped.
    await expect(
      stopped.getByText('Talking to Shakti is stopped for everyone right now.'),
    ).toBeVisible();
    await expect(stopped.getByRole('button', { name: 'Start talking' })).toHaveCount(0);
    await expect(stopped.getByRole('region', { name: 'Type your question instead' })).toBeVisible();
    await expectNoAxeViolations(stopped);
    await openVoice(stopped);
  });
});

test.describe('as a General Manager', () => {
  test.use(signedInAs('gm'));

  test('a GM sees the switches but not the autonomy or the limits', async ({ page }) => {
    await page.goto('/admin/agents');
    await expect(page.getByRole('heading', { name: 'Agents', level: 1 })).toBeVisible();
    await expect(
      page.getByText('Only an Executive changes autonomy and spending limits.'),
    ).toBeVisible();
    await expect(page.getByRole('combobox', { name: /^Autonomy of / })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Stop Caller Co-pilot' })).toBeVisible();
    // What talks cost is theirs to read; the group's stop switch is the Executive's.
    const voice = page.getByRole('region', { name: 'Talk to Shakti' });
    await expect(voice.getByText(/^Spent today: /)).toBeVisible();
    await expect(
      voice.getByText('Only an Executive stops talks or lets them start again.'),
    ).toBeVisible();
    await expect(voice.getByRole('button')).toHaveCount(0);
  });
});

test.describe('as an accountant', () => {
  test.use(signedInAs('accounts'));

  test('the agents screen is not one the role may open', async ({ page }) => {
    await page.goto('/admin/agents');
    await expect(
      page
        .getByRole('heading', { name: 'We couldn’t find this screen' })
        .or(page.getByRole('heading', { name: "We couldn't find this screen" })),
    ).toBeVisible();
  });
});
