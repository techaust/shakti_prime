import { type Locator, type Page } from '@playwright/test';
import {
  accountButton,
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  openVoice,
  projectName,
  rowOf,
  showCompany,
  signedInAs,
  snap,
  tableOrCards,
  test,
} from './support/fixtures';
import { inboxRow, openInbox, openItem, openSuggestion, tenSeconds } from './support/inbox';
import { signInThroughScreens } from './support/sign-in';
import {
  EDITED_NOTE,
  emailFor,
  INBOX_SUGGESTIONS,
  KILL_SWITCH,
  SNAPSHOT_COMPANY,
  SNAPSHOT_SUGGESTIONS,
} from './support/users';

// The Agent Inbox and Admin › Agents (docs/03-roadmap-appendix/phase1.md §7.1). The seed's stand-in agent
// (setup/stand-in-agent.ts) files suggestions through the real runtime; here a person carries out,
// changes or leaves them, and the command runs as that person once its ten seconds are over.

const AGENTS = 'Agents and their settings';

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

  test('answers with the keyboard, takes it back, and answers again: the task is hers', async ({
    page,
  }) => {
    const note = INBOX_SUGGESTIONS[projectName()].approve;
    await openInbox(page);
    await expect(page.getByRole('link', { name: /^Agent Inbox, \d+ waiting$/ })).toBeVisible();
    const row = inboxRow(page, note);
    await expect(row).toBeVisible();

    // The customer's page before: how many tasks carry the note.
    const item = await openSuggestion(page, note, 'Call to Kavita Saini');
    await expect(item.getByText('Caller Co-pilot suggests this.', { exact: false })).toBeVisible();
    await expect(item.getByText('Neha Saini')).toBeVisible();
    await expect(item.getByText('Follow up', { exact: true })).toBeVisible();
    const href = await item.getByRole('link', { name: 'Open customer' }).getAttribute('href');
    if (href === null) throw new Error('the suggestion links to its customer');
    const account = await page.context().newPage();
    await account.goto(href);
    const before = await tasksWithNote(account, note);

    // A asks, and a second A, R or Escape decides nothing (WCAG 2.2, 2.1.4).
    await expect(item).toBeFocused();
    await page.keyboard.press('a');
    const question = page.getByRole('dialog', { name: 'Add task?' });
    await expect(question).toContainText('Kavita Saini');
    await expect(question).toContainText(note);
    await expectNoAxeViolations(page);
    await page.keyboard.press('a');
    await page.keyboard.press('r');
    await expect(question).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    // R asks about leaving it, as A does about carrying it out.
    await page.keyboard.press('r');
    const leaving = page.getByRole('dialog', { name: 'Do not add?' });
    await expect(leaving).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(leaving).toHaveCount(0);
    await expect(item).toBeFocused();

    // Carried out: it says when it goes, and Undo brings the suggestion back as it was.
    await page.keyboard.press('a');
    await question.getByRole('button', { name: 'Add task' }).click();
    const notice = page.getByText(/^The task is added in \d+ seconds?$/);
    await expect(notice.filter({ visible: true })).toBeVisible();
    await expect(row).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(notice.filter({ visible: true })).toHaveCount(0);
    await expect(openItem(page, 'Call to Kavita Saini')).toContainText('Kavita Saini');
    await account.reload();
    expect(await tasksWithNote(account, note)).toBe(before);

    await page.keyboard.press('a');
    await question.getByRole('button', { name: 'Add task' }).click();
    await tenSeconds(page);
    await expect(page.getByText('The task is added.', { exact: true })).toBeVisible();

    // The task is the caller's own, made by her answer, which Decided keeps.
    await account.reload();
    await expect.poll(() => tasksWithNote(account, note)).toBe(before + 1);
    await expect(
      account.getByText(note).first().locator('..').getByText('For Neha Saini'),
    ).toBeVisible();
    await account.close();
    await page.goto('/inbox?view=decided');
    const decided = rowOf(tableOrCards(page, 'What was decided'), 'Call to Kavita Saini')
      // Her other journeys decide calls to the same customer at the same time.
      .filter({ hasText: /Added(?! with changes)/ })
      .first();
    await expect(decided).toBeVisible();
    await expect(decided).toContainText('You');
    await expectNoAxeViolations(page);
    // The list also holds what the other journeys decide beside this one, so only its row is pictured.
    await snap(page, 'agent-inbox-decided', {
      element: decided,
      mask: [page.locator('main time')],
    });
  });

  test('changes the words where they stand, also with no signal; leaving the page sends the answer', async ({
    page,
  }) => {
    const note = INBOX_SUGGESTIONS[projectName()].edit;
    await openInbox(page);
    const item = await openSuggestion(page, note, 'Call to Kavita Saini');
    await item.getByLabel('What to do').fill(EDITED_NOTE);
    // With no signal the answer comes back, on the same page and with her words.
    await page.context().setOffline(true);
    await item.getByRole('button', { name: 'Add task' }).click();
    await tenSeconds(page);
    const refused = page.getByText('This did not go through: Call to Kavita Saini');
    await expect(refused.filter({ visible: true })).toBeVisible();
    await page.context().setOffline(false);
    await page.getByRole('button', { name: 'Open it' }).click();
    await expect(item.getByLabel('What to do')).toHaveValue(EDITED_NOTE);
    // Pressed again it is the same answer, so nothing is added twice.
    await item.getByRole('button', { name: 'Add task' }).click();
    // Another suggestion has taken its place; what she typed goes with the answer.
    await expect(inboxRow(page, note)).toHaveCount(0);
    if (projectName() === 'phone')
      await page.getByRole('button', { name: 'Agent Inbox', exact: true }).click();
    await page.getByRole('link', { name: 'Decided' }).click();
    await expect(page.getByText('What was decided in the last 30 days.')).toBeVisible();
    const decided = rowOf(tableOrCards(page, 'What was decided'), 'Call to Kavita Saini');
    await expect(async () => {
      await page.reload();
      await expect(decided.filter({ hasText: 'Added with changes' }).first()).toBeVisible({
        timeout: 2_000,
      });
    }).toPass({ timeout: 30_000 });
  });
});

test.describe('as a tele-caller who leaves the inbox', () => {
  test('finds her words again, has her last answer sent before she signs out, and leaves no words behind', async ({
    page,
  }) => {
    // Her own sign-in, which she ends: the one the other journeys share stays as it is.
    test.setTimeout(90_000);
    const note = INBOX_SUGGESTIONS[projectName()].leave;
    const words = `${note}, and its branch`;
    await signInThroughScreens(page, emailFor('teleCaller'));
    await openInbox(page);
    const item = await openSuggestion(page, note, 'Call to Kavita Saini');
    await item.getByLabel('What to do').fill(words);

    // To the customer and back: she is asked, and her words are there again.
    const asked = page.getByRole('dialog', { name: 'Leave before you send it?' });
    await item.getByRole('link', { name: 'Open customer' }).click();
    await expect(asked).toContainText('What you changed in “Call to Kavita Saini” is not sent.');
    await expectNoAxeViolations(page);
    await asked.getByRole('button', { name: 'Keep editing' }).click();
    await expect(item.getByLabel('What to do')).toHaveValue(words);
    await item.getByRole('link', { name: 'Open customer' }).click();
    await asked.getByRole('button', { name: 'Leave' }).click();
    await expect(page.getByRole('heading', { name: 'Kavita Saini', level: 1 })).toBeVisible();
    await page.goBack();
    await expect(item.getByLabel('What to do')).toHaveValue(words);

    // With no signal the way out says what stays undone, and she may stay.
    const out = page.getByRole('menuitem', { name: 'Sign out' });
    await item.getByRole('button', { name: 'Add task' }).click();
    await (await accountButton(page)).click();
    await expect(out).toBeVisible();
    await page.context().setOffline(true);
    await out.click();
    const unsent = page.getByRole('dialog', { name: 'Leave before this is sent?' });
    await expect(unsent).toContainText('“Call to Kavita Saini” has not gone through.');
    await expectNoAxeViolations(page);
    await unsent.getByRole('button', { name: 'Keep editing' }).click();
    await page.context().setOffline(false);
    await page.getByRole('button', { name: 'Open it' }).click();
    await expect(item.getByLabel('What to do')).toHaveValue(words);

    // With it, the answer goes first and she is signed out after it, with no ten seconds between.
    await item.getByRole('button', { name: 'Add task' }).click();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
    await (await accountButton(page)).click();
    await out.click();
    await page.waitForURL('**/sign-in');
    expect(await page.evaluate(() => JSON.stringify(window.sessionStorage))).not.toContain(note);
    await signInThroughScreens(page, emailFor('teleCaller'));
    await page.goto('/inbox');
    await expect(page.getByRole('heading', { name: 'Agent Inbox', level: 1 })).toBeVisible();
    await expect(inboxRow(page, /Call|Kavita/).first()).toBeVisible();
    await expect(inboxRow(page, note)).toHaveCount(0);
  });
});

test.describe('as a tele-caller, a suggestion to act on herself', () => {
  test.use(signedInAs('teleCaller'));

  test('opens the customer or is marked as not needed, and never runs from the inbox', async ({
    page,
  }) => {
    const note = INBOX_SUGGESTIONS[projectName()].dismiss;
    await openInbox(page);
    const item = await openSuggestion(page, note, 'Call to Kavita Saini');
    await expect(
      item.getByText('The assistant may only suggest this kind of thing', { exact: false }),
    ).toBeVisible();
    await expect(item.getByRole('button', { name: 'Add task' })).toHaveCount(0);
    await expect(item.getByRole('link', { name: 'Open customer' })).toBeVisible();
    // Every server action the page sends from here on: A must send none, D only the answer.
    const sent: string[] = [];
    page.on('request', (request) => {
      const action = request.headers()['next-action'];
      if (request.method() === 'POST' && action !== undefined) sent.push(action);
    });
    await page.keyboard.press('a');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.keyboard.press('d');
    const question = page.getByRole('dialog', { name: 'Not needed?' });
    await expect(question).toContainText('Kavita Saini');
    await expect(question).toContainText(note);
    await question.getByRole('button', { name: 'Not needed' }).click();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
    expect(sent).toHaveLength(0);
    await tenSeconds(page);
    await expect.poll(() => sent.length).toBe(1);
    await expect(inboxRow(page, note)).toHaveCount(0);
  });
});

test.describe('as the snapshot caller', () => {
  test.use(signedInAs('snapshotCaller'));

  // The snapshot company holds two suggestions the seed files afresh and no journey decides, so
  // the pictures show the same rows every run; times are masked.
  test('reads the list beside the suggestion, and takes an answer back', async ({ page }) => {
    await openInbox(page);
    for (const s of SNAPSHOT_SUGGESTIONS) await expect(inboxRow(page, s.title)).toBeVisible();
    await expectNoAxeViolations(page);
    const [first] = SNAPSHOT_SUGGESTIONS;
    const item = await openSuggestion(page, first.title, /^Call to /);
    await expect(item.getByLabel('What to do')).toHaveValue(first.title);
    if (projectName() === 'phone') {
      // Alone on the page, with the way back above it and its buttons at the thumb.
      await expect(inboxRow(page, first.title)).toHaveCount(0);
      await expect(item.getByRole('button', { name: 'Agent Inbox' })).toBeVisible();
    }
    await expectNoAxeViolations(page);
    await snap(page, 'agent-inbox', { mask: [page.locator('main time')] });

    await item.getByRole('button', { name: 'Do not add' }).click();
    const notice = page.getByText(/^This leaves your inbox in \d+ seconds?, with no task$/);
    await expect(notice.filter({ visible: true })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'agent-inbox-undo', {
      mask: [page.locator('main time'), notice.filter({ visible: true })],
    });
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(openItem(page, /^Call to /)).toBeVisible();
    await expect(page.getByLabel('What to do')).toHaveValue(first.title);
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
      await openInbox(page);
      const item = await openSuggestion(page, KILL_SWITCH.title, /^Call to /);
      await item.getByRole('button', { name: 'Add task' }).click();
      await tenSeconds(page);
      // It is back where it was, and says why.
      await expect(
        page
          .getByText('This assistant is switched off, so nothing it suggests can be carried out', {
            exact: false,
          })
          .first(),
      ).toBeVisible();
      await expect(inboxRow(page, KILL_SWITCH.title)).toHaveCount(1);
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
    const item = await openSuggestion(page, KILL_SWITCH.title, /^Call to /);
    await item.getByRole('button', { name: 'Add task' }).click();
    await tenSeconds(page);
    await expect(page.getByText('The task is added.', { exact: true })).toBeVisible();
    await expect(inboxRow(page, KILL_SWITCH.title)).toHaveCount(0);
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
      stopped.getByText('Talking to Shakti is stopped for everyone right now'),
    ).toBeVisible();
    await expect(stopped.getByRole('button', { name: 'Start talking' })).toHaveCount(0);
    await expect(stopped.getByRole('region', { name: 'Ask in writing instead' })).toBeVisible();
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
