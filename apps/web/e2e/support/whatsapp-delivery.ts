import type { APIRequestContext } from '@playwright/test';
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { WHATSAPP } from './users';

// A customer's WhatsApp message as Meta delivers it, for the journeys: Meta's recorded delivery
// with the customer, the words and the moment put in, signed as Meta signs it and posted to the
// route Meta calls.
//
// Signed here and not with `whatsappDelivery()` of `src/webhooks/signed-deliveries.ts`: that module
// loads the contracts, whose JSON the Playwright runner cannot import.

const ROUTE = '/api/v1/webhooks/meta/whatsapp';
const RECORDED = new URL(
  '../../src/integrations/whatsapp/fixtures/inbound-text.json',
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

/** The recorded delivery as `customer`'s message `text` to company 1, sent now, new to the server. */
export function deliveryFrom(
  customer: { readonly name: string; readonly phone: string },
  text: string,
): string {
  const payload = JSON.parse(readFileSync(RECORDED, 'utf8')) as Recorded;
  const value = payload.entry[0]?.changes[0]?.value;
  const contact = value?.contacts[0];
  const message = value?.messages[0];
  if (value === undefined || contact === undefined || message === undefined) {
    throw new Error('the recorded WhatsApp delivery holds no message');
  }
  const waId = `91${customer.phone.replace(/\D/g, '').slice(-10)}`;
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
export function signatureOf(body: string, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

/** Posts the body as it is, byte for byte, since the signature is of the bytes. */
export function postDelivery(request: APIRequestContext, body: string, signature?: string) {
  return request.post(ROUTE, {
    data: Buffer.from(body),
    headers: {
      'content-type': 'application/json',
      ...(signature === undefined ? {} : { 'x-hub-signature-256': signature }),
    },
  });
}
