import type { Page } from '@playwright/test';
import { callingHours, setClocks } from './support/clock';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  test,
} from './support/fixtures';
import { leadHeading, outcomeButton } from './support/lead-work';

// No signal in the workspaces (docs/runs/phase7/vs-leads.md, "The screens"): the page says it once,
// in its own words, keeps what is on it, and goes on by itself when the signal is back.

const band = (page: Page) => page.getByText('There is no signal', { exact: true });
const wentWrong = (page: Page) => page.getByText('Something went wrong on our side');

test.describe('with no signal', () => {
  test.use(signedInAs('snapshotCaller'));

  test('Messages says so once, and the chat that was pressed opens when it is back', async ({
    page,
    context,
  }) => {
    test.slow();
    await page.goto('/messages?view=all');
    const chats = page.getByRole('list', { name: 'All chats' }).getByRole('button');
    const last = await hydrated(chats.last());
    // At once, so that on a phone the code of a chat has not come yet either.
    await context.setOffline(true);
    await last.click();
    await expect(band(page)).toHaveCount(1);
    await expect(band(page)).toBeInViewport();
    await expect(wentWrong(page)).toHaveCount(0);
    await expectNoAxeViolations(page);
    await context.setOffline(false);
    await expect(band(page)).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByRole('list', { name: 'Messages in this chat' })).toBeVisible({
      timeout: 15_000,
    });
  });

  test('Calling says so once, and keeps the lead and its outcomes', async ({ page, context }) => {
    test.slow();
    await setClocks(context, callingHours('inside'));
    await page.goto('/calling');
    await hydrated(outcomeButton(page, 'Interested'));
    const name = await page.getByRole('heading', { level: 1 }).innerText();
    await context.setOffline(true);
    await expect(band(page)).toHaveCount(1);
    await expect(band(page)).toBeInViewport();
    // The next lead cannot be read, so this one stays.
    await page.keyboard.press('n');
    await expect(leadHeading(page, name)).toBeVisible();
    await expect(outcomeButton(page, 'Interested')).toBeVisible();
    await expect(band(page)).toHaveCount(1);
    await expect(band(page)).toBeInViewport();
    await expect(wentWrong(page)).toHaveCount(0);
    await expectNoAxeViolations(page);
    await context.setOffline(false);
    await expect(band(page)).toHaveCount(0, { timeout: 15_000 });
  });
});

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
    const box = await hydrated(
      page.getByRole('searchbox', { name: 'Name, village or last digits' }),
    );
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
