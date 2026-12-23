import {
  DomainError,
  ItemImportRowInput,
  type ImportRowErrorDto,
  type ItemImportRowInput as ItemImportRow,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { eq, inArray } from 'drizzle-orm';
import type { CommandContext } from '../command/context';
import { createItem, restoreItem, updateItem } from '../commands/catalogue/items';
import type { BatchRow } from './commit-leads';
import { archivedByUndo } from './item-restore';
import { planItemRow, type ExistingItem } from './items';

/** Codes and barcodes looked up per statement. */
const CHUNK = 1000;

/**
 * A row of an items file the commit sets aside with its finding, the rest of the batch going on:
 * the catalogue changed since the preview (the item was taken out of sale, its barcode taken by
 * another item, or a change made its row no longer fit).
 */
export class ItemRowRefused extends Error {
  readonly finding: ImportRowErrorDto;

  constructor(finding: ImportRowErrorDto) {
    super('an items row was refused at commit');
    this.name = 'ItemRowRefused';
    this.finding = finding;
  }
}

/** The finding of an item command's refusal of a row, or undefined for a fault of the job. */
function refusalOf(error: unknown): ImportRowErrorDto | undefined {
  if (!(error instanceof DomainError)) return undefined;
  switch (error.details?.reason) {
    case 'item_barcode_taken':
      return { field: 'barcode', code: 'barcode_taken' };
    case 'catalogue_item_missing':
      return { field: 'sku', code: 'item_archived' };
    case 'item_sku_taken':
      return { field: 'sku', code: 'invalid' };
    default:
      return error.code === 'validation_failed' ? { field: 'row', code: 'invalid' } : undefined;
  }
}

/** The items of the catalogue with these codes, archived ones included, by code. */
export async function itemsBySku(
  tx: RequestTx,
  skus: readonly string[],
): Promise<Map<string, ExistingItem>> {
  const found = new Map<string, ExistingItem>();
  const unique = [...new Set(skus)];
  for (let start = 0; start < unique.length; start += CHUNK) {
    const rows = await tx
      .select()
      .from(schema.items)
      .where(inArray(schema.items.sku, unique.slice(start, start + CHUNK)));
    const undone = await archivedByUndo(
      tx,
      rows.flatMap((row) => (row.archivedAt === null ? [] : [row.id])),
    );
    for (const row of rows) found.set(row.sku, { ...row, archivedByUndo: undone.has(row.id) });
  }
  return found;
}

/** The code of the item holding each of these barcodes. */
export async function skusByBarcode(
  tx: RequestTx,
  barcodes: readonly string[],
): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const unique = [...new Set(barcodes)];
  for (let start = 0; start < unique.length; start += CHUNK) {
    const rows = await tx
      .select({ sku: schema.items.sku, barcode: schema.items.barcode })
      .from(schema.items)
      .where(inArray(schema.items.barcode, unique.slice(start, start + CHUNK)));
    for (const row of rows) if (row.barcode !== null) found.set(row.barcode, row.sku);
  }
  return found;
}

/**
 * Commits one row of an items file in the row's own savepoint (phase3 §6.1): the item with the
 * row's code is found again and locked, and the row runs `catalogue.item.update` over it, or
 * `catalogue.item.create` for a new code, as the caller, each with its own guard, audit row and
 * event. An item the undo of an earlier file took out of sale is put back first
 * (`catalogue.item.restore`), and is this row's own: its job's undo takes it out again. Answers the
 * item a row added, or none for an item changed. A row the catalogue no longer takes throws
 * `ItemRowRefused` with its finding, so the savepoint takes back anything it did.
 */
export async function commitItemRow(
  ctx: CommandContext,
  tx: RequestTx,
  row: BatchRow,
): Promise<{ id: string | null }> {
  const input: ItemImportRow = ItemImportRowInput.parse(row.input);
  const [item] = await tx
    .select()
    .from(schema.items)
    .where(eq(schema.items.sku, input.sku))
    .limit(1)
    .for('update');
  const existing: ExistingItem | undefined =
    item === undefined
      ? undefined
      : {
          ...item,
          archivedByUndo:
            item.archivedAt !== null && (await archivedByUndo(tx, [item.id])).has(item.id),
        };
  const plan = planItemRow(input, existing);
  if (plan.kind === 'refused') {
    throw new ItemRowRefused(plan.errors[0] ?? { field: 'row', code: 'invalid' });
  }
  // No idempotency key: the row finds its item by code again, so running it twice changes nothing
  // more, and each key would cost two statements a row.
  const options = { tx, inImportBatch: true };
  try {
    if (plan.kind === 'create') {
      const made = await ctx.run(createItem, plan.input, options);
      return { id: made.id };
    }
    if (plan.kind === 'restore') {
      await ctx.run(restoreItem, { itemId: plan.input.itemId }, options);
    }
    await ctx.run(updateItem, plan.input, options);
    return { id: plan.kind === 'restore' ? plan.input.itemId : null };
  } catch (error) {
    const finding = refusalOf(error);
    if (finding === undefined) throw error;
    throw new ItemRowRefused(finding);
  }
}
