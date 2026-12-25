import type { WebhookProvider } from '@shakti/contracts';
import { webhookReceiverConfigured } from '@shakti/db/webhooks';
import { asArray, asObject, asString, at } from '../integrations/http';
import {
  checkExotelIncoming,
  checkExotelStatus,
  checkGoogleKey,
  checkLiveKit,
  checkMetaSignature,
  type CheckResult,
} from './checks';
import {
  maskedAnswer,
  maskedText,
  maskEveryString,
  maskTextAt,
  updateAt,
  type TextPath,
} from './typed-text';

/** Meta batches messages and statuses into one delivery, up to a few hundred kilobytes. */
export const META_BODY_MAX_BYTES = 256 * 1024;
/** Every other provider sends one event of a few kilobytes. */
export const WEBHOOK_BODY_MAX_BYTES = 64 * 1024;

/** The environment a route reads its secrets from. */
export type WebhookEnv = Readonly<Record<string, string | undefined>>;

/** One delivery as it arrived: the raw bytes, read once, and what the route knows of it. */
export interface Delivery {
  raw: Uint8Array;
  text: string;
  url: string;
  headers: Headers;
  /** The route's path parameters (Exotel's inbound secret). */
  params: Readonly<Record<string, string>>;
}

/**
 * How one provider's deliveries are checked and stored (docs/03-roadmap-appendix/phase2.md §5.1):
 * its body cap, its secrets (none while unset: the route then answers `integration_unavailable`,
 * question 13), its check, the payload kept, and the provider's own event id, which makes a
 * repeated delivery the same row.
 */
export interface WebhookVerifier<S> {
  maxBytes: number;
  secrets(env: WebhookEnv): S | undefined;
  check(delivery: Delivery, secrets: S, now: Date): Promise<CheckResult & { ref?: string }>;
  payload(delivery: Delivery, check: { ref?: string }): unknown;
  /** The provider's event id, or undefined to key the row on the stored payload's checksum. */
  eventId(payload: unknown): string | undefined;
  /**
   * The payload as it is stored: the identity numbers a person typed in it masked, at the paths
   * this provider's text is (`typed-text.ts`). Run after the check and before the checksum and
   * the event id are taken; a provider whose deliveries carry no typed text has none.
   */
  maskText?(payload: unknown): unknown;
}

const set = (value: string | undefined): string | undefined =>
  value === undefined || value.trim() === '' ? undefined : value;

/** JSON, or the text itself when it is not: the worker's contract then refuses it, visibly. */
function jsonOrText(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

/** Exotel posts form fields by default and JSON when the dial asks for it. */
function formOrJson(delivery: Delivery): unknown {
  const type = delivery.headers.get('content-type') ?? '';
  if (type.includes('application/json')) return jsonOrText(delivery.text);
  return Object.fromEntries(new URLSearchParams(delivery.text));
}

function firstString(value: unknown, ...path: (string | number)[]): string | undefined {
  const found = asString(at(value, ...path));
  return found === undefined || found === '' ? undefined : found;
}

/** Within a WhatsApp change's `value`. */
const WHATSAPP_VALUE = ['entry', '*', 'changes', '*', 'value'] as const;

/**
 * Where a change carries messages in Meta's message shape: a `messages` change's messages, and,
 * for a number that also runs on the WhatsApp Business app, the messages its owner sent from the
 * app (`smb_message_echoes`, `message_echoes`) and the chat history synced from it (`history`).
 * The BOS handles only the first, but every change is stored as it came, so each is masked.
 */
const WHATSAPP_MESSAGE_LISTS: readonly TextPath[] = [
  [...WHATSAPP_VALUE, 'messages', '*'],
  [...WHATSAPP_VALUE, 'message_echoes', '*'],
  [...WHATSAPP_VALUE, 'history', '*', 'threads', '*', 'messages', '*'],
];

/** Within one message: where a person types (`WhatsAppInboundMessage`, the types the worker skips too). */
const MESSAGE_TYPED_TEXT: readonly TextPath[] = [
  ['text', 'body'],
  ...['image', 'video', 'document', 'audio', 'sticker'].flatMap((media) => [
    [media, 'caption'],
    [media, 'filename'],
  ]),
  ['location', 'name'],
  ['location', 'address'],
  ['button', 'text'],
  ['interactive', 'button_reply', 'title'],
  ['interactive', 'list_reply', 'title'],
  ['interactive', 'list_reply', 'description'],
  ['interactive', 'nfm_reply', 'body'],
  ['order', 'text'],
  // A shared contact card: its names, addresses, emails, company and links, never its phones.
  ['contacts', '*', 'name', '*'],
  ['contacts', '*', 'addresses', '*', '*'],
  ['contacts', '*', 'emails', '*', 'email'],
  ['contacts', '*', 'org', '*'],
  ['contacts', '*', 'urls', '*', 'url'],
];

/**
 * Where a WhatsApp delivery carries text a person typed: the sender's profile name, and in every
 * message of `WHATSAPP_MESSAGE_LISTS` a text's body, a file's caption and name, a location's name
 * and address, a quick reply's text, a button or list reply's title and description, a Flow
 * reply's body (its answers by `maskFlowAnswers()`), an order's note and a shared contact card.
 * Never a `from`, a `to`, a `wa_id`, a card's phone, an id, a time or a status: those reach the
 * worker as they came. A `system` message's text is WhatsApp's own (a number changed) and stays.
 */
export const WHATSAPP_TYPED_TEXT: readonly TextPath[] = [
  [...WHATSAPP_VALUE, 'contacts', '*', 'profile', 'name'],
  ...WHATSAPP_MESSAGE_LISTS.flatMap((list) => MESSAGE_TYPED_TEXT.map((path) => [...list, ...path])),
];

/** Where a Flow reply's answers are, in each message list. */
const WHATSAPP_FLOW_ANSWERS: readonly TextPath[] = WHATSAPP_MESSAGE_LISTS.map((list) => [
  ...list,
  'interactive',
  'nfm_reply',
  'response_json',
]);

/**
 * A WhatsApp Flow's answers (`nfm_reply.response_json`), JSON in a string: every string in it
 * masked, at any depth, but its top-level `flow_token`, the sender's own reference; the string as
 * it came when nothing changed, and text that is no JSON object masked as text.
 */
function maskFlowAnswers(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  let answers: unknown;
  try {
    answers = JSON.parse(value) as unknown;
  } catch {
    return maskedText(value);
  }
  const object = asObject(answers);
  if (object === undefined) return maskedText(value);
  const masked = Object.keys(object)
    .filter((key) => key !== 'flow_token')
    .reduce<unknown>((node, key) => updateAt(node, [key], maskEveryString), object);
  return masked === object ? value : JSON.stringify(masked);
}

const metaWhatsApp: WebhookVerifier<{ appSecret: string; verifyToken: string }> = {
  maxBytes: META_BODY_MAX_BYTES,
  secrets: (env) => {
    const appSecret = set(env.WHATSAPP_APP_SECRET);
    const verifyToken = set(env.WHATSAPP_VERIFY_TOKEN);
    return appSecret === undefined || verifyToken === undefined
      ? undefined
      : { appSecret, verifyToken };
  },
  check: (d, s) =>
    Promise.resolve(checkMetaSignature(d.raw, d.headers.get('x-hub-signature-256'), s.appSecret)),
  payload: (d) => jsonOrText(d.text),
  // A delivery batches messages and statuses; each is made idempotent by its own id downstream.
  eventId: () => undefined,
  maskText: (payload) =>
    WHATSAPP_FLOW_ANSWERS.reduce<unknown>(
      (node, path) => updateAt(node, path, maskFlowAnswers),
      maskTextAt(payload, WHATSAPP_TYPED_TEXT),
    ),
};

/**
 * Each answer of a lead form's `answers` (an array of objects at `path`), masked as
 * `maskedAnswer()` says: `isContact` tells a phone or email question by the answer's object, and
 * `value` names where its typed text is within it.
 */
function maskLeadAnswers(
  payload: unknown,
  path: TextPath,
  isContact: (answer: Readonly<Record<string, unknown>>) => boolean,
  value: TextPath,
): unknown {
  return updateAt(payload, [...path, '*'], (answer) => {
    const object = asObject(answer);
    if (object === undefined) return answer;
    const contact = isContact(object);
    return updateAt(object, value, (text) =>
      typeof text === 'string' ? maskedAnswer(text, contact) : text,
    );
  });
}

/** A Lead Ads question whose answer is the person's phone or email, by Meta's standard keys. */
const META_CONTACT_QUESTIONS = new Set([
  'phone_number',
  'email',
  'work_phone_number',
  'work_email',
]);

const metaLeadgen: WebhookVerifier<{ appSecret: string; verifyToken: string }> = {
  ...metaWhatsApp,
  secrets: (env) => {
    const appSecret = set(env.META_LEADGEN_APP_SECRET);
    const verifyToken = set(env.META_LEADGEN_VERIFY_TOKEN);
    return appSecret === undefined || verifyToken === undefined
      ? undefined
      : { appSecret, verifyToken };
  },
  // One lead per delivery is Meta's usual shape; a batch is keyed on its body instead.
  eventId: (payload) => {
    const changes = asArray(asObject(payload)?.entry).flatMap((e) => asArray(asObject(e)?.changes));
    return changes.length === 1 ? firstString(changes[0], 'value', 'leadgen_id') : undefined;
  },
  // Meta's delivery carries only ids: the worker reads the answers from the Graph API, and the
  // command runner masks them before the lead keeps them. Should Meta add the answers
  // (`field_data`, as the Graph API gives them), they are masked as Google's are.
  maskText: (payload) =>
    maskLeadAnswers(
      payload,
      ['entry', '*', 'changes', '*', 'value', 'field_data'],
      (answer) => typeof answer.name === 'string' && META_CONTACT_QUESTIONS.has(answer.name),
      ['values', '*'],
    ),
};

/** A Google lead form column whose answer is the person's phone or email. */
const GOOGLE_CONTACT_COLUMNS = new Set(['PHONE_NUMBER', 'WORK_PHONE', 'EMAIL', 'WORK_EMAIL']);

const googleLeadform: WebhookVerifier<{ key: string }> = {
  maxBytes: WEBHOOK_BODY_MAX_BYTES,
  secrets: (env) => {
    const key = set(env.GOOGLE_LEADFORM_KEY);
    return key === undefined ? undefined : { key };
  },
  check: (d, s) => Promise.resolve(checkGoogleKey(jsonOrText(d.text), s.key)),
  // The form's key is a secret: anyone holding it could send leads, so it is not kept. The
  // checksum stays that of the bytes as they came.
  payload: (d) => {
    const body = jsonOrText(d.text);
    const object = asObject(body);
    if (object === undefined) return body;
    return Object.fromEntries(Object.entries(object).filter(([key]) => key !== 'google_key'));
  },
  eventId: (payload) => firstString(payload, 'lead_id'),
  // Every answer the person typed (`string_value`), but a phone or email column's; a column's id
  // and name are the form's own.
  maskText: (payload) =>
    maskLeadAnswers(
      payload,
      ['user_column_data'],
      (column) =>
        typeof column.column_id === 'string' && GOOGLE_CONTACT_COLUMNS.has(column.column_id),
      ['string_value'],
    ),
};

// Exotel's and LiveKit's deliveries carry no text a person typed: call states, numbers, times,
// ids, the BOS's own call reference, the IVR key a caller pressed, and room and participant
// events. They are stored as they came, with no `maskText`.

const exotelStatus: WebhookVerifier<{ secret: string }> = {
  maxBytes: WEBHOOK_BODY_MAX_BYTES,
  secrets: (env) => {
    const secret = set(env.EXOTEL_CALLBACK_SECRET);
    return secret === undefined ? undefined : { secret };
  },
  check: (d, s, now) => Promise.resolve(checkExotelStatus(d.url, s.secret, now)),
  // The call reference the signed address carried is kept beside Exotel's fields, as `bos_ref`;
  // a body that names its own is overwritten, since only the address was signed.
  payload: (d, check) => {
    const body = asObject(formOrJson(d));
    return { ...(body ?? { body: d.text }), bos_ref: check.ref ?? null };
  },
  // A call reports each status once; the status keeps a later state from being taken for a repeat.
  eventId: (payload) => {
    const sid = firstString(payload, 'CallSid');
    const status = firstString(payload, 'Status');
    return sid === undefined || status === undefined ? undefined : `${sid}:${status.toLowerCase()}`;
  },
};

const exotelIncoming: WebhookVerifier<{ secret: string }> = {
  maxBytes: WEBHOOK_BODY_MAX_BYTES,
  secrets: (env) => {
    const secret = set(env.EXOTEL_INCOMING_SECRET);
    return secret === undefined ? undefined : { secret };
  },
  check: (d, s) => Promise.resolve(checkExotelIncoming(d.params.secret ?? '', s.secret)),
  payload: (d) => formOrJson(d),
  eventId: (payload) => firstString(payload, 'CallSid'),
};

const livekit: WebhookVerifier<{ apiKey: string; apiSecret: string }> = {
  maxBytes: WEBHOOK_BODY_MAX_BYTES,
  secrets: (env) => {
    const apiKey = set(env.LIVEKIT_API_KEY);
    const apiSecret = set(env.LIVEKIT_API_SECRET);
    return apiKey === undefined || apiSecret === undefined ? undefined : { apiKey, apiSecret };
  },
  check: (d, s, now) =>
    checkLiveKit(d.raw, d.headers.get('authorization'), s.apiKey, s.apiSecret, now),
  payload: (d) => jsonOrText(d.text),
  eventId: (payload) => firstString(payload, 'id'),
};

/** Each provider's verifier, by the provider it stores its deliveries under. */
export const WEBHOOK_VERIFIERS = {
  meta_whatsapp: metaWhatsApp,
  meta_leadgen: metaLeadgen,
  google_leadform: googleLeadform,
  exotel_status: exotelStatus,
  exotel_incoming: exotelIncoming,
  livekit,
} as const satisfies Record<WebhookProvider, unknown>;

/** Whether this server can check and keep a provider's deliveries; without that its route is shut. */
export function takesWebhooks(provider: WebhookProvider, env: WebhookEnv = process.env): boolean {
  return WEBHOOK_VERIFIERS[provider].secrets(env) !== undefined && webhookReceiverConfigured();
}
