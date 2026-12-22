import { isAadhaarNumber, verhoeffCheckDigit } from '@shakti/contracts/masking';
import { describe, expect, it } from 'vitest';
import whatsappInbound from '../integrations/whatsapp/fixtures/inbound-text.json';
import whatsappStatuses from '../integrations/whatsapp/fixtures/statuses.json';
import exotelIncoming from './fixtures/exotel-incoming.json';
import googleLeadform from './fixtures/google-leadform.json';
import leadgen from './fixtures/leadgen.json';
import livekit from './fixtures/livekit.json';
import { WEBHOOK_VERIFIERS } from './providers';
import { maskedAnswer, maskedText, maskEveryString, maskTextAt, updateAt } from './typed-text';

// The typed text of each provider's delivery, masked before `webhook_inbox` keeps it (SECURITY §5,
// phase 2 design §5.1). Every number is made up, its last digit the Verhoeff check digit as a real
// Aadhaar number's is.

/** Eleven digits and their Verhoeff check digit: twelve digits that pass Aadhaar's check. */
const valid = (body: string): string => `${body}${verhoeffCheckDigit(body)}`;
/** The same eleven digits with a check digit that fails. */
const invalid = (body: string): string =>
  `${body}${String((Number(verhoeffCheckDigit(body)) + 1) % 10)}`;
const spaced = (d: string): string => `${d.slice(0, 4)} ${d.slice(4, 8)} ${d.slice(8)}`;

const AADHAAR = valid('23456789012');
/** A WhatsApp number (`91…`) that passes Aadhaar's check as well: never masked where it is a number. */
const WA_ID = valid('91987654321');
/** An id of twelve digits that passes the check too: ids are never masked. */
const ID = valid('34567890123');
/** A phone, typed with spaces as people do, whose digits fail the check. */
const PHONE = invalid('91987654320');
const PHONE_SPACED = `+${PHONE.slice(0, 2)} ${PHONE.slice(2, 7)} ${PHONE.slice(7)}`;

const TYPED = `Mera Aadhaar ${spaced(AADHAAR)} hai`;
const MASKED = `Mera Aadhaar XXXX XXXX ${AADHAAR.slice(8)} hai`;

/** The provider's masking, as the route runs it before storing. */
function masking(provider: 'meta_whatsapp' | 'meta_leadgen' | 'google_leadform') {
  const verifier = WEBHOOK_VERIFIERS[provider];
  if (!('maskText' in verifier)) throw new Error(`${provider} masks nothing`);
  return (payload: unknown): unknown => verifier.maskText?.(payload);
}
const maskWhatsApp = masking('meta_whatsapp');
const maskLeadgen = masking('meta_leadgen');
const maskGoogle = masking('google_leadform');

describe('the made-up numbers', () => {
  it('are what each case says', () => {
    expect([AADHAAR, WA_ID, ID].map(isAadhaarNumber)).toEqual([true, true, true]);
    expect(isAadhaarNumber(PHONE)).toBe(false);
    expect(maskedText(TYPED)).toBe(MASKED);
    // As text, the phone is masked like a misread Aadhaar number: the lead forms keep it whole.
    expect(maskedText(PHONE_SPACED)).not.toBe(PHONE_SPACED);
  });
});

/** A WhatsApp delivery with `text` in every place a person types, and numbers and ids beside. */
function whatsapp(text: string) {
  const message = (id: string, type: string, body: Record<string, unknown>) => ({
    from: WA_ID,
    id: `wamid.${id}`,
    timestamp: '1790575200',
    type,
    context: { from: WA_ID, id: `wamid.${ID}` },
    ...body,
  });
  const messages = [
    message('text', 'text', { text: { body: text } }),
    message('image', 'image', {
      image: { id: ID, mime_type: 'image/jpeg', sha256: 'c2hhMjU2', caption: text },
    }),
    message('video', 'video', {
      video: { id: ID, mime_type: 'video/mp4', caption: text },
    }),
    message('document', 'document', {
      document: { id: ID, mime_type: 'application/pdf', caption: text, filename: text },
    }),
    message('location', 'location', {
      location: { latitude: 27.61, longitude: 75.14, name: text, address: text },
    }),
    message('button', 'button', { button: { payload: `quote-${ID}`, text } }),
    message('reply', 'interactive', {
      interactive: { type: 'button_reply', button_reply: { id: ID, title: text } },
    }),
    message('list', 'interactive', {
      interactive: {
        type: 'list_reply',
        list_reply: { id: ID, title: text, description: text },
      },
    }),
    message('flow', 'interactive', {
      interactive: {
        type: 'nfm_reply',
        nfm_reply: {
          name: 'flow',
          body: text,
          // Answers nested at any depth, all the person's but the token.
          response_json: JSON.stringify({
            answer: text,
            items: [{ note: text, quantity: 2 }, [text]],
            details: { site: { address: text, pin: '332001' } },
            flow_token: ID,
          }),
        },
      },
    }),
    message('order', 'order', {
      order: {
        catalog_id: ID,
        text,
        product_items: [
          {
            product_retailer_id: ID,
            quantity: 1,
            item_price: Number(ID),
            currency: 'INR',
          },
        ],
      },
    }),
    message('card', 'contacts', {
      contacts: [
        {
          name: { formatted_name: text, first_name: text, last_name: text },
          phones: [{ phone: `+${WA_ID}`, wa_id: WA_ID, type: 'MOBILE' }],
          emails: [{ email: text, type: 'HOME' }],
          addresses: [{ street: text, city: text, zip: '332001', type: 'HOME' }],
          org: { company: text, title: text },
          urls: [{ url: text, type: 'WORK' }],
          birthday: '1987-11-04',
        },
      ],
    }),
    message('system', 'system', {
      system: {
        body: `User changed from ${WA_ID}`,
        wa_id: WA_ID,
        type: 'user_changed_number',
      },
    }),
  ];
  const metadata = { display_phone_number: WA_ID, phone_number_id: ID };
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: ID,
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata,
              contacts: [{ profile: { name: text }, wa_id: WA_ID }],
              messages,
              statuses: [
                {
                  id: `wamid.${ID}`,
                  status: 'delivered',
                  timestamp: '1790575300',
                  recipient_id: WA_ID,
                  conversation: { id: ID },
                },
              ],
            },
          },
          // A number on the WhatsApp Business app too: what its owner sent from the app, and the
          // chats synced from it, in the same message shape.
          {
            field: 'smb_message_echoes',
            value: {
              messaging_product: 'whatsapp',
              metadata,
              message_echoes: messages.map((m) => ({ ...m, from: WA_ID, to: WA_ID })),
            },
          },
          {
            field: 'history',
            value: {
              messaging_product: 'whatsapp',
              metadata,
              history: [
                {
                  metadata: { phase: 0, chunk_order: 1, progress: 100 },
                  threads: [{ id: WA_ID, messages }],
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

describe('a WhatsApp delivery', () => {
  it('masks the number a person typed in each place, and nothing else', () => {
    expect(maskWhatsApp(whatsapp(TYPED))).toEqual(whatsapp(MASKED));
  });

  it('keeps the phone numbers, wa_id, ids, times and amounts as they came', () => {
    const kept = JSON.stringify(maskWhatsApp(whatsapp(TYPED)));
    expect(kept).not.toContain(spaced(AADHAAR));
    expect(kept.split(WA_ID).length).toBe(JSON.stringify(whatsapp(TYPED)).split(WA_ID).length);
    expect(kept.split(ID).length).toBe(JSON.stringify(whatsapp(TYPED)).split(ID).length);
  });

  it('masks the sender’s number only where they typed it, not as the sender', () => {
    const typedNumber = whatsapp(`My number ${WA_ID}`);
    const kept = maskWhatsApp(typedNumber) as {
      entry: { changes: { value: { messages: unknown[]; contacts: { wa_id: string }[] } }[] }[];
    };
    const value = kept.entry[0]?.changes[0]?.value;
    expect(value?.messages[0]).toMatchObject({
      from: WA_ID,
      text: { body: `My number XXXXXXXX${WA_ID.slice(8)}` },
    });
    expect(value?.contacts[0]?.wa_id).toBe(WA_ID);
  });

  it('keeps a delivery with no number byte for byte, the same value as it came', () => {
    for (const payload of [whatsappInbound, whatsappStatuses, whatsapp('5 HP ka rate batao')]) {
      const before = JSON.stringify(payload);
      expect(maskWhatsApp(payload)).toBe(payload);
      expect(JSON.stringify(payload)).toBe(before);
    }
  });

  it('leaves a typed number in the delivery it was given, and a text body that is no JSON', () => {
    const payload = whatsapp(TYPED);
    const before = JSON.stringify(payload);
    maskWhatsApp(payload);
    expect(JSON.stringify(payload)).toBe(before);
    expect(maskWhatsApp(TYPED)).toBe(TYPED);
  });
});

/** A Lead Ads delivery, with answers as the Graph API gives them, should Meta add them. */
function leadgenWithAnswers(text: string, custom: string) {
  const delivery = structuredClone(leadgen) as {
    entry: { changes: { value: Record<string, unknown> }[] }[];
  };
  const value = delivery.entry[0]?.changes[0]?.value;
  if (value !== undefined) {
    value.field_data = [
      { name: 'full_name', values: ['Suresh Jakhar'] },
      { name: 'phone_number', values: [`+${WA_ID}`] },
      { name: 'email', values: [`${AADHAAR}@example.com`] },
      { name: 'what_do_you_need', values: [text, '7.5 HP'] },
      { name: 'whatsapp_number', values: [PHONE_SPACED] },
      { name: 'other_number', values: [custom] },
    ];
  }
  return delivery;
}

describe('a Lead Ads delivery', () => {
  it('carries only ids, kept as they came', () => {
    expect(maskLeadgen(leadgen)).toBe(leadgen);
  });

  it('would mask a typed answer, but not a phone or email question’s, nor an answer that is a phone', () => {
    expect(maskLeadgen(leadgenWithAnswers(TYPED, WA_ID))).toEqual(
      // A twelve-digit answer that passes Aadhaar's check is masked even if it was a phone.
      leadgenWithAnswers(MASKED, `XXXXXXXX${WA_ID.slice(8)}`),
    );
  });
});

/** A Google lead as the route keeps it (no form key), with `text` in a question of the form's own. */
/** The recorded Google lead as the route keeps it, without its form key. */
const STORED_GOOGLE: Record<string, unknown> = Object.fromEntries(
  Object.entries(googleLeadform).filter(([key]) => key !== 'google_key'),
);

function google(text: string, custom: string) {
  return {
    ...STORED_GOOGLE,
    form_id: Number(ID),
    user_column_data: [
      ...googleLeadform.user_column_data,
      { column_id: 'PHONE_NUMBER', column_name: 'User Phone', string_value: `+${WA_ID}` },
      { column_id: 'WORK_PHONE', column_name: 'Work Phone', string_value: WA_ID },
      { column_id: 'EMAIL', column_name: 'Email', string_value: `${AADHAAR}@example.com` },
      { column_id: 'what_do_you_need', column_name: 'What do you need', string_value: text },
      { column_id: 'whatsapp_number', column_name: 'WhatsApp number', string_value: PHONE_SPACED },
      { column_id: 'id_number', column_name: 'Any number', string_value: custom },
    ],
  };
}

describe('a Google lead form delivery', () => {
  it('masks a typed answer, but not a phone or email column’s, nor an answer that is a phone', () => {
    expect(maskGoogle(google(TYPED, AADHAAR))).toEqual(
      google(MASKED, `XXXXXXXX${AADHAAR.slice(8)}`),
    );
  });

  it('keeps a lead with no number byte for byte, the same value as it came', () => {
    expect(maskGoogle(STORED_GOOGLE)).toBe(STORED_GOOGLE);
    const plain = google('Solar pump chahiye', 'none');
    expect(maskGoogle(plain)).toBe(plain);
  });
});

describe('Exotel and LiveKit deliveries', () => {
  it('carry no typed text, and are stored as they came', () => {
    for (const provider of ['exotel_status', 'exotel_incoming', 'livekit'] as const) {
      expect('maskText' in WEBHOOK_VERIFIERS[provider], provider).toBe(false);
    }
    expect(exotelIncoming.CallFrom).toBeTruthy();
    expect(livekit.id).toBeTruthy();
  });
});

describe('the path helpers', () => {
  it('apply only at the path, over every item and value under `*`', () => {
    const tree = { a: [{ b: TYPED, c: TYPED }, { b: 4 }], d: { e: TYPED, f: TYPED } };
    expect(
      maskTextAt(tree, [
        ['a', '*', 'b'],
        ['d', '*'],
      ]),
    ).toEqual({
      a: [{ b: MASKED, c: TYPED }, { b: 4 }],
      d: { e: MASKED, f: MASKED },
    });
  });

  it('keep an object’s keys in their order and a `__proto__` key as a key', () => {
    const tree = JSON.parse(`{"z":1,"__proto__":{"x":"${TYPED}"},"a":"${TYPED}"}`) as unknown;
    const out = updateAt(tree, ['__proto__', 'x'], () => 'masked');
    expect(JSON.stringify(out)).toBe(`{"z":1,"__proto__":{"x":"masked"},"a":"${TYPED}"}`);
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
  });

  it('keep a lead form’s phone whole after a `+`, as the command runner does, and mask a bare number that passes the check', () => {
    expect(maskedAnswer(PHONE_SPACED, false)).toBe(PHONE_SPACED);
    // After a `+` a phone, whatever its digits, spaced or not.
    expect(maskedAnswer(`+${WA_ID}`, false)).toBe(`+${WA_ID}`);
    expect(maskedAnswer(` +${spaced(WA_ID)}`, false)).toBe(` +${spaced(WA_ID)}`);
    // Bare, twelve digits that pass the check are masked, a phone or not.
    expect(maskedAnswer(WA_ID, false)).toBe(`XXXXXXXX${WA_ID.slice(8)}`);
    expect(maskedAnswer(AADHAAR, false)).toBe(`XXXXXXXX${AADHAAR.slice(8)}`);
    // A bare phone whose digits fail the check stays.
    expect(maskedAnswer(PHONE, false)).toBe(PHONE);
    expect(maskedAnswer(`+${WA_ID}`, true)).toBe(`+${WA_ID}`);
    expect(maskedAnswer(WA_ID, true)).toBe(WA_ID);
    expect(maskedAnswer(TYPED, false)).toBe(MASKED);
  });

  it('mask every string at any depth with `maskEveryString`, and keep a tree with none', () => {
    const tree = { a: [TYPED, { b: [{ c: TYPED }], d: 7 }], e: null };
    expect(maskEveryString(tree)).toEqual({ a: [MASKED, { b: [{ c: MASKED }], d: 7 }], e: null });
    const plain = { a: ['5 HP', { b: 3 }] };
    expect(maskEveryString(plain)).toBe(plain);
  });
});
