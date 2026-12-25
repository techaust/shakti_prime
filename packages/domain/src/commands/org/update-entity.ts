import {
  BANK_PARTS,
  BankSeenSchema,
  DomainError,
  EntityDto,
  UpdateEntityInput,
  type BankDetails,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, desc, eq, sql } from 'drizzle-orm';
import { assertAsRead, type ChangedBy } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { canonicalJson } from '../../idempotency/hash';
import type { FieldCipher, FieldEnvelope } from '../../privacy/field-cipher';
import {
  bankFacts,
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

/** The parts that differ between two accounts: every one where one of them is not there. */
function changedParts(before: BankDetails | null, after: BankDetails | null): string[] {
  return (Object.keys(BANK_PARTS) as (keyof BankDetails)[])
    .filter((part) => before?.[part] !== after?.[part])
    .map((part) => BANK_PARTS[part]);
}

/** The sealed account of a company, and what it holds; null when none is recorded. */
interface BankNow {
  sealed: unknown;
  details: BankDetails | null;
}

/**
 * The account as it is recorded, opened. `last` is one opened before: the same sealed value is not
 * opened again, since the key service is a network call. An account that does not open cannot be
 * held to what the form showed, so the change is refused as the form's own reading is.
 */
async function readBank(
  ctx: CommandContext,
  cipher: FieldCipher,
  entityId: number,
  last?: BankNow,
): Promise<BankNow> {
  const sealed = await readSealedBankDetails(ctx, entityId);
  if (sealed === null) return { sealed, details: null };
  if (last !== undefined && canonicalJson(last.sealed) === canonicalJson(sealed)) return last;
  try {
    return { sealed, details: await openBankDetails(cipher, entityId, sealed) };
  } catch (error) {
    throw new DomainError(
      'integration_unavailable',
      'the bank account could not be opened',
      {},
      { cause: error },
    );
  }
}

/**
 * Who changed the bank account last, from the audit trail: the company's own row names whoever
 * changed anything of it, an address too. Nobody is named to a reader who may not read the trail.
 */
async function lastBankChange(ctx: CommandContext, entityId: number): Promise<ChangedBy> {
  const l = schema.auditLogs;
  const [change] = await ctx.tx
    .select({ id: l.actorPrincipalId, at: l.createdAt })
    .from(l)
    .where(
      and(
        eq(l.aggregateType, 'entity'),
        eq(l.aggregateId, String(entityId)),
        eq(l.command, 'org.entity.update'),
        eq(l.outcome, 'ok'),
        sql`${l.afterJson} ? 'bankRecorded'`,
      ),
    )
    .orderBy(desc(l.createdAt))
    .limit(1);
  return change ?? {};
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
 * phone, email, website or bank account of an entity in scope (workshop pack SALE-2,
 * docs/03-roadmap-appendix/phase1.md §6.4). The GSTIN must start with the company's GST state code, checked against the stored value of whichever of
 * the two this call leaves alone, and must not be another company's. The bank account is sealed by
 * the runtime's field cipher before it is stored (`integration_unavailable` without one) and is
 * audited as the parts of it that changed, by name and never by value: a new branch or IFSC under
 * the same last digits shows too. It is held to what its form showed (`seen`), so that an older form
 * never puts back an account that somebody has replaced. RLS hides entities outside the request scope, so the command
 * answers `not_found` there rather than confirming the entity exists.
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
  // Nothing of the account reaches the audit row, nor what the form showed: only that one was given
  // or taken away.
  auditInput: ({ bankDetails, ...rest }) =>
    bankDetails === undefined
      ? rest
      : { ...rest, seen: undefined, bankRecorded: bankDetails !== null },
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
    // The account it replaces is opened before the lock too, for the same reason, and read again
    // under it. A company outside the request is left to the select below, which answers `not_found`.
    const cipher = ctx.fieldCipher;
    const opened =
      bankChanged && cipher !== undefined && ctx.entityIds.includes(input.entityId)
        ? await readBank(ctx, cipher, input.entityId)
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
    let bank: BankNow | undefined;
    if (input.seen !== undefined) {
      if (cipher === undefined) {
        throw new DomainError('integration_unavailable', 'no field cipher on this runtime');
      }
      bank = await readBank(ctx, cipher, input.entityId, opened);
      await assertAsRead(ctx, {
        seen: input.seen,
        now: bankFacts(bank.details),
        dto: BankSeenSchema,
        by: await lastBankChange(ctx, input.entityId),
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
        ...(bankChanged ? { bankRecorded: bank !== undefined && bank.sealed !== null } : {}),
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
