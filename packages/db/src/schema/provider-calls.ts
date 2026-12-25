import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { calls } from './calls';
import { contactPhones } from './contacts';
import { entities } from './entities';
import { files } from './files';
import { opportunities } from './opportunities';
import { principals } from './principals';

/**
 * A call the telephony provider placed or reported (docs/05-database.md §6.2,
 * docs/03-roadmap-appendix/phase2.md §6.3, PRD TEL-01): a child of the lead, read with it. A person
 * records it as `dialling` when they press Dial (`calls.call.dial`), and from then on only the
 * platform (`calls.process`, through definers) records what the provider reports: its call id,
 * each status, when it was answered and ended, its length and its recording. A status only moves
 * forward (`app.provider_calls_guard()`), so a repeated or late report changes nothing back.
 * An inbound call (T4) is recorded by the platform alone when the provider passes it through: on
 * the IVR number with the person it rings and no lead, or on the missed-call number with the lead
 * it made or joined.
 *
 * Its own table, not columns of `calls`: a call log is written once by the person who made the
 * call and never changed, while a provider call changes several times after it starts. The
 * person's log links to it (`call_id`, set once by `calls.call.log`).
 */
export const providerCalls = pgTable(
  'provider_calls',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    /**
     * The lead the call is about: always for a dial and a missed call; an inbound call through the
     * IVR is recorded before anyone knows which lead it is about, so it has none (T4).
     */
    opportunityId: uuid('opportunity_id'),
    /**
     * The customer's phone called, or the one an inbound call came from when one person of the
     * company has it; it is never copied here, only named. Cleared when the number comes off the
     * customer or the customer is anonymised, so the call never holds a number back.
     */
    contactPhoneId: uuid('contact_phone_id').references(() => contactPhones.id, {
      onDelete: 'set null',
    }),
    /** The person who pressed Dial. */
    callerId: uuid('caller_id').references(() => principals.id),
    direction: text('direction').notNull(),
    /** The company's line: the 140 (promotional) or 160 (service) number, the IVR or missed-call number. */
    series: text('series').notNull(),
    purpose: text('purpose'),
    /** The provider's own id of the call (Exotel's CallSid), set once by the platform. */
    providerCallSid: text('provider_call_sid'),
    status: text('status').notNull().default('dialling'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    answeredAt: timestamp('answered_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    /** Seconds the customer was on the line, as the provider reports it. */
    durationS: integer('duration_s'),
    recordingFileId: uuid('recording_file_id'),
    transcriptFileId: uuid('transcript_file_id'),
    /**
     * Why the recording has no transcript, as a code, and since when; cleared when one is attached
     * or a person asks for it again (`transcript_requested_at`). Written only by the definers.
     */
    transcriptFailure: text('transcript_failure'),
    transcriptFailedAt: timestamp('transcript_failed_at', { withTimezone: true }),
    transcriptRequestedAt: timestamp('transcript_requested_at', { withTimezone: true }),
    /**
     * The summary run that holds the call, and until when: one run at a time pays for its
     * transcription and summary, and a run that stopped holds it no longer than this
     * (`app.hold_call_summary()`).
     */
    summaryClaimId: uuid('summary_claim_id'),
    summaryClaimedUntil: timestamp('summary_claimed_until', { withTimezone: true }),
    /** The person's log of this call, set once when they log it. */
    callId: uuid('call_id').references(() => calls.id),
    /**
     * When the call's records went with its person: nothing an assistant still makes of it is
     * written from then on (`app.records_gone()`).
     */
    erasedAt: timestamp('erased_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('provider_calls_direction_check', sql`${t.direction} in ('outbound', 'inbound')`),
    check('provider_calls_series_check', sql`${t.series} in ('140', '160', 'ivr', 'missed_call')`),
    check(
      'provider_calls_purpose_check',
      sql`${t.purpose} is null or ${t.purpose} in ('promotional', 'service')`,
    ),
    check(
      'provider_calls_status_check',
      sql`${t.status} in ('dialling', 'ringing', 'in_progress', 'completed', 'no_answer', 'busy', 'failed', 'canceled')`,
    ),
    // An outbound call is a person's dial: it names the person and the purpose, on a line a person
    // dials out on; the phone is named until it comes off the customer.
    check(
      'provider_calls_outbound_check',
      sql`${t.direction} <> 'outbound' or (${t.callerId} is not null and ${t.purpose} is not null and ${t.series} in ('140', '160'))`,
    ),
    // A dial is always about a lead.
    check(
      'provider_calls_outbound_lead_check',
      sql`${t.direction} <> 'outbound' or ${t.opportunityId} is not null`,
    ),
    // An inbound call came in on the IVR or the missed-call number, for no purpose of ours; a
    // missed call always makes or joins a lead (T4, docs/03-roadmap-appendix/phase2.md §7.4).
    check(
      'provider_calls_inbound_check',
      sql`${t.direction} <> 'inbound' or (${t.series} in ('ivr', 'missed_call') and ${t.purpose} is null and (${t.series} <> 'missed_call' or ${t.opportunityId} is not null))`,
    ),
    check(
      'provider_calls_sid_check',
      sql`${t.providerCallSid} is null or ${t.providerCallSid} ~ '^[A-Za-z0-9_.:-]{1,80}$'`,
    ),
    check(
      'provider_calls_duration_check',
      sql`${t.durationS} is null or ${t.durationS} between 0 and 14400`,
    ),
    check(
      'provider_calls_transcript_failure_check',
      sql`${t.transcriptFailure} is null or ${t.transcriptFailure} in ('service_unavailable', 'timed_out', 'unreadable', 'day_limit', 'switched_off', 'too_long', 'not_wav', 'recording_gone')`,
    ),
    // A failure has its time, and only a completed call without a transcript has one; so a dial
    // is never inserted with either.
    check(
      'provider_calls_transcript_failed_check',
      sql`(${t.transcriptFailure} is null) = (${t.transcriptFailedAt} is null) and (${t.transcriptFailure} is null or (${t.status} = 'completed' and ${t.transcriptFileId} is null)) and (${t.transcriptRequestedAt} is null or ${t.status} = 'completed')`,
    ),
    // Only a completed call is held for its summary, so a dial is never inserted held.
    check(
      'provider_calls_summary_claim_check',
      sql`(${t.summaryClaimId} is null) = (${t.summaryClaimedUntil} is null) and (${t.summaryClaimId} is null or ${t.status} = 'completed')`,
    ),
    // The call belongs to its lead's company, and its files to the same company.
    foreignKey({
      name: 'provider_calls_opportunity_entity_fk',
      columns: [t.opportunityId, t.entityId],
      foreignColumns: [opportunities.id, opportunities.entityId],
    }),
    foreignKey({
      name: 'provider_calls_recording_entity_fk',
      columns: [t.recordingFileId, t.entityId],
      foreignColumns: [files.id, files.entityId],
    }),
    foreignKey({
      name: 'provider_calls_transcript_entity_fk',
      columns: [t.transcriptFileId, t.entityId],
      foreignColumns: [files.id, files.entityId],
    }),
    uniqueIndex('provider_calls_sid_unique').on(t.providerCallSid),
    uniqueIndex('provider_calls_call_unique').on(t.callId),
    // A lead's provider calls, newest first (its timeline, the log's link).
    index('provider_calls_opportunity_started_idx').on(
      t.opportunityId,
      t.startedAt.desc(),
      t.id.desc(),
    ),
    // A caller's calls of a day, and the one they are on now.
    index('provider_calls_caller_started_idx').on(t.callerId, t.startedAt),
    // Calls not ended yet, which the hourly sweep closes as failed once they are left open.
    index('provider_calls_open_idx')
      .on(t.startedAt)
      .where(sql`${t.status} in ('dialling', 'ringing', 'in_progress')`),
    index('provider_calls_contact_phone_idx').on(t.contactPhoneId),
    index('provider_calls_recording_idx')
      .on(t.recordingFileId)
      .where(sql`${t.recordingFileId} is not null`),
    index('provider_calls_transcript_idx')
      .on(t.transcriptFileId)
      .where(sql`${t.transcriptFileId} is not null`),
  ],
);
