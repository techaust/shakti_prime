import {
  AGENT_PRINCIPAL_IDS,
  LOOKED_AFTER_KINDS,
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
  createTestPrincipal,
  type EntityMatrixFixture,
  entityMatrixFixture,
  principalFor,
  removeEntityMatrixFixture,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seesOrdersWithoutPrices } from '../../src/queries/sales/orders-without-prices';
import { recordIsHere, wentToColleague } from '../../src/queries/shell/record-place';

// Whether a record is of the request's companies, for the page that says a record belongs to
// another company: row security answers, so nothing is said of a record the caller cannot read.

/** The table of each kind, and the columns of the record's id and of when it was made. */
const TABLES: Record<RecordKind, [table: string, id?: string, made?: string]> = {
  agentRun: ['agent_runs'],
  attendanceCheckIn: ['attendance_events'],
  attendanceCorrection: ['regularisations'],
  crew: ['crews'],
  customer: ['account_entities', 'account_id'],
  dispatch: ['dispatches'],
  employee: ['employees'],
  expenseClaim: ['expense_claims'],
  import: ['import_jobs'],
  knowledgeFile: ['knowledge_files'],
  lead: ['opportunities'],
  leaveRequest: ['leave_requests'],
  order: ['sales_orders'],
  paper: ['document_intakes'],
  priceList: ['price_lists'],
  privacyCase: ['privacy_requests'],
  privacyIncident: ['privacy_incidents'],
  project: ['projects'],
  purchaseOrder: ['purchase_orders'],
  quote: ['quotes'],
  serial: ['serials'],
  stockCount: ['stock_counts'],
  stockReturn: ['stock_returns'],
  tallyCheck: ['tally_snapshots'],
  tallyRecord: ['tally_vouchers', 'id', 'received_at'],
  visit: ['schedule_slots'],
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

/**
 * The fixture's record of a kind in a company, and in no other: its customer shared by companies 1
 * and 2 is made in the same transaction, so by time alone either could come first.
 */
async function recordIn(kind: RecordKind, entityId: number): Promise<string> {
  const [table, column = 'id', made = 'created_at'] = TABLES[kind];
  const rows = await asMigrator(
    (m) => m<{ id: string }[]>`select ${m(column)} as id from ${m(table)}
      where entity_id = ${entityId}
        and ${m(column)} not in (select ${m(column)} from ${m(table)} where entity_id <> ${entityId})
      order by ${m(made)} desc limit 1`,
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
        // Whoever sends the goods without reading leads opens every order, without its prices.
        const opens = shown || (kind === 'order' && seesOrdersWithoutPrices(there));
        expect(await here(there, kind, id), role).toBe(opens);
        expect(await here(principalFor(role, [1], { id: matrix.ownerId }), kind, id), role).toBe(
          false,
        );
      }
    },
  );

  it('a customer of two companies is found in both, and in no third', async () => {
    const shared = matrix.rows.accounts.find(
      (row) => row.entities?.includes(1) === true && row.entities.includes(2),
    );
    if (shared === undefined) throw new Error('no customer of two companies');
    const found = (entityId: number) =>
      here(principalFor('executive', [entityId], { id: matrix.ownerId }), 'customer', shared.key);
    expect([await found(1), await found(2), await found(3)]).toEqual([true, true, false]);
  });

  it('an order: the Inventory Manager finds one of a lead in its company, which no row shows', async () => {
    const id = await recordIn('order', 2);
    const manager = (entityIds: readonly number[]) =>
      principalFor('inventory_manager', entityIds, { id: matrix.ownerId });
    expect(
      await asPrincipal(manager([2]), async (ctx) => {
        const rows = await ctx.tx.execute(sql`select 1 from sales_orders where id = ${id}`);
        return rows.length;
      }),
    ).toBe(0);
    expect(await here(manager([2]), 'order', id)).toBe(true);
    expect(await here(manager([1]), 'order', id)).toBe(false);
    expect(await here(manager([2]), 'order', newId())).toBe(false);
  });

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

describe('wentToColleague', () => {
  const told = async (
    userId: string,
    kind: (typeof LOOKED_AFTER_KINDS)[number],
    id: string,
    type = 'lead_assigned',
  ) => {
    const notice = newId();
    await asMigrator(
      (m) => m`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id,
                 payload_json, dedupe_key)
        values (${notice}, ${userId}, 2, ${type}, 'opportunity', ${newId()},
                ${m.json({ [kind === 'quote' ? 'quoteId' : 'accountId']: id })}, ${`went/${notice}`})`,
    );
  };
  const went = (who: Principal, kind: (typeof LOOKED_AFTER_KINDS)[number], id: string) =>
    asPrincipal(who, (ctx) => wentToColleague(ctx, { kind, id }));

  it.each(LOOKED_AFTER_KINDS)(
    'a %s: only to whoever a notice of its lead told of it, once they no longer read it',
    async (kind) => {
      const id = await recordIn(kind, 2);
      const { id: caller } = await createTestPrincipal('tele_caller_cc');
      const { id: other } = await createTestPrincipal('tele_caller_cc');
      const as = (userId: string, entityIds = [2]) =>
        principalFor('tele_caller_cc', entityIds, { id: userId });
      expect(await went(as(caller), kind, id)).toBe(false);
      await told(caller, kind, id, 'visit_assigned');
      expect(await went(as(caller), kind, id), 'a notice of no lead').toBe(false);
      await told(caller, kind, id);
      expect(await went(as(caller), kind, id)).toBe(true);
      // Another person's notice, another company, and a record that no notice names.
      expect(await went(as(other), kind, id)).toBe(false);
      expect(await went(as(caller, [1]), kind, id)).toBe(false);
      expect(await went(as(caller), kind, newId())).toBe(false);
      // Whoever still reads it is told nothing of the kind.
      await told(matrix.ownerId, kind, id);
      expect(await went(principalFor('executive', [2], { id: matrix.ownerId }), kind, id)).toBe(
        false,
      );
    },
  );

  it('is for people', async () => {
    const agent = principalFor('agent:chief', [2], { id: AGENT_PRINCIPAL_IDS['agent:chief'] });
    await expect(went(agent, 'customer', newId())).rejects.toMatchObject({ code: 'forbidden' });
  });
});
