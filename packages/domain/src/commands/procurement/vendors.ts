import {
  ArchiveVendorInput,
  CreateVendorInput,
  DomainError,
  newId,
  UpdateVendorInput,
  VendorAsRead,
  VendorDto,
  type VendorAddress,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { eq } from 'drizzle-orm';
import { assertAsRead, lastChangeOf } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { toVendorDto } from '../../queries/procurement/vendor-read';
import { eventEntity } from '../catalogue/shared';

/**
 * The group's vendor master (docs/03-roadmap-appendix/phase3.md §6.3, question 6 (a)): one list
 * for every company, so any holder of `procurement.po.write` adds or edits a vendor, audited. No
 * agent runs these commands, and none of them reads or writes a rate.
 */

type VendorRow = typeof schema.vendors.$inferSelect;

/** Every field a vendor's audit rows may carry. */
export const VENDOR_AUDIT_FIELDS = [
  'vendorName',
  'gstin',
  'stateCode',
  'pan',
  'address',
  'paymentTermsDays',
  'leadTimeDays',
  'isActive',
  'note',
  // J6: a supplier or a contractor.
  'vendorKind',
] as const;

/** The address on one line, as the Activity log shows it. */
function addressLine(address: VendorAddress): string | null {
  const parts = [address.line1, address.line2, address.city, address.pin].filter(
    (p): p is string => p !== undefined,
  );
  return parts.length === 0 ? null : parts.join(', ');
}

/** The audited form of a vendor: what a person edits, never an id or a date. */
function auditedVendor(row: VendorRow) {
  return {
    vendorName: row.name,
    gstin: row.gstin,
    stateCode: row.stateCode,
    pan: row.pan,
    address: addressLine(toVendorDto(row).address),
    paymentTermsDays: row.paymentTermsDays,
    leadTimeDays: row.leadTimeDays,
    isActive: row.isActive,
    note: row.notes,
    vendorKind: row.kind,
  };
}

/**
 * The vendor, locked for a change, or `vendor_missing`; an archived one answers `vendor_archived`
 * unless `archivedToo`.
 */
export async function lockVendor(
  ctx: CommandContext,
  vendorId: string,
  options: { archivedToo?: boolean; undoneToo?: boolean } = {},
): Promise<VendorRow> {
  const [row] = await ctx.tx
    .select()
    .from(schema.vendors)
    .where(eq(schema.vendors.id, vendorId))
    .limit(1)
    .for('update');
  if (!row) {
    throw new DomainError('not_found', `vendor ${vendorId} is not readable`, {
      reason: 'vendor_missing',
    });
  }
  const undone = row.archivedByImport !== null && options.undoneToo === true;
  if (!row.isActive && options.archivedToo !== true && !undone) {
    throw new DomainError('conflict', `vendor ${vendorId} is archived`, {
      reason: 'vendor_archived',
    });
  }
  return row;
}

/** `procurement.vendor.create`: a vendor of the group. */
export const createVendor = defineCommand({
  name: 'procurement.vendor.create',
  permission: 'procurement.po.write',
  minScope: 'entity',
  peopleOnly: true,
  input: CreateVendorInput,
  output: VendorDto,
  auditFields: VENDOR_AUDIT_FIELDS,
  constraintReasons: { vendors_gstin_unique: 'vendor_gstin_taken' },
  async handler(ctx, input) {
    const [row] = await ctx.tx
      .insert(schema.vendors)
      .values({
        id: newId(),
        name: input.name,
        gstin: input.gstin ?? null,
        stateCode: input.stateCode ?? null,
        pan: input.pan ?? null,
        addressJson: input.address,
        paymentTermsDays: input.paymentTermsDays ?? null,
        leadTimeDays: input.leadTimeDays ?? null,
        notes: input.notes ?? null,
        kind: input.kind,
        createdBy: ctx.principal.id,
      })
      .returning();
    if (!row) throw new DomainError('internal', 'vendor insert returned no row');
    ctx.audit({
      aggregateType: 'vendor',
      aggregateId: row.id,
      entityId: null,
      before: null,
      after: auditedVendor(row),
    });
    ctx.emit({
      type: 'procurement.vendor.created',
      entityId: eventEntity(ctx),
      aggregateType: 'vendor',
      aggregateId: row.id,
      payload: {},
    });
    return toVendorDto(row);
  },
});

/**
 * `procurement.vendor.update`: every field of an active vendor, as the vendor sheet sends it. A
 * GSTIN that is left out stays as it is recorded, and so do the state and the PAN that go with it.
 */
export const updateVendor = defineCommand({
  name: 'procurement.vendor.update',
  permission: 'procurement.po.write',
  minScope: 'entity',
  peopleOnly: true,
  input: UpdateVendorInput,
  output: VendorDto,
  auditFields: VENDOR_AUDIT_FIELDS,
  // The note and the address are people's own words: those the form opened with stay out of the trail.
  auditInput: (input) => ({ ...input, seen: undefined }),
  constraintReasons: { vendors_gstin_unique: 'vendor_gstin_taken' },
  async handler(ctx, input) {
    const before = await lockVendor(ctx, input.vendorId);
    if (input.seen !== undefined) {
      await assertAsRead(ctx, {
        seen: input.seen,
        now: { ...toVendorDto(before) },
        dto: VendorAsRead,
        by: lastChangeOf([before]),
      });
    }
    const { gstin, stateCode, pan } =
      input.gstin === undefined && before.gstin !== null ? before : input;
    const [row] = await ctx.tx
      .update(schema.vendors)
      .set({
        name: input.name,
        gstin: gstin ?? null,
        stateCode: stateCode ?? null,
        pan: pan ?? null,
        addressJson: input.address,
        paymentTermsDays: input.paymentTermsDays ?? null,
        leadTimeDays: input.leadTimeDays ?? null,
        notes: input.notes ?? null,
        // A sheet that leaves the kind out keeps it.
        kind: input.kind ?? before.kind,
        updatedBy: ctx.principal.id,
      })
      .where(eq(schema.vendors.id, input.vendorId))
      .returning();
    if (!row) throw new DomainError('internal', 'vendor update returned no row');
    ctx.audit({
      aggregateType: 'vendor',
      aggregateId: row.id,
      entityId: null,
      before: auditedVendor(before),
      after: auditedVendor(row),
    });
    ctx.emit({
      type: 'procurement.vendor.updated',
      entityId: eventEntity(ctx),
      aggregateType: 'vendor',
      aggregateId: row.id,
      payload: { part: 'details' },
    });
    return toVendorDto(row);
  },
});

/**
 * `procurement.vendor.archive`: the vendor leaves the active list. Its quotes, people and items
 * stay on record and readable; archiving withdraws no quote. A vendor the undo of an import
 * archived may be archived by a person as well: it is then the person's word, and no later file
 * brings it back.
 */
export const archiveVendor = defineCommand({
  name: 'procurement.vendor.archive',
  permission: 'procurement.po.write',
  minScope: 'entity',
  peopleOnly: true,
  input: ArchiveVendorInput,
  output: VendorDto,
  auditFields: ['isActive'],
  async handler(ctx, input) {
    const before = await lockVendor(ctx, input.vendorId, { undoneToo: true });
    const [row] = await ctx.tx
      .update(schema.vendors)
      .set({ isActive: false, archivedByImport: null, updatedBy: ctx.principal.id })
      .where(eq(schema.vendors.id, input.vendorId))
      .returning();
    if (!row) throw new DomainError('internal', 'vendor archive returned no row');
    ctx.audit({
      aggregateType: 'vendor',
      aggregateId: row.id,
      entityId: null,
      before: { isActive: before.isActive },
      after: { isActive: false },
    });
    ctx.emit({
      type: 'procurement.vendor.archived',
      entityId: eventEntity(ctx),
      aggregateType: 'vendor',
      aggregateId: row.id,
      payload: {},
    });
    return toVendorDto(row);
  },
});
