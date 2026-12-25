import {
  AttachWhatsAppMediaInput,
  ClaimWhatsAppMessageInput,
  DomainError,
  EntityIdSchema,
  InboundWhatsAppRecorded,
  MatchWhatsAppThreadInput,
  QueueWhatsAppMessageInput,
  RecordInboundWhatsAppInput,
  RecordWhatsAppHandOffInput,
  RecordWhatsAppOptInInput,
  RecordWhatsAppOptOutInput,
  RecordWhatsAppSendInput,
  RecordWhatsAppStatusInput,
  RecordWhatsAppTemplateStatusInput,
  WhatsAppHandOffRecorded,
  WhatsAppMediaAttached,
  WhatsAppHandoffReasonSchema,
  WhatsAppMessageClaimed,
  WhatsAppMessageQueued,
  WhatsAppMessageStatusSchema,
  WhatsAppOptInRecorded,
  WhatsAppOptOutRecorded,
  WhatsAppSendRecorded,
  WhatsAppStatusRecorded,
  WhatsAppTemplateStatusRecorded,
  WhatsAppThreadHandlerSchema,
  WhatsAppThreadMatched,
  type MessageRequested,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { uploadKey } from '../../files/limits';
import { lookUpStops, stopSignsOf } from '../../messaging/stop-signs';
import { requireEntity } from '../crm/opportunity-shared';
import { providerIdDigest } from '../../privacy/provider-id';
import { isoOf, maskMessageText, threadOptedOut } from './shared';

// The platform's WhatsApp commands (docs/03-roadmap-appendix/phase2.md §6.1): run as
// `system:workers`, which holds the platform-only `messaging.process` and no customer grant (ADR
// 0020). Each writes through one definer that checks that permission and the request's companies
// itself (docs/05-database.md §4.1); none reads a thread, customer or consent by a customer grant.
// Delivery bookkeeping (a message stored, a status, a queued or taken message) writes no audit row,
// as the webhook worker's does: the messages are the record. A change to a customer's consent, who
// answers a thread, the customer it belongs to, or a template's state is audited.

/** A WhatsApp `phone_number_id`, a customer's number and Meta's ids are long numbers by design. */
const META_IDS = [
  // WhatsApp's id for a company's number, matched whole to route the message to its company.
  'phoneNumberId',
  // The customer's number as WhatsApp names it (91 and a mobile number), the thread's key.
  'waId',
  // Meta's message id, an opaque reference that must stay whole to find the message again.
  'providerMessageId',
] as const;

interface InboundRow {
  entity_id: number;
  thread_id: string;
  message_id: string;
  duplicate: boolean;
  first_message: boolean;
  account_id: string | null;
  opportunity_id: string | null;
  holders: number;
  opted_out: boolean;
  handled_by: string;
  file_id: string | null;
  erased: boolean;
}

/**
 * `messaging.inbound.record`: one inbound message from Meta's webhook, through
 * `app.whatsapp_record_inbound()`: the company by its WhatsApp number, the thread of that number
 * and the customer's (opened on the first message), the customer when exactly one of the
 * company's customers holds the number, the window opened for 24 hours, and the message stored
 * once by Meta's id. The customer's text is untrusted: masked before it is stored, never logged,
 * never in the audit row. A message stored for the first time emits `messaging.message.received`
 * (or `messaging.button.pressed` for a button reply) with ids only, marked `platform` when the
 * platform answers it itself (STATUS, a one-time code); a repeat changes and emits nothing, and says
 * when the person it is from was erased since (`erased`). A number of no company of the request is
 * not found.
 */
export const recordInboundWhatsApp = defineCommand({
  name: 'messaging.inbound.record',
  permission: 'messaging.process',
  minScope: 'entity',
  input: RecordInboundWhatsAppInput,
  output: InboundWhatsAppRecorded,
  auditFields: [],
  auditWhen: 'changed',
  auditInput: (input) => ({
    kind: input.kind,
    providerMessageId: providerIdDigest(input.providerMessageId),
  }),
  unmaskedFields: META_IDS,
  async handler(ctx, input) {
    const body = input.body === null ? null : maskMessageText(input.body);
    const rows = (await ctx.tx.execute(sql`
      select entity_id, thread_id, message_id, duplicate, first_message, account_id,
             opportunity_id, holders, opted_out, handled_by, file_id, erased
        from app.whatsapp_record_inbound(${input.phoneNumberId}, ${input.waId},
                                         ${input.providerMessageId}, ${input.kind}, ${body},
                                         ${input.buttonPayload}, ${input.sentAt}::timestamptz,
                                         ${input.handledBy}, ${input.platform})`)) as unknown as InboundRow[];
    const row = rows[0];
    if (row === undefined) {
      throw new DomainError('not_found', 'no company has this WhatsApp number', {
        reason: 'whatsapp_number_unknown',
      });
    }
    const entityId = EntityIdSchema.parse(row.entity_id);
    // The message opened the chat: a number that stopped messages before the BOS forgot it stands as
    // stopped in it, before anything can be sent there.
    const stopped =
      !row.duplicate &&
      row.first_message &&
      (await lookUpStops(ctx.tx, { threads: [{ id: row.thread_id, e164: `+${input.waId}` }] }))
        .size > 0;
    if (!row.duplicate) {
      const facts = { messageId: row.message_id, accountId: row.account_id };
      if (input.kind === 'button') {
        ctx.emit({
          type: 'messaging.button.pressed',
          entityId,
          aggregateType: 'whatsapp_thread',
          aggregateId: row.thread_id,
          payload: { ...facts, firstMessage: row.first_message },
        });
      } else {
        ctx.emit({
          type: 'messaging.message.received',
          entityId,
          aggregateType: 'whatsapp_thread',
          aggregateId: row.thread_id,
          payload: {
            ...facts,
            kind: input.kind,
            firstMessage: row.first_message,
            platform: input.platform,
          },
        });
      }
    }
    return {
      entityId,
      threadId: row.thread_id,
      messageId: row.message_id,
      duplicate: row.duplicate,
      firstMessage: row.first_message,
      accountId: row.account_id,
      opportunityId: row.opportunity_id,
      holders: row.holders,
      optedOut: row.opted_out || stopped,
      handledBy: WhatsAppThreadHandlerSchema.parse(row.handled_by),
      fileId: row.file_id,
      erased: row.erased,
    };
  },
});

/**
 * `messaging.thread.match`: a thread matched to no customer is matched to the customer the lead
 * intake recorded for its number, through `app.whatsapp_match_thread()`, which refuses a customer
 * of the company who does not hold the number. A thread already matched keeps its customer
 * (`matched` false). A thread of no company of the request is not found.
 */
export const matchWhatsAppThread = defineCommand({
  name: 'messaging.thread.match',
  permission: 'messaging.process',
  minScope: 'entity',
  input: MatchWhatsAppThreadInput,
  output: WhatsAppThreadMatched,
  auditFields: ['matched'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const rows = (await ctx.tx.execute(sql`
      select account_id, opportunity_id, matched
        from app.whatsapp_match_thread(${input.threadId}::uuid, ${input.accountId}::uuid)`)) as unknown as {
      account_id: string;
      opportunity_id: string | null;
      matched: boolean;
    }[];
    const row = rows[0];
    if (row === undefined) {
      throw new DomainError('not_found', `thread ${input.threadId} is not visible`, {
        reason: 'whatsapp_thread_missing',
      });
    }
    if (row.matched) {
      ctx.audit({
        aggregateType: 'whatsapp_thread',
        aggregateId: input.threadId,
        entityId: input.entityId,
        before: { matched: false },
        after: { matched: true, accountId: row.account_id },
      });
    }
    return {
      threadId: input.threadId,
      accountId: row.account_id,
      opportunityId: row.opportunity_id,
      matched: row.matched,
    };
  },
});

/**
 * `messaging.status.record`: a delivery status Meta reported, through
 * `app.whatsapp_record_status()`, which moves a message's status only forward: a repeated status,
 * or one that arrives after a later one, changes nothing. A status for a message no company of the
 * request sent (Meta's own test messages) is `known: false`. No audit row.
 */
export const recordWhatsAppStatus = defineCommand({
  name: 'messaging.status.record',
  permission: 'messaging.process',
  minScope: 'entity',
  input: RecordWhatsAppStatusInput,
  output: WhatsAppStatusRecorded,
  auditFields: [],
  auditWhen: 'changed',
  auditInput: (input) => ({
    ...input,
    providerMessageId: providerIdDigest(input.providerMessageId),
  }),
  unmaskedFields: ['providerMessageId'],
  async handler(ctx, input) {
    const rows = (await ctx.tx.execute(sql`
      select message_id, thread_id, entity_id, status, changed
        from app.whatsapp_record_status(${input.providerMessageId}, ${input.status},
                                        ${input.at}::timestamptz, ${input.errorCode}::integer)`)) as unknown as {
      message_id: string;
      thread_id: string;
      entity_id: number;
      status: string;
      changed: boolean;
    }[];
    const row = rows[0];
    if (row === undefined) {
      return {
        known: false,
        messageId: null,
        threadId: null,
        entityId: null,
        status: null,
        changed: false,
      };
    }
    return {
      known: true,
      messageId: row.message_id,
      threadId: row.thread_id,
      entityId: EntityIdSchema.parse(row.entity_id),
      status: WhatsAppMessageStatusSchema.parse(row.status),
      changed: row.changed,
    };
  },
});

/**
 * `messaging.template.record_status`: a template's status from Meta's template event, through
 * `app.whatsapp_record_template_status()`, in every company of the request that registered the
 * template under that name and language. Each template it changes is audited.
 */
export const recordWhatsAppTemplateStatus = defineCommand({
  name: 'messaging.template.record_status',
  permission: 'messaging.process',
  minScope: 'entity',
  input: RecordWhatsAppTemplateStatusInput,
  output: WhatsAppTemplateStatusRecorded,
  auditFields: ['templateStatus'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    const rows = (await ctx.tx.execute(sql`
      select template_id, entity_id, previous_status
        from app.whatsapp_record_template_status(${input.name}, ${input.language}, ${input.status})`)) as unknown as {
      template_id: string;
      entity_id: number;
      previous_status: string;
    }[];
    for (const row of rows) {
      ctx.audit({
        aggregateType: 'whatsapp_template',
        aggregateId: row.template_id,
        entityId: row.entity_id,
        before: { templateStatus: row.previous_status },
        after: { templateStatus: input.status },
      });
    }
    return { changed: rows.length };
  },
});

/** The audit row of a STOP or a START names the chat, never the number the word came from. */
const withoutNumber = <I extends { waId?: unknown }>(input: I) => ({ ...input, waId: undefined });

/**
 * A STOP or a START whose chat was erased between the message and its handling. The word is put on
 * whatever has the number by now, and when nothing does, on the list by the number's sign: two calls,
 * so that no statement holds a number beside its sign.
 */
async function wordOfErasedChat(
  ctx: CommandContext,
  input: { threadId: string; at: string; waId?: string | undefined },
  stop: boolean,
): Promise<void> {
  if (input.waId === undefined) {
    throw new DomainError('internal', 'the word of an erased chat came without its number');
  }
  const [found] = (await ctx.tx.execute(sql`
    select app.whatsapp_erased_word(${input.threadId}::uuid, ${input.waId}, ${stop},
                                    ${input.at}::timestamptz) as here`)) as unknown as {
    here: boolean;
  }[];
  if (found?.here === true) return;
  const signs = JSON.stringify(stopSignsOf(`+${input.waId}`));
  await ctx.tx.execute(sql`
    select app.whatsapp_erased_sign(${input.threadId}::uuid, ${signs}::jsonb, ${stop},
                                    ${input.at}::timestamptz)`);
}

/**
 * `messaging.opt_in.record`: the customer sent START on a thread, through
 * `app.whatsapp_record_opt_in()`: the STOP of the number comes off in every company, and each holder
 * whose WhatsApp consent was withdrawn has one given again, for service messages alone. A START older
 * than the STOP, or of a number that did not stop, changes nothing. No message answers it.
 */
export const recordWhatsAppOptIn = defineCommand({
  name: 'messaging.opt_in.record',
  permission: 'messaging.process',
  minScope: 'entity',
  input: RecordWhatsAppOptInInput,
  output: WhatsAppOptInRecorded,
  auditFields: ['optedInAt', 'consentsGiven'],
  auditWhen: 'changed',
  auditInput: withoutNumber,
  unmaskedFields: ['waId'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const rows = (await ctx.tx.execute(sql`
      select newly, consents_given, erased
        from app.whatsapp_record_opt_in(${input.threadId}::uuid, ${input.at}::timestamptz)`)) as unknown as {
      newly: boolean;
      consents_given: number;
      erased: boolean;
    }[];
    const row = rows[0];
    if (row === undefined) {
      throw new DomainError('not_found', `thread ${input.threadId} is not visible`, {
        reason: 'whatsapp_thread_missing',
      });
    }
    if (row.erased) await wordOfErasedChat(ctx, input, false);
    if (row.newly) {
      ctx.audit({
        aggregateType: 'whatsapp_thread',
        aggregateId: input.threadId,
        entityId: input.entityId,
        after: { optedInAt: input.at, consentsGiven: row.consents_given },
      });
    }
    return { threadId: input.threadId, newly: row.newly, consentsGiven: row.consents_given };
  },
});

/**
 * `messaging.opt_out.record`: the customer sent STOP on a thread (BLUEPRINT §7.8, PRD CRM-10),
 * through `app.whatsapp_record_opt_out()`: the number opts out, and every WhatsApp consent of every
 * holder of the number is withdrawn, the thread's own customer's on its timeline. A number already
 * opted out changes nothing (`newly` false). From here no message reaches the number by any path
 * but the one confirmation of the STOP (`messaging.message.queue`). A STOP whose chat was erased
 * before it was handled is kept all the same (`wordOfErasedChat()`).
 */
export const recordWhatsAppOptOut = defineCommand({
  name: 'messaging.opt_out.record',
  permission: 'messaging.process',
  minScope: 'entity',
  input: RecordWhatsAppOptOutInput,
  output: WhatsAppOptOutRecorded,
  auditFields: ['optedOutAt', 'consentsWithdrawn'],
  auditWhen: 'changed',
  auditInput: withoutNumber,
  unmaskedFields: ['waId'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const rows = (await ctx.tx.execute(sql`
      select opted_out_at, newly, consents_withdrawn, erased
        from app.whatsapp_record_opt_out(${input.threadId}::uuid, ${input.at}::timestamptz)`)) as unknown as {
      opted_out_at: Date | string;
      newly: boolean;
      consents_withdrawn: number;
      erased: boolean;
    }[];
    const row = rows[0];
    if (row === undefined) {
      throw new DomainError('not_found', `thread ${input.threadId} is not visible`, {
        reason: 'whatsapp_thread_missing',
      });
    }
    if (row.erased) await wordOfErasedChat(ctx, input, true);
    const optedOutAt = isoOf(row.opted_out_at) ?? ctx.now.toISOString();
    if (row.newly) {
      ctx.audit({
        aggregateType: 'whatsapp_thread',
        aggregateId: input.threadId,
        entityId: input.entityId,
        after: { optedOutAt, consentsWithdrawn: row.consents_withdrawn },
      });
    }
    return {
      threadId: input.threadId,
      optedOutAt,
      newly: row.newly,
      consentsWithdrawn: row.consents_withdrawn,
    };
  },
});

/**
 * `messaging.thread.record_hand_off`: the platform hands a thread to people (the customer's HUMAN,
 * the output filter's refusals, complaint words), through `app.whatsapp_hand_off()`. A thread
 * already with people keeps its first reason (`changed` false).
 */
export const recordWhatsAppHandOff = defineCommand({
  name: 'messaging.thread.record_hand_off',
  permission: 'messaging.process',
  minScope: 'entity',
  input: RecordWhatsAppHandOffInput,
  output: WhatsAppHandOffRecorded,
  auditFields: ['handledBy', 'handoffReason'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const rows = (await ctx.tx.execute(sql`
      select handled_by, handoff_reason, changed
        from app.whatsapp_hand_off(${input.threadId}::uuid, ${input.reason})`)) as unknown as {
      handled_by: string;
      handoff_reason: string | null;
      changed: boolean;
    }[];
    const row = rows[0];
    if (row === undefined) {
      throw new DomainError('not_found', `thread ${input.threadId} is not visible`, {
        reason: 'whatsapp_thread_missing',
      });
    }
    if (row.changed) {
      ctx.audit({
        aggregateType: 'whatsapp_thread',
        aggregateId: input.threadId,
        entityId: input.entityId,
        before: { handledBy: 'assistant', handoffReason: null },
        after: { handledBy: row.handled_by, handoffReason: row.handoff_reason },
      });
    }
    return {
      threadId: input.threadId,
      handledBy: WhatsAppThreadHandlerSchema.parse(row.handled_by),
      handoffReason:
        row.handoff_reason === null ? null : WhatsAppHandoffReasonSchema.parse(row.handoff_reason),
      changed: row.changed,
    };
  },
});

/**
 * `messaging.message.queue`: the platform queues the company's template of a purpose on a thread,
 * through `app.whatsapp_queue_message()`: the welcome on a customer's first message (the owner's
 * decision of 13-11-2026, question 2 (a): a template sent by the messaging worker, not by an
 * agent), or the confirmation of a STOP, the one message a number that opted out still gets, once
 * after each STOP. Safe to ask for twice (a delivery handled again asks again): the welcome is
 * queued once per thread and the confirmation once after each STOP, both held by the definer.
 * Nothing is queued when the company registered no template for the purpose, for the welcome when
 * the number has opted out, or when the thread's number was removed. Emits
 * `messaging.message.requested` for a message queued.
 */
export const queueWhatsAppMessage = defineCommand({
  name: 'messaging.message.queue',
  permission: 'messaging.process',
  minScope: 'entity',
  input: QueueWhatsAppMessageInput,
  output: WhatsAppMessageQueued,
  auditFields: [],
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const none = { threadId: input.threadId, messageId: null, queued: false };
    const w = schema.whatsappTemplates;
    const [template] = await ctx.tx
      .select({ name: w.name })
      .from(w)
      .where(
        and(eq(w.entityId, input.entityId), eq(w.purpose, input.purpose), eq(w.language, 'en')),
      )
      .limit(1);
    if (!template) return none;
    if (input.purpose === 'welcome' && (await threadOptedOut(ctx, input.threadId))) return none;
    const kind = input.purpose === 'welcome' ? 'template' : 'system';
    const rows = (await ctx.tx.execute(sql`
      select message_id
        from app.whatsapp_queue_message(${input.threadId}::uuid, ${kind}, ${template.name},
                                        '[]'::jsonb)`)) as unknown as {
      message_id: string | null;
    }[];
    const row = rows[0];
    if (row === undefined) {
      throw new DomainError('not_found', `thread ${input.threadId} is not visible`, {
        reason: 'whatsapp_thread_missing',
      });
    }
    if (row.message_id === null) return none;
    const payload: MessageRequested = {
      messageId: row.message_id,
      threadId: input.threadId,
      kind,
    };
    ctx.emit({
      type: 'messaging.message.requested',
      entityId: input.entityId,
      aggregateType: 'whatsapp_thread',
      aggregateId: input.threadId,
      payload,
    });
    return { threadId: input.threadId, messageId: row.message_id, queued: true };
  },
});

/**
 * `messaging.message.claim`: the messaging worker takes a queued message to send it, through
 * `app.whatsapp_claim_send()`: once only, so a message is handed to Meta at most once, even when
 * Meta did not answer in time (a timeout does not prove it was not delivered). No audit row.
 */
export const claimWhatsAppMessage = defineCommand({
  name: 'messaging.message.claim',
  permission: 'messaging.process',
  minScope: 'entity',
  input: ClaimWhatsAppMessageInput,
  output: WhatsAppMessageClaimed,
  auditFields: [],
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const rows = (await ctx.tx.execute(
      sql`select app.whatsapp_claim_send(${input.messageId}::uuid) as claimed`,
    )) as unknown as { claimed: boolean }[];
    return { messageId: input.messageId, claimed: rows[0]?.claimed === true };
  },
});

/**
 * `messaging.message.record_send`: what came of a queued message, through
 * `app.whatsapp_record_send()`: sent with Meta's id or failed, for a message the worker took;
 * refused with the check that refused it, for one it did not take. A message already past queued
 * changes nothing (`changed` false). No audit row.
 */
export const recordWhatsAppSend = defineCommand({
  name: 'messaging.message.record_send',
  permission: 'messaging.process',
  minScope: 'entity',
  input: RecordWhatsAppSendInput,
  output: WhatsAppSendRecorded,
  auditFields: [],
  auditWhen: 'changed',
  auditInput: (input) =>
    input.status === 'sent'
      ? { ...input, providerMessageId: providerIdDigest(input.providerMessageId) }
      : input,
  unmaskedFields: ['providerMessageId'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const providerId = input.status === 'sent' ? input.providerMessageId : null;
    const refusal = input.status === 'refused' ? input.refusal : null;
    const errorCode = input.status === 'failed' ? input.errorCode : null;
    const rows = (await ctx.tx.execute(sql`
      select thread_id, status, changed
        from app.whatsapp_record_send(${input.messageId}::uuid, ${input.status}, ${providerId},
                                      ${refusal}, ${errorCode}::integer)`)) as unknown as {
      thread_id: string;
      status: string;
      changed: boolean;
    }[];
    const row = rows[0];
    if (row === undefined) {
      throw new DomainError('not_found', `message ${input.messageId} is not visible`, {
        reason: 'whatsapp_message_missing',
      });
    }
    return {
      messageId: input.messageId,
      threadId: row.thread_id,
      status: WhatsAppMessageStatusSchema.parse(row.status),
      changed: row.changed,
    };
  },
});

/**
 * `messaging.media.attach`: a file a customer sent on WhatsApp, which the handler downloaded from
 * Meta with the system key and stored under its purpose's key, is recorded as a `whatsapp_media`
 * file waiting for its checks (`scanning`; `files.file.uploaded` starts them: malware scan,
 * re-encoding, masking) and attached to the inbound message it came on through
 * `app.whatsapp_attach_media()`, which takes only a file of the message's company that no other
 * message holds. A delivery that runs again finds the file it recorded and attaches nothing twice;
 * a message that already holds another file (a delivery running at the same time attached its own
 * first) is refused (`whatsapp_media_taken`), so this file's row and its checks are not recorded
 * and the caller deletes the bytes it stored.
 * Needs `files.process` beside `messaging.process`, as the file checks' worker holds both.
 */
export const attachWhatsAppMedia = defineCommand({
  name: 'messaging.media.attach',
  permission: 'messaging.process',
  minScope: 'entity',
  alsoRequires: [{ permission: 'files.process', minScope: 'entity' }],
  input: AttachWhatsAppMediaInput,
  output: WhatsAppMediaAttached,
  auditFields: [],
  auditWhen: 'changed',
  unmaskedFields: [
    // The stored file's SHA-256 in hexadecimal, as the store holds it.
    'sha256',
  ],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    if (
      input.key !== uploadKey(input.entityId, 'whatsapp_media', input.fileId, input.contentType)
    ) {
      throw new DomainError('validation_failed', 'a WhatsApp file is stored under its own key', {
        reason: 'file_upload_mismatch',
      });
    }
    const f = schema.files;
    const [existing] = await ctx.tx.select().from(f).where(eq(f.id, input.fileId)).limit(1);
    if (existing === undefined) {
      await ctx.tx.insert(f).values({
        id: input.fileId,
        entityId: input.entityId,
        purpose: 'whatsapp_media',
        bucket: input.bucket,
        key: input.key,
        name: input.key.slice(input.key.lastIndexOf('/') + 1),
        contentType: input.contentType,
        size: input.size,
        sha256: input.sha256,
        status: 'scanning',
        ...(input.sticker ? { scanResult: { sticker: true } } : {}),
        createdBy: ctx.principal.id,
      });
    } else if (
      existing.entityId !== input.entityId ||
      existing.purpose !== 'whatsapp_media' ||
      existing.key !== input.key
    ) {
      throw new DomainError('conflict', `file ${input.fileId} is another file`, {
        reason: 'file_upload_mismatch',
      });
    }
    const rows = (await ctx.tx.execute(
      sql`select app.whatsapp_attach_media(${input.messageId}::uuid, ${input.fileId}::uuid) as attached`,
    )) as unknown as { attached: boolean }[];
    const attached = rows[0]?.attached === true;
    if (!attached) {
      throw new DomainError('conflict', `message ${input.messageId} holds another file`, {
        reason: 'whatsapp_media_taken',
      });
    }
    if (existing === undefined) {
      ctx.emit({
        type: 'files.file.uploaded',
        entityId: input.entityId,
        aggregateType: 'file',
        aggregateId: input.fileId,
        payload: { purpose: 'whatsapp_media' },
      });
    }
    return { messageId: input.messageId, fileId: input.fileId, attached };
  },
});
