import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { HR_JOURNEY } from './support/users';

// My work (docs/runs/phase7/vs-people.md points 12 and 13): one place for a person's own days,
// leave and claims. A tele-caller reads what waits for her, walks her month with the keyboard and
// goes from page to page; a leave form she has begun is not lost by leaving it, with no signal too;
// and a person with nothing recorded yet is told what waits and what will stand there. What the
// pages do is in the journeys of each (attendance, hr, expenses, incentives).

/** The month before this one, in India, as the address and as the heading say it. */
function lastMonth(): { key: string; name: string } {
  const [year = 0, month = 0] = new Date(Date.now() + 5.5 * 3_600_000)
    .toISOString()
    .slice(0, 7)
    .split('-')
    .map(Number);
  const day = new Date(Date.UTC(year, month - 2, 1));
  return {
    key: day.toISOString().slice(0, 7),
    name: day.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
  };
}

test.describe('a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('reads what waits for her and goes from page to page', async ({ page }) => {
    await page.goto('/my-work');
    await expect(page.getByRole('heading', { name: 'My work', level: 1 })).toBeVisible();
    await expect(page).toHaveTitle(/^My work · /);
    await expect(page.getByRole('heading', { name: 'For you to do', level: 2 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Leave left' })).toContainText(
      HR_JOURNEY.leaveTypes[projectName()],
    );
    await expect(page.getByRole('region', { name: / so far$/ })).toContainText('Present');
    await expect(page.getByRole('region', { name: 'Money to you' })).toBeVisible();
    await expectNoAxeViolations(page);

    const tabs = page.getByRole('navigation', { name: 'Pages of your own work' });
    for (const [tab, to] of [
      ['Attendance', /\/my-work\/attendance$/],
      ['Leave', /\/my-work\/leave$/],
      ['Claims', /\/my-work\/claims$/],
      ['Overview', /\/my-work$/],
    ] as const) {
      await (await hydrated(tabs.getByRole('link', { name: tab }))).click();
      await expect(page).toHaveURL(to);
      await expect(tabs.getByRole('link', { name: tab })).toHaveAttribute('aria-current', 'page');
    }
  });

  test('walks a month of her days with the keyboard, from the address of before', async ({
    page,
  }) => {
    const { key, name } = lastMonth();
    await page.goto(`/hr/attendance?month=${key}`);
    await expect(page).toHaveURL(new RegExp(`/my-work/attendance\\?month=${key}$`));
    await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
    const days = page.getByRole('table', { name: `Your days in ${name}` });
    const day = (n: number) =>
      days.locator(`button[data-day="${key}-${String(n).padStart(2, '0')}"]`);
    // One stop of the Tab key, and the arrow keys to the others, a week at a time too.
    await expect(days.locator('button[tabindex="0"]')).toHaveCount(1);
    await (await hydrated(day(10))).focus();
    await page.keyboard.press('ArrowRight');
    await expect(day(11)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(day(18)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowLeft');
    await expect(day(10)).toBeFocused();
    // The stop goes with the focus, so that Tab goes on from here and not back to another day.
    await expect(day(10)).toHaveAttribute('tabindex', '0');
    await expect(days.locator('button[tabindex="0"]')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(day(10)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('region', { name: `10-${key.slice(5)}-` })).toContainText(
      'Counts as',
    );
    await expectNoAxeViolations(page);
  });

  test('her month stays in its squares on the narrowest screen and with twice the text', async ({
    page,
  }) => {
    await page.goto(`/my-work/attendance?month=${lastMonth().key}`);
    const days = page.getByRole('table', { name: /^Your days in / });
    await expect(days).toBeVisible();
    /** The words that run over their square, and how much wider than the screen the page is. */
    const over = () =>
      days.evaluate((table) => ({
        words: [...table.querySelectorAll('button')].flatMap((square) => {
          const edge = square.getBoundingClientRect();
          return [...square.querySelectorAll('span[aria-hidden]')].flatMap((line) => {
            const box = document.createRange();
            box.selectNodeContents(line);
            const { left, right, width } = box.getBoundingClientRect();
            const fits = width === 0 || (left >= edge.left - 0.5 && right <= edge.right + 0.5);
            return fits ? [] : [line.textContent];
          });
        }),
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }));
    const screen = page.viewportSize() ?? { width: 1280, height: 800 };
    await page.setViewportSize({ width: 320, height: 720 });
    expect(await over()).toEqual({ words: [], page: 0 });
    await page.setViewportSize(screen);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    expect(await over()).toEqual({ words: [], page: 0 });
  });

  test('leave begun is not lost by leaving it, with no signal too', async ({ page, context }) => {
    await page.goto('/my-work/leave/new');
    const note = await hydrated(page.getByLabel('Note for your manager'));
    // A day chosen on the calendar stands in the boxes; a second one ends the leave.
    const days = page.getByRole('table', { name: /^The days of / });
    const open = days.locator('button:enabled');
    await (await hydrated(open.nth(9))).click();
    const first = await page.getByLabel('First day').inputValue();
    await expect(page.getByLabel('Last day')).toHaveValue(first);
    await open.nth(12).click();
    await expect(page.getByLabel('First day')).toHaveValue(first);
    await expect(page.getByLabel('Last day')).not.toHaveValue(first);
    await note.fill('A wedding in the family');
    await expectNoAxeViolations(page);

    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    await page.getByRole('link', { name: 'Your leave' }).click();
    const question = page.getByRole('dialog', { name: 'Leave without saving?' });
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(question).toHaveCount(0);
    await expect(note).toHaveValue('A wedding in the family');
    // Asked for with no signal, the sentence stands under the form and what was typed stays.
    await page.getByRole('button', { name: /^Ask for / }).click();
    await expect(page.getByRole('alert').filter({ hasText: /\w/ })).toBeInViewport({ ratio: 1 });
    await expect(note).toHaveValue('A wedding in the family');
    await context.setOffline(false);

    await page.getByRole('link', { name: 'Your leave' }).click();
    await question.getByRole('button', { name: 'Leave', exact: true }).click();
    await expect(page).toHaveURL(/\/my-work\/leave$/);
    await expect(page.getByText('A wedding in the family')).toHaveCount(0);
  });
});

test.describe('a person with nothing recorded yet', () => {
  test.use(signedInAs('snapshotTracker'));

  test('is told what waits and what will stand there', async ({ page }) => {
    await page.goto('/my-work');
    await expect(page.getByRole('heading', { name: 'My work', level: 1 })).toBeVisible();
    // On the staff list and never checked in: the newest such day, and the number of the others.
    const missed = page.getByRole('list', { name: 'What waits for you' }).getByRole('listitem');
    await expect(missed).toHaveCount(1);
    await expect(missed).toContainText('counts as absent');
    await expect(missed).toContainText(/\d+ other days are like this\./);
    await expect(missed.getByRole('button', { name: /^Correct the day, / })).toBeVisible();
    await expect(page.getByText('No claim of yours waits to be paid.')).toBeVisible();
    await expectNoAxeViolations(page);
    const month = page.getByRole('region', { name: / so far$/ });
    await expect(month).toBeVisible();
    await snap(page, 'my-work-overview', {
      // The day and the month move with the clock.
      mask: [
        page.getByText(/day \d{2}-\d{2}-\d{4}\. /),
        month.getByRole('heading'),
        month.locator('dd'),
        missed.locator('p'),
      ],
    });
    await page.goto('/my-work/leave');
    await expect(page.getByText('You have not asked for leave yet')).toBeVisible();
    await expectNoAxeViolations(page);
    await page.goto('/my-work/claims');
    await expect(page.getByText('You have not made a claim yet')).toBeVisible();
    await expect(dataGrid(page, 'Your claims, newest first')).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'my-work-claims-empty');
  });
});
