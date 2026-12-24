import { DomainError, EntityDto, UpdateEntityInput, type BankDetails } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { eq, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import type { FieldEnvelope } from '../../privacy/field-cipher';
import {
  openBankDetails,
  readSealedBankDetails,
  sealBankDetails,
} from '../../queries/org/bank-details';
import { ENTITY_COLUMNS, toEntityDto } from '../../queries/org/entity-dto';

/** The fields the command may change, in the order the audit row and the event list them. */
const EDITABLE = [
  'brandName',
  'upiId',
  'gstin',
  'stateCode',
  'addressLine1',
  'addressLine2',
  'city',
  'pin',
  'phone',
  'email',
  'website',
] as const;

type Changed = (typeof EDITABLE)[number] | 'bankDetails';

/** The parts of a bank account, as the audit names them. */
const BANK_PARTS = {
  bankName: 'bank_name',
  accountNumber: 'account_number',
  ifsc: 'ifsc',
  branch: 'branch',
} as const satisfies Record<keyof BankDetails, string>;

/** The parts that differ between two accounts; every part where one of them is not known. */
function changedParts(before: BankDetails | null, after: BankDetails | null): string[] {
  return (Object.keys(BANK_PARTS) as (keyof BankDetails)[])
    .filter((part) => before === null || after === null || before[part] !== after[part])
    .map((part) => BANK_PARTS[part]);
}

/**
 * The account recorded before this change, for the audit row only: whether there was one, and the
 * account itself to compare with. A sealed value that no longer opens (another key, a damaged
 * value) counts as wholly changed, so a broken account can still be replaced.
 */
async function bankBefore(
  ctx: CommandContext,
  entityId: number,
): Promise<{ recorded: boolean; details: BankDetails | null }> {
  const sealed = await readSealedBankDetails(ctx, entityId);
  if (sealed === null || ctx.fieldCipher === undefined) {
    return { recorded: sealed !== null, details: null };
  }
  try {
    return {
      recorded: true,
      details: await openBankDetails(ctx.fieldCipher, entityId, sealed),
    };
  } catch {
    return { recorded: true, details: null };
  }
}

/**
 * Refuses a GSTIN another company of the group has, and names that company: each company files
 * under its own. The request sees the companies it is for, so a definer looks at all of them; two
 * companies given one at the same moment meet `entities_gstin_unique`.
 */
async function assertGstinFree(ctx: CommandContext, entityId: number, gstin: string) {
  const [holder] = (await ctx.tx.execute(
    sql`select app.company_with_gstin(${gstin}, ${entityId}::smallint) as name`,
  )) as unknown as { name: string | null }[];
  if (holder?.name == null) return;
  throw new DomainError('conflict', 'another company of the group has this GSTIN', {
    reason: 'gstin_taken',
    field: 'gstin',
    heldBy: holder.name,
  });
}

/**
 * `org.entity.update`: an Executive changes the brand name, UPI id, GSTIN, registered address,
 * phone, email, website or bank account of an entity in scope (workshop pack SALE-2, docs/03-roadmap-appendix/phase1.md §6.4). The GSTIN
 * must start with the company's GST state code, checked against the stored value of whichever of
 * the two this call leaves alone, and must not be another company's. The bank account is sealed by
 * the runtime's field cipher before it is stored (`integration_unavailable` without one) and is
 * audited as the parts of it that changed, by name and never by value: a new branch or IFSC under
 * the same last digits shows too. RLS hides entities outside the request scope, so the command answers `not_found`
 * there rather than confirming the entity exists.
 */
export const updateEntity = defineCommand({
  name: 'org.entity.update',
  permission: 'admin.entities.write',
  minScope: 'all',
  input: UpdateEntityInput,
  output: EntityDto,
  auditFields: [...EDITABLE, 'bankRecorded', 'bankParts'],
  constraintReasons: { entities_gstin_unique: 'gstin_taken' },
  unmaskedFields: [
    // A bank account number is a long number by design; it is sealed whole by the field cipher.
    'bankDetails.accountNumber',
    // A UPI id is often a number before the `@`, printed on documents for payment as it is.
    'upiId',
  ],
  // Nothing of the account reaches the audit row: only that one was given or taken away.
  auditInput: ({ bankDetails, ...rest }) =>
    bankDetails === undefined ? rest : { ...rest, bankRecorded: bankDetails !== null },
  async handler(ctx, input) {
    const patch: Partial<Pick<typeof schema.entities.$inferInsert, (typeof EDITABLE)[number]>> = {};
    for (const field of EDITABLE) {
      const value = input[field];
      if (value !== undefined) Object.assign(patch, { [field]: value });
    }
    const fields: Changed[] = EDITABLE.filter((f) => f in patch);
    const bankChanged = input.bankDetails !== undefined;
    if (bankChanged) fields.push('bankDetails');
    if (fields.length === 0) {
      throw new DomainError('validation_failed', 'nothing to update', { entityId: input.entityId });
    }

    // Sealed before any row is locked: the key service is a network call.
    let sealed: FieldEnvelope | null | undefined;
    if (input.bankDetails !== undefined && input.bankDetails !== null) {
      if (ctx.fieldCipher === undefined) {
        throw new DomainError('integration_unavailable', 'no field cipher on this runtime');
      }
      sealed = await sealBankDetails(ctx.fieldCipher, input.entityId, input.bankDetails);
    } else if (input.bankDetails === null) {
      sealed = null;
    }
    // The account it replaces is opened for the audit row before the lock too, for the same
    // reason; it feeds only the audit row, and an Executive's edit of the same company racing this
    // one is rare enough that a before value read a moment early is acceptable. A company outside
    // the request is left to the select below, which answers `not_found`.
    const bank =
      bankChanged && ctx.entityIds.includes(input.entityId)
        ? await bankBefore(ctx, input.entityId)
        : undefined;

    const e = schema.entities;
    const [before] = await ctx.tx
      .select(ENTITY_COLUMNS)
      .from(e)
      .where(eq(e.id, input.entityId))
      .limit(1)
      .for('update');
    if (!before) {
      throw new DomainError('not_found', 'entity not visible in this scope', {
        entityId: input.entityId,
      });
    }
    const gstin = patch.gstin === undefined ? before.gstin : patch.gstin;
    const stateCode = patch.stateCode ?? before.stateCode;
    if (gstin !== null && !gstin.startsWith(stateCode)) {
      throw new DomainError('validation_failed', 'the GSTIN is of another state', {
        reason: 'gstin_state_mismatch',
        issues: [{ path: patch.gstin === undefined ? 'stateCode' : 'gstin', message: 'state' }],
      });
    }
    if (typeof patch.gstin === 'string' && patch.gstin !== before.gstin) {
      await assertGstinFree(ctx, input.entityId, patch.gstin);
    }
    const [row] = await ctx.tx
      .update(e)
      .set({
        ...patch,
        ...(sealed === undefined ? {} : { bankJson: sealed }),
        updatedBy: ctx.principal.id,
      })
      .where(eq(e.id, input.entityId))
      .returning(ENTITY_COLUMNS);
    if (!row) {
      throw new DomainError('not_found', 'entity not visible in this scope', {
        entityId: input.entityId,
      });
    }

    const plain = EDITABLE.filter((f) => f in patch);
    const given = input.bankDetails ?? null;
    ctx.audit({
      aggregateType: 'entity',
      aggregateId: String(row.id),
      entityId: row.id,
      before: {
        ...pick(before, plain),
        ...(bankChanged ? { bankRecorded: bank?.recorded ?? false } : {}),
      },
      after: {
        ...pick(row, plain),
        ...(bankChanged
          ? { bankRecorded: given !== null, bankParts: changedParts(bank?.details ?? null, given) }
          : {}),
      },
    });
    ctx.emit({
      type: 'org.entity.updated',
      entityId: row.id,
      aggregateType: 'entity',
      aggregateId: String(row.id),
      payload: { fields },
    });
    return toEntityDto(row);
  },
});

/** The changed fields only, so the audit row shows what this call touched. */
function pick(source: Readonly<Record<string, unknown>>, keys: readonly string[]) {
  return Object.fromEntries(keys.map((k) => [k, source[k] ?? null]));
}
