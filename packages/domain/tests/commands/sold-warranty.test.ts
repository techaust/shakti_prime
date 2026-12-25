import {
  DomainError,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
  type RoleKey,
  type SoldWarrantyDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  principalFor,
  testTag,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit, memoryAuditSink } from '../../src/audit/sink';
import { executeQuery } from '../../src/command/execute';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { mergeCustomers, unmergeCustomers } from '../../src/commands/crm/merges';
import {
  identifyWarrantySerial,
  raiseWarrantyClaim,
  rejectWarrantyClaim,
} from '../../src/commands/inventory/warranty';
import { notifyEvent } from '../../src/commands/notifications/notify';
import { databaseOutboxSink as outbox, memoryOutboxSink } from '../../src/outbox/sink';
import { readSoldWarranty } from '../../src/queries/inventory/sold-warranty';
import { getWarrantyClaim } from '../../src/queries/inventory/warranty';
import {
  cameBack,
  HIDDEN,
  removeSoldOrders,
  soldOrder,
  type SoldOrder,
} from '../fixtures/sold-orders';

/*
 * A warranty claim raised by whoever sold the goods (docs/runs/phase7/fu-seller-sees.md): through
 * the stores' own command, for goods delivered on that order and nothing else, with its state for
 * the seller afterwards and the word to the people who handle claims.
 */
const E = 4;
const OTHER = 1;
const tag = testTag(6).toUpperCase();
const FAULT = 'The pump hums and gives no water';

let converter: Principal;
let colleague: Principal;
let lead: Principal;
let stores: Principal;
let secondStores: Principal;
let otherStores: Principal;
let executive: Principal;
let teamA: string;
let maker: string;

const base = () => ({ entityId: E, tag, createdBy: maker, owner: converter.id, team: teamA });
const inputOf = (o: SoldOrder, more: Record<string, unknown> = {}) => ({
  entityId: E,
  orderId: o.orderId,
  itemId: o.itemId,
  reportedFault: FAULT,
  ...more,
});
interface Claim {
  id: string;
  claimNo: string;
  state: string;
}
const raise = (who: Principal, input: unknown, key?: string) =>
  asPrincipal(who, (context) =>
    runCommand(
      raiseWarrantyClaim,
      { context, audit, outbox, ...(key === undefined ? {} : { idempotencyKey: key }) },
      input,
    ),
  ) as Promise<Claim>;
const seen = (who: Principal, o: SoldOrder, pool: 'app_user' | 'reader' = 'app_user') =>
  executeQuery<SoldWarrantyDto>(
    who,
    {},
    (ctx) => readSoldWarranty(ctx, { entityId: E, orderId: o.orderId }),
    { pool },
  );
const claimsOn = (o: SoldOrder) =>
  asMigrator(
    (m) => m<{ n: number }[]>`
      select count(*)::int as n from warranty_claims where sales_order_id = ${o.orderId}`,
  ).then(([row]) => row?.n);

beforeAll(async () => {
  teamA = await createTestTeam(E, 'sold claims');
  const person = async (role: RoleKey, teamId?: string, entityIds = [E]) => {
    const user = await createTestUser(
      entityIds.map((entityId) => ({
        entityId,
        roleKey: role,
        ...(teamId && entityId === E ? { teamId } : {}),
      })),
      { name: `Claims ${role} ${testTag(4)}` },
    );
    return principalFor(role, entityIds, { id: user.id, ...(teamId ? { teamId } : {}) });
  };
  converter = await person('tele_caller_lc', teamA, [OTHER, E]);
  colleague = await person('tele_caller_lc', teamA);
  lead = await person('sales_team_lead', teamA);
  stores = await person('inventory_manager');
  secondStores = await person('inventory_manager');
  otherStores = await person('inventory_manager', undefined, [OTHER]);
  executive = await person('executive');
  maker = (await createTestPrincipal('executive')).id;
});

afterAll(async () => {
  await removeSoldOrders();
  await closeDb();
});

describe('inventory.warranty.raise by whoever sold the goods', () => {
  it('raises a numbered claim for the customer of the order, audited and announced', async () => {
    const order = await soldOrder(base());
    const recorded = memoryAuditSink();
    const events = memoryOutboxSink();
    const claim = (await asPrincipal(converter, async (context) => {
      const made = await runCommand(
        raiseWarrantyClaim,
        { context, audit: recorded, outbox: events },
        inputOf(order),
      );
      return made;
    })) as Claim;
    expect(claim.claimNo).toMatch(/\/WC\/\d{4}-\d{2}\/\d{4}$/);
    const [row] = await asMigrator(
      (m) => m`select account_id, site_id, sales_order_id, item_id, serial_id, state, created_by
                 from warranty_claims where id = ${claim.id}`,
    );
    expect(row).toEqual({
      account_id: order.accountId,
      site_id: order.siteId,
      sales_order_id: order.orderId,
      item_id: order.itemId,
      serial_id: null,
      state: 'raised',
      created_by: converter.id,
    });
    expect(recorded.records[0]).toMatchObject({
      command: 'inventory.warranty.raise',
      after: { claimNo: claim.claimNo, claimState: 'raised', salesOrderId: order.orderId },
    });
    expect(events.records[0]).toMatchObject({
      type: 'inventory.warranty.raised',
      payload: { accountId: order.accountId, serialId: null, salesOrderId: order.orderId },
    });
  });

  it('is open to their team lead, and to nobody who did not sell it', async () => {
    const order = await soldOrder(base());
    for (const role of [
      'general_manager',
      'project_manager',
      'accounts',
      'inventory_manager',
      'field_engineer',
      'tele_caller_cc',
      'hr_admin',
      'agent:copilot',
      'agent:chief',
      'system:workers',
    ] as const) {
      await expect(raise(principalFor(role, [E]), inputOf(order)), role).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    await expect(raise(colleague, inputOf(order))).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'order_missing' },
    });
    expect(await claimsOn(order)).toBe(0);
    expect((await raise(lead, inputOf(order))).state).toBe('raised');
  });

  it("opens nothing else of the stores' work", async () => {
    const order = await soldOrder(base());
    // The stores' own way in, for a customer they may open and for a serial.
    for (const input of [
      { entityId: E, accountId: order.accountId, reportedFault: FAULT },
      { entityId: E, serialId: newId(), reportedFault: FAULT },
    ]) {
      await expect(raise(converter, input)).rejects.toMatchObject({ code: 'forbidden' });
    }
    const claim = await raise(converter, inputOf(order));
    const steps: [AnyCommand, unknown][] = [
      [identifyWarrantySerial, { entityId: E, claimId: claim.id, serialId: newId() }],
      [rejectWarrantyClaim, { entityId: E, claimId: claim.id, rejectedReason: 'Not a fault' }],
    ];
    for (const [command, input] of steps) {
      await expect(
        asPrincipal(converter, (context) => runCommand(command, { context, audit, outbox }, input)),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(
      executeQuery(converter, {}, (ctx) =>
        getWarrantyClaim(ctx, { entityId: E, claimId: claim.id }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
    // Nor do the table's own policies show or change it.
    await asPrincipal(converter, async (ctx) => {
      expect([
        ...(await ctx.tx.execute(sql`select id from warranty_claims where id = ${claim.id}::uuid`)),
      ]).toEqual([]);
      expect([
        ...(await ctx.tx.execute(
          sql`update warranty_claims set state = 'rejected', rejected_reason = 'no' where id = ${claim.id}::uuid returning id`,
        )),
      ]).toEqual([]);
    });
  });

  it('refuses another company, one order of another person as one that does not exist', async () => {
    const order = await soldOrder(base());
    const theirs = await soldOrder({ ...base(), owner: colleague.id });
    const here = principalFor('tele_caller_lc', [OTHER], { id: converter.id });
    await expect(raise(here, inputOf(order))).rejects.toMatchObject({ code: 'forbidden' });
    const answers = [];
    for (const [who, input] of [
      [converter, inputOf(theirs)],
      [converter, inputOf(theirs, { orderId: newId() })],
      [converter, inputOf(order, { entityId: OTHER })],
    ] as const) {
      answers.push(
        await raise(who, input).then(
          () => 'raised',
          (e: unknown) => (e instanceof DomainError ? [e.code, e.details] : [e]),
        ),
      );
    }
    expect(answers).toEqual([
      ['not_found', { reason: 'order_missing' }],
      ['not_found', { reason: 'order_missing' }],
      ['not_found', { reason: 'order_missing' }],
    ]);
  });

  it('takes only goods delivered on that order and still with the customer', async () => {
    const order = await soldOrder(base());
    const sibling = await soldOrder({ ...base(), accountId: order.accountId });
    const onTheRoad = await soldOrder({ ...base(), dispatch: 'in_transit' });
    const returned = await soldOrder(base());
    await cameBack(returned, E, 2, maker);
    for (const input of [
      // The product of another order of the same customer, one still on the road, one that came back.
      inputOf(order, { itemId: sibling.itemId }),
      inputOf(onTheRoad),
      inputOf(returned),
    ]) {
      await expect(raise(converter, input)).rejects.toMatchObject({
        code: 'validation_failed',
        details: { reason: 'warranty_goods_not_delivered' },
      });
    }
  });

  it('is held to the same by the policy of the table, past the command', async () => {
    const order = await soldOrder(base());
    const theirs = await soldOrder({ ...base(), owner: colleague.id });
    const other = await soldOrder(base());
    const insert = (who: Principal, values: Record<string, unknown>) =>
      asPrincipal(who, (ctx) => {
        const row: Record<string, unknown> = {
          account: order.accountId,
          order: order.orderId,
          item: order.itemId,
          state: 'raised',
          by: who.id,
          rma: null,
          ...values,
        };
        return ctx.tx.execute(sql`
          insert into warranty_claims (id, entity_id, claim_no, account_id, sales_order_id, item_id,
                                       reported_fault, state, supplier_rma_ref, created_by)
          values (${newId()}, ${E}, ${`SLD-${testTag(8)}`}, ${row.account}::uuid, ${row.order}::uuid,
                  ${row.item}::uuid, ${FAULT}, ${row.state}, ${row.rma}, ${row.by}::uuid)`);
      });
    for (const values of [
      { order: theirs.orderId, account: theirs.accountId, item: theirs.itemId },
      { account: other.accountId },
      { item: other.itemId },
      { order: null },
      { by: colleague.id },
      { rma: 'RMA-1' },
    ]) {
      await expect(insert(converter, values), JSON.stringify(values)).rejects.toMatchObject({
        cause: { code: '42501' },
      });
    }
    await insert(converter, {});
    expect(await claimsOn(order)).toBe(1);
  });

  it('makes one claim of two people at once, and one of the same press twice', async () => {
    const order = await soldOrder(base());
    const results = await Promise.allSettled([
      raise(converter, inputOf(order)),
      raise(lead, inputOf(order)),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { code: 'conflict', details: { reason: 'warranty_claim_waiting' } },
    });
    expect(await claimsOn(order)).toBe(1);

    const again = await soldOrder(base());
    const key = newId();
    const first = await raise(converter, inputOf(again), key);
    const second = await raise(converter, inputOf(again), key);
    expect(second.claimNo).toBe(first.claimNo);
    expect(await claimsOn(again)).toBe(1);
    // A press with a key of its own is told that one waits.
    await expect(raise(converter, inputOf(again), newId())).rejects.toMatchObject({
      details: { reason: 'warranty_claim_waiting' },
    });
  });

  it('numbers a claim for a person who may raise one, never for an agent handed the right', async () => {
    const next = (who: Principal) =>
      asPrincipal(who, (ctx) =>
        ctx.tx.execute(
          sql`select app.next_document_no(${E}::smallint, 'warranty_claim', '2096-97', 'SLD/WC')`,
        ),
      );
    await expect(
      next({ ...principalFor('agent:copilot', [E]), permissions: converter.permissions }),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
    await expect(next(principalFor('general_manager', [E]))).rejects.toMatchObject({
      cause: { code: '42501' },
    });
  });
});

describe('the state of the claim, for its seller', () => {
  it('stands in four words with no reason, serial or supplier, on both pools', async () => {
    const order = await soldOrder(base());
    const claim = await raise(converter, inputOf(order));
    const expected = {
      claimNo: claim.claimNo,
      orderId: order.orderId,
      soNo: order.soNo,
      product: order.itemName,
      fault: FAULT,
      standing: 'with_stores',
    };
    for (const pool of ['app_user', 'reader'] as const) {
      const answer = await seen(converter, order, pool);
      expect(answer.claims).toMatchObject([expected]);
      expect(answer.goods[0]?.claimWaits).toBe(true);
      expect((await seen(lead, order, pool)).claims).toHaveLength(1);
      expect(await seen(colleague, order, pool)).toEqual({ goods: [], claims: [] });
      await expect(seen(stores, order, pool)).rejects.toMatchObject({ code: 'forbidden' });
    }
    const vendor = newId();
    const put = (state: string, more: Record<string, string | null>) =>
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`update warranty_claims
                      set state = ${state}, serial_id = ${more.serial ?? null},
                          replacement_serial_id = ${more.replacement ?? null},
                          vendor_id = ${more.vendor ?? null}, supplier_rma_ref = ${more.rma ?? null},
                          settlement = ${more.settlement ?? null}, rejected_reason = ${more.reason ?? null}
                    where id = ${claim.id}`;
        }),
      );
    const serials = { serial: newId(), replacement: newId() };
    const sent = { ...serials, vendor, rma: `${HIDDEN}-RMA` };
    for (const [state, facts, standing] of [
      ['serial_identified', { serial: serials.serial }, 'looked_at'],
      ['replacement_issued', serials, 'replaced'],
      ['rma_raised', sent, 'replaced'],
      ['closed', { ...sent, settlement: 'credit' }, 'replaced'],
      ['rejected', { reason: `${HIDDEN} run dry by the customer` }, 'rejected'],
    ] as const) {
      await put(state, facts);
      const answer = await seen(converter, order);
      expect(answer.claims).toMatchObject([{ ...expected, standing }]);
      const text = JSON.stringify(answer);
      for (const hidden of [HIDDEN, serials.serial, serials.replacement, vendor, claim.id]) {
        expect(text, state).not.toContain(hidden);
      }
      // Once it is looked at, the next piece of the same product can be claimed.
      expect(answer.goods[0]?.claimWaits).toBe(false);
    }
  });

  it('goes with the lead to its new owner, claims raised before included', async () => {
    const order = await soldOrder(base());
    await raise(converter, inputOf(order));
    await asMigrator(
      (m) => m`update opportunities set owner_id = ${colleague.id} where id = ${order.leadId}`,
    );
    expect(await seen(converter, order)).toEqual({ goods: [], claims: [] });
    expect((await seen(colleague, order)).claims).toHaveLength(1);
    await expect(raise(converter, inputOf(order))).rejects.toMatchObject({
      details: { reason: 'order_missing' },
    });
  });

  it('goes with its order when two customers are joined, and back when that is undone', async () => {
    const kept = await soldOrder(base());
    const joined = await soldOrder(base());
    const before = await raise(converter, inputOf(joined));
    const customerOf = async (claimId: string) =>
      (
        await asMigrator(
          (m) => m<{ id: string }[]>`
            select account_id::text as id from warranty_claims where id = ${claimId}`,
        )
      )[0]?.id;
    const act = (command: AnyCommand, input: unknown) =>
      asPrincipal(executive, (context) =>
        runCommand(command, { context, audit, outbox }, input),
      ) as Promise<{ id: string }>;
    const merge = await act(mergeCustomers, {
      entityId: E,
      keptAccountId: kept.accountId,
      mergedAccountId: joined.accountId,
    });
    expect(await customerOf(before.id)).toBe(kept.accountId);
    // One raised while they are joined names the kept customer, by its order.
    const second = await soldOrder({ ...base(), accountId: kept.accountId });
    const own = await raise(converter, inputOf(second));
    await asPrincipal(stores, (context) =>
      runCommand(
        rejectWarrantyClaim,
        { context, audit, outbox },
        { entityId: E, claimId: before.id, rejectedReason: 'Not a fault' },
      ),
    );
    const during = await raise(converter, inputOf(joined));
    expect(await customerOf(during.id)).toBe(kept.accountId);

    await act(unmergeCustomers, { entityId: E, mergeId: merge.id });
    expect(await customerOf(before.id)).toBe(joined.accountId);
    expect(await customerOf(during.id)).toBe(joined.accountId);
    expect(await customerOf(own.id)).toBe(kept.accountId);
  });

  it('shows the stores who raised it', async () => {
    const order = await soldOrder(base());
    const claim = await raise(converter, inputOf(order));
    const sheet = await executeQuery(stores, {}, (ctx) =>
      getWarrantyClaim(ctx, { entityId: E, claimId: claim.id }),
    );
    expect(sheet.raisedBy).toMatch(/^Claims tele_caller_lc /);
  });
});

describe('the word to the people who handle claims', () => {
  const worker = principalFor('system:workers', [E], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
  const told = (claimId: string, eventId = newId()) =>
    asPrincipal(worker, (context) =>
      runCommand(
        notifyEvent,
        { context, audit, outbox },
        { event: 'inventory.warranty.raised', entityId: E, eventId, claimId },
      ),
    ) as Promise<{
      notices: { userId: string; type: string; subjectId: string; payload: unknown }[];
    }>;

  it('reaches each of the company’s, once a claim, and nobody of another company', async () => {
    const order = await soldOrder(base());
    const claim = await raise(converter, inputOf(order));
    const { notices } = await told(claim.id);
    const people = notices.map((n) => n.userId);
    expect(people).toEqual(expect.arrayContaining([stores.id, secondStores.id]));
    for (const id of [otherStores.id, converter.id, executive.id]) expect(people).not.toContain(id);
    expect(notices[0]).toMatchObject({
      type: 'warranty_claim_raised',
      subjectId: claim.id,
      payload: {},
    });
    expect((await told(claim.id)).notices).toEqual([]);
  });

  it('says nothing of a claim of the stores’ own, one looked at already, or to its own raiser', async () => {
    const order = await soldOrder(base());
    const own = (await asPrincipal(stores, (context) =>
      runCommand(
        raiseWarrantyClaim,
        { context, audit, outbox },
        { entityId: E, accountId: order.accountId, reportedFault: FAULT },
      ),
    )) as Claim;
    expect((await told(own.id)).notices).toEqual([]);
    await asMigrator((m) => m`delete from warranty_claims where id = ${own.id}`);

    const claim = await raise(converter, inputOf(order));
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update warranty_claims set created_by = ${stores.id} where id = ${claim.id}`;
      }),
    );
    expect((await told(claim.id)).notices.map((n) => n.userId)).not.toContain(stores.id);

    const looked = await soldOrder(base());
    const second = await raise(converter, inputOf(looked));
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update warranty_claims set state = 'rejected', rejected_reason = 'Run dry' where id = ${second.id}`;
      }),
    );
    expect((await told(second.id)).notices).toEqual([]);
  });

  it('is asked for by the platform alone', async () => {
    for (const who of [converter, stores]) {
      await expect(
        asPrincipal(who, (ctx) =>
          ctx.tx.execute(
            sql`select * from app.notice_warranty_people(${E}::smallint, ${newId()}::uuid)`,
          ),
        ),
      ).rejects.toMatchObject({ cause: { code: '42501' } });
    }
  });
});
