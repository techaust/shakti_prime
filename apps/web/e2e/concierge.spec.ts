import type { Page } from '@playwright/test';
import {
  CONCIERGE_CUSTOMERS,
  CONCIERGE_JOURNEY,
  type ConciergeDecision,
} from './concierge-fixtures';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { JOURNEY_SERVER_ENV } from './setup/server-env';
import { SNAPSHOT_COMPANY, SNAPSHOT_LEADS, WHATSAPP } from './support/users';
import { deliveryFrom, postDelivery, signatureOf } from './support/whatsapp-delivery';

// The WhatsApp Concierge (docs/03-roadmap-appendix/phase2.md §7.2, PRD AI-05 and AI-06). The seed
// gives the tele-caller, per project, three customers in company 1 whose chats the assistant
// answers, each with the assistant's reply waiting under Needs approval; the tele-caller sends one
// as written (S), edits one (E) and discards one (D), whose customer writes again meanwhile, and
// nothing reaches the customer before. The
// Executive reads the shadow report, where the snapshot company's one draft, recorded in Shadow,
// stands beside what the team sent.

const WROTE_AGAIN =
  /^The customer has written again since, .+\. Read the chat before you send this\.$/;

/** Opens the chat of this project's customer for `decision`, and its draft. */
async function openDraft(page: Page, decision: ConciergeDecision) {
  const name = CONCIERGE_CUSTOMERS[projectName()][decision];
  await page.goto('/messages');
  const list = page.getByRole('region', { name: 'Chats waiting for a reply' });
  const row = await hydrated(list.getByRole('button', { name: new RegExp(name) }).first());
  await row.click();
  const chat = page.getByRole('region', { name: 'WhatsApp' });
  await expect(chat.getByText(CONCIERGE_JOURNEY.message).last()).toBeVisible();
  const draft = chat.getByRole('region', { name: 'Reply drafted by the assistant' });
  await expect(draft.getByText(CONCIERGE_JOURNEY.draft)).toBeVisible();
  return { chat, draft };
}

test.describe('the assistant’s drafts, as the tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('sends a draft as written with S', async ({ page }) => {
    const { chat, draft } = await openDraft(page, 'send');
    await expect(chat.getByText('The assistant drafts replies', { exact: true })).toBeVisible();
    await expect(draft.getByRole('button', { name: 'Send' })).toHaveAttribute(
      'aria-keyshortcuts',
      'S',
    );
    await expectNoAxeViolations(page);
    // The draft alone: its time is masked.
    await snap(page, 'concierge-draft', {
      element: draft,
      mask: [draft.getByText(/^Drafted /)],
    });
    await draft.getByRole('button', { name: 'Send' }).focus();
    await page.keyboard.press('s');
    await expect(page.getByText('Your message is on its way.')).toBeVisible();
    await expect(draft).toHaveCount(0);
    await expect(
      chat.getByRole('list', { name: 'Messages in this chat' }).getByText(CONCIERGE_JOURNEY.draft),
    ).toBeVisible();
  });

  test('edits a draft with E and sends their own words', async ({ page }) => {
    const { chat, draft } = await openDraft(page, 'edit');
    await draft.getByRole('button', { name: 'Edit' }).focus();
    await page.keyboard.press('e');
    const words = draft.getByLabel('Your reply');
    await expect(words).toHaveValue(CONCIERGE_JOURNEY.draft);
    await expectNoAxeViolations(page);
    await words.fill(CONCIERGE_JOURNEY.edited);
    await draft.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByText('Your message is on its way.')).toBeVisible();
    await expect(
      chat.getByRole('list', { name: 'Messages in this chat' }).getByText(CONCIERGE_JOURNEY.edited),
    ).toBeVisible();
    await expect(chat.getByText(CONCIERGE_JOURNEY.draft)).toHaveCount(0);
  });

  test('discards a draft with D, once the customer wrote again, and nothing is sent', async ({
    page,
    request,
  }) => {
    test.setTimeout(150_000);
    // The same draft on the Agent Inbox: beside the message it answers, and edited in a box that
    // shows all of it.
    await page.goto('/inbox');
    const card = page
      .getByRole('listitem')
      .filter({ hasText: CONCIERGE_CUSTOMERS[projectName()].discard })
      .filter({ hasText: 'Reply to a customer on WhatsApp' });
    await expect(card.getByText('Customer wrote')).toBeVisible();
    await expect(card.getByText(CONCIERGE_JOURNEY.message)).toBeVisible();
    await expectNoAxeViolations(page);
    const edit = await hydrated(card.getByRole('button', { name: 'Edit' }));
    await edit.click();
    const dialog = page.getByRole('dialog', { name: 'Change before approving' });
    await expect(dialog.getByText(CONCIERGE_JOURNEY.message)).toBeVisible();
    const words = dialog.locator('textarea');
    await expect(words).toHaveValue(CONCIERGE_JOURNEY.draft);
    await expect(
      dialog.getByText('The customer gets these words on WhatsApp.', { exact: false }),
    ).toBeVisible();
    expect(await words.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);

    // The customer writes again while the Edit dialog is open: it says so there, on the card and in
    // the question, the words typed stay, and nothing is refused.
    const customer = CONCIERGE_CUSTOMERS[projectName()].discard;
    const profile = await page.context().newPage();
    await profile.goto(
      (await card.getByRole('link', { name: 'Open customer' }).getAttribute('href')) ?? '',
    );
    const phone = (await profile.locator('a[href^="tel:"]').first().getAttribute('href')) ?? '';
    await profile.close();
    await expect(page.getByText(WROTE_AGAIN)).toHaveCount(0);
    await edit.click();
    await words.fill(CONCIERGE_JOURNEY.edited);
    // The region stands, empty, for a screen reader to watch before its words come.
    await expect(dialog.getByRole('status')).toHaveText('');
    const delivery = deliveryFrom({ name: customer, phone }, CONCIERGE_JOURNEY.again);
    const signature = signatureOf(delivery, JOURNEY_SERVER_ENV.WHATSAPP_APP_SECRET);
    expect((await postDelivery(request, delivery, signature)).status()).toBe(200);
    // The page asks every 15 seconds.
    await expect(dialog.getByRole('status').getByText(WROTE_AGAIN)).toBeVisible({
      timeout: 40_000,
    });
    await expect(words).toHaveValue(CONCIERGE_JOURNEY.edited);
    await expect(dialog.getByRole('link', { name: /^Open the chat/ })).toHaveAttribute(
      'target',
      '_blank',
    );
    await expect(dialog.getByText(CONCIERGE_JOURNEY.again)).toHaveCount(0);
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(card.getByText(WROTE_AGAIN)).toBeVisible();
    await card.focus();
    await page.keyboard.press('a');
    const question = page.getByRole('dialog', { name: 'Approve this suggestion?' });
    await expect(question.getByText(WROTE_AGAIN)).toBeVisible();
    await expect(question.getByRole('button', { name: 'Approve' })).toBeEnabled();
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Cancel' }).click();
    await card.getByRole('link', { name: 'Open the chat' }).click();
    await expect(
      page.getByRole('region', { name: 'WhatsApp' }).getByText(CONCIERGE_JOURNEY.again),
    ).toBeVisible();

    const { chat, draft } = await openDraft(page, 'discard');
    await draft.getByRole('button', { name: 'Discard' }).focus();
    await page.keyboard.press('d');
    await expect(page.getByText('The draft was set aside.', { exact: false })).toBeVisible();
    await expect(draft).toHaveCount(0);
    await expect(chat.getByText(CONCIERGE_JOURNEY.draft)).toHaveCount(0);
    // The chat still waits for the team, whose reply box stays open.
    await expect(chat.getByLabel('Reply')).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('the WhatsApp assistant report, as an Executive', () => {
  test.use(signedInAs('executive'));

  test('lists each draft beside what the team sent', async ({ page }) => {
    await page.goto('/admin/agents');
    await showCompany(page, SNAPSHOT_COMPANY.name);
    await page.getByRole('link', { name: 'WhatsApp drafts' }).click();
    await expect(
      page.getByRole('heading', { name: 'What the WhatsApp assistant drafted', level: 1 }),
    ).toBeVisible();
    const summary = page.getByRole('region', { name: 'Its drafts' });
    await expect(summary.getByText('1 draft', { exact: true })).toBeVisible();
    const grid = dataGrid(page, 'Drafts, newest first');
    const row = grid
      .getByRole('row')
      .or(grid.getByRole('listitem'))
      .filter({ hasText: SNAPSHOT_LEADS[1].name })
      .first();
    await expect(row).toContainText(WHATSAPP.snapshot.message);
    await expect(row).toContainText(CONCIERGE_JOURNEY.shadowDraft);
    await expect(row).toContainText('Nothing sent yet');
    await expect(row).toContainText('Recorded while practising');
    await expectNoAxeViolations(page);
    // The seed's one draft alone, refreshed on every run: its time is masked.
    await snap(page, 'concierge-report', { element: grid, mask: [grid.locator('time')] });
  });
});
