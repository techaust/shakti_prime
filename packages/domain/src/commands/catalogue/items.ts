import {
  ArchiveItemInput,
  CreateItemInput,
  DomainError,
  ItemAsRead,
  ItemDetailDto,
  ItemDto,
  newId,
  RestoreItemInput,
  UpdateItemInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, isNotNull, isNull, or } from 'drizzle-orm';
import { assertAsRead } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { assertCatalogueGroupScope, eventEntity } from './shared';
import { toItemDto } from '../../queries/catalogue/item-dto';
import { readItemDetail, readPumpCurve, trimZeros } from '../../queries/catalogue/item-detail';

/** Every field an item's audit rows may carry. */
const ITEM_AUDIT_FIELDS = [
  'sku',
  'itemName',
  'category',
  'hsn',
  'unit',
  'isSerialTracked',
  'isDcr',
  'almmRef',
  'specs',
  'isActive',
  'points',
  'warrantyMonths',
  'supplierWarrantyMonths',
  'barcode',
  'purchaseUnit',
  'purchaseUnitFactor',
  'serialPattern',
  'isStocked',
] as const;

type ItemRow = typeof schema.items.$inferSelect;

/** The audited form of an item: what a person edits, never an id or a date. */
function auditedItem(row: ItemRow) {
  return {
    sku: row.sku,
    itemName: row.name,
    category: row.category,
    hsn: row.hsn,
    unit: row.unit,
    isSerialTracked: row.isSerialTracked,
    isDcr: row.isDcr,
    almmRef: row.almmRef,
    specs: row.specsJson,
    isActive: row.isActive,
    warrantyMonths: row.warrantyMonths,
    supplierWarrantyMonths: row.supplierWarrantyMonths,
    barcode: row.barcode,
    purchaseUnit: row.purchaseUnit,
    purchaseUnitFactor: row.purchaseUnitFactor,
    serialPattern: row.serialPattern,
    isStocked: row.isStocked,
  };
}

/** The stock and warranty columns as the input gives them (C5). */
function stockColumns(input: {
  warrantyMonths: number | null;
  supplierWarrantyMonths: number | null;
  barcode: string | null;
  purchaseUnit: string | null;
  purchaseUnitFactor: string | null;
  serialPattern: string | null;
  isStocked: boolean;
}) {
  return {
    warrantyMonths: input.warrantyMonths,
    supplierWarrantyMonths: input.supplierWarrantyMonths,
    barcode: input.barcode,
    purchaseUnit: input.purchaseUnit,
    purchaseUnitFactor: input.purchaseUnitFactor,
    serialPattern: input.serialPattern,
    isStocked: input.isStocked,
  };
}

/** The unique and check constraints both item commands may meet, as the catalogue's reasons. */
const ITEM_CONSTRAINT_REASONS = {
  items_sku_unique: 'item_sku_taken',
  items_barcode_unique: 'item_barcode_taken',
} as const;

/** An item that is still in the catalogue, locked for the change, or `catalogue_item_missing`. */
async function lockLiveItem(
  ctx: CommandContext,
  itemId: string,
  options: { undoneToo?: boolean } = {},
): Promise<ItemRow> {
  const i = schema.items;
  const live = isNull(i.archivedAt);
  const [row] = await ctx.tx
    .select()
    .from(i)
    .where(
      and(
        eq(i.id, itemId),
        options.undoneToo === true ? or(live, isNotNull(i.archivedByImport)) : live,
      ),
    )
    .limit(1)
    .for('update');
  if (!row) {
    throw new DomainError('not_found', `item ${itemId} is not in the catalogue`, {
      reason: 'catalogue_item_missing',
    });
  }
  return row;
}

/**
 * `catalogue.item.create` (INV-01): an item of the one catalogue every company sells from, with
 * the specifications of its category and its stock and warranty terms (C5). A code already in use
 * answers `item_sku_taken`, a barcode another item has `item_barcode_taken`.
 */
export const createItem = defineCommand({
  name: 'catalogue.item.create',
  permission: 'catalogue.write',
  minScope: 'entity',
  input: CreateItemInput,
  output: ItemDetailDto,
  auditFields: ITEM_AUDIT_FIELDS,
  unmaskedFields: [
    // A stock code may be a barcode's number of twelve digits or more.
    'sku',
    // A supplier's barcode is a number of twelve or thirteen digits by design (UPC, EAN).
    'barcode',
  ],
  constraintReasons: ITEM_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    await assertCatalogueGroupScope(ctx);
    const [row] = await ctx.tx
      .insert(schema.items)
      .values({
        id: newId(),
        sku: input.sku,
        name: input.name,
        category: input.category,
        hsn: input.hsn,
        unit: input.unit,
        isSerialTracked: input.isSerialTracked,
        isDcr: input.isDcr,
        almmRef: input.almmRef ?? null,
        specsJson: input.specs,
        ...stockColumns(input),
        createdBy: ctx.principal.id,
      })
      .returning();
    if (!row) throw new DomainError('internal', 'item insert returned no row');
    ctx.audit({
      aggregateType: 'item',
      aggregateId: row.id,
      entityId: null,
      before: null,
      after: auditedItem(row),
    });
    ctx.emit({
      type: 'catalogue.item.created',
      entityId: eventEntity(ctx),
      aggregateType: 'item',
      aggregateId: row.id,
      payload: { category: input.category },
    });
    return readItemDetail(ctx.tx, row.id);
  },
});

/**
 * `catalogue.item.update`: every editable field of an item still in the catalogue, its stock and
 * warranty terms included. Quotes already made keep what they recorded. A pump that becomes
 * another category keeps no curve. A serial pattern the item's own serials do not fit is refused
 * once serials exist (`serialsOutsidePattern`, called with H1's ledger). A person's form sends the
 * item it opened with (`seen`), since it saves every field of it; an import names what it changes
 * from its file and sends none.
 */
export const updateItem = defineCommand({
  name: 'catalogue.item.update',
  permission: 'catalogue.write',
  minScope: 'entity',
  input: UpdateItemInput,
  output: ItemDetailDto,
  auditFields: ITEM_AUDIT_FIELDS,
  unmaskedFields: [
    // A stock code may be a barcode's number of twelve digits or more.
    'sku',
    // A supplier's barcode is a number of twelve or thirteen digits by design (UPC, EAN).
    'barcode',
    'seen.sku',
    'seen.barcode',
  ],
  constraintReasons: ITEM_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    await assertCatalogueGroupScope(ctx);
    const before = await lockLiveItem(ctx, input.itemId);
    if (input.seen !== undefined) {
      await assertAsRead(ctx, {
        seen: input.seen,
        now: {
          ...before,
          specs: before.specsJson,
          // As its page writes it, so that the notice and the form's box do too.
          purchaseUnitFactor:
            before.purchaseUnitFactor === null ? null : trimZeros(before.purchaseUnitFactor),
        },
        dto: ItemAsRead,
        by: { id: before.updatedBy, at: before.updatedAt },
      });
    }
    const [row] = await ctx.tx
      .update(schema.items)
      .set({
        sku: input.sku,
        name: input.name,
        category: input.category,
        hsn: input.hsn,
        unit: input.unit,
        isSerialTracked: input.isSerialTracked,
        isDcr: input.isDcr,
        almmRef: input.almmRef ?? null,
        specsJson: input.specs,
        ...stockColumns(input),
        updatedBy: ctx.principal.id,
      })
      .where(eq(schema.items.id, input.itemId))
      .returning();
    if (!row) throw new DomainError('internal', 'item update returned no row');
    // A pump that becomes another category keeps no curve; the audit row keeps the one removed.
    let removedCurve: string[][] | undefined;
    if (before.category === 'pump' && row.category !== 'pump') {
      const curve = await readPumpCurve(ctx.tx, row.id);
      if (curve.length > 0) removedCurve = curve.map((p) => [p.flowLph, p.headM]);
      await ctx.tx.delete(schema.pumpCurves).where(eq(schema.pumpCurves.itemId, row.id));
    }
    ctx.audit({
      aggregateType: 'item',
      aggregateId: row.id,
      entityId: null,
      before: { ...auditedItem(before), ...(removedCurve ? { points: removedCurve } : {}) },
      after: { ...auditedItem(row), ...(removedCurve ? { points: [] } : {}) },
    });
    ctx.emit({
      type: 'catalogue.item.updated',
      entityId: eventEntity(ctx),
      aggregateType: 'item',
      aggregateId: row.id,
      payload: { category: input.category },
    });
    return readItemDetail(ctx.tx, row.id);
  },
});

/**
 * `catalogue.item.archive`: the item leaves the catalogue and can no longer be priced, put in a
 * kit or quoted. An item inside a kit still sold answers `item_in_kit`: the kit changes first. An
 * item the undo of an import took out of sale may be taken out by a person as well: it is then the
 * person's word, and no later file brings it back.
 */
export const archiveItem = defineCommand({
  name: 'catalogue.item.archive',
  permission: 'catalogue.write',
  minScope: 'entity',
  input: ArchiveItemInput,
  output: ItemDto,
  auditFields: ['isActive'],
  async handler(ctx, input) {
    await assertCatalogueGroupScope(ctx);
    const before = await lockLiveItem(ctx, input.itemId, { undoneToo: true });
    const [inKit] = await ctx.tx
      .select({ id: schema.kits.id })
      .from(schema.kitComponents)
      .innerJoin(schema.kits, eq(schema.kits.id, schema.kitComponents.kitId))
      .where(and(eq(schema.kitComponents.itemId, input.itemId), isNull(schema.kits.archivedAt)))
      .limit(1);
    if (inKit) {
      throw new DomainError('conflict', 'item is part of a kit still sold', {
        reason: 'item_in_kit',
      });
    }
    const [row] = await ctx.tx
      .update(schema.items)
      .set({
        isActive: false,
        archivedAt: ctx.now,
        archivedByImport: null,
        updatedBy: ctx.principal.id,
      })
      .where(eq(schema.items.id, input.itemId))
      .returning();
    if (!row) throw new DomainError('internal', 'item archive returned no row');
    ctx.audit({
      aggregateType: 'item',
      aggregateId: row.id,
      entityId: null,
      before: { isActive: before.isActive },
      after: { isActive: false },
    });
    ctx.emit({
      type: 'catalogue.item.archived',
      entityId: eventEntity(ctx),
      aggregateType: 'item',
      aggregateId: row.id,
      payload: { category: row.category },
    });
    return toItemDto(row);
  },
});

/**
 * `catalogue.item.restore`: an item the undo of an items file took out of sale is sold again, its
 * code found in a file sent after it. Only an import runs it, for one of its rows, and only on such
 * an item: one a person took out of sale stays out (`catalogue_item_missing`), and no screen brings
 * an item back. The item keeps its id, its prices and its details; the row's own changes follow
 * through `catalogue.item.update`, which announces them.
 */
export const restoreItem = defineCommand({
  name: 'catalogue.item.restore',
  permission: 'catalogue.write',
  minScope: 'entity',
  peopleOnly: true,
  input: RestoreItemInput,
  output: ItemDto,
  auditFields: ['isActive'],
  async handler(ctx, input) {
    await assertCatalogueGroupScope(ctx);
    const i = schema.items;
    const [before] = await ctx.tx
      .select({ id: i.id, isActive: i.isActive, undoneBy: i.archivedByImport })
      .from(i)
      .where(eq(i.id, input.itemId))
      .limit(1)
      .for('update');
    if (before === undefined || before.undoneBy === null) {
      throw new DomainError('not_found', `no undo took item ${input.itemId} out of sale`, {
        reason: 'catalogue_item_missing',
      });
    }
    if (ctx.inImportBatch !== true) {
      throw new DomainError('forbidden', 'an item comes back only through an import of its code');
    }
    const [row] = await ctx.tx
      .update(i)
      .set({
        isActive: true,
        archivedAt: null,
        archivedByImport: null,
        updatedBy: ctx.principal.id,
      })
      .where(eq(i.id, input.itemId))
      .returning();
    if (!row) throw new DomainError('internal', 'item restore returned no row');
    ctx.audit({
      aggregateType: 'item',
      aggregateId: row.id,
      entityId: null,
      before: { isActive: before.isActive },
      after: { isActive: true },
    });
    return toItemDto(row);
  },
});
