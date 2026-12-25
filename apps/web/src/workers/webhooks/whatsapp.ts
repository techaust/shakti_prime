import {
  DomainError,
  newId,
  type Principal,
  type ReserveFileDto,
  type StoredContentType,
  type WhatsAppInboundMessage,
  type WhatsAppStatus,
  type WhatsAppStatusRecorded,
  type WhatsAppWebhook,
} from '@shakti/contracts';
import {
  attachWhatsAppMedia,
  codeOf,
  codeWaiting,
  conciergeAnswersChats,
  dropFileBytes,
  executeCommand,
  executeQuery,
  ingestIdempotencyKey,
  matchKeyword,
  matchWhatsAppThread,
  noteWhatsAppVideo,
  queueWhatsAppMessage,
  readStatusSummary,
  recordInboundWhatsApp,
  recordQuality,
  recordWhatsAppHandOff,
  recordWhatsAppOptOut,
  recordWhatsAppStatus,
  recordWhatsAppTemplateStatus,
  reserveFile,
  storeRowFirst,
  UPLOAD_LIMITS,
  uploadKey,
  whatsappChannelEntity,
  whatsappTemplateEntities,
  type FileStore,
  type KeyValue,
  type Logger,
  WORKSHOP_DEFAULTS,
} from '@shakti/domain';
import { createHash } from 'node:crypto';
import { MediaTooLarge, type DownloadedMedia } from '../../integrations/whatsapp/media';
import { logger as appLogger } from '../../log';
import { systemWorkersPrincipal } from '../events/system-principal';
import { queueAnswer, statusAnswer } from '../messaging/answers';
import { tellNotDelivered } from '../messaging/not-reached';
import { handleCodeReply } from '../messaging/quote-press';
import type { WebhookHandled, WebhookHandlerContext } from './registry';

/**
 * The lead intake's call for a number no customer of the company holds (docs/03-roadmap-appendix/
 * phase2.md §6.1): I1's `crm.lead.ingest` input as WhatsApp fills it (channel `whatsapp`, the
 * pipeline by key since WhatsApp has no ingest source, the message id as the external id, the
 * click-to-WhatsApp `referral` as the attribution, never a consent) and the idempotency key it runs
 * with, `ingestIdempotencyKey('whatsapp', externalId)`, so a repeated message makes no second lead. The port answers the
 * customer the intake recorded, or null when it made no lead; `whatsapp-deps.ts` wires it to
 * `crm.lead.ingest`.
 */
export interface WhatsAppIngestCall {
  input: {
    entityId: number;
    channel: 'whatsapp';
    pipelineKey: string;
    externalId: string;
    // No name when the sender has no profile name: the intake names the customer plainly.
    contact: { name?: string; phone: string };
    attribution?: {
      ctwaClid?: string;
      referralSourceId?: string;
      referralSourceType?: string;
      sourceUrl?: string;
    };
  };
  idempotencyKey: string;
}
export type IngestLeadPort = (call: WhatsAppIngestCall) => Promise<{ accountId: string } | null>;

/** No intake wired yet: no lead is made, and the chat waits unmatched for staff. */
export const unwiredIngest: IngestLeadPort = () => Promise.resolve(null);

/** A provider id as `crm.lead.ingest` takes it; anything else is left out. */
const WORKSHOP_DEFAULTS_PIPELINE = WORKSHOP_DEFAULTS.whatsapp.leadPipelineKey;
const PROVIDER_REF = /^[A-Za-z0-9_.:=+/-]{1,200}$/;
const ref = (value: string | undefined): string | undefined =>
  value !== undefined && PROVIDER_REF.test(value) ? value : undefined;

/** The intake's call for a message from a number no customer holds. */
export function ingestCallFor(
  entityId: number,
  message: WhatsAppInboundMessage,
  profileName: string | undefined,
): WhatsAppIngestCall | null {
  const externalId = ref(message.id);
  if (externalId === undefined) return null;
  const referral = message.referral;
  const attribution: NonNullable<WhatsAppIngestCall['input']['attribution']> = {};
  const clid = ref(referral?.ctwa_clid);
  if (clid !== undefined) attribution.ctwaClid = clid;
  const sourceId = ref(referral?.source_id);
  if (sourceId !== undefined) attribution.referralSourceId = sourceId;
  const sourceType = referral?.source_type?.trim() ?? '';
  if (sourceType !== '') attribution.referralSourceType = sourceType.slice(0, 40);
  if (referral?.source_url?.startsWith('https://') === true) {
    attribution.sourceUrl = referral.source_url.slice(0, 500);
  }
  const name = profileName?.trim().slice(0, 120) ?? '';
  return {
    input: {
      entityId,
      channel: 'whatsapp',
      pipelineKey: WORKSHOP_DEFAULTS_PIPELINE,
      externalId,
      contact: name === '' ? { phone: `+${message.from}` } : { name, phone: `+${message.from}` },
      ...(Object.keys(attribution).length === 0 ? {} : { attribution }),
    },
    idempotencyKey: ingestIdempotencyKey('whatsapp', externalId),
  };
}

export interface WhatsAppHandlerDeps {
  keyValue: KeyValue;
  now: () => Date;
  ingestLead: IngestLeadPort;
  /** Downloads a customer's file by its media id; undefined while WhatsApp is not set up here. */
  downloadMedia: ((mediaId: string) => Promise<DownloadedMedia>) | undefined;
  /** Where a customer's file is kept; undefined where no store is set up. */
  store: FileStore | undefined;
  /** Whether a customer's video is kept; `WORKSHOP_DEFAULTS.whatsapp.keepVideos` unless a test sets it. */
  keepVideos?: boolean;
  /** `WHATSAPP_BUTTON_SECRET`, which the one-time code of a quote's acceptance is checked with. */
  buttonSecret?: string | undefined;
  logger?: Logger;
}

/** A message the platform answers itself: STATUS, or a code while one waits on the chat. */
type PlatformAnswer = { kind: 'status' } | { kind: 'code'; code: string; matches: boolean };

/** What the chat keeps of a matching one-time code the customer sent back: never the digits. */
const CODE_SHOWN = '••••••';

/** How long the note that a message was answered is kept, so a repeat never answers it twice. */
const ANSWERED_SECONDS = 24 * 60 * 60;

/** Why a chat goes to people when the customer writes HUMAN. */
const KEYWORD_HANDOFF = 'keyword';

/** The file types a customer's message brings in, as the file checks read them. */
const MEDIA_TYPES: ReadonlySet<string> = new Set(UPLOAD_LIMITS.whatsapp_media?.contentTypes);

/** Meta's template events, as a template's status reads them; others change nothing. */
const TEMPLATE_EVENTS: Readonly<
  Record<string, 'pending' | 'approved' | 'rejected' | 'paused' | 'disabled'>
> = {
  PENDING: 'pending',
  APPROVED: 'approved',
  REINSTATED: 'approved',
  REJECTED: 'rejected',
  PAUSED: 'paused',
  DISABLED: 'disabled',
  PENDING_DELETION: 'disabled',
  DELETED: 'disabled',
};

/** What a message is, as the BOS records it: its kind, the customer's text and a button's id. */
function readMessage(message: WhatsAppInboundMessage): {
  kind: 'text' | 'media' | 'button';
  body: string | null;
  buttonPayload: string | null;
  mediaId: string | undefined;
  mediaType: string | undefined;
  /** Sent as a sticker, which is never a document. */
  sticker?: boolean;
  /** Sent as a video, whatever type it says it has. */
  video?: boolean;
} | null {
  const text = (value: string | undefined): string | null => {
    const trimmed = value?.trim() ?? '';
    return trimmed === '' ? null : trimmed.slice(0, 4096);
  };
  const reply = message.interactive?.button_reply ?? message.interactive?.list_reply;
  switch (message.type) {
    case 'text':
      return message.text === undefined
        ? null
        : {
            kind: 'text',
            body: text(message.text.body),
            buttonPayload: null,
            mediaId: undefined,
            mediaType: undefined,
          };
    case 'button':
      return {
        kind: 'button',
        body: text(message.button?.text),
        buttonPayload: text(message.button?.payload)?.slice(0, 256) ?? null,
        mediaId: undefined,
        mediaType: undefined,
      };
    case 'interactive':
      return reply === undefined
        ? null
        : {
            kind: 'button',
            body: text(reply.title),
            buttonPayload: reply.id.slice(0, 256),
            mediaId: undefined,
            mediaType: undefined,
          };
    case 'reaction':
      // A reaction to a message is no message of its own.
      return null;
    case 'image':
    case 'document':
    case 'audio':
    case 'video':
    case 'sticker': {
      const media = message[message.type];
      return {
        kind: 'media',
        body: text(media?.caption),
        buttonPayload: null,
        mediaId: media?.id,
        mediaType: media?.mime_type,
        sticker: message.type === 'sticker',
        video: message.type === 'video' || isVideo(media?.mime_type),
      };
    }
    default:
      // A place, a contact card or a message Meta could not carry: recorded as something sent, with
      // no file; the chat says the customer sent something it cannot show.
      return {
        kind: 'media',
        body: null,
        buttonPayload: null,
        mediaId: undefined,
        mediaType: undefined,
      };
  }
}

/** Whether a type Meta gives a file is a video's. */
const isVideo = (type: string | undefined): boolean =>
  type?.trim().toLowerCase().startsWith('video/') === true;

/** Unix seconds as Meta sends them, as an instant. */
const instant = (seconds: string): string => new Date(Number(seconds) * 1000).toISOString();

/**
 * The `meta_whatsapp` handler (docs/03-roadmap-appendix/phase2.md §6.1) on P5's webhook worker.
 * Each change is first given its company, by the number Meta names (`app.whatsapp_channel_entity()`
 * as `system:workers` with no company), and every command then runs in a request scoped to that
 * one company, so a message for one company never writes in another; a change naming no active
 * number of any company records no message and the row is processed with `whatsapp_number_unknown`,
 * also where the delivery's other messages reached a company, so Integration health counts what
 * nobody saw.
 * For each message, in order: it is recorded once (a repeat changes nothing, and answers what the
 * first delivery recorded); a photo, PDF, voice note or sticker (and a video, once
 * `WORKSHOP_DEFAULTS.whatsapp.keepVideos` is on; until then it is never fetched and its message says
 * that one came) is downloaded with the system key, stored and attached to the message for its
 * checks, unless the message already has its file; a number no customer
 * holds goes to the lead intake, and the chat is matched to the customer it made; STOP (or Meta's
 * "Stop promotions" reply) opts the number out and sends the one confirmation, HUMAN hands the
 * chat to people; STATUS, and six digits while a quote's one-time code waits on the chat, are
 * answered by the platform from the records (docs/03-roadmap-appendix/phase2.md §7.1), their
 * `messaging.message.received` marked `platform` so no agent drafts a reply, and a code's digits
 * never kept; a chat's first message sends the welcome. Each step after the record runs again
 * on a repeated delivery and is safe to run twice (the intake by its idempotency key, the opt-out
 * and the hand-off by their definers, the welcome once per thread and the confirmation once after
 * each STOP by `app.whatsapp_queue_message()`), so a delivery that failed after the record
 * finishes on its next try; one whose person was erased meanwhile is finished as it is. Statuses move a message forward, and one that says a cancelled visit's
 * message was not delivered tells the office to call (`tellNotDelivered()`); template events record
 * a template's status in each company that registered it; a quality update is kept by its number,
 * in use or not, for the messaging worker's hold and Integration Health. Customer text is
 * untrusted and never logged.
 */
export function whatsappHandler(deps: WhatsAppHandlerDeps) {
  const log = deps.logger ?? appLogger;
  const keepVideos = deps.keepVideos ?? WORKSHOP_DEFAULTS.whatsapp.keepVideos;
  return async (
    payload: WhatsAppWebhook,
    context: WebhookHandlerContext,
  ): Promise<WebhookHandled> => {
    const companies = new Set<number>();
    let unknown = false;
    // Messages to such a number are lost though the delivery is handled, whoever else it reached.
    let unseen = false;
    const findCompany = (ref: { phoneNumberId?: string; numberE164?: string }) =>
      executeQuery(
        systemWorkersPrincipal(null),
        { entityIds: [], requestId: context.requestId },
        (ctx) => whatsappChannelEntity(ctx, ref),
        { name: 'messaging.channel_entity' },
      );

    for (const entry of payload.entry) {
      for (const change of entry.changes) {
        if (change.field === 'messages') {
          const value = change.value as Extract<
            WhatsAppWebhook['entry'][number]['changes'][number],
            { field: 'messages' }
          >['value'];
          const entityId = await findCompany({ phoneNumberId: value.metadata.phone_number_id });
          if (entityId === null) {
            unknown = true;
            unseen ||= (value.messages ?? []).length > 0;
            continue;
          }
          companies.add(entityId);
          const scope = { entityIds: [entityId], requestId: context.requestId };
          const principal = systemWorkersPrincipal(entityId);
          const run = <T>(command: Parameters<typeof executeCommand>[2], input: unknown) =>
            executeCommand(
              principal,
              scope,
              command,
              input,
              // A file's commands hold its row while they ask the store.
              deps.store === undefined ? {} : { fileStore: deps.store },
            ) as Promise<T>;
          const profiles = new Map(
            (value.contacts ?? []).map((c) => [c.wa_id, c.profile?.name] as const),
          );
          for (const message of value.messages ?? []) {
            await handleMessage(
              message,
              entityId,
              value.metadata.phone_number_id,
              profiles,
              run,
              principal,
              context.requestId,
            );
          }
          for (const status of value.statuses ?? []) {
            await handleStatus(status, run, principal, context.requestId);
          }
        } else if (change.field === 'message_template_status_update') {
          const value = change.value as {
            event: string;
            message_template_name: string;
            message_template_language: string;
          };
          const status = TEMPLATE_EVENTS[value.event.toUpperCase()];
          const language = value.message_template_language.toLowerCase().startsWith('en')
            ? 'en'
            : null;
          if (status === undefined || language === null) continue;
          const name = value.message_template_name;
          const owners = await executeQuery(
            systemWorkersPrincipal(null),
            { entityIds: [], requestId: context.requestId },
            (ctx) => whatsappTemplateEntities(ctx, name, language),
            { name: 'messaging.template_entities' },
          );
          for (const entityId of owners) {
            companies.add(entityId);
            await executeCommand(
              systemWorkersPrincipal(entityId),
              { entityIds: [entityId], requestId: context.requestId },
              recordWhatsAppTemplateStatus,
              { name, language, status },
            );
          }
        } else if (change.field === 'phone_number_quality_update') {
          const value = change.value as {
            display_phone_number: string;
            event: string;
            current_limit?: string;
          };
          const number = `+${value.display_phone_number.replace(/\D/g, '')}`;
          const entityId = await findCompany({ numberE164: number });
          // The rating is the number's own: kept for one out of use or not entered yet too, so it
          // is there when a company brings the number back or changes to it. The limit is taken
          // from a number a company has in use alone.
          await recordQuality(
            deps.keyValue,
            number,
            value.event,
            entityId === null ? undefined : value.current_limit,
            deps.now(),
          );
          if (entityId === null) unknown = true;
          else companies.add(entityId);
        }
      }
    }
    const [only] = companies;
    return {
      entityId: companies.size === 1 && only !== undefined ? only : null,
      ...(unseen || (unknown && companies.size === 0) ? { code: 'whatsapp_number_unknown' } : {}),
    };
  };

  async function handleMessage(
    message: WhatsAppInboundMessage,
    entityId: number,
    phoneNumberId: string,
    profiles: Map<string, string | undefined>,
    run: <T>(command: Parameters<typeof executeCommand>[2], input: unknown) => Promise<T>,
    principal: Principal,
    requestId: string,
  ): Promise<void> {
    const read = readMessage(message);
    if (read === null) return;
    // Decided before the record, so its `messaging.message.received` already says the platform
    // answers it and no agent drafts a reply (docs/03-roadmap-appendix/phase2.md §7.1).
    const platform = await platformAnswerOf(read, entityId, message.from);
    // Who answers a chat the message opens: the assistant while the Concierge may run in the
    // company (switched on, with a spending limit), people otherwise (A3).
    const assistant = await executeQuery(
      principal,
      { entityIds: [entityId], requestId },
      ({ tx }) => conciergeAnswersChats(tx, entityId),
      { name: 'messaging.concierge_answers' },
    );
    const recorded = await run<{
      threadId: string;
      messageId: string;
      duplicate: boolean;
      firstMessage: boolean;
      accountId: string | null;
      holders: number;
      optedOut: boolean;
      fileId: string | null;
      erased: boolean;
    }>(recordInboundWhatsApp, {
      phoneNumberId,
      waId: message.from,
      providerMessageId: message.id,
      kind: read.kind,
      // A matching one-time code is never kept: the chat shows that one was sent, not which. A
      // wrong guess is no secret, and staff read it as written.
      body: platform?.kind === 'code' && platform.matches ? CODE_SHOWN : read.body,
      buttonPayload: read.buttonPayload,
      sentAt: instant(message.timestamp),
      handledBy: assistant ? 'assistant' : 'people',
      platform: platform !== null,
    });
    // Delivered again after its person was erased: it still carries their name, number and file, and
    // nothing of them is taken in a second time.
    if (recorded.erased) return;
    const thread = { entityId, threadId: recorded.threadId };

    // A file is kept when the message has none yet: an earlier try may have stopped before it.
    // Once kept, it is never downloaded or stored again, since its checks may have replaced the
    // original with a masked copy.
    // A video is not even fetched while none is kept: the message says that one came.
    if (read.kind === 'media' && recorded.fileId === null) {
      const { mediaId, mediaType, sticker = false, video = false } = read;
      if (video && !keepVideos) {
        await run(noteWhatsAppVideo, { entityId, messageId: recorded.messageId });
      } else if (mediaId !== undefined) {
        await keepMedia(entityId, recorded.messageId, { mediaId, mediaType, sticker }, run);
      }
    }

    if (recorded.accountId === null && recorded.holders === 0) {
      const call = ingestCallFor(entityId, message, profiles.get(message.from));
      const made = call === null ? null : await deps.ingestLead(call);
      if (made !== null) {
        await run(matchWhatsAppThread, { ...thread, accountId: made.accountId });
      }
    }

    const keyword =
      read.kind === 'media'
        ? null
        : (matchKeyword(read.body) ??
          (read.buttonPayload === null ? null : matchKeyword(read.buttonPayload)));
    if (keyword === 'stop') {
      await run(recordWhatsAppOptOut, { ...thread, at: instant(message.timestamp) });
      await run(queueWhatsAppMessage, { ...thread, purpose: 'opt_out_confirmation' });
      return;
    }
    if (keyword === 'human') {
      const handOff = { ...thread, reason: KEYWORD_HANDOFF };
      await run(recordWhatsAppHandOff, handOff);
    }
    if (platform !== null && !recorded.optedOut) {
      await answerOnPlatform(platform, thread, recorded, message.from, principal, requestId);
    }
    // The welcome on a chat's first message (question 2 (a)); a customer who asked for a person
    // with their first word has people answering instead.
    if (recorded.firstMessage && !recorded.optedOut && keyword === null && platform === null) {
      await run(queueWhatsAppMessage, { ...thread, purpose: 'welcome' });
    }
  }

  /**
   * Whether the platform answers this message itself: the STATUS keyword, or six digits on a
   * chat where a quote's code waits within its minutes (past them, six digits are the customer's
   * own message for people, a PIN code say), with whether they are that code. Customer text is
   * read here, never logged.
   */
  async function platformAnswerOf(
    read: NonNullable<ReturnType<typeof readMessage>>,
    entityId: number,
    waId: string,
  ): Promise<PlatformAnswer | null> {
    if (read.kind !== 'text') return null;
    if (matchKeyword(read.body) === 'status') return { kind: 'status' };
    const code = codeOf(read.body);
    const secret = deps.buttonSecret ?? '';
    if (code === null || secret === '') return null;
    const waiting = await codeWaiting(deps.keyValue, secret, { entityId, waId }, code, deps.now());
    return waiting === null ? null : { kind: 'code', code, matches: waiting.matches };
  }

  /**
   * The platform's answer, deterministic and from the records alone: STATUS lists the chat's
   * customer's own quotes and orders (`app.status_summary()`); a code is checked and, when it
   * matches, accepts its quote. Answered once per message, however often it is delivered: a
   * try that fails lets the next delivery answer.
   */
  async function answerOnPlatform(
    platform: PlatformAnswer,
    chat: { entityId: number; threadId: string },
    recorded: { messageId: string; accountId: string | null },
    waId: string,
    principal: Principal,
    requestId: string,
  ): Promise<void> {
    const claim = `whatsapp:platform-answer:${recorded.messageId}`;
    if (!(await deps.keyValue.setIfAbsent(claim, '1', ANSWERED_SECONDS))) return;
    try {
      if (platform.kind === 'status') {
        const lines = await executeQuery(
          principal,
          { entityIds: [chat.entityId], requestId },
          (ctx) => readStatusSummary(ctx, chat.threadId),
          { name: 'messaging.status_summary' },
        );
        await queueAnswer(principal, requestId, chat, {
          kind: 'text',
          body: statusAnswer(lines),
        });
        return;
      }
      await handleCodeReply(
        { ...chat, waId, accountId: recorded.accountId },
        platform.code,
        recorded.messageId,
        {
          principal,
          keyValue: deps.keyValue,
          requestId,
          now: deps.now,
          buttonSecret: deps.buttonSecret,
          logger: log,
        },
      );
    } catch (error) {
      await deps.keyValue.del(claim);
      throw error;
    }
  }

  async function handleStatus(
    status: WhatsAppStatus,
    run: <T>(command: Parameters<typeof executeCommand>[2], input: unknown) => Promise<T>,
    principal: Principal,
    requestId: string,
  ): Promise<void> {
    if (status.status === 'deleted') return;
    const code = status.errors?.[0]?.code;
    const recorded = await run<WhatsAppStatusRecorded>(recordWhatsAppStatus, {
      providerMessageId: status.id,
      status: status.status,
      at: instant(status.timestamp),
      errorCode: code === undefined || code < 0 ? null : code,
    });
    // Asked however often the report comes, so a stop before the notice is made up for; the notice
    // is written once.
    if (recorded.status === 'failed' && recorded.messageId !== null && recorded.entityId !== null) {
      await tellNotDelivered(principal, requestId, {
        entityId: recorded.entityId,
        messageId: recorded.messageId,
      });
    }
  }

  async function keepMedia(
    entityId: number,
    messageId: string,
    {
      mediaId,
      mediaType,
      sticker,
    }: { mediaId: string; mediaType: string | undefined; sticker: boolean },
    run: <T>(command: Parameters<typeof executeCommand>[2], input: unknown) => Promise<T>,
  ): Promise<void> {
    const type = mediaType?.split(';')[0]?.trim().toLowerCase();
    if (type === undefined || !MEDIA_TYPES.has(type)) return;
    if (deps.downloadMedia === undefined || deps.store === undefined) {
      // Retried until WhatsApp and a file store are set up: the file is the customer's, not lost.
      throw new DomainError(
        'integration_unavailable',
        'no WhatsApp media download or file store here',
      );
    }
    let media: DownloadedMedia;
    try {
      media = await deps.downloadMedia(mediaId);
    } catch (error) {
      if (!(error instanceof MediaTooLarge)) throw error;
      // No smaller on another try: the message stands with no file, and the rest of it goes on.
      log.log('warn', 'messaging.media_too_large', { messageId, contentType: error.contentType });
      return;
    }
    if (!MEDIA_TYPES.has(media.contentType)) {
      log.log('warn', 'messaging.media_refused', { messageId, contentType: media.contentType });
      return;
    }
    if (isVideo(media.contentType) && !keepVideos) {
      // Said to be something else, and a video by the type it came with.
      await run(noteWhatsAppVideo, { entityId, messageId });
      return;
    }
    const contentType = media.contentType as StoredContentType;
    // A file id, and so a key, of this try's own: a delivery of the same message running at the
    // same time stores under another key, so neither can write an original over a copy the
    // checks already masked. Whichever attaches first keeps its file; the other's attach is
    // refused and it deletes what it stored, as does a try whose attach fails for any reason. The
    // row comes before the bytes, so what a process that dies leaves behind is found by it.
    const fileId = newId();
    const key = uploadKey(entityId, 'whatsapp_media', fileId, contentType);
    const store = deps.store;
    const stored = {
      entityId,
      fileId,
      bucket: store.bucket,
      key,
      contentType,
      size: media.bytes.length,
      sha256: createHash('sha256').update(media.bytes).digest('hex'),
    };
    try {
      await storeRowFirst({
        store,
        key,
        bytes: media.bytes,
        contentType,
        reserve: async () => {
          const reserved = await run<ReserveFileDto>(reserveFile, {
            ...stored,
            purpose: 'whatsapp_media',
            name: key.slice(key.lastIndexOf('/') + 1),
          });
          return reserved.reservation;
        },
        record: () => run(attachWhatsAppMedia, { ...stored, messageId, sticker }),
        // Not attached, so never checked: the stored original goes for good, whatever stopped it.
        drop: (again) => run(dropFileBytes, { entityId, fileId, forGood: !again }),
        dropFailed: (error) => {
          // Its `pending` row stands, by which the hourly files sweep finds it a day later.
          log.log('error', 'messaging.media_not_dropped', { messageId, fileId, error });
        },
      });
    } catch (error) {
      if (error instanceof DomainError && error.details?.reason === 'whatsapp_media_taken') return;
      throw error;
    }
  }
}
