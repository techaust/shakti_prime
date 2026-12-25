import type { Page } from '@playwright/test';
import { CONVERTING_LEADS, converterKey } from './converting-fixtures';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { callingHours, setClocks } from './support/clock';
import { leadHeading, openLead } from './support/lead-work';
import { signInThroughScreens } from './support/sign-in';
import { emailFor, SNAPSHOT_LEADS, WHATSAPP } from './support/users';

// A lead's own page (docs/runs/phase7/vs-leads.md, points 1 and 2): opened from its address by the
// caller who has it, by Accounts, who may only read it, and by a caller of another company, for
// whom it is not there. Its tab stands in the address.

const LEAD = SNAPSHOT_LEADS[1];

const tab = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Parts of this lead' })
    .getByRole('link', { name: new RegExp(`^${name}`) });
const isOpen = (page: Page, name: string) =>
  expect(tab(page, name)).toHaveAttribute('aria-current', /page|true/);
const more = (page: Page, name: string) => page.getByRole('button', { name: `More for ${name}` });

test.describe('a lead’s page as the caller who has it', () => {
  test.use(signedInAs('snapshotCaller'));

  test('opens from the customer’s chat, at each part of it, and not for a stranger', async ({
    page,
    context,
    browser,
  }) => {
    test.setTimeout(120_000);
    await setClocks(context, callingHours('inside'));
    // From Calling, Message opens the lead at its messages.
    await page.goto('/calling');
    await openLead(page, LEAD.name);
    await page.getByRole('main').getByRole('link', { name: 'Message', exact: true }).click();
    await expect(page).toHaveURL(/\/leads\/\d+\/[0-9a-f-]+\?tab=messages$/);
    await expect(leadHeading(page, LEAD.name)).toBeVisible();
    await isOpen(page, 'Messages');
    await expect(page.getByText(WHATSAPP.snapshot.message).first()).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'lead-messages', { mask: [page.locator('time')] });

    // The tab goes into the address, so the page opens at the same part again.
    await (await hydrated(tab(page, 'Calls'))).click();
    await isOpen(page, 'Calls');
    await expect(page).toHaveURL(/\?tab=calls$/);
    await page.reload();
    await isOpen(page, 'Calls');
    await expect(page.getByRole('region', { name: 'How did the call go?' })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'lead-calls', { mask: [page.locator('time')] });

    await (await hydrated(tab(page, 'Size'))).click();
    await isOpen(page, 'Size');
    await expect(page.getByRole('region', { name: 'This lead' })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'lead-size', { mask: [page.locator('time')] });
    const address = page.url();

    // A caller of another company finds nothing there.
    const stranger = await browser.newContext({
      storageState: signedInAs('teleCaller').storageState,
    });
    try {
      const other = await stranger.newPage();
      await other.goto(address);
      await expect(other.getByRole('heading', { name: /We couldn.t find this/ })).toBeVisible();
      await expect(other.getByText(LEAD.name)).toHaveCount(0);
    } finally {
      await stranger.close();
    }
  });
});

test.describe('a lead’s page as the converter who has it', () => {
  test('makes a quote in place, asks when to call back, and is only read by Accounts', async ({
    page,
    context,
    browser,
  }) => {
    test.setTimeout(120_000);
    const { name } = CONVERTING_LEADS.held;
    await signInThroughScreens(page, emailFor(converterKey(projectName())));
    await setClocks(context, callingHours('inside'));
    await page.goto('/converting');
    await openLead(page, name);
    // A tab of the lead beside the queue is a link to the lead's own page.
    await page.goto((await tab(page, 'Size').getAttribute('href')) ?? '/leads');
    await expect(leadHeading(page, name)).toBeVisible();
    await expect(page.getByText('The order is held for credit')).toBeVisible();

    const address = page.url();

    await (await hydrated(page.getByRole('button', { name: /^Make a quote/ }))).click();
    const quote = page.getByRole('region', { name: 'Make a quote' });
    // The button pressed is gone, and the keyboard is on the way back.
    await expect(quote.getByRole('button', { name: 'Back to the lead' })).toBeFocused();
    await expect(quote.getByLabel('Item or kit')).toBeVisible();
    // One main button at a time: the quote's own.
    await expect(page.getByRole('button', { name: /^Make a quote/ })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await quote.getByRole('button', { name: 'Back to the lead' }).click();
    await isOpen(page, 'Size');
    await expect(page.getByRole('button', { name: /^Make a quote/ })).toBeFocused();

    // The question opens from More, and the focus comes back to it.
    await more(page, name).click();
    await page.getByRole('menuitem', { name: 'Set a call back' }).click();
    const question = page.getByRole('alertdialog');
    await expect(question).toBeVisible();
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    await expect(more(page, name)).toBeFocused();

    // Accounts reads the lead: no call, no quote, no question, and the way to its customer.
    const accounts = await browser.newContext({
      storageState: signedInAs('journeyAccounts').storageState,
    });
    try {
      const reader = await accounts.newPage();
      await reader.goto(address);
      await expect(leadHeading(reader, name)).toBeVisible();
      await expect(reader.getByRole('button', { name: /^(Call|Make a quote)/ })).toHaveCount(0);
      await (await hydrated(more(reader, name))).click();
      await expect(reader.getByRole('menuitem', { name: 'Open the customer' })).toBeVisible();
      for (const entry of ['Give to someone else', 'Follow up later', 'Close as lost']) {
        await expect(reader.getByRole('menuitem', { name: entry })).toHaveCount(0);
      }
      await reader.keyboard.press('Escape');
      await (await hydrated(tab(reader, 'Calls'))).click();
      await expect(reader.getByRole('region', { name: 'How did the call go?' })).toHaveCount(0);
      await expectNoAxeViolations(reader);
    } finally {
      await accounts.close();
    }
  });
});
