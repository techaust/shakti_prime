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
import { SNAPSHOT_COMPANY, SNAPSHOT_LEADS, WHATSAPP } from './support/users';

// The WhatsApp Concierge (docs/03-roadmap-appendix/phase2.md §7.2, PRD AI-05 and AI-06). The seed
// gives the tele-caller, per project, three customers in company 1 whose chats the assistant
// answers, each with the assistant's reply waiting under Needs approval; the tele-caller sends one
// as written, changes one and clears one in the chat's one reply box, and nothing reaches the
// customer before. The
// Executive reads the shadow report, where the snapshot company's one draft, recorded in Shadow,
// stands beside what the team sent.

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

  test('clears a draft, and nothing is sent', async ({ page }) => {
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
    const proposed = dialog.locator('textarea');
    await expect(proposed).toHaveValue(CONCIERGE_JOURNEY.draft);
    await expect(
      dialog.getByText('The customer gets these words on WhatsApp.', { exact: false }),
    ).toBeVisible();
    expect(await proposed.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);

    const { chat, reply, words } = await openDraft(page, 'discard');
    await reply.getByRole('button', { name: 'Clear' }).click();
    await expect(page.getByText('The draft was set aside.', { exact: false })).toBeVisible();
    // The chat still waits for the team, whose reply box stays open and empty.
    await expect(words).toHaveValue('');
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
