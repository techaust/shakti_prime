import { RecordPlaceInput, type RecordKind } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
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
