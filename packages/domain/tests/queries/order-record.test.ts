import { hasGrant, newId, type Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestVoicePrincipal,
  testPhone,
  tierId,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  readOrderHistory,
  readOrderHistoryWithoutPrices,
  readOrderPaid,
  readOrderContact,
  readOrderPapers,
  readOrderViewSizes,
} from '../../src/queries/sales/order-record';

// The History, paid sum and Papers of one order. The rows are inserted as they stand (their making
// has its own suites), named by the fy they carry.
const FY = '2094-95';
const E = 1;
const day = (n: number) => `2026-11-${String(n).padStart(2, '0')}T06:00:00.000Z`;

let lc: Principal;
let otherLc: Principal;
let exec: Principal;
let accounts: Principal;
/** Made of a quote, sent in two loads, one of them returned from. */
const full = newId();
/** A draft held for credit, with nothing else yet. */
const held = newId();
/** A draft once held, now cancelled. */
const cancelled = newId();
const files: Record<string, string> = {};

const removeRows = () =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const mine = tx`select id from sales_orders where fy = ${FY}`;
      const loads = tx`select id from dispatches where sales_order_id in (${mine})`;
      await tx`delete from stock_returns where dispatch_id in (${loads})`;
      await tx`delete from delivery_challans where dispatch_id in (${loads})`;
      await tx`delete from dispatches where sales_order_id in (${mine})`;
      await tx`delete from proformas where fy = ${FY}`;
      await tx`delete from payment_milestones where sales_order_id in (${mine})`;
      await tx`delete from quotes where fy = ${FY}`;
      await tx`delete from files where key like 'order-record/%'`;
      const people = tx`select contact_id as id from account_contacts where account_id in
        (select account_id from sales_orders where fy = ${FY})`;
      await tx`delete from contact_phones where contact_id in (${people})`;
      await tx`delete from account_contacts where account_id in
        (select account_id from sales_orders where fy = ${FY})`;
      await tx`delete from sales_orders where fy = ${FY}`;
    }),
  );

beforeAll(async () => {
  await removeRows();
  const teamId = await createTestTeam(E, 'order record team');
  lc = await createTestPrincipal('tele_caller_lc', [E], { teamId });
  otherLc = await createTestPrincipal('tele_caller_lc', [E], { teamId });
  exec = await createTestPrincipal('executive');
  accounts = await createTestPrincipal('accounts', [E]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const account = newId();
      const lead = newId();
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', 'Order record customer', ${lc.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${account}, ${E}, ${lc.id}, ${teamId}, ${lc.id})`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id, state, created_by)
        select ${lead}, ${E}, ${account}, p.id,
               (select s.id from pipeline_stages s where s.pipeline_id = p.id order by s.position limit 1),
               ${lc.id}, ${teamId}, 'won', ${lc.id}
          from pipelines p where p.key = 'farmer_pumps' and p.entity_id is null`;
      const file = async (name: string, purpose: string, status = 'ready') => {
        const id = newId();
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
          values (${id}, ${E}, ${purpose}, 'local', ${`order-record/${id}`}, 'file.pdf', 'application/pdf', 10,
                  ${'d'.repeat(64)}, ${status}, ${exec.id})`;
        files[name] = id;
        return id;
      };
      const quote = newId();
      await tx`insert into quotes (id, entity_id, quote_no, fy, account_id, opportunity_id, tier_id, price_list_id,
                 place_of_supply_state, supply_kind, scheme, valid_until, state, accepted_via, signed_file_id, pdf_file_id,
                 subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by, created_at, state_changed_at)
        values (${quote}, ${E}, 'RECORD/QT/1', ${FY}, ${account}, ${lead}, ${tierId('dealer')}, ${newId()}, '08', 'intra', 'none',
                '2026-12-01', 'accepted', 'signed_upload', ${await file('signed', 'signed_quote')},
                ${await file('quote', 'quote_pdf')}, 100, 0, 0, 0, 0, 0, 100, ${lc.id}, ${day(1)}, ${day(2)})`;
      const order = async (id: string, no: string, o: Record<string, unknown>) => {
        const row = {
          id,
          entity_id: E,
          so_no: `RECORD/SO/${no}`,
          fy: FY,
          account_id: account,
          account_type: 'farm',
          opportunity_id: lead,
          quote_id: newId(),
          tier_id: tierId('dealer'),
          place_of_supply_state: '08',
          supply_kind: 'intra',
          subtotal: 100,
          cgst: 0,
          sgst: 0,
          igst: 0,
          tax_total: 0,
          round_off: 0,
          grand_total: 100,
          created_by: lc.id,
          created_at: day(3),
          ...o,
        };
        await tx`insert into sales_orders ${tx(row)}`;
      };
      await order(full, '1', {
        quote_id: quote,
        state: 'dispatched',
        state_changed_at: day(9),
        credit_released_at: day(4),
        credit_release_by: exec.id,
        credit_release_reason: 'Paid by hand',
        // Confirmed in the moment it was released.
        confirmed_at: day(4),
        confirmed_by: accounts.id,
      });
      await order(held, '2', {
        state: 'draft',
        credit_held_at: day(5),
        credit_hold_reason: 'credit_limit_exceeded',
        credit_hold_json: { limit: '45678.00' },
      });
      await order(cancelled, '3', {
        state: 'cancelled',
        state_changed_at: day(6),
        cancel_reason: 'Bought elsewhere',
      });
      const load = async (no: number, state: string, left: string | null, came: string | null) => {
        const id = newId();
        await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id, state,
                   consignment_value, departed_at, delivered_at, arrival_photo_file_id, cancel_reason, created_by)
          values (${id}, ${E}, ${no}, 'delivery', ${full}, ${newId()}, ${state}, 100, ${left}, ${came},
                  ${came === null ? null : newId()}, ${state === 'cancelled' ? 'Wrong load' : null}, ${exec.id})`;
        return id;
      };
      const first = await load(970_001, 'delivered', day(6), day(7));
      const second = await load(970_002, 'in_transit', day(7), null);
      await load(970_003, 'cancelled', null, null);
      const challan = (id: string, no: number, pdf: string | null) =>
        tx`insert into delivery_challans (id, entity_id, dispatch_id, challan_no, fy, seq, pdf_file_id, created_by, created_at)
          values (${newId()}, ${E}, ${id}, ${`RECORD/DC/${String(no)}`}, ${FY}, ${no}, ${pdf}, ${exec.id}, ${day(6)})`;
      await challan(first, 1, await file('challan', 'challan_pdf'));
      // Its document is still being made.
      await challan(second, 2, null);
      const back = (no: number, state: string, on: string | null) =>
        tx`insert into stock_returns (id, entity_id, return_no, kind, dispatch_id, warehouse_id, state, reason, received_at, created_by)
          values (${newId()}, ${E}, ${no}, 'customer', ${first}, ${newId()}, ${state}, 'One pump was broken', ${on}, ${exec.id})`;
      await back(970_001, 'received', day(8));
      await back(970_002, 'draft', null);
      const proforma = async (no: number, state: string, at: string, pdf: string) =>
        tx`insert into proformas (id, entity_id, proforma_no, fy, sales_order_id, state, place_of_supply_state, supply_kind,
             subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, pdf_file_id, cancel_reason, cancelled_at,
             cancelled_by, created_by, created_at)
          values (${newId()}, ${E}, ${`RECORD/PI/${String(no)}`}, ${FY}, ${full}, ${state}, '08', 'intra', 100, 0, 0, 0, 0, 0, 100,
             ${pdf}, ${state === 'cancelled' ? 'Wrong name' : null}, ${state === 'cancelled' ? at : null},
             ${state === 'cancelled' ? accounts.id : null}, ${accounts.id}, ${at})`;
      await proforma(1, 'cancelled', day(4), await file('proformaOld', 'proforma_pdf'));
      await proforma(2, 'issued', day(5), await file('proforma', 'proforma_pdf'));
      const step = (seq: number, state: string, amount: string, paid: string) =>
        tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount, paid_amount, due_rule,
             state, due_on, waived_at, waived_by, waive_reason, created_by)
          values (${newId()}, ${E}, ${full}, ${seq}, ${`step_${String(seq)}`}, 'A step', ${amount}, ${paid},
             'before_dispatch', ${state}, '2026-11-20',
             ${state === 'waived' ? day(8) : null}, ${state === 'waived' ? exec.id : null},
             ${state === 'waived' ? 'Agreed' : null}, ${exec.id})`;
      await step(1, 'paid', '30.10', '30.10');
      await step(2, 'part_paid', '20.05', '5.02');
      await step(3, 'due', '0.10', '0');
      await step(4, 'pending', '0.20', '0');
      await step(5, 'waived', '40.00', '0');
      await step(6, 'cancelled', '9.55', '0');
    }),
  );
});

afterAll(async () => {
  await removeRows();
  await closeDb();
});

type Read<T> = (ctx: RequestContext, input: unknown) => Promise<T>;
const ask = <T>(who: Principal, read: Read<T>, orderId = full, entityId = E) =>
  asPrincipal(who, (ctx) => read(ctx, { entityId, orderId }));

describe('an order’s history', () => {
  it('tells what its rows keep, in the order it happened, with the person where one is kept', async () => {
    const { events } = await ask(exec, readOrderHistory);
    const name = async (p: Principal) =>
      (
        await asMigrator(
          (m) => m<{ n: string }[]>`select display_name as n from principals where id = ${p.id}`,
        )
      )[0]?.n;
    const plain = { byName: null, no: null, reason: null };
    expect(events).toEqual([
      { ...plain, what: 'made', at: day(3), byName: await name(lc) },
      {
        ...plain,
        what: 'released',
        at: day(4),
        byName: await name(exec),
        reason: 'Paid by hand',
      },
      { ...plain, what: 'confirmed', at: day(4), byName: await name(accounts) },
      { ...plain, what: 'sent', at: day(6), no: 970_001 },
      // Two of one moment stand in the order of an order's life.
      { ...plain, what: 'sent', at: day(7), no: 970_002 },
      { ...plain, what: 'delivered', at: day(7), no: 970_001 },
      { ...plain, what: 'returned', at: day(8), no: 970_001, reason: 'One pump was broken' },
    ]);
  });

  it('tells of a hold without its figures, and of a cancellation with its reason', async () => {
    const waiting = await ask(lc, readOrderHistory, held);
    expect(waiting.events.map((e) => [e.what, e.at])).toEqual([
      ['made', day(3)],
      ['held', day(5)],
    ]);
    expect(JSON.stringify(waiting)).not.toMatch(/45678|limit/);
    expect((await ask(lc, readOrderHistory, cancelled)).events.at(-1)).toEqual({
      what: 'cancelled',
      at: day(6),
      byName: null,
      no: null,
      reason: 'Bought elsewhere',
    });
  });

  it('shows a return to whoever reads the company’s stock', async () => {
    const kinds = async (who: Principal) =>
      (await ask(who, readOrderHistory)).events.map((e) => e.what);
    const reads = hasGrant(accounts.permissions, 'inventory.stock.read', 'entity');
    expect((await kinds(accounts)).includes('returned')).toBe(reads);
    expect((await kinds(exec)).includes('returned')).toBe(true);
    // Every dispatch shows to a reader of the order.
    expect((await kinds(lc)).filter((k) => k === 'sent')).toHaveLength(2);
  });
});

describe('an order’s history for whoever sends its goods', () => {
  it('is the same, told without a reason anybody typed', async () => {
    const manager = await createTestPrincipal('inventory_manager', [E]);
    for (const orderId of [undefined, held, cancelled]) {
      const full = await ask(exec, readOrderHistory, orderId);
      const mine = await ask(manager, readOrderHistoryWithoutPrices, orderId);
      expect(mine.events).toEqual(full.events.map((e) => ({ ...e, reason: null })));
      expect(mine.events.length).toBeGreaterThan(1);
    }
  });

  it('is refused to whoever sends no goods, and of another company’s order', async () => {
    for (const role of ['store_manager', 'accounts'] as const) {
      await expect(
        ask(await createTestPrincipal(role, [E]), readOrderHistoryWithoutPrices),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
    const elsewhere = await createTestPrincipal('inventory_manager', [2]);
    await expect(ask(elsewhere, readOrderHistoryWithoutPrices)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(ask(elsewhere, readOrderHistoryWithoutPrices, held, 2)).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('is empty of another company’s order in the database itself, whoever asks it', async () => {
    const asked = (who: Principal) =>
      asPrincipal(
        who,
        ({ tx }) =>
          tx.execute(
            sql`select what from app.order_history_without_prices(${full}::uuid)`,
          ) as Promise<unknown[]>,
      );
    expect(await asked(await createTestPrincipal('inventory_manager', [2]))).toEqual([]);
    expect(
      (await asked(await createTestPrincipal('inventory_manager', [E]))).length,
    ).toBeGreaterThan(1);
  });
});

describe('what is paid of an order', () => {
  it('is added up by the database, and what was waived or cancelled is not still to pay', async () => {
    for (const who of [accounts, exec]) {
      expect(await ask(who, readOrderPaid)).toEqual({
        planned: true,
        paid: '35.12',
        toPay: '15.33',
      });
    }
    expect(await ask(accounts, readOrderPaid, held)).toEqual({
      planned: false,
      paid: '0.00',
      toPay: '0.00',
    });
  });

  it('is for finance.read alone', async () => {
    for (const role of ['store_manager', 'tele_caller_cc', 'inventory_manager'] as const) {
      const who = await createTestPrincipal(role, [E]);
      await expect(ask(who, readOrderPaid), role).rejects.toMatchObject({ code: 'forbidden' });
    }
    const without = {
      ...lc,
      permissions: lc.permissions.filter((p) => !p.key.startsWith('finance.')),
    };
    await expect(ask(without, readOrderPaid)).rejects.toMatchObject({ code: 'forbidden' });
    expect((await ask(without, readOrderHistory)).events).not.toHaveLength(0);
  });
});

describe('an order’s papers', () => {
  it('are the documents that are ready, the quote’s first', async () => {
    const { papers } = await ask(exec, readOrderPapers);
    expect(papers.map((p) => [p.kind, p.no, p.fileId, p.cancelled, p.at])).toEqual([
      ['quote', 'RECORD/QT/1', files.quote, false, day(1)],
      ['signed_quote', 'RECORD/QT/1', files.signed, false, day(2)],
      ['proforma', 'RECORD/PI/1', files.proformaOld, true, day(4)],
      ['proforma', 'RECORD/PI/2', files.proforma, false, day(5)],
      ['challan', 'RECORD/DC/1', files.challan, false, day(6)],
    ]);
    expect((await ask(lc, readOrderPapers, held)).papers).toEqual([]);
  });

  it('are only those whose file the reader may open', async () => {
    for (const who of [lc, accounts, exec]) {
      const { papers } = await ask(who, readOrderPapers);
      const open = await asPrincipal(who, async (ctx) => {
        const rows = (await ctx.tx.execute(
          sql`select id from files where key like 'order-record/%'`,
        )) as unknown as { id: string }[];
        return rows.map((r) => r.id).sort();
      });
      expect(papers.map((p) => p.fileId).sort()).toEqual(open);
    }
  });

  it('leave out a file that is not ready or was taken away', async () => {
    const set = (change: { status: string; gone: boolean }) =>
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`update files set status = ${change.status}, deleted_at = ${change.gone ? day(9) : null}
                    where id = ${files.signed ?? ''}`;
        }),
      );
    for (const change of [
      { status: 'scanning', gone: false },
      { status: 'ready', gone: true },
    ]) {
      await set(change);
      const { papers } = await ask(exec, readOrderPapers);
      expect(papers.map((p) => p.kind)).toEqual(['quote', 'proforma', 'proforma', 'challan']);
    }
    await set({ status: 'ready', gone: false });
  });
});

describe('the counts beside an order’s views', () => {
  it('are its dispatches, its planned payments and the papers the reader may open', async () => {
    expect(await ask(exec, readOrderViewSizes)).toEqual({ dispatch: 3, payments: 6, papers: 5 });
    expect(await ask(exec, readOrderViewSizes, held)).toEqual({
      dispatch: 0,
      payments: 0,
      papers: 0,
    });
  });

  it('name none a reader has no view of: the payments are for finance.read alone', async () => {
    const without = {
      ...exec,
      permissions: exec.permissions.filter(
        (p) => !p.key.startsWith('finance.') && !p.key.startsWith('inventory.'),
      ),
    };
    expect(await ask(without, readOrderViewSizes)).toEqual({
      dispatch: null,
      payments: null,
      // The quote and its signed copy: the bills and the challan are not theirs to open.
      papers: 2,
    });
    for (const who of [without, lc, accounts]) {
      const { papers } = await ask(who, readOrderPapers);
      expect((await ask(who, readOrderViewSizes)).papers).toBe(papers.length);
    }
    await expect(ask(otherLc, readOrderViewSizes)).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('whom to call about an order', () => {
  const phone = `+91${testPhone()}`;
  const people = [newId(), newId()];
  const contact = (change: { dnd: boolean }) =>
    asMigrator(
      (m) =>
        m`update contact_phones set is_dnd = ${change.dnd} where contact_id = ${people[0] ?? ''}`,
    );
  beforeAll(() =>
    asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        const [customer] = await tx<{ id: string }[]>`
          select account_id as id from sales_orders where id = ${full}`;
        for (const [n, id] of people.entries()) {
          await tx`insert into contacts (id, name, created_by)
            values (${id}, ${n === 0 ? 'Zeenat Owner' : 'Abhay Son'}, ${lc.id})`;
          await tx`insert into account_contacts (account_id, contact_id, role, created_by)
            values (${customer?.id ?? ''}, ${id}, ${n === 0 ? 'owner' : 'family'}, ${lc.id})`;
        }
        await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
          values (${newId()}, ${people[0] ?? ''}, ${phone}, true, ${lc.id})`;
      }),
    ),
  );

  it('is the owner before anyone else, with the number that may be called', async () => {
    expect(await ask(lc, readOrderContact)).toEqual({
      name: 'Zeenat Owner',
      e164: phone,
      mayCall: true,
    });
  });

  it('offers no call to a number on the do-not-disturb list', async () => {
    await contact({ dnd: true });
    expect(await ask(lc, readOrderContact)).toMatchObject({ e164: phone, mayCall: false });
    await contact({ dnd: false });
  });

  it('is nobody for someone who reads the order and not its customer', async () => {
    const without = {
      ...lc,
      permissions: lc.permissions.filter((p) => p.key !== 'crm.account.read'),
    };
    expect(await ask(without, readOrderContact)).toBeNull();
    await expect(ask(otherLc, readOrderContact)).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('each read of one order', () => {
  it('is refused for an order the person does not read, another company and no person', async () => {
    const voice = await createTestVoicePrincipal('executive', [E]);
    const stock = await createTestPrincipal('inventory_manager', [E]);
    for (const read of [readOrderHistory, readOrderPaid, readOrderPapers]) {
      const of = read as Read<unknown>;
      await expect(ask(otherLc, of)).rejects.toMatchObject({
        details: { reason: 'order_missing' },
      });
      await expect(ask(exec, of, full, 2)).rejects.toMatchObject({
        details: { reason: 'order_missing' },
      });
      await expect(ask(lc, of, full, 2)).rejects.toMatchObject({ code: 'forbidden' });
      await expect(ask(voice, of)).rejects.toMatchObject({ details: { reason: 'people_only' } });
      await expect(ask(stock, of)).rejects.toMatchObject({ code: 'forbidden' });
    }
  });
});
