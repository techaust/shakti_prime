import {
  AnonymiseStaleLeadsInput,
  LeadAnonymiseBatchDto,
  type LeadRetentionCursor,
} from '@shakti/contracts';
import type { RequestTx } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { signedStops } from '../../messaging/stop-signs';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { requireEntity } from './opportunity-shared';

/**
 * How many leads one batch looks at. A lead takes every customer joined into its own with it, and
 * each customer their chats and what the assistants wrote: with ten suggestions, a chat of sixty
 * messages and thirty audit rows, a customer takes about 40 ms, so a batch of 75 due leads on
 * groups of three stays under ten seconds (docs/runs/phase7/fu-erase-assistants.md).
 */
export const LEAD_RETENTION_BATCH = 75;

/**
 * How many chats matched to no customer one night empties in a company, after its last leads; the
 * rest wait for the next night.
 */
export const STALE_CHATS_A_NIGHT = 100;

interface WindowRow {
  lead_id: string;
  changed_at: string;
  stale: boolean;
  kept: boolean;
}

/**
 * One batch's leads: those that may be anonymised now, those kept for good, and where the next
 * batch starts.
 */
export interface StaleWindow {
  examined: number;
  stale: string[];
  kept: string[];
  next: LeadRetentionCursor | null;
}

/**
 * The next `LEAD_RETENTION_BATCH` leads of one company not yet anonymised, not kept for good and
 * never won, whose last change is older than the retention period, oldest change first after the
 * cursor (`app.stale_leads()`), each with whether it may be anonymised now (`app.lead_is_stale()`)
 * and whether something keeps it (`app.lead_kept_reason()`).
 */
export async function readStaleWindow(
  tx: RequestTx,
  entityId: number,
  after: LeadRetentionCursor | null,
): Promise<StaleWindow> {
  const rows = (await tx.execute(
    sql`select lead_id, changed_at, stale, kept
          from app.stale_leads(${entityId}::smallint,
                               ${WORKSHOP_DEFAULTS.retention.unqualifiedLeadMonths}::integer,
                               ${after?.at ?? null}::timestamptz, ${after?.id ?? null}::uuid,
                               ${LEAD_RETENTION_BATCH}::integer)`,
  )) as unknown as WindowRow[];
  const last = rows.at(-1);
  return {
    examined: rows.length,
    stale: rows.filter((row) => row.stale).map((row) => row.lead_id),
    kept: rows.filter((row) => row.kept).map((row) => row.lead_id),
    next:
      rows.length === LEAD_RETENTION_BATCH && last !== undefined
        ? { at: last.changed_at, id: last.lead_id }
        : null,
  };
}

/** The chats of one company matched to no customer that are due (`app.stale_chats()`). */
export async function countStaleChats(tx: RequestTx, entityId: number): Promise<number> {
  const [row] = (await tx.execute(
    sql`select count(*)::int as n
          from app.stale_chats(${entityId}::smallint,
                               ${WORKSHOP_DEFAULTS.retention.unqualifiedLeadMonths}::integer,
                               ${STALE_CHATS_A_NIGHT}::integer)`,
  )) as unknown as { n: number }[];
  return row?.n ?? 0;
}

const uuidArray = (ids: readonly string[]) => `{${ids.join(',')}}`;

/**
 * `crm.lead.anonymise` (BLUEPRINT §7.9, docs/03-roadmap-appendix/phase1.md §10): one batch of one
 * company's unqualified leads idle for `WORKSHOP_DEFAULTS.retention.unqualifiedLeadMonths`,
 * anonymised with their customers. The nightly QStash job
 * (`apps/web/src/workers/lead-anonymise.ts`) runs it batch by batch as `system:workers`, which
 * holds the platform-only `crm.retention.run` and no `crm.*` permission a person may hold (ADR
 * 0020): it reaches leads and customers only through two definers, `app.stale_leads()`, which
 * answers the batch's leads, which are stale and which are kept, and `app.anonymise_stale_leads()`,
 * which marks the kept ones with their reason, checks each customer, with every one joined into it,
 * again under lock, removes their personal details with those of all their leads in every company
 * and their audit rows, skips a customer that fails (recording it) and records the batch in
 * `retention_runs`. One audit row per anonymised lead, and one per customer joined into
 * theirs that went with them, records the time and no personal value; no event is sent, since
 * nothing waits on it. With the company's last batch go the WhatsApp chats matched to no customer in
 * which nobody wrote for the period (`app.anonymise_stale_chats()`): a lead leads to none of them.
 */
export const anonymiseStaleLeads = defineCommand({
  name: 'crm.lead.anonymise',
  permission: 'crm.retention.run',
  minScope: 'entity',
  input: AnonymiseStaleLeadsInput,
  output: LeadAnonymiseBatchDto,
  auditFields: ['anonymisedAt'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const window = await readStaleWindow(ctx.tx, input.entityId, input.after);
    // The signs of this batch's numbers that stopped WhatsApp messages: without its own, a number
    // stays, and its customer with it, for the next night.
    const leadStops = await ctx.tx.execute(
      sql`select row_id, e164
            from app.stale_lead_stops(${input.entityId}::smallint, ${uuidArray(window.stale)}::uuid[])`,
    );
    const [answer] = (await ctx.tx.execute(
      sql`select app.anonymise_stale_leads(${input.entityId}::smallint,
                                           ${WORKSHOP_DEFAULTS.retention.unqualifiedLeadMonths}::integer,
                                           ${uuidArray(window.stale)}::uuid[],
                                           ${uuidArray(window.kept)}::uuid[],
                                           ${signedStops(leadStops)}::jsonb) as result`,
    )) as unknown as {
      result: {
        leads: { id: string; entityId: number }[];
        /** The customers joined into theirs, whose details went with them. */
        joined: string[];
        kept: number;
        failed: number;
        unsigned: number;
        error: string | null;
      };
    }[];
    const result = answer?.result ?? {
      leads: [],
      joined: [],
      kept: 0,
      failed: 0,
      unsigned: 0,
      error: null,
    };
    const at = ctx.now.toISOString();
    for (const lead of result.leads) {
      // A lead of another company, anonymised with the customer the companies share, is
      // recorded with no company: this request is the one company's (the audit policy), and a
      // row of no company is read by those who read every company's (`audit.read:all`).
      ctx.audit({
        aggregateType: 'opportunity',
        aggregateId: lead.id,
        entityId: lead.entityId === input.entityId ? input.entityId : null,
        before: { anonymisedAt: null },
        after: { anonymisedAt: at },
      });
    }
    for (const customerId of result.joined) {
      // It has no lead of its own to be found by: its leads went to the customer it was joined into.
      ctx.audit({
        aggregateType: 'customer',
        aggregateId: customerId,
        entityId: input.entityId,
        before: { anonymisedAt: null },
        after: { anonymisedAt: at },
      });
    }
    let chats: { chats: string[]; failed: number; unsigned: number } = {
      chats: [],
      failed: 0,
      unsigned: 0,
    };
    if (window.next === null) {
      const chatStops = await ctx.tx.execute(
        sql`select row_id, e164
              from app.stale_chat_stops(${input.entityId}::smallint,
                                        ${WORKSHOP_DEFAULTS.retention.unqualifiedLeadMonths}::integer,
                                        ${STALE_CHATS_A_NIGHT}::integer)`,
      );
      const [emptied] = (await ctx.tx.execute(
        sql`select app.anonymise_stale_chats(${input.entityId}::smallint,
                                             ${WORKSHOP_DEFAULTS.retention.unqualifiedLeadMonths}::integer,
                                             ${STALE_CHATS_A_NIGHT}::integer,
                                             ${signedStops(chatStops)}::jsonb) as result`,
      )) as unknown as { result: typeof chats }[];
      chats = emptied?.result ?? chats;
    }
    for (const chatId of chats.chats) {
      ctx.audit({
        aggregateType: 'whatsapp_thread',
        aggregateId: chatId,
        entityId: input.entityId,
        before: { anonymisedAt: null },
        after: { anonymisedAt: at },
      });
    }
    return LeadAnonymiseBatchDto.parse({
      entityId: input.entityId,
      examined: window.examined,
      anonymised: result.leads.length,
      joinedCustomers: result.joined.length,
      kept: result.kept,
      failedCustomers: result.failed,
      chats: chats.chats.length,
      failedChats: chats.failed,
      unsigned: result.unsigned + chats.unsigned,
      next: window.next,
    });
  },
});
