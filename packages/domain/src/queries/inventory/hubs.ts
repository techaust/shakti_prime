import {
  DomainError,
  GetHubInput,
  HubDto,
  HubListDto,
  HubNamesDto,
  HubPageDto,
  ListHubsInput,
} from '@shakti/contracts';
import { schema, type RequestContext, type RequestTx } from '@shakti/db';
import { and, asc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';

type HubRow = typeof schema.warehouses.$inferSelect;
type BinRow = typeof schema.bins.$inferSelect;

function toHubDto(hub: HubRow, bins: readonly BinRow[]): HubDto {
  return HubDto.parse({
    id: hub.id,
    code: hub.code,
    name: hub.name,
    kind: hub.kind,
    address: hub.address,
    stateCode: hub.stateCode,
    pinCode: hub.pinCode,
    pinCodes: hub.pinCodes,
    archivedAt: hub.archivedAt?.toISOString() ?? null,
    bins: bins.map((b) => ({
      id: b.id,
      hubId: b.warehouseId,
      code: b.code,
      kind: b.kind,
      pairHubIds:
        b.pairAWarehouseId !== null && b.pairBWarehouseId !== null
          ? [b.pairAWarehouseId, b.pairBWarehouseId]
          : null,
      archivedAt: b.archivedAt?.toISOString() ?? null,
    })),
  });
}

/** One hub with all its bins, by code, as row security shows them (`inventory.stock.read`). */
export async function readHub(tx: RequestTx, hubId: string): Promise<HubDto> {
  const [hub] = await tx
    .select()
    .from(schema.warehouses)
    .where(eq(schema.warehouses.id, hubId))
    .limit(1);
  if (!hub) throw new DomainError('not_found', 'hub not found', { reason: 'hub_missing' });
  const bins = await tx
    .select()
    .from(schema.bins)
    .where(eq(schema.bins.warehouseId, hubId))
    .orderBy(asc(schema.bins.code));
  return toHubDto(hub, bins);
}

/**
 * `/inventory/hubs` and the stock screens' pickers: every hub with its bins, by code; archived ones
 * only when asked. Hubs and bins are the group's, read with `inventory.stock.read` at any scope.
 */
export async function listHubs(
  ctx: Pick<RequestContext, 'tx' | 'principal'>,
  rawInput: unknown,
): Promise<HubListDto> {
  const input = parseQueryInput(ListHubsInput, rawInput, 'inventory.hub.list');
  checkPermission(ctx.principal, 'inventory.stock.read', 'own');
  const w = schema.warehouses;
  const hubs = await ctx.tx
    .select()
    .from(w)
    .where(input.includeArchived ? undefined : isNull(w.archivedAt))
    .orderBy(asc(w.code));
  if (hubs.length === 0) return { hubs: [] };
  const b = schema.bins;
  const bins = await ctx.tx
    .select()
    .from(b)
    .where(
      inArray(
        b.warehouseId,
        hubs.map((h) => h.id),
      ),
    )
    .orderBy(asc(b.code));
  const byHub = new Map<string, BinRow[]>();
  for (const bin of bins) {
    if (!input.includeArchived && bin.archivedAt !== null) continue;
    // Added in place: a transit hub has a bin for every pair of hubs, so a copy for each is slow.
    const list = byHub.get(bin.warehouseId);
    if (list === undefined) byHub.set(bin.warehouseId, [bin]);
    else list.push(bin);
  }
  return HubListDto.parse({ hubs: hubs.map((h) => toHubDto(h, byHub.get(h.id) ?? [])) });
}

/**
 * The hubs in use, by code, for a filter or a picker (vs-stock): no bin is read, so it stays quick
 * however many hubs there are. Read as `listHubs()` is.
 */
export async function listHubNames(
  ctx: Pick<RequestContext, 'tx' | 'principal'>,
): Promise<HubNamesDto> {
  checkPermission(ctx.principal, 'inventory.stock.read', 'own');
  const w = schema.warehouses;
  const hubs = await ctx.tx
    .select({ id: w.id, code: w.code, name: w.name, kind: w.kind })
    .from(w)
    .where(isNull(w.archivedAt))
    .orderBy(asc(w.code));
  return HubNamesDto.parse({ hubs });
}

const BinCursor = z.tuple([z.string(), z.uuid()]);

/**
 * One hub with a page of its bins, by code (vs-stock, Hubs and bins): the hub chosen from
 * `listHubNames()`, so the page reads no other hub's bins. Archived bins only when asked.
 */
export async function getHub(
  ctx: Pick<RequestContext, 'tx' | 'principal'>,
  rawInput: unknown,
): Promise<HubPageDto> {
  const input = parseQueryInput(GetHubInput, rawInput, 'inventory.hub.get');
  checkPermission(ctx.principal, 'inventory.stock.read', 'own');
  const [hub] = await ctx.tx
    .select()
    .from(schema.warehouses)
    .where(eq(schema.warehouses.id, input.hubId))
    .limit(1);
  if (!hub) throw new DomainError('not_found', 'hub not found', { reason: 'hub_missing' });
  const b = schema.bins;
  // Codes are unique in a hub whatever their case, so the hub's code index gives the order.
  const code = sql`lower(${b.code})`;
  const after = input.cursor === undefined ? undefined : decodeCursor(BinCursor, input.cursor);
  const rows = await ctx.tx
    .select()
    .from(b)
    .where(
      and(
        eq(b.warehouseId, input.hubId),
        input.includeArchived ? undefined : isNull(b.archivedAt),
        after === undefined
          ? undefined
          : or(gt(code, after[0]), and(eq(code, after[0]), gt(b.id, after[1]))),
      ),
    )
    .orderBy(asc(code), asc(b.id))
    .limit(input.limit + 1);
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  const { bins, ...fields } = toHubDto(hub, page);
  return HubPageDto.parse({
    hub: fields,
    bins,
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor([last.code.toLowerCase(), last.id])
        : null,
  });
}
