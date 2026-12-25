import type { Page } from '@playwright/test';
import { SHADOW_PACK } from './shadow-pack-fixtures';
import { expect, expectNoAxeViolations, signedInAs, snap, test } from './support/fixtures';
import { kindOfWork, openRecord } from './support/assistants';

// The G2 shadow review pack (docs/03-roadmap-appendix/phase2.md §8.1). The Executive opens the
// WhatsApp assistant's and the Co-pilot's records at one week of June 2025 in company 2, where the
// seed keeps the journey's own customer and the agents' work on it (`setup/shadow-pack.ts`), which
// no other journey reads or writes: the figures per kind, the spending per lead and the hand-offs
// are the seed's alone, whichever journeys ran first, so they are read and pictured whole. Then the
// suggestions to review of that week, and printed, the sheet alone, light in every theme.

/** Opens an assistant's record at the journey's week of company 2. */
const openReport = (page: Page, name: 'WhatsApp replies' | 'Call notes') =>
  openRecord(page, SHADOW_PACK.company.name, name, SHADOW_PACK);

const period = `${SHADOW_PACK.company.name}, ${SHADOW_PACK.from} to ${SHADOW_PACK.to}`;

test.describe('the suggestions to review, as an Executive', () => {
  test.use(signedInAs('executive'));

  test('shows the WhatsApp assistant’s figures, and its drafted replies to review printed light', async ({
    page,
  }) => {
    await openReport(page, 'WhatsApp replies');
    const kinds = page.getByRole('region', { name: 'By kind of work' });
    // Two replies in Shadow (judged by reading them), one refused; the facts and the callback a
    // person bore out after them.
    const replies = kindOfWork(page, 'Reply to a customer on WhatsApp');
    await expect(replies).toContainText('2 not known yet');
    await expect(replies).toContainText(': 1');
    await expect(kinds).toContainText('A reply recorded while practising is judged by reading it');
    for (const kind of ['Record details the customer gave', 'Add a follow-up task']) {
      await expect(kindOfWork(page, kind)).toContainText('1 the same');
    }
    await expect(kinds).toContainText('₹14.00 on 5 pieces of work in this period.');
    const lead = page.getByText('Cost of one lead', { exact: true }).locator('..');
    await expect(lead).toContainText('₹14.00');
    await expect(lead).toContainText('₹14.00 for 1 lead');
    const handoffs = page.getByRole('region', { name: 'Chats handed to the team' });
    await expect(handoffs).toContainText('Handed over by the assistant');
    await expect(handoffs).toContainText('A question only the team can answer');
    await expectNoAxeViolations(page);
    await snap(page, 'concierge-kinds', { element: kinds });
    await snap(page, 'concierge-handoffs', { element: handoffs });

    await page.getByRole('link', { name: 'Look at a few' }).click();
    await expect(
      page.getByRole('heading', {
        name: "The WhatsApp assistant's suggestions to review",
        level: 1,
      }),
    ).toBeVisible();
    const sheet = page.getByTestId('shadow-review');
    await expect(sheet.getByRole('heading', { name: period })).toBeVisible();
    await expect(sheet.getByText('2 of 2 drafted replies in this period')).toBeVisible();
    const items = sheet
      .getByRole('list', { name: 'Suggestions, oldest first' })
      .getByRole('listitem');
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText(SHADOW_PACK.asked);
    await expect(items.nth(0)).toContainText(SHADOW_PACK.drafts[0]);
    await expect(items.nth(0)).toContainText(SHADOW_PACK.sent);
    await expect(items.nth(1)).toContainText(SHADOW_PACK.drafts[1]);
    await expect(items.nth(1)).toContainText('Nothing yet');
    for (const item of [items.nth(0), items.nth(1)]) {
      await expect(item).toContainText('Recorded while practising');
      await expect(item).toContainText('Compared with the team');
      await expect(item).toContainText('Not known yet');
    }
    await expectNoAxeViolations(page);
    await snap(page, 'concierge-review', { element: sheet });

    // Printed: the sheet alone, light whatever the theme, without its buttons or the menu.
    await page.emulateMedia({ media: 'print' });
    const printed = page.locator('.print-sheet');
    await expect
      .poll(() => printed.evaluate((el) => getComputedStyle(el).backgroundColor))
      .toBe('rgb(255, 255, 255)');
    // The paper's edge too, which the browser paints in the root's own colours (black in dark).
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme))
      .toBe('light');
    await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Print' })).toBeHidden();
    await expect(items.nth(0)).toBeVisible();
    await snap(page, 'concierge-review-print', { element: sheet });
    await page.emulateMedia({ media: null });
  });

  test('shows the Co-pilot’s figures and its suggestions to review', async ({ page }) => {
    await openReport(page, 'Call notes');
    const kinds = page.getByRole('region', { name: 'By kind of work' });
    // Follow-ups: one in Shadow nobody set (not known yet), one a person approved (agreed); a
    // template a person rejected (differed).
    const tasks = kindOfWork(page, 'Add a follow-up task');
    for (const part of ['1 approved', '1 the same', '1 not known yet']) {
      await expect(tasks).toContainText(part);
    }
    const templates = kindOfWork(page, 'Send a WhatsApp follow-up');
    for (const part of ['1 turned down', '1 different']) {
      await expect(templates).toContainText(part);
    }
    await expect(kinds).toContainText('₹3.00 on 3 pieces of work in this period.');
    await expect(kinds).toContainText('This assistant hands nothing over');
    await expect(page.getByText('Cost of one lead', { exact: true }).locator('..')).toContainText(
      '₹3.00 for 1 lead',
    );
    await expectNoAxeViolations(page);
    await snap(page, 'copilot-kinds', { element: kinds });

    await page.getByRole('link', { name: 'Look at a few' }).click();
    await expect(
      page.getByRole('heading', { name: 'Call notes: suggestions to review', level: 1 }),
    ).toBeVisible();
    const sheet = page.getByTestId('shadow-review');
    await expect(sheet.getByRole('heading', { name: period })).toBeVisible();
    await expect(sheet.getByText('3 of 3 suggestions in this period')).toBeVisible();
    await expect(sheet.getByText('The checks refused nothing in this period.')).toBeVisible();
    const items = sheet
      .getByRole('list', { name: 'Suggestions, oldest first' })
      .getByRole('listitem');
    await expect(items).toHaveCount(3);
    await expect(items.nth(0)).toContainText('Task: Ask about the borewell depth');
    await expect(items.nth(0)).toContainText('Not known yet');
    await expect(items.nth(1)).toContainText('Quote ready (Follow-up message)');
    await expect(items.nth(1)).toContainText('Rejected');
    await expect(items.nth(1)).toContainText('Differed');
    await expect(items.nth(2)).toContainText('Task: Send the pump brochure');
    await expect(items.nth(2)).toContainText('Approved');
    await expectNoAxeViolations(page);
    await snap(page, 'copilot-review', { element: sheet });
  });
});
