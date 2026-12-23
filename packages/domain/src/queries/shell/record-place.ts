import { RecordPlaceInput, type RecordKind } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import { checkPerson } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';

/** Where each kind keeps its records: the table, the record's id and its company. */
const PLACES: Readonly<Record<RecordKind, { table: PgTable; id: PgColumn; entityId: PgColumn }>> = {
  agentRun: placeOf(schema.agentRuns),
  // A customer may deal with several companies (ADR 0008).
  customer: {
    table: schema.accountEntities,
    id: schema.accountEntities.accountId,
    entityId: schema.accountEntities.entityId,
  },
  dispatch: placeOf(schema.dispatches),
  employee: placeOf(schema.employees),
  expenseClaim: placeOf(schema.expenseClaims),
  import: placeOf(schema.importJobs),
  knowledgeFile: placeOf(schema.knowledgeFiles),
  lead: placeOf(schema.opportunities),
  order: placeOf(schema.salesOrders),
  privacyCase: placeOf(schema.privacyRequests),
  privacyIncident: placeOf(schema.privacyIncidents),
  project: placeOf(schema.projects),
  purchaseOrder: placeOf(schema.purchaseOrders),
  quote: placeOf(schema.quotes),
  serial: placeOf(schema.serials),
  stockCount: placeOf(schema.stockCounts),
  stockReturn: placeOf(schema.stockReturns),
  warrantyClaim: placeOf(schema.warrantyClaims),
};

function placeOf(table: PgTable & { id: PgColumn; entityId: PgColumn }) {
  return { table, id: table.id, entityId: table.entityId };
}

/**
 * Whether the caller reads this record in the company, or one of the companies, of the request:
 * row security alone answers, so a record they may not read and one that does not exist are the
 * same answer. For the page that says a record belongs to another of the person's companies.
 */
export async function recordIsHere(
  ctx: Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>,
  rawInput: unknown,
): Promise<boolean> {
  const { kind, id } = parseQueryInput(RecordPlaceInput, rawInput, 'shell.recordPlace');
  checkPerson(ctx.principal, 'shell.recordPlace');
  const place = PLACES[kind];
  const rows = await ctx.tx
    .select({ id: place.id })
    .from(place.table)
    .where(and(eq(place.id, id), inArray(place.entityId, [...ctx.entityIds])))
    .limit(1);
  return rows.length > 0;
}
