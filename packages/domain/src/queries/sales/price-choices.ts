import { ItemUnitSchema, QuoteChoiceDto } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { containsPattern, startsWithPattern } from '../search-text';

type Ctx = Pick<RequestContext, 'tx'>;

const i = schema.items;
const k = schema.kits;
const pli = schema.priceListItems;

/** The items on sale with a price on the list, by name, or the lowest `rank` first. */
function itemsOn(ctx: Ctx, priceListId: string, limit: number, which?: SQL, rank?: SQL<number>) {
  return ctx.tx
    .select({
      id: i.id,
      sku: i.sku,
      name: i.name,
      unit: i.unit,
      price: pli.price,
      rank: rank ?? sql<number>`0`,
    })
    .from(pli)
    .innerJoin(i, eq(i.id, pli.itemId))
    .where(and(eq(pli.priceListId, priceListId), eq(i.isActive, true), isNull(i.archivedAt), which))
    .orderBy(...(rank === undefined ? [] : [rank]), asc(i.name), asc(i.id))
    .limit(limit);
}

/** The kits on sale with a price on the list, by name, or the lowest `rank` first. */
function kitsOn(ctx: Ctx, priceListId: string, limit: number, which?: SQL, rank?: SQL<number>) {
  return ctx.tx
    .select({
      id: k.id,
      sku: k.sku,
      name: k.name,
      price: pli.price,
      rank: rank ?? sql<number>`0`,
    })
    .from(pli)
    .innerJoin(k, eq(k.id, pli.kitId))
    .where(and(eq(pli.priceListId, priceListId), eq(k.isActive, true), isNull(k.archivedAt), which))
    .orderBy(...(rank === undefined ? [] : [rank]), asc(k.name), asc(k.id))
    .limit(limit);
}

const kitChoice = ({ id, sku, name, price }: Awaited<ReturnType<typeof kitsOn>>[number]) =>
  QuoteChoiceDto.parse({ kind: 'kit', id, sku, name, price, unit: 'set' });
const itemChoice = ({ id, sku, name, unit, price }: Awaited<ReturnType<typeof itemsOn>>[number]) =>
  QuoteChoiceDto.parse({ kind: 'item', id, sku, name, price, unit: ItemUnitSchema.parse(unit) });

/** What a price list sells, the kits first when they are asked for, each kind by name. */
export async function listedChoices(
  ctx: Ctx,
  priceListId: string,
  limit: number,
  kits: boolean,
): Promise<QuoteChoiceDto[]> {
  const items = await itemsOn(ctx, priceListId, limit);
  const sets = kits ? await kitsOn(ctx, priceListId, limit) : [];
  return [...sets.map(kitChoice), ...items.map(itemChoice)];
}

/** The named items and kits, of those the list sells: a form's lines that are filled in already. */
export async function namedChoices(
  ctx: Ctx,
  priceListId: string,
  ids: { itemIds: readonly string[]; kitIds: readonly string[] },
): Promise<QuoteChoiceDto[]> {
  const { itemIds, kitIds } = ids;
  const sets =
    kitIds.length === 0
      ? []
      : await kitsOn(ctx, priceListId, kitIds.length, inArray(k.id, [...kitIds]));
  const items =
    itemIds.length === 0
      ? []
      : await itemsOn(ctx, priceListId, itemIds.length, inArray(i.id, [...itemIds]));
  return [...sets.map(kitChoice), ...items.map(itemChoice)];
}

/** Whether the name or the code holds the text, the typed wildcards kept literal. */
const holds = (row: typeof i | typeof k, text: string) =>
  or(ilike(row.sku, containsPattern(text)), ilike(row.name, containsPattern(text)));

/** The code that is the text first, then a code and then a name that starts with it. */
const closest = (row: typeof i | typeof k, text: string) => sql<number>`case
  when lower(${row.sku}) = lower(${text}) then 0
  when ${row.sku} ilike ${startsWithPattern(text)} then 1
  when ${row.name} ilike ${startsWithPattern(text)} then 2
  else 3 end`;

/** The items whose name or code holds the text, unexecuted so the plan can be read. */
export const itemSearchQuery = (ctx: Ctx, priceListId: string, text: string, limit: number) =>
  itemsOn(ctx, priceListId, limit, holds(i, text), closest(i, text));

/** The kits whose name or code holds the text, unexecuted so the plan can be read. */
export const kitSearchQuery = (ctx: Ctx, priceListId: string, text: string, limit: number) =>
  kitsOn(ctx, priceListId, limit, holds(k, text), closest(k, text));

/**
 * The items, and the kits where they may be sold, that match the text, the closest first, and
 * whether more match than `limit`.
 */
export async function matchingChoices(
  ctx: Ctx,
  priceListId: string,
  text: string,
  limit: number,
  kits: boolean,
): Promise<{ choices: QuoteChoiceDto[]; more: boolean }> {
  const items = await itemSearchQuery(ctx, priceListId, text, limit + 1);
  const sets = kits ? await kitSearchQuery(ctx, priceListId, text, limit + 1) : [];
  const found = [
    ...items.map((row) => ({ rank: row.rank, choice: itemChoice(row) })),
    ...sets.map((row) => ({ rank: row.rank, choice: kitChoice(row) })),
  ]
    .sort((a, b) => a.rank - b.rank || a.choice.name.localeCompare(b.choice.name))
    .map((row) => row.choice);
  return { choices: found.slice(0, limit), more: found.length > limit };
}
