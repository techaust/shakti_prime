import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { JOURNEY_SERVER_ENV } from './setup/server-env';
import { deliveryFrom, postDelivery, signatureOf } from './support/whatsapp-delivery';
import { WHATSAPP } from './support/users';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';

// WhatsApp chats (docs/03-roadmap-appendix/phase2.md §6.1, PRD WA-04). The seed records a new
// message from each project's customer of the tele-caller in company 1 on every run, so each
// project's chat waits for a reply with its window open. The journeys' app has no WhatsApp key, so a
// reply is queued and waits to be sent. The seed hands each chat to the team, which may give it
// back to the assistant (the Concierge's own journey is concierge.spec.ts). Messages has three
// views, and on a phone a chat is a screen of its own (docs/runs/phase7/vs-leads.md, point 5).

/** The chats of the view that is open. */
const listOf = (page: Page, name = 'Chats waiting for a reply') =>
  page.getByRole('region', { name }).or(page.getByRole('list', { name })).first();
const messagesOf = (page: Page) => page.getByRole('list', { name: 'Messages in this chat' });

/** The project's customer writes, and the open chat shows it by itself, read every 15 seconds. */
async function writesAgain(
  request: APIRequestContext,
  words: string,
  chat: Locator,
): Promise<void> {
  const text = `${words} ${String(Date.now()).slice(-6)}?`;
  const delivery = deliveryFrom(WHATSAPP.customers[projectName()], text);
  const signature = signatureOf(delivery, JOURNEY_SERVER_ENV.WHATSAPP_APP_SECRET);
  expect((await postDelivery(request, delivery, signature)).status()).toBe(200);
  await expect(chat.getByText(text)).toBeVisible({ timeout: 40_000 });
}

/** Opens the page of the project's own WhatsApp customer. */
async function openCustomer(page: Page): Promise<void> {
  const customer = WHATSAPP.customers[projectName()];
  await page.goto('/customers');
  // Found by the phone's last digits, so the customer is listed however many the run has added.
  const search = page.getByRole('searchbox', { name: 'Find a customer' });
  await hydrated(search);
  await search.fill(customer.phone.replace(/\D/g, '').slice(-4));
  await search.press('Enter');
  await page.getByRole('link', { name: customer.name }).first().click();
}

test.describe('as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('answers a waiting chat, finds it under Answered today, and goes back to the list', async ({
    page,
    request,
  }) => {
    test.setTimeout(150_000);
    const customer = WHATSAPP.customers[projectName()];
    const row = (list: Locator) =>
      list.getByRole('button', { name: new RegExp(customer.name) }).first();
    await page.goto('/messages');
    await expect(page.getByRole('heading', { name: 'Messages', level: 1 })).toBeVisible();
    const waiting = listOf(page);
    await (await hydrated(row(waiting))).click();
    await expect(page.getByRole('heading', { name: customer.name, level: 2 })).toBeVisible();
    await expect(messagesOf(page).getByText(WHATSAPP.customerMessage).last()).toBeVisible();
    await expectNoAxeViolations(page);
    const phone = projectName() === 'phone';
    if (phone) {
      // The chat is a screen of its own: the list went, and the browser's way back brings it again.
      await expect(waiting).toBeHidden();
      await expect(page.getByRole('link', { name: 'Answered today' })).toBeHidden();
      await page.goBack();
      await expect(row(waiting)).toBeVisible();
      await row(waiting).click();
    }

    // R goes to the reply box.
    const box = page.getByLabel('Reply', { exact: true });
    await expect(box).toBeVisible();
    await page.locator('body').press('r');
    await expect(box).toBeFocused();
    await expect(page.getByText(/^You can write freely until /)).toBeVisible();
    const reply = `The engineer can visit on Friday ${String(Date.now()).slice(-5)}.`;
    await box.fill(reply);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('Your message is on its way.')).toBeVisible();
    await expect(messagesOf(page).getByText(reply)).toBeVisible();
    await expect(box).toHaveValue('');
    if (!phone) {
      // The answered chat leaves the waiting list with the answer, before the list is read again
      // (every 15 seconds), and stays open beside it.
      await expect(waiting.getByRole('button', { name: new RegExp(customer.name) })).toHaveCount(
        0,
        { timeout: 5_000 },
      );
      await expect(messagesOf(page).getByText(reply)).toBeVisible();
    }

    // The team answers this chat, and may give it back to the assistant.
    await page.getByRole('button', { name: `More for ${customer.name}` }).click();
    await expect(
      page.getByRole('menuitem', { name: 'Let the assistant draft replies' }),
    ).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Open the customer' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expectNoAxeViolations(page);

    if (phone) {
      await page.getByRole('button', { name: 'Messages', exact: true }).first().click();
      await expect(page.getByRole('heading', { name: 'Messages', level: 1 })).toBeVisible();
    }
    await page.getByRole('link', { name: 'Answered today' }).click();
    const answered = listOf(page, 'Chats answered today');
    await expect(row(answered)).toBeVisible();
    await expectNoAxeViolations(page);
    // What the customer writes next is shown in the open chat, though it left this list with it.
    await row(answered).click();
    await expect(messagesOf(page).getByText(reply)).toBeVisible();
    await writesAgain(request, 'Please bring the pump’s price list too', messagesOf(page));
    if (phone) await page.getByRole('button', { name: 'Messages', exact: true }).first().click();
    await page.getByRole('link', { name: 'All chats' }).click();
    await expect(row(listOf(page, 'All chats'))).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('plays a voice note the customer sent, in the chat', async ({ page }) => {
    await openCustomer(page);
    const chat = page.getByRole('region', { name: 'WhatsApp' });
    const label = 'Voice note or sound from the customer';
    const note = chat.getByRole('listitem').filter({ hasText: label }).last();
    await (await hydrated(note.getByRole('button', { name: 'Play' }))).click();
    const player = note.getByLabel(label);
    await expect(player).toBeVisible();
    // The button went as the player came: the keyboard's place is on the player.
    await expect(player).toBeFocused();
    // The browser read the sound itself: it knows how long the one-second tone is.
    await expect
      .poll(() => player.evaluate((audio) => (audio as HTMLAudioElement).duration))
      .toBeGreaterThan(0.5);
    await expect(note.getByText('This browser cannot play the file.')).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('reads that a video came, and what to do about it', async ({ page }) => {
    await openCustomer(page);
    const chat = page.getByRole('region', { name: 'WhatsApp' });
    await expect(
      chat
        .getByText(
          'The customer sent a video. Videos are not kept here. Ask the customer for a photo of it, or call them.',
        )
        .last(),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('reads the chat on the customer’s page, and what they write next', async ({
    page,
    request,
  }) => {
    test.setTimeout(90_000);
    await openCustomer(page);
    const section = page.getByRole('region', { name: 'WhatsApp' });
    await expect(section.getByText(WHATSAPP.customerMessage).first()).toBeVisible();
    await expect(section.getByLabel('Reply', { exact: true })).toBeVisible();
    await writesAgain(request, 'Is the subsidy still open', messagesOf(page));
    await expectNoAxeViolations(page);
  });
});

test.describe('as Accounts', () => {
  test.use(signedInAs('accounts'));

  test('has no Messages, which needs messaging.send', async ({ page }) => {
    await page.goto('/messages');
    await expect(page.getByRole('heading', { name: 'Messages', level: 1 })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Messages' })).toHaveCount(0);
  });
});

test.describe('as the snapshot company’s caller', () => {
  test.use(signedInAs('snapshotCaller'));

  test('sees the chat that waits, with its last words, and moves through the list with J and K', async ({
    page,
  }) => {
    await page.goto('/messages');
    const list = listOf(page);
    const row = await hydrated(
      list.getByRole('button', { name: new RegExp(WHATSAPP.snapshot.customer.name) }),
    );
    // The row says what the customer wrote last.
    await expect(row).toContainText(WHATSAPP.snapshot.message);
    await snap(page, 'messages-list', { element: list, mask: [list.locator('time')] });
    if (projectName() === 'phone') await row.click();
    const chat = messagesOf(page);
    await expect(chat.getByText(WHATSAPP.snapshot.message)).toBeVisible();
    // W2: a photo older than three years shows what it was and that it was removed, with its
    // caption, and nothing to open.
    const removed = chat.getByRole('listitem').filter({
      hasText: WHATSAPP.snapshot.removedPhotoCaption,
    });
    await expect(
      removed.getByText('Photo from the customer · 240 KB · passed the file checks'),
    ).toBeVisible();
    await expect(
      removed.getByText('This file was removed after 3 years. The message stays.'),
    ).toBeVisible();
    await expect(removed.getByRole('button', { name: 'Open' })).toHaveCount(0);
    if (projectName() !== 'phone') {
      await page.keyboard.press('j');
      await page.keyboard.press('k');
      await expect(row).toBeFocused();
    }
    await expectNoAxeViolations(page);
    await snap(page, 'messages', { mask: [page.locator('time')] });
  });
});
