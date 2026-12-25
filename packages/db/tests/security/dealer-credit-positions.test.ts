import { newId, serializeGrants, type Principal } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import type postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tierId } from '../../seeds/price-tiers';
import {
  asMigrator,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  principalFor,
  sweepPrincipals,
  SWEEP_POOLS,
  withoutContext,
} from '../../src/testing/index';

/**
 * `app.dealer_credit_positions()`: what `app.dealer_credit_position()` answers for one dealer, for
 * every dealer of the companies asked for at once (docs/07-security.md §3.2). The credit rule's
 * figures are the one-dealer function's; this file holds the many to the one, dealer by dealer,
 * over every case that function knows, and to the same callers.
 */

const SYNCED = 4;
const BY_HAND = 3;

interface Row {
  entity_id: number;
  account_id: string;
  credit_limit: string | null;
  credit_days: number | null;
  terms_at: Date | null;
  outstanding: string;
  oldest_unpaid_invoice_date: string | null;
  oldest_unpaid_invoice_no: string | null;
  as_of: string | null;
  confirmed_unpaid: string;
  from_tally: boolean;
}

let exec: Principal;

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
});
afterAll(closeDb);

type Tx = postgres.TransactionSql;

/** The books and the dealers of a test, written in a transaction that is rolled back. */
class Books {
  readonly connector = newId();
  readonly names = new Map<string, string>();
  private n = 0;

  constructor(readonly tx: Tx) {}

  /** `synced` is whether company 4 has finished a sync with Tally; company 3 never has. */
  static async within(work: (books: Books) => Promise<void>, synced = true): Promise<void> {
    await asMigrator((m) =>
      m
        .begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          const books = new Books(tx);
          await tx`delete from tally_cursors where entity_id in (${SYNCED}, ${BY_HAND})`;
          if (synced) {
            for (const company of ['Books A', 'Books B']) {
              await tx`insert into tally_cursors (id, entity_id, tally_company, last_alter_id, connector_id)
                values (${newId()}, ${SYNCED}, ${company + books.connector}, 9, ${books.connector})`;
            }
          }
          await work(books);
          throw new Error('rolled back');
        })
        .catch((e: unknown) => {
          if (!(e instanceof Error) || e.message !== 'rolled back') throw e;
        }),
    );
  }

  async dealer(
    label: string,
    o: {
      name?: string;
      gstin?: string;
      companies?: number[];
      type?: string;
      archived?: boolean;
    } = {},
  ): Promise<string> {
    const id = newId();
    this.names.set(id, label);
    await this.tx`insert into accounts (id, type, name, gstin, archived_at, created_by)
      values (${id}, ${o.type ?? 'dealer'}, ${o.name ?? `Many dealers ${id}`}, ${o.gstin ?? null},
              ${o.archived === true ? new Date() : null}, ${exec.id})`;
    for (const entity of o.companies ?? [SYNCED]) {
      await this.tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${id}, ${entity}, ${exec.id}, ${exec.id})`;
    }
    return id;
  }

  async terms(id: string, limit: string | null, days: number | null, entity = SYNCED, at = 1) {
    await this
      .tx`insert into dealer_terms (id, entity_id, account_id, credit_limit, credit_days, created_at, created_by)
      values (${newId()}, ${entity}, ${id}, ${limit}, ${days}, ${`2026-04-0${String(at)}T06:00:00Z`}, ${exec.id})`;
  }

  async typed(
    id: string,
    owed: string,
    o: { entity?: number; asOf?: string; invoice?: string; at?: string } = {},
  ) {
    await this.tx`insert into dealer_outstanding (id, entity_id, account_id, outstanding, as_of,
        oldest_unpaid_invoice_date, oldest_unpaid_invoice_no, entered_by, created_at)
      values (${newId()}, ${o.entity ?? SYNCED}, ${id}, ${owed}, ${o.asOf ?? '2026-05-10'},
              ${o.invoice === undefined ? null : '2026-03-01'}, ${o.invoice ?? null}, ${exec.id},
              ${o.at ?? '2026-05-10T06:00:00Z'})`;
  }

  async order(id: string, total: string, o: { entity?: number; state?: string; at?: string } = {}) {
    const order = newId();
    const state = o.state ?? 'confirmed';
    const at = state === 'draft' ? null : (o.at ?? '2026-05-12T06:00:00Z');
    await this
      .tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
        place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by, subtotal, cgst, sgst, igst,
        tax_total, round_off, grand_total, created_by)
      values (${order}, ${o.entity ?? SYNCED}, ${`MANY/${order}`}, '2098-99', ${id}, 'dealer', ${tierId('dealer')},
              '08', 'intra', ${state}, ${at}, ${at === null ? null : exec.id}, ${total}, 0, 0, 0, 0, 0,
              ${total}, ${exec.id})`;
    return order;
  }

  async owing(order: string, state: string, amount: string, paid: string) {
    this.n += 1;
    await this
      .tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
        paid_amount, due_rule, state, waived_at, waived_by, waive_reason, created_by)
      values (${newId()}, ${SYNCED}, ${order}, ${1 + (this.n % 10)}, ${`k${String(this.n)}`}, 'Part', ${amount},
              ${paid}, 'before_dispatch', ${state}, ${state === 'waived' ? new Date() : null}, ${state === 'waived' ? exec.id : null},
              ${state === 'waived' ? 'let go' : null}, ${exec.id})`;
  }

  /** A part of an order on credit: the share of one invoice, or what no invoice asked for yet. */
  async onCredit(order: string, state: string, amount: string, paid: string, link: string | null) {
    this.n += 1;
    const day = link === null ? null : '2026-04-01';
    await this
      .tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
        paid_amount, due_rule, due_days, state, due_on, invoice_link_id, invoiced_on, created_by)
      values (${newId()}, ${SYNCED}, ${order}, ${1 + (this.n % 10)}, ${`k${String(this.n)}`}, 'On credit',
              ${amount}, ${paid}, 'days_after_invoice', 30, ${state}, ${day}, ${link}, ${day}, ${exec.id})`;
  }

  async ledger(
    name: string,
    closing: string,
    o: { gstin?: string; books?: 'A' | 'B'; asOf?: string; entity?: number } = {},
  ) {
    await this
      .tx`insert into tally_ledgers (id, entity_id, tally_company, connector_id, guid, alter_id,
        name, parent, gstin, opening_balance, closing_balance, as_of, received_at, updated_at)
      values (${newId()}, ${o.entity ?? SYNCED}, ${`Books ${o.books ?? 'A'}${this.connector}`}, ${this.connector},
              ${newId()}, 1, ${name}, 'Sundry Debtors', ${o.gstin ?? null}, 0, ${closing},
              ${o.asOf ?? '2026-05-20'}, now(), now())`;
  }

  async sale(
    party: { name?: string; gstin?: string },
    no: string,
    day: string,
    amount: string,
    o: {
      books?: 'A' | 'B';
      state?: string;
      cancelled?: boolean;
      optional?: boolean;
      type?: string;
    } = {},
  ) {
    const id = newId();
    await this
      .tx`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id,
        type, type_name, voucher_no, voucher_date, party_name, party_gstin, amount, is_cancelled,
        is_optional, payload_json, state, deleted_at, state_changed_at, received_at, updated_at)
      values (${id}, ${SYNCED}, ${`Books ${o.books ?? 'A'}${this.connector}`}, ${this.connector}, ${newId()}, 1,
              ${o.type ?? 'sales'}, 'Sales', ${no}, ${day}, ${party.name ?? 'someone'}, ${party.gstin ?? null},
              ${amount}, ${o.cancelled ?? false}, ${o.optional ?? false}, '{}'::jsonb,
              ${o.state ?? 'received'}, ${o.state === undefined ? null : new Date()}, now(), now(), now())`;
    return id;
  }

  async link(voucher: string, order: string, undone = false): Promise<string> {
    const id = newId();
    await this
      .tx`insert into reconciliation_links (id, entity_id, tally_voucher_id, voucher_alter_id,
        sales_order_id, ref_type, ref_id, method, applied, created_by)
      values (${id}, ${SYNCED}, ${voucher}, 1, ${order}, 'sales_order', ${order}, 'manual', 0, ${exec.id})`;
    if (undone) {
      await this
        .tx`insert into reconciliation_links (id, entity_id, tally_voucher_id, voucher_alter_id,
          sales_order_id, ref_type, ref_id, applied, reverses_id, undo_reason, created_by)
        values (${newId()}, ${SYNCED}, ${voucher}, 1, ${order}, 'sales_order', ${order}, 0, ${id}, 'unlinked', ${exec.id})`;
    }
    return id;
  }

  /** The many and, for each dealer of the two companies, the one, asked by the same Accounts. */
  async both(): Promise<{ many: Map<string, Row>; one: Map<string, Row> }> {
    const who = principalFor('accounts', [BY_HAND, SYNCED]);
    await this.tx`select set_config('app.user_id', ${who.id}, true),
        set_config('app.entity_ids', ${`{${String(BY_HAND)},${String(SYNCED)}}`}, true),
        set_config('app.role', 'accounts', true),
        set_config('app.permissions', ${serializeGrants(who.permissions)}, true)`;
    const columns = this
      .tx`p.credit_limit::text, p.credit_days, p.terms_at, p.outstanding::numeric(14, 2)::text as outstanding,
      p.oldest_unpaid_invoice_date::text, p.oldest_unpaid_invoice_no, p.as_of::text,
      p.confirmed_unpaid::numeric(14, 2)::text as confirmed_unpaid`;
    const many = await this.tx<Row[]>`
      select p.entity_id, p.account_id, ${columns}, p.from_tally
        from app.dealer_credit_positions(${[BY_HAND, SYNCED]}::int[], null) p`;
    const one = await this.tx<Row[]>`
      select ae.entity_id, a.id as account_id, ${columns},
             app.dealer_outstanding_from_tally(ae.entity_id, a.id) as from_tally
        from account_entities ae join accounts a on a.id = ae.account_id
        cross join lateral app.dealer_credit_position(ae.entity_id, a.id, null) p
       where ae.entity_id in (${BY_HAND}, ${SYNCED}) and a.type = 'dealer' and a.archived_at is null`;
    const keyed = (rows: readonly Row[]) =>
      new Map(
        rows.map((r) => [
          `${String(r.entity_id)} ${this.names.get(r.account_id) ?? r.account_id}`,
          { ...r },
        ]),
      );
    expect(keyed(many).size).toBe(many.length);
    return { many: keyed(many), one: keyed(one) };
  }
}

const gstinOf = (n: number) => `08ABCDE${String(1000 + n)}F1Z5`;

describe('app.dealer_credit_positions()', () => {
  it('answers what the one-dealer function answers, in every case that one knows', async () => {
    await Books.within(async (b) => {
      // Entered by hand, in a company that never synced and in one that has.
      for (const entity of [BY_HAND, SYNCED]) {
        const of = { companies: [entity] };
        const at = (label: string) => `${label} ${String(entity)}`;
        await b.dealer(at('nothing'), of);
        const typed = await b.dealer(at('typed'), of);
        await b.terms(typed, '50.00', 5, entity, 1);
        await b.terms(typed, '9000.00', 30, entity, 2);
        await b.typed(typed, '1.00', { entity, asOf: '2026-05-01' });
        await b.typed(typed, '700.00', { entity, invoice: 'H/1' });
        // Confirmed before the entry, the day after it, on its day before it was typed; not a draft.
        await b.order(typed, '1.00', { entity, at: '2026-05-01T06:00:00Z' });
        await b.order(typed, '20.00', { entity, state: 'invoiced' });
        await b.order(typed, '300.00', { entity, at: '2026-05-10T05:00:00Z' });
        await b.order(typed, '4000.00', { entity, state: 'draft' });
        await b.order(typed, '50000.00', { entity, state: 'closed' });
        // Ten past midnight in India on the day after, though typed later.
        const late = await b.dealer(at('typed late'), of);
        await b.typed(late, '0.00', { entity, at: '2026-05-20T06:00:00Z' });
        await b.order(late, '6.00', { entity, at: '2026-05-10T18:40:00Z' });
        await b.order(late, '70.00', { entity, at: '2026-05-10T18:20:00Z' });
        const terms = await b.dealer(at('limit taken away'), of);
        await b.terms(terms, '80.00', 8, entity, 1);
        await b.terms(terms, null, null, entity, 2);
        await b.order(terms, '8.00', { entity });
      }

      // By GSTIN, in two ledgers of one company; the sales by GSTIN too, whatever the party's name.
      const g1 = await b.dealer('by gstin', { name: 'Many One', gstin: gstinOf(1) });
      await b.terms(g1, '100.00', 10);
      await b.typed(g1, '5.00');
      await b.ledger('Many One Jaipur', '-600.00', { gstin: gstinOf(1) });
      await b.ledger('Many One Kota', '-400.50', { gstin: gstinOf(1), asOf: '2026-05-21' });
      await b.ledger('Many One', '-99999.00');
      await b.sale({ gstin: gstinOf(1) }, 'G/1', '2026-04-01', '300.00');
      await b.sale({ gstin: gstinOf(1) }, 'G/2', '2026-04-10', '700.00');
      await b.sale({ gstin: gstinOf(1) }, 'G/3', '2026-04-20', '500.00');
      await b.sale({ name: 'Many One' }, 'G/4', '2026-01-01', '900.00');
      for (const [no, o] of [
        ['X/1', { state: 'tombstoned' }],
        ['X/2', { state: 'reversed' }],
        ['X/3', { cancelled: true }],
        ['X/4', { optional: true }],
        ['X/5', { type: 'receipt' }],
        ['X/6', { books: 'B' }],
      ] as const) {
        await b.sale({ gstin: gstinOf(1) }, no, '2026-04-25', '5000.00', o);
      }

      // By name, whatever the capitals and the spaces round it; a GSTIN no ledger has.
      const n1 = await b.dealer('by name', { name: ' Many Two ', gstin: gstinOf(2) });
      await b.terms(n1, '5000.00', 30);
      await b.ledger('MANY TWO', '-250.00');
      await b.sale({ name: 'many two ' }, '', '2026-04-05', '250.00');
      await b.sale({ name: 'Many Two', gstin: gstinOf(2) }, 'N/2', '2026-04-04', '10.00');
      // Another dealer of the same name shares that ledger.
      await b.dealer('same name', { name: 'many two' });
      // Two books: the one whose figure is newest, and on one day the first by name.
      await b.dealer('two books', { name: 'Many Three' });
      await b.ledger('Many Three', '-1.00', { asOf: '2026-05-01' });
      await b.ledger('Many Three', '-2.00', { books: 'B', asOf: '2026-05-02' });
      await b.sale({ name: 'Many Three' }, 'A/1', '2026-04-01', '9.00');
      await b.sale({ name: 'Many Three' }, 'B/1', '2026-04-02', '9.00', { books: 'B' });
      await b.dealer('two books, one day', { name: 'Many Four' });
      await b.ledger('Many Four', '-4.00', { books: 'B' });
      await b.ledger('Many Four', '-3.00');
      // Money on account, and nothing owed: no sale is unpaid.
      await b.dealer('on account', { name: 'Many Five' });
      await b.ledger('Many Five', '750.00');
      await b.sale({ name: 'Many Five' }, 'O/1', '2026-04-01', '100.00');
      await b.dealer('nothing owed', { name: 'Many Six' });
      await b.ledger('Many Six', '0.00');
      await b.sale({ name: 'Many Six' }, 'O/2', '2026-04-01', '100.00');
      // Owing more than its sales add up to; two sales on one day.
      const over = await b.dealer('over the limit', { name: 'Many Seven' });
      await b.terms(over, '10.00', 1);
      await b.ledger('Many Seven', '-9000.00');
      await b.sale({ name: 'Many Seven' }, 'S/2', '2026-04-02', '40.00');
      await b.sale({ name: 'Many Seven' }, 'S/1', '2026-04-02', '50.00');

      // Orders linked to Tally's sales: still owing, paid, written with no stage, and unlinked.
      const linked = await b.dealer('linked', { name: 'Many Eight' });
      await b.ledger('Many Eight', '-10.00');
      const paid = await b.order(linked, '100.00');
      await b.owing(paid, 'paid', '100.00', '100.00');
      await b.link(await b.sale({ name: 'other' }, 'L/1', '2026-01-01', '100.00'), paid);
      const part = await b.order(linked, '200.00');
      await b.owing(part, 'paid', '50.00', '50.00');
      await b.owing(part, 'part_paid', '150.00', '20.00');
      await b.link(await b.sale({ name: 'other' }, 'L/2', '2026-02-01', '200.00'), part);
      const undone = await b.order(linked, '400.00');
      await b.link(await b.sale({ name: 'other' }, 'L/3', '2026-01-15', '400.00'), undone, true);
      const receipt = await b.order(linked, '800.00');
      await b.link(
        await b.sale({ name: 'other' }, 'L/4', '2026-01-10', '800.00', { type: 'receipt' }),
        receipt,
      );
      const bare = await b.dealer('linked, no stage', { name: 'Many Nine' });
      await b.ledger('Many Nine', '30.00');
      const order = await b.order(bare, '60.00', { state: 'closed' });
      await b.link(await b.sale({ name: 'other' }, 'L/5', '2026-03-03', '60.00'), order);
      // A waived stage owes nothing more.
      const waived = await b.dealer('linked, waived', { name: 'Many Ten' });
      await b.ledger('Many Ten', '30.00');
      const forgiven = await b.order(waived, '60.00');
      await b.owing(forgiven, 'waived', '60.00', '0.00');
      await b.link(await b.sale({ name: 'other' }, 'L/6', '2026-03-03', '60.00'), forgiven);

      // An order on credit sent in halves: only what is invoiced drops out, and an invoice whose own
      // share is paid is no longer unpaid, though the order still owes for the next.
      const halves = await b.dealer('one half invoiced', { name: 'Many Twelve' });
      await b.ledger('Many Twelve', '-800.00');
      const half = await b.order(halves, '2000.00', { state: 'partially_dispatched' });
      const h1 = await b.link(await b.sale({ name: 'other' }, 'H/1', '2026-03-01', '800.00'), half);
      await b.onCredit(half, 'pending', '1200.00', '0.00', null);
      await b.onCredit(half, 'due', '800.00', '0.00', h1);
      const next = await b.dealer('the first half paid', { name: 'Many Thirteen' });
      await b.ledger('Many Thirteen', '20.00');
      const twice = await b.order(next, '2000.00', { state: 'dispatched' });
      const paidLink = await b.link(
        await b.sale({ name: 'other' }, 'N/1', '2026-03-01', '800.00'),
        twice,
      );
      const openLink = await b.link(
        await b.sale({ name: 'other' }, 'N/3', '2026-03-20', '700.00'),
        twice,
      );
      await b.onCredit(twice, 'pending', '500.00', '0.00', null);
      await b.onCredit(twice, 'paid', '800.00', '800.00', paidLink);
      await b.onCredit(twice, 'part_paid', '700.00', '20.00', openLink);
      // Invoiced for more than it was ordered at: nothing of it is still to invoice.
      const more = await b.dealer('invoiced for more', { name: 'Many Fourteen' });
      await b.ledger('Many Fourteen', '-650.00');
      const dearer = await b.order(more, '600.00', { state: 'dispatched' });
      await b.link(await b.sale({ name: 'other' }, 'M/1', '2026-03-01', '650.00'), dearer);

      // One dealer of both companies: Tally's figure in one, typed in the other.
      const shared = await b.dealer('both', { name: 'Many Eleven', companies: [BY_HAND, SYNCED] });
      await b.terms(shared, '11.00', 11, BY_HAND);
      await b.terms(shared, '22.00', 22);
      await b.typed(shared, '33.00', { entity: BY_HAND, invoice: 'B/9' });
      await b.ledger('Many Eleven', '-44.00');
      await b.order(shared, '55.00', { entity: BY_HAND });
      await b.order(shared, '66.00');
      // Not a dealer, and one put away.
      await b.dealer('household', { type: 'household' });
      await b.dealer('put away', { archived: true });

      const { many, one } = await b.both();
      expect([...many.keys()].sort()).toEqual([...one.keys()].sort());
      for (const [key, row] of one) expect({ key, ...many.get(key) }).toEqual({ key, ...row });

      // And the cases are what they say they are.
      const figures = (key: string) => {
        const r = many.get(key);
        return r === undefined
          ? undefined
          : [r.outstanding, r.oldest_unpaid_invoice_no, r.confirmed_unpaid, r.from_tally];
      };
      expect(figures('3 nothing 3')).toEqual(['0.00', null, '0.00', false]);
      expect(figures('3 typed 3')).toEqual(['700.00', 'H/1', '20.00', false]);
      expect(figures('4 typed 4')).toEqual(['700.00', 'H/1', '20.00', false]);
      expect(figures('3 typed late 3')).toEqual(['0.00', null, '6.00', false]);
      expect(many.get('4 limit taken away 4')?.credit_limit).toBeNull();
      expect(figures('4 by gstin')).toEqual(['1000.50', 'G/2', '0.00', true]);
      expect(many.get('4 by gstin')?.as_of).toBe('2026-05-21');
      expect(figures('4 by name')).toEqual(['250.00', null, '0.00', true]);
      expect(many.get('4 by name')?.oldest_unpaid_invoice_date).toBe('2026-04-05');
      expect(figures('4 same name')).toEqual(['250.00', null, '0.00', true]);
      expect(figures('4 two books')).toEqual(['2.00', 'B/1', '0.00', true]);
      expect(figures('4 two books, one day')).toEqual(['3.00', null, '0.00', true]);
      expect(figures('4 on account')).toEqual(['0.00', null, '0.00', true]);
      expect(figures('4 nothing owed')).toEqual(['0.00', null, '0.00', true]);
      expect(figures('4 over the limit')).toEqual(['9000.00', 'S/1', '0.00', true]);
      expect(figures('4 linked')).toEqual(['10.00', 'L/2', '1200.00', true]);
      expect(figures('4 linked, no stage')).toEqual(['0.00', 'L/5', '0.00', true]);
      expect(figures('4 linked, waived')).toEqual(['0.00', null, '0.00', true]);
      expect(figures('4 one half invoiced')).toEqual(['800.00', 'H/1', '1200.00', true]);
      expect(figures('4 the first half paid')).toEqual(['0.00', 'N/3', '500.00', true]);
      expect(figures('4 invoiced for more')).toEqual(['650.00', 'M/1', '0.00', true]);
      expect(figures('3 both')).toEqual(['33.00', 'B/9', '55.00', false]);
      expect(figures('4 both')).toEqual(['44.00', null, '66.00', true]);
      expect(many.has('4 household') || many.has('4 put away')).toBe(false);
    });
  });

  it('answers alike where the company has read its ledgers but never finished a sync', async () => {
    await Books.within(async (b) => {
      const id = await b.dealer('unsynced', { name: 'Many Unsynced' });
      await b.typed(id, '12.00');
      await b.ledger('Many Unsynced', '-500.00');
      const { many, one } = await b.both();
      expect(many.get('4 unsynced')).toEqual(one.get('4 unsynced'));
      expect(many.get('4 unsynced')).toMatchObject({ outstanding: '12.00', from_tally: false });
    }, false);
  });

  it('answers alike over two hundred dealers made at random', async () => {
    // A fixed sequence, so a failure can be made again.
    let seed = 7;
    const pick = (below: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return Math.floor((seed / 2147483648) * below);
    };
    const day = () => `2026-0${String(1 + pick(6))}-${String(1 + pick(28)).padStart(2, '0')}`;
    const money = () => `${String(pick(900))}.${String(pick(100)).padStart(2, '0')}`;
    await Books.within(async (b) => {
      for (let i = 0; i < 200; i += 1) {
        const name = `Random ${String(pick(150))}`;
        const gstin = pick(3) === 0 ? gstinOf(100 + pick(60)) : undefined;
        const companies = [[SYNCED], [BY_HAND], [BY_HAND, SYNCED]][pick(3)] ?? [SYNCED];
        const id = await b.dealer(`random ${String(i)}`, {
          name,
          companies,
          ...(gstin === undefined ? {} : { gstin }),
        });
        for (const entity of companies) {
          if (pick(4) > 0) await b.terms(id, pick(5) === 0 ? null : money(), pick(60), entity);
          if (pick(3) > 0) {
            const asOf = day();
            await b.typed(id, money(), {
              entity,
              asOf,
              at: `${asOf}T${String(10 + pick(12))}:00:00Z`,
            });
          }
          for (let n = pick(4); n > 0; n -= 1) {
            const state =
              ['draft', 'confirmed', 'dispatched', 'closed', 'invoiced'][pick(5)] ?? 'draft';
            const order = await b.order(id, money(), { entity, state, at: `${day()}T19:00:00Z` });
            if (entity !== SYNCED) continue;
            if (pick(2) === 0)
              await b.owing(order, 'part_paid', '901.00', `${String(1 + pick(899))}.00`);
            if (pick(2) === 0) {
              const sale = await b.sale({ name }, `R/${String(pick(50))}`, day(), money());
              await b.link(sale, order, pick(3) === 0);
            }
          }
        }
        if (pick(2) === 0) {
          const books = pick(4) === 0 ? 'B' : 'A';
          const party = gstin !== undefined && pick(3) > 0 ? { name, gstin } : { name };
          await b.ledger(name, `${pick(6) === 0 ? '' : '-'}${money()}`, {
            ...party,
            books,
            asOf: day(),
          });
          for (let n = pick(5); n > 0; n -= 1) {
            await b.sale(party, `R/${String(pick(50))}`, day(), money(), { books });
          }
        }
      }
      const { many, one } = await b.both();
      expect([...many.values()].filter((r) => r.from_tally).length).toBeGreaterThan(40);
      expect([...many.keys()].sort()).toEqual([...one.keys()].sort());
      for (const [key, row] of one) expect({ key, ...many.get(key) }).toEqual({ key, ...row });
    });
  });

  it('gives only the dealers named, and none for a customer who is no dealer', async () => {
    await Books.within(async (b) => {
      const id = await b.dealer('named', { companies: [BY_HAND, SYNCED] });
      const house = await b.dealer('house', { type: 'household' });
      await b.both();
      const rows = await b.tx<{ entity_id: number; account_id: string }[]>`
        select entity_id, account_id
          from app.dealer_credit_positions(${[SYNCED, BY_HAND]}::int[], ${[id, house, newId()]}::uuid[]) order by 1`;
      expect(rows.map((r) => [r.entity_id, r.account_id])).toEqual([
        [BY_HAND, id],
        [SYNCED, id],
      ]);
      const none =
        await b.tx`select 1 from app.dealer_credit_positions(${[SYNCED]}::int[], '{}'::uuid[])`;
      expect(none).toHaveLength(0);
    });
  });
});

describe('who app.dealer_credit_positions() answers', () => {
  const codeOf = async (ask: () => Promise<unknown>): Promise<string> => {
    try {
      await ask();
      return 'answered';
    } catch (e) {
      const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
      return (cause as { code?: string }).code ?? String(cause);
    }
  };
  const many = (entities: string) =>
    sql`select * from app.dealer_credit_positions(${entities}::int[], null)`;
  const one = sql`select * from app.dealer_credit_position(${SYNCED}::smallint, ${newId()}::uuid, null)`;

  it('is exactly whom the one-dealer function answers, on both pools', async () => {
    const callers = [
      ...sweepPrincipals(SYNCED),
      {
        label: 'Accounts, with the grant at a team’s scope',
        principal: {
          ...principalFor('accounts', [SYNCED]),
          permissions: [{ key: 'sales.credit.write', scope: 'team' }],
        } satisfies Principal,
      },
    ];
    const answered = new Set<string>();
    for (const pool of SWEEP_POOLS) {
      for (const { label, principal } of callers) {
        const got = await codeOf(() =>
          asPrincipalOn(principal, pool, ({ tx }) => tx.execute(many(`{${String(SYNCED)}}`))),
        );
        const rule = await codeOf(() =>
          asPrincipalOn(principal, pool, ({ tx }) => tx.execute(one)),
        );
        expect({ label, pool, got }).toEqual({ label, pool, got: rule });
        if (got === 'answered') answered.add(principal.roleKey);
      }
    }
    expect([...answered].sort()).toEqual(['accounts', 'executive']);
  });

  it('is refused for a company outside the request, for none named, and without a request', async () => {
    const accounts = principalFor('accounts', [SYNCED]);
    for (const pool of SWEEP_POOLS) {
      for (const entities of [
        `{${String(BY_HAND)}}`,
        `{${String(BY_HAND)},${String(SYNCED)}}`,
        '{NULL}',
        null,
      ]) {
        const got = await codeOf(() =>
          asPrincipalOn(accounts, pool, ({ tx }) =>
            tx.execute(sql`select * from app.dealer_credit_positions(${entities}::int[], null)`),
          ),
        );
        expect({ pool, entities, got }).toEqual({ pool, entities, got: '42501' });
      }
    }
    expect(await codeOf(() => withoutContext(many(`{${String(SYNCED)}}`)))).toBe('42501');
  });

  it('is run by the application’s two roles alone', async () => {
    const rows = await asMigrator(
      (m) => m<{ role: string; may: boolean }[]>`
        select r.rolname as role,
               has_function_privilege(r.rolname, 'app.dealer_credit_positions(int[],uuid[])', 'execute') as may
          from pg_roles r where r.rolname = any(${['app_user', 'app_reader', 'readonly_reporter', 'auth_service']})
         order by 1`,
    );
    expect(rows.filter((r) => r.may).map((r) => r.role)).toEqual(['app_reader', 'app_user']);
  });
});
