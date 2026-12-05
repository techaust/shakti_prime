import { newId, SYSTEM_WORKERS_PRINCIPAL_ID } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestVoicePrincipal,
  principalFor,
  sweepPrincipals,
  testTag,
  withoutContext,
} from '../../src/testing/index';

// G3's Phase 3 alerts (docs/runs/phase3/g3-phase3-exit.md point 2): `app.stock_alert_counts()` is
// the hourly jobs check's read of e-way bills lapsed in transit, holds ending soon and old
// backorders, which only the workers principal may call (ADR 0020) and which answers company
// codes, counts and ages only; and H1's ledger check answers a balance changed by hand (§13: the
// ledger alert on a synthetic difference).

afterAll(async () => {
  await closeDb();
});

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return cause instanceof Error ? cause.message : String(cause);
  }
  throw new Error('expected the statement to fail');
}

class Undo<T> extends Error {
  constructor(readonly answer: T) {
    super('undo');
  }
}

interface Company {
  entityId: number;
  code: string;
  ewayLapsed: number;
  ewayOldestHours: number | null;
  reservationsLapsing: number;
  backordersOld: number;
  backorderOldestDays: number | null;
}
interface Counts {
  companies: Company[];
}

const call = sql`select app.stock_alert_counts(2, 14) as counts`;
const workers = () => principalFor('system:workers', [], { id: SYSTEM_WORKERS_PRINCIPAL_ID });

describe('app.stock_alert_counts() (G3 alerts)', () => {
  it('only the request roles may call it', async () => {
    const fn = 'app.stock_alert_counts(integer, integer)';
    const [grants] = await withoutContext<Record<string, boolean>>(sql`
      select has_function_privilege('app_user', ${fn}, 'execute') as app,
             has_function_privilege('app_reader', ${fn}, 'execute') as reader,
             has_function_privilege('auth_service', ${fn}, 'execute') as auth,
             has_function_privilege('outbox_publisher', ${fn}, 'execute') as outbox,
             has_function_privilege('webhook_receiver', ${fn}, 'execute') as receiver,
             has_function_privilege('readonly_reporter', ${fn}, 'execute') as reporter,
             has_function_privilege('public', ${fn}, 'execute') as pub`);
    expect(grants).toEqual({
      app: true,
      reader: true,
      auth: false,
      outbox: false,
      receiver: false,
      reporter: false,
      pub: false,
    });
  });

  it('refuses every person, agent, voice session and call with no context; the workers principal alone reads', async () => {
    const callers = [
      ...sweepPrincipals(1).filter((p) => p.label !== 'system:workers'),
      { label: 'voice executive', principal: await createTestVoicePrincipal('executive') },
      { label: 'executive of every company', principal: principalFor('executive') },
    ];
    for (const { label, principal } of callers) {
      expect(await failure(asPrincipal(principal, ({ tx }) => tx.execute(call))), label).toMatch(
        /platform\.jobs\.check:all is required/,
      );
    }
    expect(await failure(withoutContext(call))).toMatch(/platform\.jobs\.check:all is required/);
    const counts = await asPrincipal(workers(), async ({ tx }) => {
      const rows = (await tx.execute(call)) as unknown as { counts: Counts }[];
      return rows[0]?.counts;
    });
    expect(Object.keys(counts ?? {})).toEqual(['companies']);
    // Every company, by its id and code, with counts and ages only.
    const ids = await asMigrator((m) => m<{ id: number }[]>`select id from entities order by id`);
    expect(counts?.companies.map((c) => c.entityId)).toEqual(ids.map((e) => e.id));
    for (const c of counts?.companies ?? []) {
      expect(Object.keys(c).sort()).toEqual([
        'backorderOldestDays',
        'backordersOld',
        'code',
        'entityId',
        'ewayLapsed',
        'ewayOldestHours',
        'reservationsLapsing',
      ]);
    }
    expect(
      await failure(
        asPrincipal(workers(), ({ tx }) => tx.execute(sql`select app.stock_alert_counts(-1, 14)`)),
      ),
    ).toMatch(/zero or more/);
  });

  it('counts lapsed e-way bills in transit, holds ending soon and old backorders, per company', async () => {
    const tag = testTag(8);
    const person = newId();
    const read = await asMigrator(async (m) => {
      try {
        await m.begin(async (tx) => {
          await tx`select set_config('app.permissions', 'platform.jobs.check:all', true)`;
          const [before] = await tx<
            { counts: Counts }[]
          >`select app.stock_alert_counts(2, 14) as counts`;
          // Rows with only what the counts read: the keys to rows elsewhere are not checked.
          await tx`set local session_replication_role = replica`;
          const dispatch = async (
            entity: number,
            state: string,
            bills: { until: string; recorded: string }[],
          ) => {
            const id = newId();
            await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id,
                                             from_warehouse_id, state, consignment_value,
                                             departed_at, created_by)
                     values (${id}, ${entity}, ${Math.floor(Math.random() * 1e9) + 1}, 'delivery',
                             ${newId()}, ${newId()}, ${state},
                             case when ${state} = 'draft' then null else 60000 end,
                             case when ${state} = 'in_transit' then now() - interval '2 days' end,
                             ${person})`;
            for (const bill of bills) {
              await tx`insert into eway_bills (id, entity_id, dispatch_id, ewb_no, valid_from,
                                               valid_until, linked_ref_type, linked_ref,
                                               recorded_by, recorded_at)
                       values (${newId()}, ${entity}, ${id},
                               ${String(100_000_000_000 + Math.floor(Math.random() * 899_999_999_999))},
                               now() - interval '3 days', now() - ${bill.until}::interval,
                               'challan', ${`G3 ${tag}`}, ${person},
                               now() - ${bill.recorded}::interval)`;
            }
          };
          // Company 3: two in transit on a lapsed latest bill (5 and 1 hours ago) count; one whose
          // latest bill (an extension) is still valid and one ready do not.
          await dispatch(3, 'in_transit', [{ until: '5 hours', recorded: '2 days' }]);
          await dispatch(3, 'in_transit', [{ until: '1 hour', recorded: '1 day' }]);
          await dispatch(3, 'in_transit', [
            { until: '6 hours', recorded: '2 days' },
            { until: '-20 hours', recorded: '3 hours' },
          ]);
          await dispatch(3, 'ready', [{ until: '9 hours', recorded: '2 days' }]);
          const hold = (entity: number, state: string, ends: string) => tx`
            insert into reservations (id, entity_id, sales_order_id, sales_order_line_id, item_id,
                                      warehouse_id, bin_id, qty, state, expires_at, release_kind,
                                      created_by)
            values (${newId()}, ${entity}, ${newId()}, ${newId()}, ${newId()}, ${newId()},
                    ${newId()}, 1, ${state}, now() + ${ends}::interval,
                    case when ${state} = 'released' then 'moved' end, ${person})`;
          // Company 4: three active holds end within two days; one in three days, one already
          // past its end and a released one do not.
          await hold(4, 'active', '1 hour');
          await hold(4, 'active', '1 day');
          await hold(4, 'active', '47 hours');
          await hold(4, 'active', '3 days');
          await hold(4, 'active', '-1 hour');
          await hold(4, 'released', '1 day');
          const need = (entity: number, backordered: number, queued: string) => tx`
            insert into reservation_needs (id, entity_id, sales_order_id, sales_order_line_id,
                                           item_id, qty_needed, qty_backordered, queued_at)
            values (${newId()}, ${entity}, ${newId()}, ${newId()}, ${newId()}, 2, ${backordered},
                    now() - ${queued}::interval)`;
          // Company 4: two backorders queued 20 and 15 days ago count; one of 13 days and a need
          // fully reserved (nothing on backorder) 30 days ago do not.
          await need(4, 2, '20 days 3 hours');
          await need(4, 1, '15 days');
          await need(4, 1, '13 days');
          await need(4, 0, '30 days');
          const [after] = await tx<
            { counts: Counts }[]
          >`select app.stock_alert_counts(2, 14) as counts`;
          throw new Undo({ before: before?.counts, after: after?.counts });
        });
      } catch (e) {
        if (e instanceof Undo) return e.answer as { before: Counts; after: Counts };
        throw e;
      }
      return undefined;
    });
    const of = (counts: Counts | undefined, entity: number) =>
      counts?.companies.find((c) => c.entityId === entity);
    const delta = (entity: number, key: 'ewayLapsed' | 'reservationsLapsing' | 'backordersOld') =>
      (of(read?.after, entity)?.[key] ?? 0) - (of(read?.before, entity)?.[key] ?? 0);
    expect(delta(3, 'ewayLapsed')).toBe(2);
    expect(of(read?.after, 3)?.ewayOldestHours).toBeGreaterThanOrEqual(5);
    expect(delta(3, 'reservationsLapsing')).toBe(0);
    expect(delta(4, 'reservationsLapsing')).toBe(3);
    expect(delta(4, 'backordersOld')).toBe(2);
    expect(of(read?.after, 4)?.backorderOldestDays).toBeGreaterThanOrEqual(20);
    expect(delta(4, 'ewayLapsed')).toBe(0);
    expect(delta(3, 'backordersOld')).toBe(0);
    expect(JSON.stringify(read?.after)).not.toContain(tag);
  });
});

describe('H1’s ledger check, which the nightly alert reads (§13)', () => {
  it('answers a balance changed by the table owner, and nothing once it is put back', async () => {
    const read = await asMigrator(async (m) => {
      try {
        await m.begin(async (tx) => {
          await tx`select set_config('app.permissions', 'platform.jobs.check:all', true)`;
          const before = await tx<{ n: number }[]>`
            select count(*)::int as n from app.stock_balance_check()`;
          // A synthetic difference: a balance of its own, with no movement behind it.
          await tx`set local session_replication_role = replica`;
          const balance = newId();
          await tx`insert into stock_balances (id, entity_id, warehouse_id, bin_id, item_id, qty_on_hand)
                   values (${balance}, 2, ${newId()}, ${newId()}, ${newId()}, 3)`;
          const after = await tx<{ entity: number; onHand: string; moved: string }[]>`
            select entity_id::int as entity, qty_on_hand::text as "onHand", qty_moved::text as moved
              from app.stock_balance_check() where bin_id in (select bin_id from stock_balances
                                                                where id = ${balance})`;
          await tx`delete from stock_balances where id = ${balance}`;
          const restored = await tx<{ n: number }[]>`
            select count(*)::int as n from app.stock_balance_check()`;
          throw new Undo({ before: before[0]?.n, after, restored: restored[0]?.n });
        });
      } catch (e) {
        if (e instanceof Undo) {
          return e.answer as {
            before: number;
            after: { entity: number; onHand: string; moved: string }[];
            restored: number;
          };
        }
        throw e;
      }
      return undefined;
    });
    expect(read?.after).toEqual([{ entity: 2, onHand: '3.000', moved: '0' }]);
    expect(read?.restored).toBe(read?.before);
  });

  it('only the workers principal may run it', async () => {
    for (const { label, principal } of sweepPrincipals(1).filter(
      (p) => p.label !== 'system:workers',
    )) {
      expect(
        await failure(
          asPrincipal(principal, ({ tx }) =>
            tx.execute(sql`select * from app.stock_balance_check()`),
          ),
        ),
        label,
      ).toMatch(/platform\.jobs\.check:all is required/);
    }
  });
});
