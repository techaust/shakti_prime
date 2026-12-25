// What a person read is what happens (`assertAsRead()`), whole on real Postgres: a page read on one
// connection, another person's change committed on a second, then the press. The command is this
// file's own, a note on a draft purchase order, whose lines carry a rate that not everyone may
// read; the change is the real `procurement.po.update`. Values are test data.
import {
  AGENT_PRINCIPAL_IDS,
  AsReadChange,
  DomainError,
  hasGrant,
  IdSchema,
  newId,
  RateSchema,
  StockQtySchema,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
  type PurchaseOrderRefDto,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { asMigrator, asPrincipal, closeDb, createTestPrincipal } from '@shakti/db/testing';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { assertAsRead, lastChangeOf, markOf, type ChangedRow } from '../../src/command/as-read';
import type { CommandContext } from '../../src/command/context';
import { defineCommand } from '../../src/command/define-command';
import { executeCommand, executeQuery } from '../../src/command/execute';
import { createPriceList } from '../../src/commands/pricing/price-lists';
import { setPrice } from '../../src/commands/pricing/set-price';
import { createPurchaseOrder, updatePurchaseOrder } from '../../src/commands/procurement/orders';
import { lockOrder, orderLines, orderRates } from '../../src/commands/procurement/po-shared';
import { getPurchaseOrder } from '../../src/queries/procurement/order-queries';
import { allowTestCommand } from '../../src/testing';
import { heldCommand, meets } from '../held-command';
import { stockFixture, type StockFixture } from '../stock/stock-fixture';

const Line = z.object({ itemId: IdSchema, qty: StockQtySchema });
const LineWithRate = Line.extend({ unitRate: RateSchema.nullable() });
const Facts = z.object({ notes: z.string().nullable(), lines: z.array(Line) });
const FactsWithRate = Facts.extend({ lines: z.array(LineWithRate) });

/** What the order's page shows this person. */
const factsFor = (reader: Principal): z.ZodType<z.infer<typeof Facts>> =>
  hasGrant(reader.permissions, 'procurement.rate.read', 'entity') ? FactsWithRate : Facts;

const noteOrder = defineCommand({
  name: 'test.po.note',
  permission: 'procurement.po.write',
  minScope: 'entity',
  auditFields: ['notes'],
  input: z
    .object({
      purchaseOrderId: IdSchema,
      note: z.string(),
      seen: z.union([FactsWithRate.strict(), Facts.extend({ lines: z.array(Line.strict()) })]),
    })
    .strict(),
  output: z.object({ noted: z.boolean() }).strict(),
  // A rate stays out of the audit trail, as `procurement.po.update` keeps it out.
  auditInput: ({ purchaseOrderId, note }) => ({ purchaseOrderId, note }),
  async handler(ctx: CommandContext, { purchaseOrderId, note, seen }) {
    const row = await lockOrder(ctx, purchaseOrderId);
    const lines = await orderLines(ctx, row.id);
    const rates = await orderRates(
      ctx,
      lines.map((l) => l.id),
    );
    await assertAsRead(ctx, {
      seen,
      // The whole order, with more than the page shows: the DTO keeps the rest back.
      now: {
        ...row,
        lines: lines.map((l) => ({ ...l, unitRate: rates.get(l.id)?.unitRate ?? null })),
      },
      dto: factsFor(ctx.principal),
      by: { id: row.updatedBy, at: row.updatedAt },
    });
    await ctx.tx
      .update(schema.purchaseOrders)
      // Whoever writes a draft becomes its drafter, as the database asks.
      .set({ notes: note, draftedBy: ctx.principal.id, updatedBy: ctx.principal.id })
      .where(eq(schema.purchaseOrders.id, row.id));
    ctx.audit({
      aggregateType: 'purchase_order',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { notes: row.notes },
      after: { notes: note },
    });
    return { noted: true };
  },
});
allowTestCommand(noteOrder);

// The same with its input kept whole, as by a command that says nothing of its audit input.
const noteOrderWhole = defineCommand({
  ...noteOrder,
  name: 'test.po.note_whole',
  auditInput: (input) => input,
});
allowTestCommand(noteOrderWhole);

const Prices = z.object({ prices: z.string() });
type Reader = Pick<CommandContext, 'tx'>;
const pricesOf = async (ctx: Reader, priceListId: string) => {
  const p = schema.priceListItems;
  const rows = await ctx.tx.select().from(p).where(eq(p.priceListId, priceListId)).orderBy(p.id);
  return { rows, prices: markOf(rows.map(({ itemId, price }) => ({ itemId, price }))) };
};

/** Stands for an approval that rests on the prices of a list, which are too many to send back. */
const approvePrices = defineCommand({
  name: 'test.price_list.approve',
  permission: 'pricing.write',
  minScope: 'entity',
  auditFields: [],
  input: z.object({ priceListId: IdSchema, seen: Prices.strict() }).strict(),
  output: z.object({ approved: z.boolean() }).strict(),
  async handler(ctx: CommandContext, { priceListId, seen }) {
    const [list] = (await ctx.tx.execute(sql`
      select created_by as "createdBy", created_at as "createdAt",
             updated_by as "updatedBy", updated_at as "updatedAt" from price_lists
       where id = ${priceListId} for update`)) as unknown as ChangedRow[];
    if (!list) throw new DomainError('not_found', 'no such list');
    const { rows, prices } = await pricesOf(ctx, priceListId);
    await assertAsRead(ctx, {
      seen,
      now: { prices },
      dto: Prices,
      by: lastChangeOf([list, ...rows]),
    });
    return { approved: true };
  },
});
allowTestCommand(approvePrices);

let f: StockFixture;
let vendor: string;
let reader: Principal;
let other: Principal;
/** A manager whose role an Executive took the supplier rates from. */
let withoutRates: Principal;

beforeAll(async () => {
  reader = await createTestPrincipal('inventory_manager');
  other = await createTestPrincipal('inventory_manager');
  withoutRates = await createTestPrincipal('inventory_manager', [1], {
    permissions: reader.permissions.filter((g) => g.key !== 'procurement.rate.read'),
  });
  f = await stockFixture(reader.id);
  vendor = newId();
  await asMigrator(
    (m) => m`insert into vendors (id, name, state_code, created_by)
             values (${vendor}, ${`As read vendor ${f.tag}`}, '08', ${reader.id})`,
  );
});
afterAll(async () => {
  await asMigrator(
    (m) => m`update items set archived_at = coalesce(archived_at, now()), is_active = false
              where id in (${f.cable}, ${f.pump})`,
  );
  await closeDb();
});

const linesOf = (qty: string, rate: string) => [{ itemId: f.cable, qty, rate }];
const change = (id: string, qty: string, rate: string, by = other) =>
  executeCommand(by, {}, updatePurchaseOrder, {
    purchaseOrderId: id,
    lines: linesOf(qty, rate),
  });

async function draft(): Promise<string> {
  const order: PurchaseOrderRefDto = await executeCommand(reader, {}, createPurchaseOrder, {
    entityId: 1,
    vendorId: vendor,
    deliverToWarehouseId: f.hub,
    lines: linesOf('10', '100'),
  });
  return order.id;
}

/** What the page holds for this person: the real query, kept to the facts the press sends. */
async function pageOf(person: Principal, purchaseOrderId: string) {
  const order = await executeQuery(person, {}, (ctx) => getPurchaseOrder(ctx, { purchaseOrderId }));
  return factsFor(person).parse(order);
}

const press = (person: Principal, id: string, seen: unknown, idempotencyKey?: string) =>
  executeCommand(
    person,
    {},
    noteOrder,
    { purchaseOrderId: id, note: 'By road', seen: seen as z.infer<typeof Facts> },
    { drawnFor: undefined, ...(idempotencyKey === undefined ? {} : { idempotencyKey }) },
  );

async function refused(pressed: Promise<unknown>) {
  const error: unknown = await pressed.then(
    () => undefined,
    (e: unknown) => e,
  );
  if (!(error instanceof DomainError)) throw new Error('the press was not refused');
  expect(error).toMatchObject({ code: 'conflict', details: { reason: 'changed_since_read' } });
  return AsReadChange.parse(error.details?.asRead);
}

const notesOf = (id: string) =>
  asMigrator(
    async (m) =>
      (await m<{ notes: string | null }[]>`select notes from purchase_orders where id = ${id}`)[0]
        ?.notes,
  );

const trailOf = (person: Principal) =>
  asMigrator(
    (m) => m<{ outcome: string; error_code: string | null; input_json: unknown }[]>`
      select outcome, error_code, input_json from audit_logs
       where actor_principal_id = ${person.id} and command = 'test.po.note' order by id`,
  );

describe('a press on a page that is no longer true', () => {
  it('is refused with what changed, by whom, when and how it is now; the next one passes', async () => {
    const id = await draft();
    const seen = await pageOf(reader, id);
    await change(id, '60', '88');

    const told = await refused(press(reader, id, seen));
    expect(told).toMatchObject({
      changed: ['lines'],
      by: { kind: 'person', name: 'test inventory_manager' },
      now: { notes: null, lines: [{ itemId: f.cable, qty: '60.000' }] },
    });
    expect(Date.now() - Date.parse(told.at ?? '')).toBeLessThan(60_000);
    expect(await notesOf(id)).toBeNull();

    // What the refusal gave is what the page now shows, and what it sends.
    expect(told.now).toEqual(await pageOf(reader, id));
    await press(reader, id, told.now);
    expect(await notesOf(id)).toBe('By road');
  });

  it('waits for a change that is being saved, and is held to it', async () => {
    const id = await draft();
    const seen = await pageOf(reader, id);
    const saving = await heldCommand(other, updatePurchaseOrder, {
      purchaseOrderId: id,
      lines: linesOf('60', '100'),
    });
    const met = await meets(saving, () => press(reader, id, seen));
    expect(met).toMatchObject({ waited: true, refused: 'changed_since_read' });
    expect(await notesOf(id)).toBeNull();
  });

  it('passes when the order was saved again as it was', async () => {
    const id = await draft();
    const seen = await pageOf(reader, id);
    await change(id, '10.0', '100.00');
    await press(reader, id, seen);
    expect(await notesOf(id)).toBe('By road');
  });

  it('tells a person whose role lacks the supplier rates nothing of them', async () => {
    const id = await draft();
    const seen = await pageOf(withoutRates, id);
    expect(JSON.stringify(seen)).not.toMatch(/rate/i);

    await change(id, '60', '88');
    const told = await refused(press(withoutRates, id, seen));
    expect(told.changed).toEqual(['lines']);
    expect(told.now).toEqual({ notes: null, lines: [{ itemId: f.cable, qty: '60.000' }] });

    // Only the rate changes: it is not theirs to know, and the press they read passes.
    await change(id, '60', '91');
    await press(withoutRates, id, told.now);
    // The person who reads rates is told of the same change.
    const withRate = {
      notes: 'By road',
      lines: [{ itemId: f.cable, qty: '60.000', unitRate: '88.0000' }],
    };
    expect((await refused(press(reader, id, withRate))).changed).toEqual(['lines']);
  });

  it('is not told by sending a rate that they guess', async () => {
    const id = await draft();
    const guess = (unitRate: string) => ({
      notes: null,
      lines: [{ itemId: f.cable, qty: '10.000', unitRate }],
    });
    // Of a right guess and a wrong one the answer is the same.
    await change(id, '60', '88');
    const told = [];
    for (const rate of ['88.0000', '100.0000']) {
      told.push(await refused(press(withoutRates, id, guess(rate))));
    }
    expect(told[0]).toEqual(told[1]);
    expect(JSON.stringify(told)).not.toMatch(/unitRate/);
  });

  it.each([
    ['the reader, on another page', () => reader.id, { kind: 'self' }],
    ['an assistant', () => AGENT_PRINCIPAL_IDS['agent:orchestrator'], { kind: 'assistant' }],
    ['a worker', () => SYSTEM_WORKERS_PRINCIPAL_ID, { kind: 'system' }],
    ['nobody on record', () => null, null],
  ])('says that it was %s', async (_, who, by) => {
    const id = await draft();
    const seen = await pageOf(reader, id);
    await change(id, '60', '100');
    await asMigrator((m) => m`update purchase_orders set updated_by = ${who()} where id = ${id}`);
    expect(await refused(press(reader, id, seen))).toMatchObject({ changed: ['lines'], by });
  });
});

describe('the refusal in the records', () => {
  it('is a call that failed and not one that was denied, and keeps no fact left out of the audit', async () => {
    const person = await createTestPrincipal('inventory_manager');
    const id = await draft();
    const seen = await pageOf(person, id);
    await change(id, '60', '88');
    await refused(press(person, id, seen));
    const [row, ...more] = await trailOf(person);
    expect(more).toEqual([]);
    expect(row).toMatchObject({ outcome: 'failed', error_code: 'conflict' });
    expect(JSON.stringify(row)).not.toMatch(/seen|unitRate/);
  });

  it('answers the same to the same key, and lets that key pass once the page is true', async () => {
    const id = await draft();
    const seen = await pageOf(reader, id);
    await change(id, '60', '88');
    const key = newId();
    const first = await refused(press(reader, id, seen, key));
    expect(await refused(press(reader, id, seen, key))).toEqual(first);
    const kept = await asMigrator(
      (m) => m`select 1 from idempotency_keys where principal_id = ${reader.id} and key = ${key}`,
    );
    expect(kept).toHaveLength(0);

    await press(reader, id, first.now, key);
    // A committed press sent again is answered, not held to what changed since.
    await change(id, '70', '88');
    expect(await press(reader, id, first.now, key)).toEqual({ noted: true });
  });
});

it('keeps nothing of what the page showed, of a command that says nothing of its audit input', async () => {
  const person = await createTestPrincipal('inventory_manager');
  const id = await draft();
  await executeCommand(other, {}, updatePurchaseOrder, {
    purchaseOrderId: id,
    notes: 'Call Ramesh, plot 4 Chomu',
  });
  const seen = await pageOf(person, id);
  await change(id, '60', '88');
  const input = { purchaseOrderId: id, note: 'By road', seen };
  await refused(executeCommand(person, {}, noteOrderWhole, input));
  const kept = await asMigrator(
    (m) => m<{ input_json: unknown }[]>`
      select input_json from audit_logs
       where actor_principal_id = ${person.id} and command = 'test.po.note_whole'`,
  );
  expect(kept).toEqual([{ input_json: { purchaseOrderId: id, note: 'removed' } }]);
});

describe('a line changed alone, as a price of a list is', () => {
  const tier = { id: newId(), code: `as_read_${newId().slice(-8)}` };
  let maker: Principal;
  let colleague: Principal;
  let list: string;

  beforeAll(async () => {
    maker = await createTestPrincipal('executive');
    colleague = await createTestPrincipal('executive');
    await asMigrator(
      (m) => m`update principals set display_name = 'As read colleague' where id = ${colleague.id}`,
    );
    await asMigrator(
      (m) => m`insert into price_tiers (id, code, name)
               values (${tier.id}, ${tier.code}, ${`Test tier ${tier.code}`})`,
    );
    const made = await executeCommand(maker, {}, createPriceList, {
      tierCode: tier.code,
      effectiveFrom: '2090-01-01',
    });
    list = made.id;
    await price(maker, '100.00');
  });
  afterAll(async () => {
    await asMigrator(async (m) => {
      await m`update price_lists set archived_at = now() where id = ${list}`;
      await m`update price_tiers set is_active = false, archived_at = now() where id = ${tier.id}`;
    });
  });

  const price = (by: Principal, amount: string, itemId = f.cable) =>
    executeCommand(by, {}, setPrice, {
      priceListId: list,
      itemId,
      price: amount,
      reason: 'As read test',
    });
  const approve = (seen: unknown) =>
    executeCommand(maker, {}, approvePrices, {
      priceListId: list,
      seen: seen as z.infer<typeof Prices>,
    });

  it('names whoever changed the line and when, not who touched the list last', async () => {
    const { prices } = await executeQuery(maker, {}, (ctx) => pricesOf(ctx, list));
    const opened = new Date().toISOString();
    await price(colleague, '1.00');
    const told = await refused(approve({ prices }));
    expect(told).toMatchObject({
      changed: ['prices'],
      by: { kind: 'person', name: 'As read colleague' },
    });
    expect((told.at ?? '') >= opened).toBe(true);
    // A page that shows no price keeps the mark it has (`useAsRead()`), so it is refused again.
    expect((await refused(approve({ prices }))).changed).toEqual(['prices']);
    expect(await approve(told.now)).toEqual({ approved: true });
  });

  it('names whoever added the first price, which nobody has changed since', async () => {
    const { prices } = await executeQuery(maker, {}, (ctx) => pricesOf(ctx, list));
    await price(colleague, '900.00', f.pump);
    expect(await refused(approve({ prices }))).toMatchObject({
      changed: ['prices'],
      by: { kind: 'person', name: 'As read colleague' },
    });
  });
});

it('reads who changed it as the caller, inside their own scope', async () => {
  const id = await draft();
  const at = new Date();
  const error: unknown = await asPrincipal(withoutRates, (ctx) =>
    assertAsRead(ctx, {
      seen: { id: 'a' },
      now: { id: 'b' },
      dto: z.object({ id: z.string() }),
      by: { id: other.id, at },
    }),
  ).catch((e: unknown) => e);
  expect(error).toMatchObject({
    details: { asRead: { by: { kind: 'person' }, at: at.toISOString() } },
  });
  expect(await notesOf(id)).toBeNull();
});
