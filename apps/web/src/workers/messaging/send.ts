import {
  DomainError,
  type MessagingRefusal,
  type MessagingSendJob,
  type MessagingSendResult,
  type NotifyEventInput,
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
  notifyEvent,
  qualityIsLow,
  quoteButtonTokens,
  readSendExtras,
  readSendFacts,
  recordWhatsAppSend,
  visitMessageStands,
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
import { deliverNoticeBatch } from '../notify/deliver-notices';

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
 * The notice for a milestone's message refused (the window, the template, the number's STOP, the
 * messaging limit, the filter) or held (a marketing template while the number is rated Low or the
 * limit is near), which nothing sends later: a quote's sender is told that it did not reach the
 * customer (`whatsapp_quote_not_sent`, once a quote), and whoever cancelled a visit, or the
 * project's people when the platform did, that the customer was not told (`visit_cancel_not_told`,
 * once for the visits of one act). Undefined for any other message, a quote no person sent, and a
 * cancellation refused because somebody comes at that time after all.
 */
function notReachedNotice(
  job: MessagingSendJob,
  extras: SendExtras | null,
  refusal: MessagingRefusal | null,
): NotifyEventInput | undefined {
  const milestone = extras?.milestone;
  if (milestone == null || refusal === 'visit_changed') return undefined;
  const base = { entityId: job.entityId, eventId: job.eventId };
  if (milestone.name === 'quote_sent' && milestone.requestedBy !== null) {
    return {
      ...base,
      event: 'sales.quote.sent',
      quoteId: milestone.subjectId,
      sentBy: milestone.requestedBy,
    };
  }
  if (milestone.name === 'visit_cancelled' && extras?.visit != null) {
    return {
      ...base,
      event: 'projects.visit.cancel_not_told',
      projectId: milestone.subjectId,
      slotId: extras.visit.slotId,
      cancelledBy: milestone.requestedBy,
    };
  }
  return undefined;
}

/**
 * Writes and pushes that notice, after the refusal or the hold is recorded: a failure here is
 * logged and the record stands, since a delivery again would find the message refused and skip it.
 */
async function tellNotReached(
  job: MessagingSendJob,
  extras: SendExtras | null,
  refusal: MessagingRefusal | null,
  deps: SendDeps,
  log: Logger,
): Promise<void> {
  const notice = notReachedNotice(job, extras, refusal);
  if (notice === undefined) return;
  const scope = { entityIds: [job.entityId], requestId: deps.requestId };
  try {
    const batch = await executeCommand(deps.principal, scope, notifyEvent, notice);
    await deliverNoticeBatch(deps.principal, batch, { requestId: deps.requestId });
  } catch (error) {
    log.log('error', 'messaging.refusal_notice_failed', {
      requestId: deps.requestId,
      messageId: job.messageId,
      error,
    });
  }
}

/**
 * Checks and sends one queued WhatsApp message (docs/06-api.md §6, design phase2 §6.1) as
 * `system:workers` of its company: the facts through `app.whatsapp_send_facts()`, a visit's message
 * against the visit as it stands (`visitMessageStands()`), the portfolio's budget and the quality of the company's number from the key-value store, then `decideSend` in the
 * design's order. A refusal is recorded
 * on the message (`messaging.message.record_send`) and is final; a thread over its rate limit
 * throws `rate_limited`, so the queue delivers the message again later; a marketing template over
 * the hold share, or of a company whose number is rated Low, stays queued (`held`, with why), its chat says so,
 * and the sender of a quote, or whoever cancelled a visit, is told. A message that may go is taken once
 * (`messaging.message.claim`) and handed to Meta once: a timeout or an error from Meta records it
 * `failed` and it is never sent again, since a timeout does not prove Meta did not deliver it. The
 * claim checks the opt-out again, so a STOP recorded meanwhile is still a refusal.
 * Logs carry ids and codes, never the text or the number.
 */
export async function sendQueuedMessage(job: MessagingSendJob, deps: SendDeps): Promise<Outcome> {
  const log = deps.logger ?? appLogger;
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
  const visitChanged =
    extras?.milestone != null &&
    !visitMessageStands(extras.milestone.name, facts.templateParams, extras.visit);
  const now = deps.now();
  const budget = await budgetFor(deps.keyValue, facts.waId, now);
  const qualityLow = await qualityIsLow(deps.keyValue, facts.whatsappNumber);
  const decision = decideSend(facts, { ...budget, qualityLow, visitChanged }, now, {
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
    await record({ status: 'refused', refusal: decision.refusal });
    log.log('info', 'messaging.send_refused', {
      requestId: deps.requestId,
      messageId: job.messageId,
      refusal: decision.refusal,
    });
    await tellNotReached(job, extras, decision.refusal, deps, log);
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
    await tellNotReached(job, extras, null, deps, log);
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
  if (!claimed.claimed) {
    // Not taken: another delivery took it, or the number opted out after the facts were read
    // (the claim checks the opt-out again), which is recorded as the refusal it is.
    const again = await executeQuery(
      deps.principal,
      scope,
      (ctx) => readSendFacts(ctx, job.messageId),
      { name: 'messaging.send.facts' },
    );
    if (
      again?.status === 'queued' &&
      !again.sendAttempted &&
      again.optedOut &&
      !again.confirmation
    ) {
      await record({ status: 'refused', refusal: 'opted_out' });
      await tellNotReached(job, extras, 'opted_out', deps, log);
      return { eventId: job.eventId, outcome: 'done', status: 'refused', refusal: 'opted_out' };
    }
    return done('skipped');
  }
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
