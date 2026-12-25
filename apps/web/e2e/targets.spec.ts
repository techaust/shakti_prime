import type { Page } from '@playwright/test';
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

/** What a company still lacks: it counts the items with no GST rate, and other journeys add items. */
const stillMissing = (page: Page) => page.getByRole('list', { name: 'What is still missing' });

test.describe('a team lead sets a caller’s target and the caller sees the progress', () => {
  test.describe.configure({ mode: 'serial' });

  test.describe('as the team lead', () => {
    test.use(signedInAs('teamLead'));

    test('sets the daily call target of the tele-caller', async ({ page }) => {
      await page.goto('/targets');
      await expect(page.getByRole('heading', { name: 'Targets', level: 1 })).toBeVisible();
      const form = page.getByRole('region', { name: 'Set a target' });
      await expect(form).toBeVisible();
      await expectNoAxeViolations(page);

      // Nothing is asked of a figure the client has not given: an empty target is refused.
      await form.getByLabel('For', { exact: true }).selectOption({ label: 'Neha Saini' });
      await form.getByRole('button', { name: 'Save target' }).click();
      await expect(form.getByText('Enter a number with at most two decimals')).toBeVisible();

      await form.getByLabel('What to count').selectOption({ label: 'Calls' });
      await form.getByLabel('Every', { exact: true }).selectOption({ label: 'Day' });
      await form.getByLabel('Target', { exact: true }).fill(DAILY_TARGET);
      await form.getByRole('button', { name: 'Save target' }).click();
      await expect(page.getByText('The target is saved.')).toBeVisible();

      const now = tableOrCards(page, 'Targets in force today');
      await expect(rowOf(now, /Neha Saini.*Calls.*Day.*40/)).toBeVisible();
      const history = tableOrCards(page, 'Targets set, newest first');
      await expect(rowOf(history, /Neha Saini.*Calls.*Day.*40/).first()).toBeVisible();
      await expectNoAxeViolations(page);
      // The saved notice gone, and the starting date (today's) masked, so the picture holds every day.
      await expect(page.getByText('The target is saved.')).toBeHidden();
      // Targets is compared as a picture for the snapshot company's own team, below.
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
          stillMissing(page),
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
        stillMissing(page),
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
    const form = page.getByRole('region', { name: 'Set a target' });
    await expect(form.getByLabel('For', { exact: true })).toContainText('Neha Saini');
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
    await snap(page, 'home-accounts', {
      mask: [stillMissing(page), page.locator('main dl'), page.locator('time')],
    });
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

  test('Targets shows the caller’s target and the targets set', async ({ page }) => {
    await page.goto('/targets');
    await expect(page.getByRole('heading', { name: 'Targets', level: 1 })).toBeVisible();
    const now = tableOrCards(page, 'Targets in force today');
    await expect(
      rowOf(
        now,
        new RegExp(`Snapshot Tracked Caller.*Calls.*Day.*${String(SNAPSHOT_TEAM.dailyCallTarget)}`),
      ),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    // The form's starting day is today's, a date that changes every day.
    await snap(page, 'targets', {
      mask: [page.getByLabel('Starting'), page.getByText(/\b20\d\d\b/), page.locator('time')],
    });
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
