import type { Page } from '@playwright/test';
import { expect, hydrated, projectName, signedInAs, test } from './support/fixtures';

// A list's filter row with no signal (docs/runs/phase7/vs-shell-panels.md, the lead's note of
// 25-12-2026). The router hands an address it cannot fetch to the browser, whose own error page took
// the place of the list and of what was typed. `/design` has the row every list has.

const SAID = 'You have no signal. The list stays as it is';

const row = (page: Page) => page.getByRole('search', { name: 'Find orders' });

async function openList(page: Page) {
  await page.goto('/design?view=parts');
  await hydrated(row(page).getByRole('searchbox'));
  // A mark of this very page, which a new one would not have.
  await page.evaluate(() => {
    document.body.dataset.stays = 'yes';
  });
}
const stays = (page: Page) =>
  expect(page.locator('body')).toHaveAttribute('data-stays', 'yes', { timeout: 1000 });

test.describe('a list with no signal', () => {
  test.use(signedInAs('executive'));

  test('stays with what was typed and pressed, and goes once the signal is back', async ({
    page,
    context,
  }) => {
    await openList(page);
    await context.setOffline(true);
    const box = row(page).getByRole('searchbox');
    await box.fill('pump');
    await expect(row(page).getByRole('status')).toContainText(SAID);
    await row(page).getByRole('button', { name: 'My orders' }).click();
    await row(page).getByRole('combobox', { name: 'Company' }).selectOption('motor');
    await page.waitForTimeout(4000);
    await stays(page);
    await expect(page).toHaveURL(/\/design\?view=parts$/);
    await expect(box).toHaveValue('pump');
    await expect(row(page).getByRole('button', { name: 'My orders' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await context.setOffline(false);
    await expect(page).toHaveURL(/find=pump/);
    await expect(page).toHaveURL(/mine=1/);
    await expect(page).toHaveURL(/company=motor/);
    await expect(row(page).getByText(SAID)).toHaveCount(0);
    await stays(page);
  });

  test('stays too where the phone says it is online and nothing arrives', async ({ page }) => {
    test.skip(projectName() === 'desktop-dark', 'the look does not matter here');
    await openList(page);
    await page.route('**/*', (route) => route.abort('internetdisconnected'));
    const box = row(page).getByRole('searchbox');
    await box.fill('pump');
    await expect(row(page).getByRole('status')).toContainText(SAID);
    await page.waitForTimeout(4000);
    await stays(page);
    await box.fill('pump sets');
    await page.waitForTimeout(1000);
    await stays(page);
    await expect(box).toHaveValue('pump sets');
    await page.unroute('**/*');
    await expect(page).toHaveURL(/find=pump\+sets/);
    await expect(row(page).getByText(SAID)).toHaveCount(0);
    await expect(box).toHaveValue('pump sets');
  });

  test('Customers, which searches in its own page, stays as well', async ({ page, context }) => {
    test.skip(projectName() === 'desktop-dark', 'the look does not matter here');
    await page.goto('/customers');
    const box = await hydrated(page.getByRole('searchbox', { name: 'Find a customer' }));
    await page.evaluate(() => {
      document.body.dataset.stays = 'yes';
    });
    await context.setOffline(true);
    await box.fill('hemraj');
    await page.waitForTimeout(2500);
    await stays(page);
    await expect(box).toHaveValue('hemraj');
  });
});
