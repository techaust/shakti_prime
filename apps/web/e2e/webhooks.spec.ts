import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { JOURNEY_SERVER_ENV } from './setup/server-env';
import { expect, hydrated, projectName, signedInAs, test } from './support/fixtures';
import { WHATSAPP } from './support/users';

// A real webhook delivery, end to end (docs/03-roadmap-appendix/phase2.md §5.1 and §6.1): Meta's
// recorded message, from the project's customer of messages.spec.ts to company 1's number, signed
// as Meta signs it with the phrase the journeys' server holds, posted to the route Meta calls. The
// route stores it, the server handles it after the answer (it has no queue), and the tele-caller
// reads the message in the chat. A delivery whose signature does not fit is refused and never shown.
//
// Signed here and not with `whatsappDelivery()` of `src/webhooks/signed-deliveries.ts`: that module
// loads the contracts, whose JSON the Playwright runner cannot import.

const ROUTE = '/api/v1/webhooks/meta/whatsapp';
const RECORDED = new URL(
  '../src/integrations/whatsapp/fixtures/inbound-text.json',
  import.meta.url,
);

interface Recorded {
  entry: {
    changes: {
      value: {
        metadata: { phone_number_id: string };
        contacts: { profile: { name: string }; wa_id: string }[];
        messages: { from: string; id: string; timestamp: string; text: { body: string } }[];
      };
    }[];
  }[];
}

/** The recorded delivery as the project's customer's message `text`, sent now, new to the server. */
function deliveryOf(text: string): string {
  const payload = JSON.parse(readFileSync(RECORDED, 'utf8')) as Recorded;
  const value = payload.entry[0]?.changes[0]?.value;
  const contact = value?.contacts[0];
  const message = value?.messages[0];
  if (value === undefined || contact === undefined || message === undefined) {
    throw new Error('the recorded WhatsApp delivery holds no message');
  }
  const customer = WHATSAPP.customers[projectName()];
  const waId = `91${customer.phone.replace(/\D/g, '')}`;
  value.metadata.phone_number_id = WHATSAPP.numbers[1].phoneNumberId;
  contact.wa_id = waId;
  contact.profile.name = customer.name;
  message.from = waId;
  message.id = `wamid.journeys.${randomUUID()}`;
  message.timestamp = String(Math.floor(Date.now() / 1000));
  message.text.body = text;
  return JSON.stringify(payload);
}

/** Meta's `X-Hub-Signature-256`: the hex HMAC-SHA256 of the body under the app's secret. */
function signatureOf(body: string, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

/** Posts the body as it is, byte for byte, since the signature is of the bytes. */
function post(request: APIRequestContext, body: string, signature?: string) {
  return request.post(ROUTE, {
    data: Buffer.from(body),
    headers: {
      'content-type': 'application/json',
      ...(signature === undefined ? {} : { 'x-hub-signature-256': signature }),
    },
  });
}

/**
 * The chat on the project's customer's own page, which shows it whether or not it waits for a
 * reply: messages.spec.ts answers the same chat from Messages, which then leaves its list.
 */
async function openChat(page: Page): Promise<Locator> {
  const { name, phone } = WHATSAPP.customers[projectName()];
  await page.goto('/customers');
  const search = await hydrated(page.getByRole('searchbox', { name: 'Find a customer' }));
  await search.fill(phone.replace(/\D/g, '').slice(-4));
  await search.press('Enter');
  await page.getByRole('link', { name }).first().click();
  const chat = page.getByRole('region', { name: 'WhatsApp' });
  await expect(chat.getByText(WHATSAPP.customerMessage).first()).toBeVisible();
  return chat;
}

/** The message, once it shows: it is recorded after the answer has gone, so the page is read again. */
async function expectShown(page: Page, chat: Locator, text: string): Promise<void> {
  await expect(async () => {
    await page.reload();
    await expect(chat.getByText(text)).toBeVisible({ timeout: 3_000 });
  }).toPass();
}

/** Words no earlier run used; a few letters, since six digits could be read as a one-time code. */
const words = (what: string): string => `${what}, my note ${randomUUID().slice(0, 5)}`;

test.describe('a delivery from WhatsApp', () => {
  test.use(signedInAs('teleCaller'));

  test('signed with the app’s phrase is taken, and its message is in the chat once', async ({
    page,
    request,
  }) => {
    const text = words('Please send the pump’s price list');
    const body = deliveryOf(text);
    const signature = signatureOf(body, JOURNEY_SERVER_ENV.WHATSAPP_APP_SECRET);
    const answer = await post(request, body, signature);
    expect(answer.status()).toBe(200);
    expect(await answer.json()).toEqual({ received: true });
    // Meta sends a delivery again when an answer is lost: taken, and still one message.
    expect((await post(request, body, signature)).status()).toBe(200);

    const chat = await openChat(page);
    await expectShown(page, chat, text);
    await expect(chat.getByText(text)).toHaveCount(1);
  });

  test('with a signature that does not fit is refused, and nothing of it is shown', async ({
    page,
    request,
  }) => {
    const secret = JOURNEY_SERVER_ENV.WHATSAPP_APP_SECRET;
    const refusedText = words('Please cancel my order');
    const body = deliveryOf(refusedText);
    // Signed with another phrase; changed after it was signed; not signed.
    const refused = [
      await post(request, body, signatureOf(body, 'a phrase the server does not hold')),
      await post(request, body.replace('Please', 'Do not'), signatureOf(body, secret)),
      await post(request, body),
    ];
    expect(refused.map((r) => r.status())).toEqual([401, 401, 401]);

    // A good delivery sent after them shows, so theirs would have shown by then.
    const text = words('Is the engineer coming today');
    const good = deliveryOf(text);
    expect((await post(request, good, signatureOf(good, secret))).status()).toBe(200);
    const chat = await openChat(page);
    await expectShown(page, chat, text);
    await expect(chat.getByText(refusedText.replace('Please ', ''))).toHaveCount(0);
  });
});
