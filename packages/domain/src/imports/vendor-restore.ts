import { VendorAddressSchema, VendorContactInput, type VendorContactDto } from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { CommandContext } from '../command/context';
import { setVendorContacts } from '../commands/procurement/vendor-links';
import { updateVendor } from '../commands/procurement/vendors';
import { readContacts } from '../queries/procurement/vendor-read';

/**
 * What a rollback restores of a vendor a row updated (`import_rows.undo_json`, review M5): the
 * vendor as it was, the person the row added, and the time of the row's change, so a vendor someone
 * changed since is kept as it is.
 */
export const VendorUndo = z
  .object({
    before: z.object({
      name: z.string(),
      gstin: z.string().nullable(),
      pan: z.string().nullable(),
      address: VendorAddressSchema,
      paymentTermsDays: z.number().int().nullable(),
      leadTimeDays: z.number().int().nullable(),
      notes: z.string().nullable(),
    }),
    /** The person the row added to the vendor's people; null when it added none. */
    added: VendorContactInput.nullable(),
    changedAt: z.string(),
  })
  .strict();
export type VendorUndo = z.infer<typeof VendorUndo>;

const samePerson = (one: VendorContactDto, added: VendorContactInput): boolean =>
  one.name === added.name &&
  one.role === (added.role ?? null) &&
  one.phone === (added.phone ?? null) &&
  one.email === (added.email ?? null);

/**
 * Restores the vendors a job's rows updated (review M5), each through the vendor commands: its
 * details as they were and, when the row added a person, its people without that one. The people a
 * colleague wrote since stay, and so does the row's own once somebody changed what it says. A
 * vendor changed since the row's change, or archived, is kept as it is. Answers how many were
 * restored, and the rows of which something was kept.
 */
export async function restoreVendorUpdates(
  ctx: CommandContext,
  tx: RequestTx,
  jobId: string,
): Promise<{ restored: number; keptRows: number[] }> {
  const r = schema.importRows;
  const rows = await tx
    .select({ rowNo: r.rowNo, createdId: r.createdId, undo: r.undoJson })
    .from(r)
    .where(and(eq(r.jobId, jobId), eq(r.state, 'committed'), eq(r.createdType, 'vendor_update')));
  let restored = 0;
  const keptRows: number[] = [];
  const nested = { tx, auditedByCaller: true };
  for (const row of rows) {
    const parsed = VendorUndo.safeParse(row.undo);
    if (row.createdId === null || !parsed.success) {
      keptRows.push(row.rowNo);
      continue;
    }
    const undo = parsed.data;
    const [current] = await tx
      .select({ isActive: schema.vendors.isActive, updatedAt: schema.vendors.updatedAt })
      .from(schema.vendors)
      .where(eq(schema.vendors.id, row.createdId))
      .limit(1);
    if (!current?.isActive || current.updatedAt.toISOString() !== undo.changedAt) {
      keptRows.push(row.rowNo);
      continue;
    }
    const before = { vendorId: row.createdId, ...undo.before };
    await ctx.run(updateVendor, before, nested);
    restored += 1;
    const { added } = undo;
    if (added === null) continue;
    const people = await readContacts(tx, row.createdId);
    const others = people.filter((one) => !samePerson(one, added));
    if (others.length < people.length) {
      const contacts = others.map(({ name, role, phone, email }) => ({ name, role, phone, email }));
      await ctx.run(setVendorContacts, { vendorId: row.createdId, contacts }, nested);
    } else if (people.some((one) => one.name.toLowerCase() === added.name.toLowerCase())) {
      keptRows.push(row.rowNo);
    }
  }
  return { restored, keptRows };
}
