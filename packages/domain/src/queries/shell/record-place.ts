import {
  LookedAfterInput,
  RecordPlaceInput,
  type LookedAfterKind,
  type NoticeType,
  type RecordKind,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, isNull, notExists, sql, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import { checkPerson } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';
import { orderIsHereWithoutPrices, seesOrdersWithoutPrices } from '../sales/orders-without-prices';

interface Place {
  table: PgTable;
  id: PgColumn;
  entityId: PgColumn;
  /** What else the record's own page asks of it. */
  shown?: SQL;
}

/** Where each kind keeps its records: the table, the record's id and its company. */
const PLACES: Readonly<Record<RecordKind, Place>> = {
  agentRun: placeOf(schema.agentRuns),
  attendanceCheckIn: placeOf(schema.attendanceEvents),
  attendanceCorrection: placeOf(schema.regularisations),
  crew: placeOf(schema.crews),
  // A customer may deal with several companies (ADR 0008). One archived, such as one merged into
  // another, has no page in any of them.
  customer: {
    table: schema.accountEntities,
    id: schema.accountEntities.accountId,
    entityId: schema.accountEntities.entityId,
    shown: sql`exists (select 1 from ${schema.accounts}
      where ${schema.accounts.id} = ${schema.accountEntities.accountId}
        and ${schema.accounts.archivedAt} is null)`,
  },
  dispatch: placeOf(schema.dispatches),
  employee: placeOf(schema.employees),
  expenseClaim: placeOf(schema.expenseClaims),
  import: placeOf(schema.importJobs),
  knowledgeFile: placeOf(schema.knowledgeFiles),
  lead: { ...placeOf(schema.opportunities), shown: isNull(schema.opportunities.archivedAt) },
  leaveRequest: placeOf(schema.leaveRequests),
  order: placeOf(schema.salesOrders),
  paper: placeOf(schema.documentIntakes),
  priceList: placeOf(schema.priceLists),
  privacyCase: placeOf(schema.privacyRequests),
  privacyIncident: placeOf(schema.privacyIncidents),
  project: placeOf(schema.projects),
  purchaseOrder: placeOf(schema.purchaseOrders),
  quote: placeOf(schema.quotes),
  serial: placeOf(schema.serials),
  stockCount: placeOf(schema.stockCounts),
  stockReturn: placeOf(schema.stockReturns),
  tallyCheck: placeOf(schema.tallySnapshots),
  tallyRecord: placeOf(schema.tallyVouchers),
  visit: placeOf(schema.scheduleSlots),
  warrantyClaim: placeOf(schema.warrantyClaims),
};

function placeOf(table: PgTable & { id: PgColumn; entityId: PgColumn }) {
  return { table, id: table.id, entityId: table.entityId };
}

/**
 * Whether the caller reads this record in the company, or one of the companies, of the request:
 * row security alone answers, so a record they may not read and one that does not exist are the
 * same answer. An order is the one exception: whoever sends the goods and reads no lead opens every
 * order without its prices, which row security does not show them, so its own read answers.
 * For the page that says a record belongs to another of the person's companies.
 */
export async function recordIsHere(
  ctx: Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>,
  rawInput: unknown,
): Promise<boolean> {
  const { kind, id } = parseQueryInput(RecordPlaceInput, rawInput, 'shell.recordPlace');
  checkPerson(ctx.principal, 'shell.recordPlace');
  if (kind === 'order' && seesOrdersWithoutPrices(ctx.principal)) {
    return orderIsHereWithoutPrices(ctx, id);
  }
  const place = PLACES[kind];
  const rows = await ctx.tx
    .select({ id: place.id })
    .from(place.table)
    .where(and(eq(place.id, id), inArray(place.entityId, [...ctx.entityIds]), place.shown))
    .limit(1);
  return rows.length > 0;
}

/** What a person is told of because a lead was theirs, or stood in the company they manage. */
const OF_A_LEAD: readonly NoticeType[] = [
  'lead_assigned',
  'duplicate_found',
  'call_due',
  'first_call_late',
  'missed_call',
  'enquiry_attached',
  'quote_expiring',
  'quote_accepted',
  'whatsapp_quote_expired',
  'whatsapp_quote_not_sent',
];
/** The field of a notice's details that names each kind. */
const NAMED_BY: Readonly<Record<LookedAfterKind, string>> = {
  customer: 'accountId',
  quote: 'quoteId',
};

/**
 * Whether a customer, or a quote, was the caller's and is a colleague's now: a notice of their own
 * about its lead names it, and they no longer read it. It says nothing the notice did not tell
 * them; of a record they were told nothing about, and of one they still read (such as a customer
 * merged into another, whose page is gone), the answer is false.
 */
export async function wentToColleague(
  ctx: Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>,
  rawInput: unknown,
): Promise<boolean> {
  const { kind, id } = parseQueryInput(LookedAfterInput, rawInput, 'shell.wentToColleague');
  checkPerson(ctx.principal, 'shell.wentToColleague');
  const n = schema.notifications;
  const place = PLACES[kind];
  const companies = [...ctx.entityIds];
  const read = ctx.tx
    .select({ one: sql`1` })
    .from(place.table)
    .where(and(eq(place.id, id), inArray(place.entityId, companies)));
  const rows = await ctx.tx
    .select({ id: n.id })
    .from(n)
    .where(
      and(
        eq(n.userId, ctx.principal.id),
        inArray(n.entityId, companies),
        inArray(n.type, [...OF_A_LEAD]),
        sql`${n.payloadJson} ->> ${NAMED_BY[kind]} = ${id}`,
        notExists(read),
      ),
    )
    .limit(1);
  return rows.length > 0;
}
