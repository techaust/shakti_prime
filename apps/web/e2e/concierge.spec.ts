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
import { openSuggestion } from './support/inbox';
import { JOURNEY_SERVER_ENV } from './setup/server-env';
import { SNAPSHOT_COMPANY, SNAPSHOT_LEADS, WHATSAPP } from './support/users';
import { deliveryFrom, postDelivery, signatureOf } from './support/whatsapp-delivery';
import { openView } from './support/customers';

// The WhatsApp Concierge (docs/03-roadmap-appendix/phase2.md §7.2, PRD AI-05 and AI-06). The seed
// gives the tele-caller, per project, three customers in company 1 whose chats the assistant
// answers, each with the assistant's reply waiting under Needs approval; the tele-caller sends one
// as written, changes one and clears one, whose customer writes again meanwhile, in the chat's one
// reply box, and nothing reaches the customer before. The Executive reads the shadow report, where
// the snapshot company's one draft, recorded in Shadow, stands beside what the team sent.

const WROTE_AGAIN =
  /^The customer has written again since, .+\. Read the chat before you send this\.$/;

/** Opens the chat of this project's customer for `decision`; its draft stands in the reply box. */
async function openDraft(page: Page, decision: ConciergeDecision) {
  const name = CONCIERGE_CUSTOMERS[projectName()][decision];
  await page.goto('/messages');
  const list = page.getByRole('list', { name: 'Chats waiting for a reply' });
  const row = await hydrated(list.getByRole('button', { name: new RegExp(name) }).first());
  await row.click();
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
  const chat = page.getByRole('list', { name: 'Messages in this chat' });
  await expect(chat.getByText(CONCIERGE_JOURNEY.message).last()).toBeVisible();
  const reply = page.getByRole('form', { name: 'Your reply' });
  const words = reply.getByLabel('Reply', { exact: true });
  await expect(words).toHaveValue(CONCIERGE_JOURNEY.draft);
  await expect(reply.getByText(WROTE_THIS)).toBeVisible();
  return { name, chat, reply, words };
}

const WROTE_THIS = 'The assistant wrote this. Change it as you like.';

test.describe('the assistant’s drafts, as the tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('sends a draft as the assistant wrote it', async ({ page }) => {
    const { name, chat, reply, words } = await openDraft(page, 'send');
    // The assistant answers this chat, and the team may take it over.
    await page.getByRole('button', { name: `More for ${name}` }).click();
    await expect(
      page.getByRole('menuitem', { name: 'Answer without the assistant' }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expectNoAxeViolations(page);
    // The reply alone: until when it may be sent is masked.
    await snap(page, 'concierge-draft', { element: reply, mask: [reply.locator('time')] });
    await reply.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByText('Your message is on its way.')).toBeVisible();
    await expect(chat.getByText(CONCIERGE_JOURNEY.draft)).toBeVisible();
    await expect(words).toHaveValue('');
    await expect(reply.getByText(WROTE_THIS)).toHaveCount(0);
  });

  test('changes a draft and sends their own words', async ({ page }) => {
    const { chat, reply, words } = await openDraft(page, 'edit');
    await words.fill(CONCIERGE_JOURNEY.edited);
    await expectNoAxeViolations(page);
    await reply.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByText('Your message is on its way.')).toBeVisible();
    await expect(chat.getByText(CONCIERGE_JOURNEY.edited)).toBeVisible();
    await expect(chat.getByText(CONCIERGE_JOURNEY.draft)).toHaveCount(0);
  });

  test('clears a draft once the customer wrote again, and nothing is sent', async ({
    page,
    request,
  }) => {
    test.setTimeout(150_000);
    // The same draft on the Agent Inbox: under the message it answers, in a box that shows all of it.
    const customer = CONCIERGE_CUSTOMERS[projectName()].discard;
    await page.goto('/inbox');
    const item = await openSuggestion(page, customer, `Reply to ${customer}`);
    await expect(item.getByText(CONCIERGE_JOURNEY.message)).toBeVisible();
    const words = item.getByLabel('The assistant’s reply');
    await expect(words).toHaveValue(CONCIERGE_JOURNEY.draft);
    await expect(item.getByText('The customer gets these words on WhatsApp.')).toBeVisible();
    expect(await words.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
    await expectNoAxeViolations(page);

    // The customer writes again while the reply is being changed: the item and its question say
    // so, the words typed stay, and nothing is refused.
    const profile = await page.context().newPage();
    await profile.goto(
      (await item.getByRole('link', { name: 'Open customer' }).getAttribute('href')) ?? '',
    );
    // A caller calls from the lead; the number is on the customer's page to read.
    await openView(profile, 'People and places');
    const phone =
      (await profile
        .getByText(/^\+91 /)
        .first()
        .textContent()) ?? '';
    await profile.close();
    await expect(page.getByText(WROTE_AGAIN)).toHaveCount(0);
    await words.fill(CONCIERGE_JOURNEY.edited);
    const delivery = deliveryFrom({ name: customer, phone }, CONCIERGE_JOURNEY.again);
    const signature = signatureOf(delivery, JOURNEY_SERVER_ENV.WHATSAPP_APP_SECRET);
    expect((await postDelivery(request, delivery, signature)).status()).toBe(200);
    // The page asks every 15 seconds; the region stands, empty, for a screen reader to watch.
    await expect(item.getByRole('status').getByText(WROTE_AGAIN)).toBeVisible({ timeout: 40_000 });
    await expect(words).toHaveValue(CONCIERGE_JOURNEY.edited);
    await expect(item.getByRole('link', { name: /^Open the chat/ })).toHaveAttribute(
      'target',
      '_blank',
    );
    await expect(item.getByText(CONCIERGE_JOURNEY.again)).toHaveCount(0);
    await expectNoAxeViolations(page);
    await item.focus();
    await page.keyboard.press('a');
    const question = page.getByRole('dialog', { name: 'Send reply?' });
    await expect(question.getByText(CONCIERGE_JOURNEY.edited)).toBeVisible();
    await expect(question.getByRole('button', { name: 'Send reply' })).toBeEnabled();
    await expectNoAxeViolations(page);
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    const [opened] = await Promise.all([
      page.waitForEvent('popup'),
      item.getByRole('link', { name: /^Open the chat/ }).click(),
    ]);
    await expect(
      opened
        .getByRole('list', { name: 'Messages in this chat' })
        .getByText(CONCIERGE_JOURNEY.again),
    ).toBeVisible();
    await opened.close();

    const { chat, reply, words: box } = await openDraft(page, 'discard');
    await reply.getByRole('button', { name: 'Clear' }).click();
    await expect(page.getByText('The draft was set aside.', { exact: false })).toBeVisible();
    // The chat still waits for the team, whose reply box stays open and empty.
    await expect(box).toHaveValue('');
    await expect(reply.getByText(WROTE_THIS)).toHaveCount(0);
    await expect(chat.getByText(CONCIERGE_JOURNEY.draft)).toHaveCount(0);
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
    await expect(row).toContainText('Recorded in shadow');
    await expectNoAxeViolations(page);
    // The seed's one draft alone, refreshed on every run: its time is masked.
    await snap(page, 'concierge-report', { element: grid, mask: [grid.locator('time')] });
  });
});
