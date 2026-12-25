import {
  DomainError,
  VendorImportRowInput,
  type ImportCreatedType,
  type ImportRowErrorDto,
  type VendorImportField,
  type VendorImportMapping,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import type { CommandContext } from '../command/context';
import { setVendorContacts } from '../commands/procurement/vendor-links';
import { createVendor, updateVendor } from '../commands/procurement/vendors';
import { readContacts, toVendorDto } from '../queries/procurement/vendor-read';
import type { BatchRow } from './commit-leads';
import { numberCell } from './number-cell';
import type { VendorUndo } from './vendor-restore';

/**
 * U1: the vendors import kind (docs/03-roadmap-appendix/phase3.md §6.3): a vendor list's rows
 * become vendors of the group, a GSTIN already in the master updating that vendor. Every row is
 * written through `procurement.vendor.create`, `.update` and `.contact.set`, so the importer needs
 * `procurement.po.write` as well as `imports.write`, and the commands' own checks apply.
 */

/** What the preview found for one row of a vendor list. */
export type VendorRowCheck =
  | { state: 'valid'; input: VendorImportRowInput; gstin: string | null; errors: [] }
  | { state: 'invalid'; input: null; gstin: null; errors: ImportRowErrorDto[] };

/** Where an input path points among the fields a file can fill. */
const FIELD_OF_PATH: Readonly<Record<string, VendorImportField>> = {
  'vendor.name': 'vendorName',
  'vendor.gstin': 'gstin',
  'vendor.stateCode': 'gstin',
  'vendor.pan': 'pan',
  'vendor.address.line1': 'addressLine',
  'vendor.address.city': 'city',
  'vendor.address.pin': 'pin',
  'vendor.paymentTermsDays': 'paymentTermsDays',
  'vendor.leadTimeDays': 'leadTimeDays',
  'contact.name': 'personName',
  'contact.role': 'personRole',
  'contact.phone': 'personPhone',
  'contact.email': 'personEmail',
};

/** A whole number of days as a cell gives it; anything else stays text, for the check to refuse. */
function days(value: string | undefined): number | string | undefined {
  if (value === undefined) return undefined;
  const read = numberCell(value);
  return typeof read === 'string' && /^\d{1,3}$/.test(read) ? Number(read) : value;
}

/**
 * Checks one row of a vendor list and answers the vendor it becomes, or its findings, one per
 * field. A person's phone, email or role without their name is refused, since a person is kept
 * by name.
 */
export function checkVendorRow(
  raw: Readonly<Record<string, string>>,
  mapping: VendorImportMapping,
): VendorRowCheck {
  const cell = (field: VendorImportField): string | undefined => {
    const column = mapping.columns[field];
    const value = column === undefined ? '' : (raw[column] ?? '').replace(/\s+/g, ' ').trim();
    return value === '' ? undefined : value;
  };
  const errors = new Map<string, ImportRowErrorDto>();
  const add = (error: ImportRowErrorDto) => {
    if (!errors.has(error.field)) errors.set(error.field, error);
  };

  for (const field of ['paymentTermsDays', 'leadTimeDays'] as const) {
    const read = numberCell(cell(field) ?? '');
    if (typeof read !== 'string') add({ field, ...read });
  }

  const address = {
    ...(cell('addressLine') === undefined ? {} : { line1: cell('addressLine') }),
    ...(cell('city') === undefined ? {} : { city: cell('city') }),
    ...(cell('pin') === undefined ? {} : { pin: cell('pin') }),
  };
  const vendor: Record<string, unknown> = {
    name: cell('vendorName'),
    ...(cell('gstin') === undefined ? {} : { gstin: cell('gstin') }),
    ...(cell('pan') === undefined ? {} : { pan: cell('pan') }),
    address,
    ...(cell('paymentTermsDays') === undefined
      ? {}
      : { paymentTermsDays: days(cell('paymentTermsDays')) }),
    ...(cell('leadTimeDays') === undefined ? {} : { leadTimeDays: days(cell('leadTimeDays')) }),
  };
  const person = {
    name: cell('personName'),
    role: cell('personRole'),
    phone: cell('personPhone'),
    email: cell('personEmail'),
  };
  const hasPerson = Object.values(person).some((v) => v !== undefined);
  const candidate: Record<string, unknown> = {
    vendor,
    ...(hasPerson
      ? {
          contact: Object.fromEntries(
            Object.entries(person).filter(([key, v]) => v !== undefined || key === 'name'),
          ),
        }
      : {}),
  };

  const parsed = VendorImportRowInput.safeParse(candidate);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path.map(String);
      const field =
        FIELD_OF_PATH[path.slice(0, 3).join('.')] ??
        FIELD_OF_PATH[path.slice(0, 2).join('.')] ??
        'row';
      let at: unknown = candidate;
      for (const key of path) at = (at as Record<string, unknown> | undefined)?.[key];
      if (at === undefined) add({ field, code: 'required' });
      else if (field === 'personPhone') add({ field, code: 'phone_invalid' });
      else if (field === 'gstin') add({ field, code: 'gstin_invalid' });
      else if (issue.code === 'too_big' && typeof at === 'string') add({ field, code: 'too_long' });
      else add({ field, code: 'invalid' });
    }
  }
  if (!parsed.success || errors.size > 0) {
    return { state: 'invalid', input: null, gstin: null, errors: [...errors.values()] };
  }
  return {
    state: 'valid',
    input: parsed.data,
    gstin: parsed.data.vendor.gstin ?? null,
    errors: [],
  };
}

/** A vendor of the master with a GSTIN a file names, as the preview and the commit see it. */
export interface KnownVendor {
  id: string;
  isActive: boolean;
  /**
   * Archived by the rollback of an earlier import that added it (review M4): an import of its
   * GSTIN brings it back, where one a person archived is refused.
   */
  archivedByRollback: boolean;
  createdAt: Date | string;
}

/** The vendors of the master with these GSTINs, by GSTIN. */
export async function vendorsByGstin(
  tx: RequestTx,
  gstins: readonly string[],
): Promise<Map<string, KnownVendor>> {
  if (gstins.length === 0) return new Map();
  const rows = (await tx.execute(sql`
    select v.gstin, v.id, v.is_active as "isActive", v.created_at as "createdAt",
           (not v.is_active and v.archived_by_import is not null) as "archivedByRollback"
      from vendors v
     where v.gstin in (select jsonb_array_elements_text(${JSON.stringify([...new Set(gstins)])}::jsonb))`)) as unknown as (KnownVendor & {
    gstin: string;
  })[];
  return new Map(rows.map(({ gstin, ...vendor }) => [gstin, vendor]));
}

/** The refusal of a GSTIN whose vendor a person archived. */
function vendorArchived(): DomainError {
  return new DomainError('conflict', 'the GSTIN is an archived vendor\u2019s', {
    reason: 'vendor_archived',
  });
}

/**
 * Commits one row of a vendor list: a new vendor, or the vendor with the row's GSTIN updated with
 * what the row gives, field by field (a blank cell, an address line among them, keeps what the
 * vendor has), and the row's person added to the vendor's people unless one of that name is there
 * already or the vendor has twenty. A vendor archived by the rollback of an earlier import is
 * brought back; any other archived vendor's GSTIN is refused (`vendor_archived`). An update keeps
 * what the vendor was in the row's `undo_json`, for a rollback to restore. Each change is the
 * command's own, run inside the batch, which writes one summary audit row.
 */
export async function commitVendorRow(
  ctx: CommandContext,
  tx: RequestTx,
  jobId: string,
  row: BatchRow,
): Promise<{ id: string; type: ImportCreatedType }> {
  const input = VendorImportRowInput.parse(row.input);
  const nested = { tx, auditedByCaller: true, inImportBatch: true };
  const v = input.vendor;
  const existing =
    v.gstin === undefined ? undefined : (await vendorsByGstin(tx, [v.gstin])).get(v.gstin);
  if (existing !== undefined && !existing.isActive && !existing.archivedByRollback) {
    throw vendorArchived();
  }

  let vendorId: string;
  let type: ImportCreatedType;
  let undo: VendorUndo | undefined;
  if (existing === undefined) {
    const made = await ctx.run(createVendor, v, nested);
    vendorId = made.id;
    type = 'vendor';
  } else {
    if (!existing.isActive) {
      // Archived by an earlier import's rollback: the job adds it again, and its own rollback
      // archives it again.
      const back = await tx
        .update(schema.vendors)
        .set({ isActive: true, archivedByImport: null, updatedBy: ctx.principal.id })
        .where(and(eq(schema.vendors.id, existing.id), isNotNull(schema.vendors.archivedByImport)))
        .returning({ id: schema.vendors.id });
      // A person archived it meanwhile, so it stays archived.
      if (back.length === 0) throw vendorArchived();
    }
    const [current] = await tx
      .select()
      .from(schema.vendors)
      .where(eq(schema.vendors.id, existing.id))
      .limit(1);
    if (!current) {
      throw new DomainError('not_found', 'vendor is not readable', { reason: 'vendor_missing' });
    }
    const now = toVendorDto(current);
    const changed = {
      vendorId: existing.id,
      name: v.name,
      gstin: v.gstin,
      pan: v.pan ?? now.pan,
      address: { ...now.address, ...v.address },
      paymentTermsDays: v.paymentTermsDays ?? now.paymentTermsDays,
      leadTimeDays: v.leadTimeDays ?? now.leadTimeDays,
      notes: now.notes,
    };
    const updated = await ctx.run(updateVendor, changed, nested);
    vendorId = existing.id;
    if (existing.isActive) {
      type = 'vendor_update';
      undo = {
        before: {
          name: now.name,
          gstin: now.gstin,
          pan: now.pan,
          address: now.address,
          paymentTermsDays: now.paymentTermsDays,
          leadTimeDays: now.leadTimeDays,
          notes: now.notes,
        },
        added: null,
        changedAt: updated.updatedAt,
      };
    } else {
      type = 'vendor';
    }
  }

  const person = input.contact;
  if (person !== undefined) {
    const people = await readContacts(tx, vendorId);
    const known = people.some((p) => p.name.toLowerCase() === person.name.toLowerCase());
    if (!known && people.length < 20) {
      const had = people.map((p) => ({
        name: p.name,
        role: p.role,
        phone: p.phone,
        email: p.email,
      }));
      const contacts = { vendorId, contacts: [...had, person] };
      await ctx.run(setVendorContacts, contacts, nested);
      if (undo !== undefined) undo.added = person;
    }
  }
  if (undo !== undefined) {
    await tx
      .update(schema.importRows)
      .set({ undoJson: undo, updatedBy: ctx.principal.id })
      .where(and(eq(schema.importRows.jobId, jobId), eq(schema.importRows.rowNo, row.rowNo)));
  }
  return { id: vendorId, type };
}
