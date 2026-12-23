import {
  DomainError,
  GetSerialInput,
  GetStockCardInput,
  hasGrant,
  ItemRefInput,
  ItemValueDto,
  ListStockBalancesInput,
  ReadStockValuationInput,
  REVERSIBLE_STOCK_REASONS,
  SerialDto,
  StockBalancePageDto,
  StockCardDto,
  StockValuationDto,
  type StockItemDto,
  type StockMovementRowDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { assertEntityInScope } from '../../commands/imports/shared';
import { checkPermission } from '../../command/run-command';
import { istCalendarDate } from '../../numbering/financial-year';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { cursorTime, CursorTimeSchema, microsecondText } from '../cursor-time';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';

/**
 * The stock ledger's reads (H1, docs/03-roadmap-appendix/phase3.md §6.2): balances by hub, bin
 * and item, an item's stock card, a serial's history, all with `inventory.stock.read` for the
 * company and none carrying a cost; and the valuation, with `finance.cost.read` only, its value
 * summed from the movements' own costs up to the date.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const BalanceCursor = z.tuple([z.uuid(), z.uuid(), z.uuid()]);
const CardCursor = z.tuple([CursorTimeSchema, z.uuid()]);

/** `%`, `_` and `\` typed into a search match themselves. */
function likeText(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

function readGuard(ctx: Ctx, entityId: number): void {
  assertEntityInScope(ctx.entityIds, entityId);
  checkPermission(ctx.principal, 'inventory.stock.read', 'entity');
}

interface BalanceRow {
  hubId: string;
  hubCode: string;
  hubName: string;
  binId: string;
  binCode: string;
  binKind: string;
  itemId: string;
  sku: string;
  itemName: string;
  unit: string;
  category: string;
  isSerialTracked: boolean;
  onHand: string;
  reserved: string;
  free: string | null;
}

/**
 * Whether a live stock count hides some of the company's stock (of the item, when one is named)
 * from the caller, a counter who cannot adjust stock (H3, `app.stock_count_hides()`); false for
 * everyone else.
 */
async function hiddenByCount(ctx: Ctx, entityId: number, itemId: string | null): Promise<boolean> {
  const [row] = (await ctx.tx.execute(sql`
    select app.stock_count_hides(${entityId}::smallint, ${itemId}::uuid) as hidden`)) as unknown as {
    hidden: boolean;
  }[];
  return row?.hidden === true;
}

/**
 * `/inventory/stock`: one company's balances above zero, by hub, bin and item (keyset on the
 * balance key, the order every stock path locks in), filtered by hub, bin, item, category or the
 * item's code or name. Free stock is on hand less reserved, in storage bins only.
 */
export async function listStockBalances(ctx: Ctx, rawInput: unknown): Promise<StockBalancePageDto> {
  const input = parseQueryInput(ListStockBalancesInput, rawInput, 'inventory.stock.list');
  readGuard(ctx, input.entityId);
  const where: SQL[] = [
    sql`b.entity_id = ${input.entityId}`,
    sql`(b.qty_on_hand > 0 or b.qty_reserved > 0)`,
  ];
  if (input.hubId !== undefined) where.push(sql`b.warehouse_id = ${input.hubId}`);
  if (input.binId !== undefined) where.push(sql`b.bin_id = ${input.binId}`);
  if (input.itemId !== undefined) where.push(sql`b.item_id = ${input.itemId}`);
  if (input.category !== undefined) where.push(sql`i.category = ${input.category}`);
  if (input.search !== undefined) {
    const text = likeText(input.search);
    where.push(sql`(i.sku like ${`${text.toUpperCase()}%`} or i.name ilike ${`%${text}%`})`);
  }
  if (input.cursor !== undefined) {
    const [hub, bin, item] = decodeCursor(BalanceCursor, input.cursor);
    // The whole key, the company first, so the comparison reads the balance key's index in order.
    where.push(
      sql`(b.entity_id, b.warehouse_id, b.bin_id, b.item_id) > (${input.entityId}::smallint, ${hub}::uuid, ${bin}::uuid, ${item}::uuid)`,
    );
  }
  const rows = (await ctx.tx.execute(sql`
    select b.warehouse_id as "hubId", w.code as "hubCode", w.name as "hubName",
           b.bin_id as "binId", bn.code as "binCode", bn.kind as "binKind",
           b.item_id as "itemId", i.sku, i.name as "itemName", i.unit, i.category,
           i.is_serial_tracked as "isSerialTracked",
           b.qty_on_hand::text as "onHand", b.qty_reserved::text as reserved,
           case when bn.kind = 'storage' then (b.qty_on_hand - b.qty_reserved)::numeric(12, 3)::text end as free
      from stock_balances b
      join warehouses w on w.id = b.warehouse_id
      join bins bn on bn.id = b.bin_id
      join items i on i.id = b.item_id
     where ${sql.join(where, sql` and `)}
     order by b.entity_id, b.warehouse_id, b.bin_id, b.item_id
     limit ${input.limit + 1}`)) as unknown as BalanceRow[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return StockBalancePageDto.parse({
    items: page,
    hiddenByCount: await hiddenByCount(ctx, input.entityId, input.itemId ?? null),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor([last.hubId, last.binId, last.itemId])
        : null,
  });
}

interface MovementRow {
  id: string;
  movedAt: string | Date;
  reason: string;
  qty: string;
  fromId: string | null;
  fromCode: string | null;
  fromHub: string | null;
  toId: string | null;
  toCode: string | null;
  toHub: string | null;
  serialId: string | null;
  serialNo: string | null;
  movedBy: string | null;
  note: string | null;
  reversesId: string | null;
  reversedById: string | null;
}

/** The movement columns the card and the serial's page read, over the alias `m`. */
const MOVEMENT_SELECT = sql`
  m.id, m.moved_at as "movedAt", m.reason, m.qty::text as qty,
  m.from_bin_id as "fromId", fb.code as "fromCode", fw.code as "fromHub",
  m.to_bin_id as "toId", tb.code as "toCode", tw.code as "toHub",
  m.serial_id as "serialId", s.serial_no as "serialNo", p.display_name as "movedBy", m.note,
  m.reverses_id as "reversesId",
  (select r.id from stock_movements r where r.reverses_id = m.id) as "reversedById"`;

const MOVEMENT_JOINS = sql`
  left join bins fb on fb.id = m.from_bin_id
  left join warehouses fw on fw.id = fb.warehouse_id
  left join bins tb on tb.id = m.to_bin_id
  left join warehouses tw on tw.id = tb.warehouse_id
  left join serials s on s.id = m.serial_id
  left join principals p on p.id = m.moved_by`;

const REVERSIBLE: ReadonlySet<string> = new Set(REVERSIBLE_STOCK_REASONS);
const DAY_MS = 24 * 60 * 60 * 1000;

function toMovementDto(ctx: Ctx, row: MovementRow, now: Date): StockMovementRowDto {
  const movedAt = new Date(row.movedAt);
  const reversible =
    REVERSIBLE.has(row.reason) &&
    row.reversedById === null &&
    now.getTime() - movedAt.getTime() <= WORKSHOP_DEFAULTS.stock.reversalDays * DAY_MS &&
    hasGrant(ctx.principal.permissions, 'inventory.stock.adjust', 'entity');
  return {
    id: row.id,
    movedAt: movedAt.toISOString(),
    reason: row.reason as StockMovementRowDto['reason'],
    qty: row.qty,
    from:
      row.fromId === null
        ? null
        : { id: row.fromId, code: row.fromCode ?? '', hubCode: row.fromHub ?? '' },
    to:
      row.toId === null ? null : { id: row.toId, code: row.toCode ?? '', hubCode: row.toHub ?? '' },
    serialId: row.serialId,
    serialNo: row.serialNo,
    movedBy: row.movedBy ?? '',
    note: row.note,
    reversesId: row.reversesId,
    reversedById: row.reversedById,
    reversible,
  };
}

async function stockItem(ctx: Ctx, itemId: string): Promise<StockItemDto> {
  const [item] = (await ctx.tx.execute(sql`
    select id, sku, name, unit, category, is_serial_tracked as "isSerialTracked",
           (is_active and archived_at is null) as "isActive"
      from items where id = ${itemId}`)) as unknown as StockItemDto[];
  if (!item) throw new DomainError('not_found', 'item not found', { reason: 'stock_item_missing' });
  return item;
}

/**
 * An item's stock card in one company: what each hub holds, and its movements newest first
 * (keyset on the time and id, by `stock_movements_card_idx`), optionally those touching one hub.
 */
export async function getStockCard(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<StockCardDto> {
  const input = parseQueryInput(GetStockCardInput, rawInput, 'inventory.stock.card');
  readGuard(ctx, input.entityId);
  const item = await stockItem(ctx, input.itemId);
  const byHub = (await ctx.tx.execute(sql`
    select b.warehouse_id as "hubId", w.code as "hubCode", w.name as "hubName",
           sum(b.qty_on_hand)::numeric(12, 3)::text as "onHand",
           sum(b.qty_reserved)::numeric(12, 3)::text as reserved
      from stock_balances b join warehouses w on w.id = b.warehouse_id
     where b.entity_id = ${input.entityId} and b.item_id = ${input.itemId}
     group by b.warehouse_id, w.code, w.name
    having sum(b.qty_on_hand) > 0 or sum(b.qty_reserved) > 0
     order by w.code`)) as unknown as StockCardDto['byHub'];
  const where: SQL[] = [sql`m.entity_id = ${input.entityId}`, sql`m.item_id = ${input.itemId}`];
  if (input.hubId !== undefined) {
    where.push(sql`(fb.warehouse_id = ${input.hubId} or tb.warehouse_id = ${input.hubId})`);
  }
  if (input.cursor !== undefined) {
    const [at, id] = decodeCursor(CardCursor, input.cursor);
    where.push(sql`(m.moved_at, m.id) < (${cursorTime(at)}, ${id}::uuid)`);
  }
  const rows = (await ctx.tx.execute(sql`
    select ${MOVEMENT_SELECT}, ${microsecondText(sql`m.moved_at`)} as "movedKey"
      from stock_movements m ${MOVEMENT_JOINS}
     where ${sql.join(where, sql` and `)}
     order by m.moved_at desc, m.id desc
     limit ${input.limit + 1}`)) as unknown as (MovementRow & { movedKey: string })[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return StockCardDto.parse({
    entityId: input.entityId,
    item,
    byHub,
    hiddenByCount: await hiddenByCount(ctx, input.entityId, input.itemId),
    movements: page.map((r) => toMovementDto(ctx, r, now)),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor([last.movedKey, last.id])
        : null,
  });
}

/** A serial and its movements, newest first (the 200 latest). */
export async function getSerial(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<SerialDto> {
  const input = parseQueryInput(GetSerialInput, rawInput, 'inventory.serial.get');
  readGuard(ctx, input.entityId);
  const [serial] = (await ctx.tx.execute(sql`
    select s.id, s.entity_id as "entityId", s.item_id as "itemId", s.serial_no as "serialNo",
           s.state, s.bin_id as "binId", b.code as "binCode", w.code as "hubCode",
           s.delivered_at as "deliveredAt", s.warranty_until::text as "warrantyUntil",
           s.warranty_starts_on::text as "warrantyStartsOn",
           s.supplier_warranty_until::text as "supplierWarrantyUntil",
           -- J8: the DCR facts of the panel.
           i.is_dcr as "isDcr", s.dcr_certificate_no as "dcrCertificateNo",
           i.almm_ref as "almmRef", s.dcr_validated_at as "dcrValidatedAt"
      from serials s
      join items i on i.id = s.item_id
      left join bins b on b.id = s.bin_id
      left join warehouses w on w.id = b.warehouse_id
     where s.id = ${input.serialId} and s.entity_id = ${input.entityId}`)) as unknown as {
    id: string;
    entityId: number;
    itemId: string;
    serialNo: string;
    state: string;
    binId: string | null;
    binCode: string | null;
    hubCode: string | null;
    deliveredAt: string | Date | null;
    warrantyUntil: string | null;
    warrantyStartsOn: string | null;
    supplierWarrantyUntil: string | null;
    isDcr: boolean;
    dcrCertificateNo: string | null;
    almmRef: string | null;
    dcrValidatedAt: string | Date | null;
  }[];
  if (!serial) {
    throw new DomainError('not_found', 'serial not found', { reason: 'stock_serial_unknown' });
  }
  const rows = (await ctx.tx.execute(sql`
    select ${MOVEMENT_SELECT}
      from stock_movements m ${MOVEMENT_JOINS}
     where m.entity_id = ${input.entityId} and m.serial_id = ${input.serialId}
     order by m.moved_at desc, m.id desc
     limit 200`)) as unknown as MovementRow[];
  return SerialDto.parse({
    id: serial.id,
    entityId: serial.entityId,
    item: await stockItem(ctx, serial.itemId),
    serialNo: serial.serialNo,
    state: serial.state,
    bin:
      serial.binId === null
        ? null
        : { id: serial.binId, code: serial.binCode ?? '', hubCode: serial.hubCode ?? '' },
    deliveredAt: serial.deliveredAt === null ? null : new Date(serial.deliveredAt).toISOString(),
    warrantyStartsOn: serial.warrantyStartsOn,
    warrantyUntil: serial.warrantyUntil,
    supplierWarrantyUntil: serial.supplierWarrantyUntil,
    isDcr: serial.isDcr,
    dcrCertificateNo: serial.dcrCertificateNo,
    almmRef: serial.almmRef,
    dcrValidatedAt:
      serial.dcrValidatedAt === null ? null : new Date(serial.dcrValidatedAt).toISOString(),
    movements: rows.map((r) => toMovementDto(ctx, r, now)),
  });
}

/**
 * A company's quantity and value per hub and item at the close of a date in India, over one item
 * when it is named: one pass over the movements up to the date, each counted in the bin it entered
 * (plus) and the bin it left (minus), summed before the hubs and items join.
 *
 * R2: leftover stock in the surplus bins is at zero value and counts apart, so no surplus quantity
 * is counted and the average is the costed stock's. A bin's kind is read as it is now (accepted at
 * R2's review): a bin changes kind only while it holds nothing (app.bins_guard()), so only a date
 * before such a change would count that bin's leftovers of the time, at zero.
 */
function valuedMovements(entityId: number, asOf: string, itemId?: string): SQL {
  return sql`
      select bn.warehouse_id as hub, m.item_id, sum(v.sign * m.qty) as q,
             sum(v.sign * m.qty * c.unit_cost) as v
        from stock_movements m
        join stock_movement_costs c on c.movement_id = m.id
        cross join lateral (values (m.to_bin_id, 1), (m.from_bin_id, -1)) as v(bin_id, sign)
        join bins bn on bn.id = v.bin_id and bn.kind <> 'surplus'
       where m.entity_id = ${entityId}
         and m.moved_at < ((${asOf}::date + 1)::timestamp at time zone 'Asia/Kolkata')
         ${itemId === undefined ? sql`` : sql`and m.item_id = ${itemId}`}
       group by bn.warehouse_id, m.item_id`;
}

/** The quantity, average cost and value of a group of `valuedMovements()` rows, over `x`. */
const VALUED = sql`
           sum(x.q)::numeric(12, 3)::text as qty,
           round(greatest(sum(x.v), 0) / sum(x.q), 4)::numeric(14, 4)::text as "avgCost",
           round(greatest(sum(x.v), 0), 2)::numeric(14, 2)::text as value`;

/** The sum of the rows' values, exact to the paisa. */
function totalValue(rows: readonly { value: string }[]): string {
  const paise = rows.reduce((sum, r) => sum + BigInt(r.value.replace('.', '')), 0n);
  return `${(paise / 100n).toString()}.${(paise % 100n).toString().padStart(2, '0')}`;
}

/**
 * The stock valuation (`finance.cost.read`): per hub and category of one company, the quantity
 * held at the close of a date in India, its value from the movements' own costs up to then (each
 * inbound movement adds its quantity at its cost, each outbound one takes it away at its cost),
 * and the average cost that value gives. Cost rows are read under their own policy too.
 */
export async function readStockValuation(ctx: Ctx, rawInput: unknown): Promise<StockValuationDto> {
  const input = parseQueryInput(ReadStockValuationInput, rawInput, 'inventory.stock.valuation');
  assertEntityInScope(ctx.entityIds, input.entityId);
  checkPermission(ctx.principal, 'finance.cost.read', 'entity');
  const rows = (await ctx.tx.execute(sql`
    with x as materialized (${valuedMovements(input.entityId, input.asOf)})
    select x.hub as "hubId", w.code as "hubCode", w.name as "hubName", i.category, ${VALUED}
      from x
      join warehouses w on w.id = x.hub
      join items i on i.id = x.item_id
     group by x.hub, w.code, w.name, i.category
    having sum(x.q) > 0
     order by w.code, i.category`)) as unknown as StockValuationDto['rows'];
  return StockValuationDto.parse({
    entityId: input.entityId,
    asOf: input.asOf,
    rows,
    total: totalValue(rows),
  });
}

/**
 * What a company's stock of one item is worth at cost, by hub (vs-stock, the item's page), with
 * `finance.cost.read` only: the valuation's own sum for the one item, so the two agree.
 */
export async function readItemValue(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<ItemValueDto> {
  const input = parseQueryInput(ItemRefInput, rawInput, 'inventory.item.value');
  assertEntityInScope(ctx.entityIds, input.entityId);
  checkPermission(ctx.principal, 'finance.cost.read', 'entity');
  const asOf = istCalendarDate(now);
  const rows = (await ctx.tx.execute(sql`
    with x as materialized (${valuedMovements(input.entityId, asOf, input.itemId)})
    select x.hub as "hubId", w.name as "hubName", ${VALUED}
      from x join warehouses w on w.id = x.hub
     group by x.hub, w.code, w.name
    having sum(x.q) > 0
     order by w.code`)) as unknown as ItemValueDto['rows'];
  return ItemValueDto.parse({ ...input, asOf, rows, total: totalValue(rows) });
}
