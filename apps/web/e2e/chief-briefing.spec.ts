import type { Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { CHIEF_BRIEFING } from './support/users';

// AG3 (docs/runs/phase6/ag3-chief-of-staff.md point 12): the Chief of Staff's morning card, under
// what waits on the Executive's and the General Manager's home. The seed (setup/chief-briefing.ts)
// records today's briefing of the journeys' first company as the Chief, with no model call; the
// card shows it with its time, and each check that found something, read under the viewer, links
// to its list. A General Manager sees their company's card alone; a Sales Team Lead sees none; the
// notification centre does not say the same again.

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
    // The card alone, its live counts and times masked: the other journeys change company 1's
    // figures, so the picture holds the seed's summary and the card's shape only.
    const list = region.getByRole('list', { name: 'What is waiting this morning' });
    await snap(page, 'chief-briefing-card', {
      element: region,
      mask: [list, region.getByText(/came in over the last 7 days/), page.locator('time')],
    });

    // The seed's lead with no owner: the leads check opens the list of just those leads, as many.
    const leads = list.getByRole('link', { name: /leads? (has|have) no owner/ });
    await expect(leads).toBeVisible();
    await expect(async () => {
      // Another journey may add such a lead between the two pages, so both are read again.
      await page.goto('/home');
      const counted = Number(/\d+/.exec((await leads.textContent()) ?? '')?.[0]);
      await leads.click();
      await expect(page).toHaveURL(/\/home\?list=leads_without_owner&company=1$/);
      await expect(page.getByRole('heading', { level: 1, name: /no owner$/ })).toBeVisible();
      expect(await page.getByRole('main').getByRole('listitem').count()).toBe(
        Math.min(counted, 50),
      );
    }).toPass({ timeout: 45_000 });
  });

  test('is told of it once: the card is on Home, and no notice says the same', async ({ page }) => {
    await page.goto('/home');
    await expect(card(page)).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: /^Notifications/ }))).click();
    const centre = page.getByRole('dialog', { name: 'Notifications' });
    await expect(
      centre
        .getByRole('listitem')
        .or(centre.getByText(/^Nothing here yet/))
        .first(),
    ).toBeVisible();
    await expect(centre.getByText('Your morning briefing is ready')).toHaveCount(0);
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
