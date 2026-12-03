import type { Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { CHIEF_BRIEFING } from './support/users';

// AG3 (docs/runs/phase6/ag3-chief-of-staff.md point 12): the Chief of Staff's morning card at the
// top of the Executive's and the General Manager's home. The seed (setup/chief-briefing.ts)
// records today's briefing of the journeys' first company as the Chief, with no model call; the
// card shows it with its time, and each check that found something, read under the viewer, links
// to its list. A General Manager sees their company's card alone; a Sales Team Lead sees none; the
// notice of the briefing waits in the Executive's notification centre.

const HEADING = 'This morning';

function card(page: Page) {
  return page.getByRole('region', { name: HEADING });
}

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('reads the morning summary and the checks, and opens a check’s list', async ({ page }) => {
    await page.goto('/home');
    await showCompany(page, CHIEF_BRIEFING.company.name);
    const region = card(page);
    await expect(region.getByRole('heading', { name: HEADING, level: 2 })).toBeVisible();
    await expect(region.getByText(CHIEF_BRIEFING.narrative)).toBeVisible();
    // The summary's time is a machine-readable time, written at the run's hour in India.
    await expect(region.locator('time')).toHaveCount(1);
    await expect(region.locator('time')).toHaveAttribute('datetime', /\dT\d/);
    await expect(region.getByText(/margin|profit|cost|rate\b/i)).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'chief-briefing-card', {
      mask: [page.getByText(/\b20\d\d\b/), page.locator('time')],
    });

    // A check that found something opens its own list.
    const list = region.getByRole('list', { name: 'What is waiting this morning' });
    const links = list.getByRole('link');
    if ((await links.count()) > 0) {
      const first = links.first();
      const href = await first.getAttribute('href');
      await first.click();
      await expect(page).toHaveURL(new RegExp(`${href ?? ''}$`));
    } else {
      await expect(region.getByText('Nothing is waiting on your team this morning.')).toBeVisible();
    }
  });

  test('finds the notice of the briefing in the notification centre', async ({ page }) => {
    await page.goto('/home');
    const bell = page.getByRole('button', { name: /^Notifications, (\d+|more than 99) unread$/ });
    await expect(async () => {
      await page.reload();
      await expect(bell).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await bell.click();
    const centre = page.getByRole('dialog', { name: 'Notifications' });
    await expect(centre.getByText('Your morning briefing is ready').first()).toBeVisible();
  });
});

test.describe('as a General Manager', () => {
  test.use(signedInAs('gm'));

  test('sees the card of their own company alone', async ({ page }) => {
    await page.goto('/home');
    const region = card(page);
    await expect(region.getByText(CHIEF_BRIEFING.narrative)).toBeVisible();
    // One company: no company name above the card.
    await expect(region.getByRole('heading', { level: 3 })).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});

test.describe('as a Sales Team Lead', () => {
  test.use(signedInAs('teamLead'));

  test('sees no morning card', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(card(page)).toHaveCount(0);
  });
});
