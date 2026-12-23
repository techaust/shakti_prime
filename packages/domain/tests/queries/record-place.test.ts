import {
  AGENT_PRINCIPAL_IDS,
  newId,
  RECORD_KINDS,
  STAFF_ROLE_KEYS,
  type Principal,
  type RecordKind,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  type EntityMatrixFixture,
  entityMatrixFixture,
  principalFor,
  removeEntityMatrixFixture,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { recordIsHere } from '../../src/queries/shell/record-place';

// Whether a record is of the request's companies, for the page that says a record belongs to
// another company: row security answers, so nothing is said of a record the caller cannot read.

/** The table of each kind, and the column that holds the record's id. */
const TABLES: Record<RecordKind, [table: string, id?: string]> = {
  agentRun: ['agent_runs'],
  customer: ['account_entities', 'account_id'],
  dispatch: ['dispatches'],
  employee: ['employees'],
  expenseClaim: ['expense_claims'],
  import: ['import_jobs'],
  knowledgeFile: ['knowledge_files'],
  lead: ['opportunities'],
  order: ['sales_orders'],
  privacyCase: ['privacy_requests'],
  privacyIncident: ['privacy_incidents'],
  project: ['projects'],
  purchaseOrder: ['purchase_orders'],
  quote: ['quotes'],
  serial: ['serials'],
  stockCount: ['stock_counts'],
  stockReturn: ['stock_returns'],
  warrantyClaim: ['warranty_claims'],
};

let matrix: EntityMatrixFixture;
beforeAll(async () => {
  matrix = await entityMatrixFixture();
});
afterAll(async () => {
  await removeEntityMatrixFixture();
  await closeDb();
});

const here = (who: Principal, kind: RecordKind, id: string) =>
  asPrincipal(who, (ctx) => recordIsHere(ctx, { kind, id }));

/** The fixture's record of a kind in a company. */
async function recordIn(kind: RecordKind, entityId: number): Promise<string> {
  const [table, column = 'id'] = TABLES[kind];
  const rows = await asMigrator(
    (m) => m<{ id: string }[]>`select ${m(column)} as id from ${m(table)}
      where entity_id = ${entityId} order by created_at desc limit 1`,
  );
  const [row] = rows;
  if (row === undefined) throw new Error(`no ${kind} in company ${String(entityId)}`);
  return row.id;
}

describe('recordIsHere', () => {
  it.each(RECORD_KINDS)(
    '%s: each role finds what row security shows it, in its company alone',
    async (kind) => {
      const id = await recordIn(kind, 2);
      expect(await here(principalFor('executive', [2]), kind, newId())).toBe(false);
      const [table, column = 'id'] = TABLES[kind];
      for (const role of STAFF_ROLE_KEYS) {
        const there = principalFor(role, [2], { id: matrix.ownerId });
        const shown = await asPrincipal(there, async (ctx) => {
          const rows = await ctx.tx.execute(
            sql`select 1 from ${sql.identifier(table)} where ${sql.identifier(column)} = ${id} and entity_id = 2`,
          );
          return rows.length > 0;
        });
        expect(await here(there, kind, id), role).toBe(shown);
        expect(await here(principalFor(role, [1], { id: matrix.ownerId }), kind, id), role).toBe(
          false,
        );
      }
    },
  );

  it.each([
    ['customer', 'accounts'],
    ['lead', 'opportunities'],
  ] as const)('an archived %s is nowhere, as on its own page', async (kind, table) => {
    const id = await recordIn(kind, 2);
    const who = principalFor('executive', [1, 2], { id: matrix.ownerId });
    expect(await here(who, kind, id)).toBe(true);
    const archive = (at: Date | null) =>
      asMigrator((m) => m`update ${m(table)} set archived_at = ${at} where id = ${id}`);
    await archive(new Date());
    try {
      expect(await here(who, kind, id)).toBe(false);
    } finally {
      await archive(null);
    }
  });

  it('is for people: an agent is refused, whatever it reads', async () => {
    const agent = principalFor('agent:chief', [2], { id: AGENT_PRINCIPAL_IDS['agent:chief'] });
    await expect(here(agent, 'customer', newId())).rejects.toMatchObject({ code: 'forbidden' });
  });
});
