import {
  DomainError,
  type MessagingSendJob,
  type MessagingSendResult,
  type Principal,
} from '@shakti/contracts';
import {
  acceptanceCode,
  claimWhatsAppMessage,
  noteConversation,
  decideSend,
  DEFAULT_SEND_RULES,
  executeCommand,
  executeQuery,
  budgetFor,
  noteHeld,
  qualityIsLow,
  quoteButtonTokens,
  readSendExtras,
  readSendFacts,
  recordWhatsAppSend,
  visitMessageRefusal,
  type FileStore,
  type KeyValue,
  type Logger,
  type SendExtras,
  type SendFactsRow,
} from '@shakti/domain';
import { isUpiLink, upiQrUrl } from '../../finance/upi-qr';
import { ProviderError } from '../../integrations/http';
import type { TemplateMessage, WhatsAppClient } from '../../integrations/whatsapp/client';
import { logger as appLogger } from '../../log';
import { tellNotReached, type NotReachedWhy } from './not-reached';

export interface SendDeps {
  /** `system:workers` scoped to the job's company. */
  principal: Principal;
  keyValue: KeyValue;
  requestId: string;
  now: () => Date;
  /** The send client of a company's number; undefined while no access key is set. */
  client: (phoneNumberId: string) => WhatsAppClient | undefined;
  hosted: boolean;
  /** `WHATSAPP_BUTTON_SECRET`: a quote's button payloads and a one-time code are made with it. */
  buttonSecret: string | undefined;
  /** Where a quote's PDF is read from, for the address Meta fetches it at; undefined if none. */
  store: FileStore | undefined;
  /** The site's address (`BETTER_AUTH_URL`), where Meta fetches a reminder's QR code; FN3. */
  siteUrl: string | undefined;
  logger?: Logger;
}

/** What a template's message carries beyond its stored values. */
type TemplateParts = Pick<
  TemplateMessage,
  'bodyParameters' | 'headerDocument' | 'headerImage' | 'buttons'
>;

const unavailable = (what: string) =>
  new DomainError('integration_unavailable', `${what} is not set up here`, {
    reason: 'whatsapp_unavailable',
  });

/**
 * A template's values as it goes out (docs/03-roadmap-appendix/phase2.md §7.1): the stored ones,
 * and, made only now so that none is ever stored, the one-time code of an `acceptance_code`
 * message (from the message's id, in its body and its copy-code button) and the Accept and Talk to
 * us payloads of a quote's `quote_sent` milestone (bound to the quote, the chat and the number),
 * with the quote's PDF as the header document; a project's `handover_kit` milestone (J11) goes with
 * the kit's PDF as its header document and no buttons. A template with an image header is a payment
 * reminder (FN3): its picture is the QR code of the UPI link it carries last, drawn at a signed
 * address on the site (`upiQrUrl()`). Without the secret, a store for the PDF or the site's
 * address, the message waits (`integration_unavailable`), since it cannot go as it should.
 */
async function templateParts(
  facts: SendFactsRow,
  extras: SendExtras | null,
  deps: SendDeps,
): Promise<TemplateParts> {
  const secret = deps.buttonSecret ?? '';
  if (extras?.templatePurpose === 'acceptance_code') {
    if (secret === '') throw unavailable('the WhatsApp button secret');
    const code = acceptanceCode(secret, facts.messageId);
    return { bodyParameters: [code], buttons: [{ index: 0, kind: 'url', value: code }] };
  }
  if (extras?.templateHeader === 'image') {
    const link = facts.templateParams.at(-1) ?? '';
    if (secret === '') throw unavailable('the WhatsApp button secret');
    if (deps.siteUrl === undefined || !isUpiLink(link)) throw unavailable('the payment QR code');
    return {
      bodyParameters: facts.templateParams,
      headerImage: { link: upiQrUrl(deps.siteUrl, secret, link, deps.now()) },
    };
  }
  const milestone = extras?.milestone;
  if (milestone?.name === 'handover_kit' && milestone.subjectKind === 'project') {
    return withHeaderDocument(
      { bodyParameters: facts.templateParams },
      extras,
      deps,
      'handover-kit.pdf',
    );
  }
  if (milestone?.name !== 'quote_sent' || milestone.subjectKind !== 'quote') {
    return { bodyParameters: facts.templateParams };
  }
  if (secret === '') throw unavailable('the WhatsApp button secret');
  const [accept, talk] = quoteButtonTokens(secret, milestone.subjectId, {
    threadId: facts.threadId,
    waId: facts.waId,
  });
  const parts: TemplateParts = {
    bodyParameters: facts.templateParams,
    buttons: [
      { index: 0, kind: 'quick_reply', value: accept ?? '' },
      { index: 1, kind: 'quick_reply', value: talk ?? '' },
    ],
  };
  return withHeaderDocument(parts, extras, deps, 'quote.pdf');
}

/** The message's file, ready, as its header document at a signed address; else the parts as they are. */
async function withHeaderDocument(
  parts: TemplateParts,
  extras: SendExtras | null,
  deps: SendDeps,
  fallbackName: string,
): Promise<TemplateParts> {
  const file = extras?.file;
  if (file?.status !== 'ready') return parts;
  if (deps.store === undefined) throw unavailable('a file store');
  const filename = file.name === '' ? fallbackName : file.name;
  const signed = await deps.store.presignGet(file.key, { filename, disposition: 'inline' });
  return { ...parts, headerDocument: { link: signed.url, filename } };
}

type Outcome = Exclude<MessagingSendResult, { outcome: 'duplicate' }>;

/**
 * Tells whoever the message was for a person's act that it did not reach the customer
 * (`notReachedNotice()`), after the refusal, the hold or the failure is recorded: a failure here is
 * logged and the record stands, since a delivery again would find the message settled and skip it.
 */
async function tellOffice(
  job: MessagingSendJob,
  extras: SendExtras | null,
  why: NotReachedWhy,
  deps: SendDeps,
  log: Logger,
): Promise<void> {
  try {
    await tellNotReached(deps.principal, deps.requestId, job, extras, why);
  } catch (error) {
    log.log('error', 'messaging.refusal_notice_failed', {
      requestId: deps.requestId,
      messageId: job.messageId,
      error,
    });
  }
}

/** Looks a delivery takes at a message that changes under it, before the queue brings it again. */
const LOOKS = 3;

/**
 * Checks and sends one queued WhatsApp message (docs/06-api.md §6, design phase2 §6.1) as
 * `system:workers` of its company: the facts through `app.whatsapp_send_facts()`, a visit's message
 * against the visit as it stands and the clock (`visitMessageRefusal()`), the portfolio's budget and
 * the quality of the company's number from the key-value store, then `decideSend` in the design's
 * order. A refusal is recorded on the message (`messaging.message.record_send`) and is final; a thread over its rate limit
 * throws `rate_limited`, so the queue delivers the message again later; a marketing template over
 * the hold share, or of a company whose number is rated Low, stays queued (`held`, with why) and its
 * chat says so. The person whose act brought a message that was refused or held is told
 * (`notReachedNotice()`). A message that may go is taken once
 * (`messaging.message.claim`) and handed to Meta once: a timeout or an error from Meta records it
 * `failed` and it is never sent again, since a timeout does not prove Meta did not deliver it.
 *
 * Taking it checks again what can change meanwhile (the opt-out, the company's number, the visits),
 * and a refusal that is true no more is not recorded, so a message either finds changed is looked
 * at afresh, never left waiting; one that keeps changing comes again with the queue.
 * Logs carry ids and codes, never the text or the number.
 */
export async function sendQueuedMessage(job: MessagingSendJob, deps: SendDeps): Promise<Outcome> {
  const log = deps.logger ?? appLogger;
  for (let look = 0; look < LOOKS; look += 1) {
    const outcome = await checkAndSend(job, deps, log);
    if (outcome !== 'changed') return outcome;
  }
  throw new DomainError('conflict', `message ${job.messageId} kept changing as it was sent`, {
    reason: 'event_in_progress',
  });
}

/** One look at the message; `changed` when what it was decided on no longer holds. */
async function checkAndSend(
  job: MessagingSendJob,
  deps: SendDeps,
  log: Logger,
): Promise<Outcome | 'changed'> {
  const scope = { entityIds: [job.entityId], requestId: deps.requestId };
  const done = (status: 'failed' | 'skipped'): Outcome => ({
    eventId: job.eventId,
    outcome: 'done',
    status,
  });
  const facts = await executeQuery(
    deps.principal,
    scope,
    (ctx) => readSendFacts(ctx, job.messageId),
    { name: 'messaging.send.facts' },
  );
  if (facts === null) return done('skipped');
  // What a template's message carries besides, and the visit it is about, if any.
  const extras =
    facts.kind === 'text'
      ? null
      : await executeQuery(deps.principal, scope, (ctx) => readSendExtras(ctx, job.messageId), {
          name: 'messaging.send.extras',
        });
  const now = deps.now();
  const visitRefusal =
    extras?.milestone == null
      ? null
      : visitMessageRefusal(extras.milestone.name, facts.templateParams, extras.visit, now);
  const budget = await budgetFor(deps.keyValue, facts.waId, now);
  const qualityLow = await qualityIsLow(deps.keyValue, facts.whatsappNumber);
  const decision = decideSend(facts, { ...budget, qualityLow, visitRefusal }, now, {
    ...DEFAULT_SEND_RULES,
    companyNumbers: facts.companyNumbers,
  });
  const record = (input: Record<string, unknown>) =>
    executeCommand(deps.principal, scope, recordWhatsAppSend, {
      entityId: job.entityId,
      messageId: job.messageId,
      ...input,
    });

  if (decision.kind === 'skip') return done('skipped');
  if (decision.kind === 'refuse') {
    const refused = await record({ status: 'refused', refusal: decision.refusal });
    if (!refused.changed) return 'changed';
    log.log('info', 'messaging.send_refused', {
      requestId: deps.requestId,
      messageId: job.messageId,
      refusal: decision.refusal,
    });
    await tellOffice(job, extras, decision.refusal, deps, log);
    return { eventId: job.eventId, outcome: 'done', status: 'refused', refusal: decision.refusal };
  }
  if (decision.kind === 'wait') {
    if (decision.until === 'rate_limited') {
      throw new DomainError('rate_limited', `thread ${facts.threadId} is over its hourly limit`);
    }
    await noteHeld(deps.keyValue, job.messageId);
    log.log('info', 'messaging.send_held', {
      requestId: deps.requestId,
      messageId: job.messageId,
      held: decision.until,
    });
    // Nothing sends it later, so what is held did not reach its customer.
    await tellOffice(job, extras, null, deps, log);
    return { eventId: job.eventId, outcome: 'done', status: 'held', held: decision.until };
  }

  const client = facts.phoneNumberId === null ? undefined : deps.client(facts.phoneNumberId);
  if (client === undefined) throw unavailable('WhatsApp');
  // Made before the message is taken, so a message that cannot go as it should waits instead.
  const parts = facts.kind === 'text' ? undefined : await templateParts(facts, extras, deps);
  const claimed = await executeCommand(deps.principal, scope, claimWhatsAppMessage, {
    entityId: job.entityId,
    messageId: job.messageId,
  });
  // Another delivery took it, or what it was checked against has changed: the next look says which.
  if (!claimed.claimed) return 'changed';
  let sent: { messageId: string };
  try {
    sent =
      facts.kind === 'text'
        ? await client.sendText({ to: facts.waId, body: facts.body ?? '' })
        : await client.sendTemplate({
            to: facts.waId,
            templateName: facts.templateName ?? '',
            languageCode: 'en',
            bodyParameters: facts.templateParams,
            ...parts,
          });
  } catch (error) {
    const vendor = error instanceof ProviderError ? error.vendorCode : undefined;
    const code = vendor === undefined ? Number.NaN : Number(vendor.split('/')[0]);
    await record({ status: 'failed', errorCode: Number.isInteger(code) ? code : null });
    log.log('warn', 'messaging.send_failed', {
      requestId: deps.requestId,
      messageId: job.messageId,
      failure: error instanceof ProviderError ? error.failure : 'unknown',
    });
    await tellOffice(job, extras, 'failed', deps, log);
    return done('failed');
  }
  // Recorded outside the send's catch: Meta accepted the message, so a failure here is never
  // recorded as not delivered. If it throws, the message keeps its claim and is never sent again;
  // the chat shows it as not delivered once the worker's time is past (`threadMessagesSql`).
  await record({ status: 'sent', providerMessageId: sent.messageId });
  if (decision.businessInitiated) await noteConversation(deps.keyValue, facts.waId, now);
  return {
    eventId: job.eventId,
    outcome: 'done',
    status: 'sent',
    providerMessageId: sent.messageId,
  };
}
