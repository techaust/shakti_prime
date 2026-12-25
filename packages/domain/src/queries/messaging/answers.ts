import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import type { MessagedVisit } from '../../projects/visits';

type Ctx = Pick<RequestContext, 'tx'>;

/** A customer's message the platform answers, as `app.whatsapp_inbound_facts()` reads it. */
export interface InboundFacts {
  messageId: string;
  entityId: number;
  threadId: string;
  kind: string;
  /** A button's own id, as WhatsApp sent it back; null for any other message. */
  buttonPayload: string | null;
  /** The chat's number, the sender's; null once it was removed. */
  waId: string | null;
  accountId: string | null;
}

/**
 * An inbound message of the request's companies through `app.whatsapp_inbound_facts()`
 * (`messaging.process`): its chat, the chat's number and customer, and a button's id. Null when
 * it is not such a message.
 */
export async function readInboundFacts(ctx: Ctx, messageId: string): Promise<InboundFacts | null> {
  const [r] = (await ctx.tx.execute(sql`
    select message_id, entity_id, thread_id, kind, button_payload, wa_id, account_id
      from app.whatsapp_inbound_facts(${messageId}::uuid)`)) as unknown as {
    message_id: string;
    entity_id: number;
    thread_id: string;
    kind: string;
    button_payload: string | null;
    wa_id: string | null;
    account_id: string | null;
  }[];
  if (r === undefined) return null;
  return {
    messageId: r.message_id,
    entityId: r.entity_id,
    threadId: r.thread_id,
    kind: r.kind,
    buttonPayload: r.button_payload,
    waId: r.wa_id,
    accountId: r.account_id,
  };
}

/** What the messaging worker adds to a message as it sends it. */
export interface SendExtras {
  /** The milestone and subject the message was queued for; null for any other message. */
  milestone: {
    name: string;
    subjectKind: string;
    subjectId: string;
    /** The person whose action brought it (a quote's sender); null for none. */
    requestedBy: string | null;
  } | null;
  /** The visit a visit's milestone is about, as it stands now; null for any other message. */
  visit: MessagedVisit | null;
  /**
   * Of a booking or a reminder WhatsApp did not deliver after all: the cancellation that went to
   * its person since and names another day than the one they were now told last, by its act's visit
   * and whoever cancelled. Null for any other message.
   */
  miscalled: { slotId: string; cancelledBy: string | null } | null;
  /** Of a visit's message: how many people of the customer were told of its visits. */
  peopleTold: number;
  /**
   * Of a booking that is still so: the start its customer does not know of, or does not expect,
   * having been told otherwise before, and who changed the visit last. Null for any other message.
   */
  untold: { startsAt: Date; changedBy: string | null } | null;
  /** The purpose of its template (`acceptance_code` gets its code); null for none. */
  templatePurpose: string | null;
  /** The file it carries (a quote's PDF), with the file's state; null for none. */
  file: { bucket: string; key: string; name: string; status: string } | null;
  /**
   * Its template's header (`none`, `document` or `image`); an `image` one is a payment reminder's
   * QR code of the UPI link the message carries last (FN3). Null when the template is not found.
   */
  templateHeader: string | null;
}

/**
 * The milestone, template purpose and file of a queued outbound message through
 * `app.whatsapp_send_extras()` (`messaging.process`); null when it is not such a message.
 */
export async function readSendExtras(ctx: Ctx, messageId: string): Promise<SendExtras | null> {
  const [r] = (await ctx.tx.execute(sql`
    select milestone, subject_kind, subject_id, template_purpose, file_bucket, file_key,
           file_name, file_status, requested_by, template_header, visit_id, visit_state,
           visit_starts_at, visit_with, visit_to_call, visit_first_time, visit_stands,
           miscalled_slot_id, miscalled_by, visit_people, untold_at, untold_by
      from app.whatsapp_send_extras(${messageId}::uuid)`)) as unknown as {
    milestone: string | null;
    subject_kind: string | null;
    subject_id: string | null;
    template_purpose: string | null;
    file_bucket: string | null;
    file_key: string | null;
    file_name: string | null;
    file_status: string | null;
    requested_by: string | null;
    template_header: string | null;
    visit_id: string | null;
    visit_state: string | null;
    visit_starts_at: Date | string | null;
    visit_with: string | null;
    visit_to_call: string[] | null;
    visit_first_time: Date | string | null;
    visit_stands: boolean | null;
    miscalled_slot_id: string | null;
    miscalled_by: string | null;
    visit_people: number | null;
    untold_at: Date | string | null;
    untold_by: string | null;
  }[];
  if (r === undefined) return null;
  return {
    milestone:
      r.milestone === null || r.subject_kind === null || r.subject_id === null
        ? null
        : {
            name: r.milestone,
            subjectKind: r.subject_kind,
            subjectId: r.subject_id,
            requestedBy: r.requested_by,
          },
    visit:
      r.visit_id === null || r.visit_state === null || r.visit_starts_at === null
        ? null
        : {
            slotId: r.visit_id,
            state: r.visit_state,
            startsAt: new Date(r.visit_starts_at),
            with: r.visit_with ?? '',
            stands: r.visit_stands === true,
            toCall: r.visit_to_call ?? [],
            firstTime: new Date(r.visit_first_time ?? r.visit_starts_at),
          },
    miscalled:
      r.miscalled_slot_id === null
        ? null
        : { slotId: r.miscalled_slot_id, cancelledBy: r.miscalled_by },
    peopleTold: r.visit_people ?? 0,
    untold:
      r.untold_at === null ? null : { startsAt: new Date(r.untold_at), changedBy: r.untold_by },
    templatePurpose: r.template_purpose,
    file:
      r.file_bucket === null || r.file_key === null
        ? null
        : {
            bucket: r.file_bucket,
            key: r.file_key,
            name: r.file_name ?? '',
            status: r.file_status ?? '',
          },
    templateHeader: r.template_header,
  };
}
