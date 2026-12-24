import type { Page, Route } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { SNAPSHOT_DEALER, SNAPSHOT_VENDORS } from './support/users';

// The search box in its form (docs/08-design-system.md §6): what it offers before anything is
// typed, the groups it finds in, the typed letters stronger, a way on when nothing matches or the
// search fails, and the whole of a phone's screen. What it finds, and in what order, is
// `shell.spec.ts`'s.

const isPhone = () => projectName() === 'phone';

async function openSearch(page: Page) {
  await (await hydrated(page.getByRole('button', { name: /^Find a / }).first())).click();
  const box = page.getByRole('dialog', { name: 'Search', exact: true });
  await expect(box.getByRole('combobox')).toBeFocused();
  return box;
}

test.describe('an empty box offers where the person works and what they can start', () => {
  for (const [role, work, start] of [
    [
      'executive',
      ['Orders', 'Payments due', 'Leads'],
      ['Add a lead', 'Walk-in customer', 'New import', 'Invite a person'],
    ],
    [
      'storeManager',
      ['Customers', 'Converting', 'Quotes', 'Stock'],
      ['Add a lead', 'Walk-in customer'],
    ],
    ['fieldEngineer', ['Projects', 'Customers', 'Orders', 'Papers and approvals'], []],
    ['hrAdmin', ['Attendance', 'Leave to decide', 'Staff', 'Incentives'], []],
  ] as const) {
    test.describe(`as ${role}`, () => {
      test.use(signedInAs(role));

      test('their pins and their actions, and no other', async ({ page }) => {
        await page.goto('/home');
        const box = await openSearch(page);
        await expect(box.getByRole('option')).toHaveText(
          [...work, ...start].map((name) => new RegExp(`^${name}`)),
        );
        await expect(box.getByRole('group', { name: 'Where you work' })).toBeVisible();
        await expect(box.getByRole('group', { name: 'Start something' })).toHaveCount(
          start.length === 0 ? 0 : 1,
        );
        await expectNoAxeViolations(page);
        if (role === 'executive') await snap(page, 'search-empty', { element: box });
        // Enter opens the first, as it opens the first of what is found.
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Enter');
        await expect(box).toHaveCount(0);
        await expect(page).not.toHaveURL(/\/home$/);
      });
    });
  }
});

test.describe('what is found, as an Executive', () => {
  test.use(signedInAs('executive'));

  test('stands in groups, each with a line on what it is and the typed letters stronger', async ({
    page,
  }) => {
    await page.goto('/home');
    const box = await openSearch(page);
    const typed = SNAPSHOT_DEALER.slice(0, 8);
    await box.getByRole('combobox').fill(typed.toLowerCase());
    const hit = box
      .getByRole('group', { name: 'People and dealers' })
      .getByRole('option')
      .filter({ hasText: SNAPSHOT_DEALER })
      .first();
    await expect(hit).toContainText('Dealer');
    await expect(hit.locator('b').first()).toHaveText(typed);
    await expectNoAxeViolations(page);
    // What has a number stands in a group of its own, with whose it is.
    await box.getByRole('combobox').fill('/SO/');
    const order = box
      .getByRole('group', { name: 'Orders, quotes and projects' })
      .getByRole('option')
      .first();
    await expect(order).toContainText('Order for ');
    await expect(order.locator('b').first()).toHaveText('/SO/');
    await expectNoAxeViolations(page);
  });

  test('a piece of a number opens a record that holds it', async ({ page }) => {
    await page.goto('/home');
    const box = await openSearch(page);
    await box.getByRole('combobox').fill('/PO/');
    await expect(box.getByRole('option').first()).toContainText('/PO/', { timeout: 15_000 });
  });

  test('Close and Escape give the focus back, and the box starts empty again', async ({ page }) => {
    await page.goto('/home');
    const button = page.getByRole('button', { name: /^Find a / }).first();
    const box = await openSearch(page);
    await box.getByRole('combobox').fill(SNAPSHOT_VENDORS.search);
    // By keyboard: Close is a button of its own, and Enter on it opens nothing from the list.
    await page.keyboard.press('Tab');
    await expect(box.getByRole('button', { name: 'Close' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(box).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(page).toHaveURL(/\/home$/);
    await openSearch(page);
    await expect(box.getByRole('combobox')).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(button).toBeFocused();
  });

  test('the ring round the box is whole', async ({ page }) => {
    await page.goto('/home');
    const box = await openSearch(page);
    const ring = await box.getByRole('combobox').evaluate((input) => {
      const style = getComputedStyle(input);
      return { offset: style.outlineOffset, width: style.outlineWidth, line: style.outlineStyle };
    });
    expect(ring).toEqual({ offset: '-2px', width: '2px', line: 'solid' });
  });

  test('takes the whole of a phone, and no more than it', async ({ page }) => {
    test.skip(!isPhone(), 'a box over the page on a wider screen');
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/settings/profile');
    const box = await openSearch(page);
    for (const size of ['100%', '200%']) {
      await page.addStyleTag({ content: `html { font-size: ${size} !important; }` });
      // Once it has finished opening.
      await expect.poll(() => box.boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 640 });
      expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth), size).toBe(0);
      const close = await box.getByRole('button', { name: 'Close' }).boundingBox();
      expect((close?.x ?? 0) + (close?.width ?? 999), size).toBeLessThanOrEqual(320);
      expect(close?.height ?? 0, size).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe('nothing found, and no signal', () => {
  test.use(signedInAs('teleCaller'));

  test('offers to add the lead to whoever may', async ({ page }) => {
    await page.goto('/home');
    const box = await openSearch(page);
    await box.getByRole('combobox').fill('x');
    await expect(box.getByText('Type 2 letters or more to search.')).toBeVisible();
    await box.getByRole('combobox').fill('xqxqxqxq');
    await expect(box.getByText('Nothing matches “xqxqxqxq”')).toBeVisible();
    await expect(box.getByRole('status')).toHaveText('No matches found');
    await expectNoAxeViolations(page);
    const add = box.getByRole('button', { name: 'Add as a new lead' });
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(add).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/leads\/new$/);
    await expect(page.getByRole('heading', { name: 'Add a lead', level: 1 })).toBeVisible();
  });

  test('says that the search failed, keeps the screens, and searches again', async ({ page }) => {
    await page.goto('/home');
    const box = await openSearch(page);
    const lose = (route: Route) =>
      route.request().method() === 'POST' ? route.abort() : route.fallback();
    await page.route('**/home', lose);
    await box.getByRole('combobox').fill('orders');
    const failed = box.getByRole('alert');
    await expect(failed).toContainText("We couldn't search for people and records");
    await expect(failed).toContainText('Only screens are listed below.');
    await expect(
      box.getByRole('group', { name: 'Screens' }).getByRole('option', { name: 'Orders' }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    // With no screen either, it does not say that nothing matches.
    await box.getByRole('combobox').fill('xqxqxqxq');
    await expect(failed).toContainText('Check your connection and try again.');
    await expect(box.getByText('Nothing matches', { exact: false })).toHaveCount(0);

    await page.unroute('**/home', lose);
    await failed.getByRole('button', { name: 'Try again' }).click();
    await expect(box.getByRole('combobox')).toBeFocused();
    await expect(box.getByText('Nothing matches “xqxqxqxq”')).toBeVisible();
    await expect(failed).toHaveCount(0);
  });
});
