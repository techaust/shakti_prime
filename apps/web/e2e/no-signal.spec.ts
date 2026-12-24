import type { Page } from '@playwright/test';
import { callingHours, setClocks } from './support/clock';
import { expect, expectNoAxeViolations, hydrated, signedInAs, test } from './support/fixtures';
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
