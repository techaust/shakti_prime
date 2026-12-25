import type { Locator, Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  signedInAs,
  snap,
  tableOrCards,
  test,
} from './support/fixtures';
import { SNAPSHOT_TEAM, TEAM_DAY_JOURNEY } from './support/users';

// Targets and the home pages (docs/03-roadmap-appendix/phase1.md §9, PRD TEL-06 and RPT-01). The
// tele-caller and the team lead share the seed's calling team in company 1, and the seed logs two
// calls for the tele-caller today (calling is possible only from 9 AM to 9 PM, so a journey
// cannot; the seed logs them for today and tomorrow of the Indian calendar, so a run that crosses
// midnight finds them too). The figure of 40 is a value for these journeys alone, never a client
// target. The pages whose figures other journeys change are compared as pictures only for the
// snapshot company's own team, at the end of this file.

const DAILY_TARGET = '40';

/**
 * The box of a person's or a team's target. Where the measures stand under the name (a phone, a
 * tablet), one with no target waits behind "Add a target", which is pressed first.
 */
async function box(page: Page, name: string, metric: string): Promise<Locator> {
  const input = page.locator(`input[aria-label="${name}, ${metric}: target"]`);
  // The grid comes after the page and is hidden until it is whole, so its boxes are there before
  // anybody sees them.
  await expect(page.getByRole('list', { name: 'Targets for each person and team' })).toBeVisible();
  await input.waitFor({ state: 'attached' });
  if (!(await input.isVisible())) {
    await (
      await hydrated(page.getByRole('button', { name: `Add a target for ${name}`, exact: true }))
    ).click();
  }
  await hydrated(input);
  await expect(input).toBeVisible();
  return input;
}

/** The page's Save, which says how many boxes are changed. */
const save = (page: Page, count: number) =>
  page.getByRole('button', {
    name: count === 1 ? 'Save 1 change' : `Save ${String(count)} changes`,
  });

/**
 * What in the grid has no room of its own: words that lie under a box or on each other, that are
 * broken inside a word, or that leave the page.
 */
const crowded = (page: Page) =>
  page.getByRole('list', { name: 'Targets for each person and team' }).evaluate((grid) => {
    const shown = (el: HTMLElement) => el.offsetParent !== null && el.closest('.sr-only') === null;
    const meet = (a: DOMRect, b: DOMRect) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3;
    const boxes = [...grid.querySelectorAll('input')]
      .filter(shown)
      .map((el) => el.getBoundingClientRect());
    const lines: { text: string; at: DOMRect }[] = [];
    const wrong: string[] = [];
    const nodes = document.createTreeWalker(grid, NodeFilter.SHOW_TEXT);
    while (nodes.nextNode()) {
      const node = nodes.currentNode;
      const text = node.textContent?.trim() ?? '';
      if (text === '' || node.parentElement === null || !shown(node.parentElement)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const own = [...range.getClientRects()].filter((at) => at.width > 0);
      if (own.length > text.split(/\s+/).length) wrong.push(`broken: ${text}`);
      lines.push(...own.map((at) => ({ text, at })));
    }
    boxes.forEach((a, i) => {
      if (boxes.some((b, j) => j > i && meet(a, b))) wrong.push('a box on another');
    });
    lines.forEach(({ text, at }, i) => {
      if (boxes.some((b) => meet(at, b))) wrong.push(`under a box: ${text}`);
      if (lines.some((other, j) => j > i && other.text !== text && meet(at, other.at))) {
        wrong.push(`under other words: ${text}`);
      }
      if (at.right > document.documentElement.clientWidth + 1) wrong.push(`off the page: ${text}`);
    });
    return wrong;
  });

/** Takes away every target of a person on the open page, so a run begins and ends with none. */
async function clear(page: Page, person: string): Promise<void> {
  let changed = 0;
  for (const metric of ['Calls', 'Leads qualified', 'Orders confirmed', 'kW sold']) {
    const input = await box(page, person, metric);
    if ((await input.inputValue()) === '') continue;
    await input.fill('');
    changed += 1;
  }
  if (changed === 0) return;
  await save(page, changed).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Take away' }).click();
  await expect(page.getByRole('button', { name: /^Save / })).toHaveCount(0);
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
}

test.describe('a team lead sets a caller’s target and the caller sees the progress', () => {
  test.describe.configure({ mode: 'serial' });

  test.describe('as the team lead', () => {
    test.use(signedInAs('teamLead'));

    test('sets the daily call target of the tele-caller in its box', async ({ page }) => {
      await page.goto('/targets?company=1&each=day');
      await expect(page.getByRole('heading', { name: 'Targets', level: 1 })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Each day' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expectNoAxeViolations(page);
      const calls = await box(page, 'Neha Saini', 'Calls');
      // On a database another project has used the target stands already.
      if ((await calls.inputValue()) !== DAILY_TARGET) {
        await calls.fill(DAILY_TARGET);
        await save(page, 1).click();
        await expect(page.getByText('The target is saved.')).toBeVisible();
      }
      await expect(calls).toHaveValue(DAILY_TARGET);
      await expect(calls).toHaveAccessibleDescription(/\d+ so far/);
      // Nothing is left to save.
      await expect(page.getByRole('button', { name: /^Save / })).toHaveCount(0);
      await expectNoAxeViolations(page);
      // Targets is compared as a picture for the snapshot company's own team, below.
    });

    test('saves the boxes it can, keeps the one it cannot, and asks before one is taken away', async ({
      page,
    }) => {
      // A person of this project's own, whose targets no other journey reads.
      const person = `E2E team leaver ${projectName()}`;
      await page.goto('/targets?company=1');
      await clear(page, person);
      const qualified = await box(page, person, 'Leads qualified');
      const kw = await box(page, person, 'kW sold');
      const orders = await box(page, person, 'Orders confirmed');
      await qualified.fill('60');
      await kw.fill('12.5');
      await orders.fill('many');
      await expect(page.getByText('3 changes not saved').filter({ visible: true })).toBeVisible();
      await expectNoAxeViolations(page);
      await save(page, 3).click();
      await expect(
        page.getByText('2 targets are saved. 1 box is not, and says why.'),
      ).toBeVisible();
      await expect(orders).toHaveValue('many');
      await expect(orders).toBeFocused();
      await expect(orders).toHaveAccessibleDescription(
        /^Enter a number with at most two decimals, such as 40 or 12\.5\./,
      );
      await expect(save(page, 1)).toBeVisible();
      await expectNoAxeViolations(page);

      // Leaving with a box not saved asks first; staying keeps it.
      const eachWeek = page.getByRole('link', { name: 'Each week' });
      await eachWeek.click();
      const question = page.getByRole('dialog', { name: 'Leave without saving?' });
      await question.getByRole('button', { name: 'Keep editing' }).click();
      // The question gives the focus back a moment after it closes; a key pressed before that would
      // go to the link.
      await expect(eachWeek).toBeFocused();
      await expect(orders).toHaveValue('many');
      await orders.fill('');
      await expect(page.getByRole('button', { name: /^Save / })).toHaveCount(0);

      // The saved ones are there after a new start, among the newest changes with what they replaced.
      await page.reload();
      // On a phone the new target stands at the right of the name, before what it replaced.
      let changed = rowOf(
        tableOrCards(page, 'Targets changed lately, newest first'),
        `${person}, kW sold`,
      );
      for (const words of ['Each month', 'No target', '12.5', 'Rakesh Choudhary']) {
        changed = changed.filter({ hasText: words });
      }
      await expect(changed.first()).toBeVisible();
      // An emptied box asks first.
      await expect(await box(page, person, 'kW sold')).toHaveValue('12.5');
      await (await box(page, person, 'kW sold')).fill('');
      await save(page, 1).click();
      const away = page.getByRole('alertdialog', { name: 'Take away this target?' });
      await expect(away).toContainText(`${person}, kW sold`);
      await expectNoAxeViolations(page);
      await away.getByRole('button', { name: 'Keep them' }).click();
      await expect(save(page, 1)).toBeVisible();
      await save(page, 1).click();
      await away.getByRole('button', { name: 'Take away' }).click();
      await expect(page.getByText('The target is saved.')).toBeVisible();
      await page.reload();
      await expect(await box(page, person, 'kW sold')).toHaveValue('');
      await expect(await box(page, person, 'Leads qualified')).toHaveValue('60');
      await clear(page, person);
    });

    test('copies the targets that stood before, and saves nothing by itself', async ({ page }) => {
      const person = `E2E team leaver ${projectName()}`;
      await page.goto('/targets?company=1');
      await clear(page, person);
      await (await box(page, person, 'Calls')).fill('800');
      await save(page, 1).click();
      await expect(page.getByText('The target is saved.')).toBeVisible();

      // Another one from next month on.
      await (await hydrated(page.getByText('Next month', { exact: true }))).click();
      await expect(page).toHaveURL(/when=next/);
      const calls = await box(page, person, 'Calls');
      await calls.fill('900');
      await save(page, 1).click();
      await expect(save(page, 1)).toHaveCount(0);
      await expect(calls).toHaveValue('900');

      await page.getByRole('button', { name: 'Copy this month' }).click();
      const copy = page.getByRole('alertdialog');
      await expect(copy).toContainText('Nothing changes for the team until you save.');
      await expectNoAxeViolations(page);
      await copy.getByRole('button', { name: 'Fill the boxes' }).click();
      await expect(calls).toHaveValue('800');
      await expect(page.getByText(/^Was 900$/)).toBeVisible();
      await expect(page.getByText(/changes? not saved$/).filter({ visible: true })).toBeVisible();
      // Nothing was saved: a new start shows the target that stands.
      page.once('dialog', (dialog) => void dialog.accept());
      await page.reload();
      await expect(await box(page, person, 'Calls')).toHaveValue('900');
      await clear(page, person);
      await page.goto('/targets?company=1');
      await clear(page, person);
    });

    test('sees the team on the home page: its targets, the leaderboard and the queues', async ({
      page,
    }) => {
      await page.goto('/home');
      // The title counts the late calls in the team, or says "Today" when none is.
      await expect(
        page.getByRole('heading', { name: /^\d+ late calls? in your team$|^Today$/, level: 1 }),
      ).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'Callers', level: 2, exact: true }),
      ).toBeVisible();
      await expect(page.getByText('No target is set for the team yet.').first()).toBeVisible();
      await expect(page.getByRole('link', { name: 'Set targets' })).toHaveAttribute(
        'href',
        '/targets',
      );
      const board = tableOrCards(page, 'Work done in your team, Today').first();
      const row = rowOf(board, /Neha Saini/);
      await expect(row).toBeVisible();
      await expect(row).toContainText('of 40');
      // The queues stand in the same table: the late calls and what waits, beside what was done.
      await expect(board).toContainText('Late calls');
      await expect(board).toContainText('Waiting');
      await expectNoAxeViolations(page);
      // The counts change with what other journeys saved, and with no fixed table layout a wider
      // count moves the column heads too, so both tables are masked whole, heads and cells; the
      // figures' labels stay in the comparison (audit OPS-15). On a phone the tables are card lists,
      // masked whole the same way.
      await snap(page, 'home-team-lead', {
        mask: [
          page.getByRole('heading', { level: 1 }),
          page.getByRole('table'),
          board,
          page.getByRole('list', { name: 'What waits for you' }),
          page.getByRole('group', { name: 'Today, hour by hour' }),
          page.getByText(/\b20\d\d\b/),
          page.locator('time'),
        ],
      });

      // The week and the month are one click away.
      await hydrated(page.getByRole('radio', { name: 'This week' }));
      await page
        .getByRole('group', { name: 'Period' })
        .getByText('This week', { exact: true })
        .click();
      await expect(page).toHaveURL(/period=week/);
      await expect(tableOrCards(page, 'Work done in your team, This week').first()).toBeVisible();
    });
  });

  test.describe('as the tele-caller', () => {
    test.use(signedInAs('teleCaller'));

    test('sees the target with the progress of the calls logged today', async ({ page }) => {
      await page.goto('/home');
      const targets = page.getByRole('region', { name: 'Your target today' });
      await expect(targets).toBeVisible();
      const calls = targets.getByRole('listitem').filter({ hasText: 'Calls' });
      await expect(calls.getByText(/^\d+ of 40$/)).toBeVisible();
      // The two calls the seed logged today, and any a calling journey saved; the bar stops at full
      // once the day's calls pass the target, as they do on a database several runs have used.
      // The words and the bar are read together, since a calling journey may save a call between.
      const read = () =>
        calls.evaluate((el) => ({
          done: Number(/(\d+) of 40/.exec(el.textContent)?.[1] ?? '-1'),
          bar: Number.parseFloat(
            el.querySelector<HTMLElement>('[aria-hidden] [style*="width"]')?.style.width ?? '-1',
          ),
        }));
      const { done, bar } = await read();
      expect(done).toBeGreaterThanOrEqual(2);
      expect(Math.abs(bar - Math.min(100, (done / 40) * 100))).toBeLessThanOrEqual(1);
      await expect(page.getByText('No target is set for you yet', { exact: false })).toHaveCount(0);
      await expectNoAxeViolations(page);
      await snap(page, 'home-caller-with-target', {
        // The count of calls includes any a calling journey saved, so it is masked with the bar.
        mask: [
          page.getByRole('heading', { level: 1 }),
          page.getByRole('list', { name: 'What waits for you' }),
          page.getByRole('group', { name: 'Today, hour by hour' }),
          targets.getByRole('list'),
          page.getByText(/\b20\d\d\b/),
        ],
      });
    });

    test('has no way into the Targets page', async ({ page }) => {
      await page.goto('/targets');
      await expect(
        page
          .getByRole('heading', { name: 'We couldn’t find this screen' })
          .or(page.getByRole('heading', { name: "We couldn't find this screen" })),
      ).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Targets', level: 1 })).toHaveCount(0);
    });
  });
});

test.describe('the lead of a team people joined and left this month', () => {
  test.use(signedInAs('teamDayLead'));

  test('sees each person’s work in the team, and the day they came or left', async ({ page }) => {
    const { here, joined, left, passing, back } = TEAM_DAY_JOURNEY.people;
    await page.goto('/home?period=month&metric=calls');
    await expect(page.getByRole('region', { name: 'Team target this month' })).toBeVisible();
    await expect(
      page.getByText("Each person's figures here are for the time they were in this team."),
    ).toBeVisible();
    const board = tableOrCards(page, 'Work done in your team, This month');
    const date = String.raw`\d{2}-\d{2}-\d{4}`;
    for (const [name, words] of [
      [joined, `Joined on ${date}`],
      [left, `Left on ${date}`],
      [passing, `In the team on ${date}`],
      [back, `Came back on ${date}`],
    ] as const) {
      await expect(rowOf(board, name)).toContainText(new RegExp(words));
    }
    // One call in every place each of them was, and only those of this team are counted here.
    for (const [name, calls] of [
      [here, '1'],
      [joined, '1'],
      [left, '1'],
      [passing, '1'],
      [back, '2'],
    ] as const) {
      // The first figure of the table's row, and the one at the right of a phone's.
      await expect(
        rowOf(board, name)
          .locator(projectName() === 'phone' ? '.phone-end dd' : 'td')
          .first(),
      ).toHaveText(calls);
    }
    await expect(rowOf(board, here)).not.toContainText(new RegExp(date));
    // No target is set in this team: said of who is in it now, and nothing of one of who left.
    for (const name of [here, joined, back]) {
      await expect(rowOf(board, name)).toContainText('No target set');
    }
    for (const name of [left, passing]) {
      await expect(rowOf(board, name)).not.toContainText('No target set');
    }
    await expectNoAxeViolations(page);
    // The dates are this month's, and the queues wait on the hour of the day.
    await snap(page, 'home-team-changed', {
      mask: [
        page.getByText(new RegExp(date)),
        page.getByRole('list', { name: 'What waits for you' }),
        page.getByRole('group', { name: 'Today, hour by hour' }),
      ],
    });
  });
});

test.describe('a caller in no team', () => {
  test.use(signedInAs('snapshotCaller'));

  test('is told in plain words why none is set, and who can help', async ({ page }) => {
    await page.goto('/home');
    const targets = page.getByRole('region', { name: 'Your target today' });
    await expect(
      targets.getByText(
        'No target can be set for you until you are in a team. Ask an Executive to add you to one.',
      ),
    ).toBeVisible();
    await expect(targets.getByText(/ of \d/)).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'home-caller-no-target', {
      mask: [
        page.getByText(/\b20\d\d\b/),
        // Home's day and its lines tell the hour the seed ran.
        page.getByRole('group', { name: 'Today, hour by hour' }),
        page.getByText(/ at \d\d:\d\d\.$/),
      ],
    });
  });
});

test.describe('the General Manager’s home', () => {
  test.use(signedInAs('gm'));

  test('shows the first-call limits and the pipeline by stage', async ({ page }) => {
    await page.goto('/home?view=figures');
    await expect(page.getByRole('heading', { name: 'First calls', level: 2 })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Open leads by stage', level: 2 }),
    ).toBeVisible();
    // No limit is invented: the page shows the figures when a pipeline sets one, else says so.
    await expect(
      page
        .getByText(/^No time limit for the first call is set./)
        .or(page.getByText('Leads still waiting for a first call past the limit')),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    // Its picture is the snapshot company's own General Manager's, at the end of this file.
  });

  test('may set the targets of any team and caller of the company', async ({ page }) => {
    await page.goto('/targets');
    await expect(page.getByRole('heading', { name: 'Targets', level: 1 })).toBeVisible();
    const grid = page.getByRole('list', { name: 'Targets for each person and team' });
    for (const name of ['Tele-calling team', 'Neha Saini']) {
      await expect(grid.getByRole('heading', { name, level: 2, exact: true })).toBeVisible();
    }
    await expect(await box(page, 'Tele-calling team', 'Calls')).toBeEditable();
    await expectNoAxeViolations(page);
  });
});

test.describe('Accounts’ home', () => {
  test.use(signedInAs('accounts'));

  test('shows the dealer credit counts and the way to the dealers', async ({ page }) => {
    await page.goto('/home');
    const heading = page.getByRole('heading', { name: 'Dealer credit', level: 2 });
    await expect(heading).toBeVisible();
    for (const label of [
      'Orders held for credit',
      'Dealers over their limit',
      'Dealers with an overdue invoice',
    ]) {
      await expect(page.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(page.getByRole('link', { name: 'Open dealer credit' })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'home-accounts', { mask: [page.locator('main dl'), page.locator('time')] });
  });
});

test.describe('the Executive’s home', () => {
  test.use(signedInAs('executive'));

  test('shows quotes and orders per company and for the group, the pipeline and margin on jobs', async ({
    page,
  }) => {
    await page.goto('/home?view=figures');
    await expect(page.getByRole('heading', { name: 'Quotes and orders', level: 2 })).toBeVisible();
    const table = tableOrCards(page, 'Quotes and orders by company');
    await expect(rowOf(table, 'All companies')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Open leads by stage', level: 2 }),
    ).toBeVisible();
    // RP1b: margin on jobs, never a profit (margins.spec.ts reads its figures).
    await expect(
      page.getByRole('heading', { name: 'Margin on jobs this financial year', level: 2 }),
    ).toBeVisible();
    await expect(page.getByText(/profit/i)).toHaveCount(0);
    await expectNoAxeViolations(page);
    // Its picture is the snapshot company's own Executive's, at the end of this file.
  });
});

// The pictures of Targets and of the home pages whose figures other journeys change in company 1
// and 2. The snapshot company has a team of its own (users.ts, SNAPSHOT_TEAM): a team lead, a caller
// with a daily target and calls logged today, a General Manager and an Executive of that company
// alone. Only the seed writes there, so each page shows the same figures on every run; dates and
// times are masked.
test.describe('the snapshot company’s team lead sets targets', () => {
  test.use(signedInAs('snapshotLead'));

  test('Targets shows the caller’s target, what was done and the targets set', async ({ page }) => {
    await page.goto('/targets?each=day');
    await expect(page.getByRole('heading', { name: 'Targets', level: 1 })).toBeVisible();
    const calls = await box(page, 'Snapshot Tracked Caller', 'Calls');
    await expect(calls).toHaveValue(String(SNAPSHOT_TEAM.dailyCallTarget));
    await expect(calls).toHaveAccessibleDescription(
      new RegExp(`^${String(SNAPSHOT_TEAM.callsToday)} so far`),
    );
    await expectNoAxeViolations(page);
    // The day under the title is today's, a date that changes every day.
    await snap(page, 'targets', {
      mask: [page.getByText(/\b20\d\d\b/), page.locator('time')],
    });
  });

  test('every box and word has its room on a tablet, in half a window and with large text', async ({
    page,
  }) => {
    await page.goto('/targets?each=day');
    const calls = await box(page, 'Snapshot Tracked Caller', 'Calls');
    for (const width of [320, 400, 768, 820, 900, 960, 1024, 1280, 1360]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(calls).toBeVisible();
      await expect.poll(() => crowded(page), `${String(width)} px`).toEqual([]);
    }
    // At 820 px beside the menu the measures stand under the name.
    await page.setViewportSize({ width: 820, height: 900 });
    await expectNoAxeViolations(page);
    if (projectName() !== 'phone') {
      await snap(page, 'targets-tablet', {
        mask: [page.getByText(/\b20\d\d\b/), page.locator('time')],
      });
    }
    // One line parts the title from the grid, the tabs' own; the header has its line once rows pass
    // under it.
    const line = () =>
      page
        .locator('[data-form-page] > div')
        .first()
        .evaluate((header) => getComputedStyle(header).borderBottomColor);
    const none = 'rgba(0, 0, 0, 0)';
    await expect.poll(line).toBe(none);
    await page.evaluate(() => {
      window.scrollTo(0, 200);
    });
    await expect.poll(line).not.toBe(none);
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    // The text at twice its size, as a browser's own setting makes it.
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    for (const width of [400, 820, 1024, 1280, 1360]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => crowded(page), `${String(width)} px, large text`).toEqual([]);
    }
  });
});

test.describe('the Executive with changes to save', () => {
  test.use(signedInAs('snapshotExecutive'));

  test('has the header’s buttons and its title whole at each width, with large text too', async ({
    page,
  }) => {
    test.skip(projectName() !== 'desktop-light', 'The widths are set here, whatever the project.');
    await page.goto('/targets?each=day');
    const calls = await box(page, 'Snapshot Tracked Caller', 'Calls');
    await calls.fill('77');
    const save = page.getByRole('button', { name: 'Save 1 change' });
    await expect(save).toBeVisible();
    const title = page.getByRole('heading', { name: 'Targets', level: 1 });
    // Each width with the size of text at which the buttons ran out of the page, or the title broke.
    for (const [width, text] of [
      [768, 100],
      [768, 150],
      [820, 200],
      [1024, 200],
      [1280, 200],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = `${String(size)}%`;
      }, text);
      const said = `${String(width)} px, text at ${String(text)} %`;
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const main = document.querySelector('main')?.getBoundingClientRect().right ?? 0;
              return [...document.querySelectorAll('[data-action-bar] button')]
                .filter((button) => button.getBoundingClientRect().right > main)
                .map((button) => button.textContent);
            }),
          said,
        )
        .toEqual([]);
      expect(
        await title.evaluate((el) => {
          const words = document.createRange();
          words.selectNodeContents(el);
          return new Set([...words.getClientRects()].map((r) => Math.round(r.top))).size;
        }),
        said,
      ).toBe(1);
    }
  });
});

test.describe('the snapshot company’s tele-caller with a target', () => {
  test.use(signedInAs('snapshotTracker'));

  test('sees the progress of the calls logged today', async ({ page }) => {
    await page.goto('/home');
    const targets = page.getByRole('region', { name: 'Your target today' });
    await expect(
      targets.getByText(
        `${String(SNAPSHOT_TEAM.callsToday)} of ${String(SNAPSHOT_TEAM.dailyCallTarget)}`,
      ),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'home-caller-progress', {
      mask: [page.getByText(/\b20\d\d\b/), page.getByText(/^Now /)],
    });
  });
});

test.describe('the snapshot company’s General Manager', () => {
  test.use(signedInAs('snapshotManager'));

  test('sees the first-call limits and the pipeline of the company', async ({ page }) => {
    await page.goto('/home?view=figures');
    await expect(page.getByRole('heading', { name: 'First calls', level: 2 })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Open leads by stage', level: 2 }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'home-general-manager', {
      mask: [page.getByText(/\b20\d\d\b/), page.locator('time')],
    });
  });
});

test.describe('the snapshot company’s Executive', () => {
  test.use(signedInAs('snapshotExecutive'));

  test('sees the quotes, the orders, the pipeline and the margin on jobs of the company', async ({
    page,
  }) => {
    await page.goto('/home?view=figures');
    await expect(page.getByRole('heading', { name: 'Quotes and orders', level: 2 })).toBeVisible();
    await expect(tableOrCards(page, 'Quotes and orders by company')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Open leads by stage', level: 2 }),
    ).toBeVisible();
    // RP1b: the company's margin on jobs and project budgets, only the seed's orders.
    await expect(
      page.getByRole('heading', { name: 'Margin on jobs this financial year', level: 2 }),
    ).toBeVisible();
    await expect(page.getByText(/profit/i)).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'home-executive', {
      mask: [page.getByText(/\b20\d\d\b/), page.locator('time')],
    });
  });
});
