import {
  DealerOutstandingDto,
  DealerTermsAsRead,
  DealerTermsDto,
  DomainError,
  newId,
  RecordDealerOutstandingInput,
  SetDealerTermsInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { assertAsRead } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { istCalendarDate } from '../../numbering/financial-year';
import { lockDealerCredit } from './order-shared';

/**
 * The dealer in the company, as the caller reads it: a live customer of type dealer related to
 * the company of the request. `account_missing` otherwise, or `dealer_terms_not_dealer` for a
 * customer who is not a dealer.
 */
async function requireDealer(
  ctx: CommandContext,
  entityId: number,
  accountId: string,
): Promise<void> {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
  const a = schema.accounts;
  const ae = schema.accountEntities;
  const [row] = await ctx.tx
    .select({ type: a.type })
    .from(ae)
    .innerJoin(a, eq(a.id, ae.accountId))
    .where(and(eq(ae.accountId, accountId), eq(ae.entityId, entityId), isNull(a.archivedAt)))
    .limit(1);
  if (!row) {
    throw new DomainError('not_found', `account ${accountId} is not visible`, {
      reason: 'account_missing',
    });
  }
  if (row.type !== 'dealer') {
    throw new DomainError('validation_failed', 'credit terms are for dealers', {
      reason: 'credit_not_dealer',
    });
  }
}

/** The dealer's terms that count now in the company: the newest entry, and who made it. */
async function currentTerms(ctx: CommandContext, entityId: number, accountId: string) {
  const dt = schema.dealerTerms;
  const [last] = await ctx.tx
    .select()
    .from(dt)
    .where(and(eq(dt.entityId, entityId), eq(dt.accountId, accountId)))
    .orderBy(desc(dt.createdAt), desc(dt.id))
    .limit(1);
  return last;
}

/** Keeps a new entry of a dealer's terms, which counts from now on; the earlier ones stay. */
async function enterTerms(
  ctx: CommandContext,
  terms: {
    entityId: number;
    accountId: string;
    creditLimit: string | null;
    creditDays: number | null;
  },
): Promise<string> {
  const id = newId();
  await ctx.tx.insert(schema.dealerTerms).values({ id, ...terms, createdBy: ctx.principal.id });
  const { entityId, ...after } = terms;
  ctx.audit({ aggregateType: 'dealer_terms', aggregateId: id, entityId, after });
  return id;
}

/**
 * The credit days the Executive gives a dealer who has none, as they release a held order
 * (`sales.credit.release`): the order is paid by them, and they stand as the dealer's own from now
 * on. Refused with `credit_days_missing` where they are not given. Asked under the dealer's lock.
 */
export async function giveCreditDays(
  ctx: CommandContext,
  { entityId, accountId }: { entityId: number; accountId: string },
  creditDays: number | undefined,
): Promise<void> {
  const last = await currentTerms(ctx, entityId, accountId);
  if (last?.creditDays != null) return;
  if (creditDays === undefined) {
    throw new DomainError('validation_failed', 'a dealer without credit days is not released', {
      reason: 'credit_days_missing',
      field: 'creditDays',
    });
  }
  const creditLimit = last?.creditLimit ?? null;
  await enterTerms(ctx, { entityId, accountId, creditLimit, creditDays });
}

/**
 * `sales.dealer_terms.set` (docs/03-roadmap-appendix/phase1.md §8.3, workshop SALE-4): Accounts enter a
 * dealer's credit limit and credit days in one company. Each entry is kept (append-only) and the
 * newest counts; a limit left empty means none is set, which holds the dealer's orders (SAL-07).
 * The figures are the client's: nothing is filled in for them. The form sends the terms it opened
 * with (`seen`), since it saves both. People only.
 */
export const setDealerTerms = defineCommand({
  name: 'sales.dealer_terms.set',
  permission: 'sales.credit.write',
  minScope: 'entity',
  peopleOnly: true,
  input: SetDealerTermsInput,
  output: DealerTermsDto,
  auditFields: ['creditLimit', 'creditDays'],
  async handler(ctx, input) {
    await requireDealer(ctx, input.entityId, input.accountId);
    await lockDealerCredit(ctx, input.entityId, input.accountId);
    const last = await currentTerms(ctx, input.entityId, input.accountId);
    await assertAsRead(ctx, {
      seen: input.seen,
      now: { creditLimit: last?.creditLimit ?? null, creditDays: last?.creditDays ?? null },
      dto: DealerTermsAsRead,
      by: { id: last?.createdBy, at: last?.createdAt },
    });
    const id = await enterTerms(ctx, {
      entityId: input.entityId,
      accountId: input.accountId,
      creditLimit: input.creditLimit,
      creditDays: input.creditDays,
    });
    return {
      id,
      accountId: input.accountId,
      entityId: input.entityId,
      creditLimit: input.creditLimit,
      creditDays: input.creditDays,
      enteredAt: ctx.now.toISOString(),
      enteredByName: null,
    };
  },
});

/**
 * `sales.dealer_outstanding.record` (docs/03-roadmap-appendix/phase1.md §8.3, workshop SALE-6): Accounts enter
 * what a dealer owes in one company as of a date, with the oldest unpaid invoice and its date,
 * until the Tally sync brings it (Phase 5). Append-only; the entry with the newest date counts. A
 * date after today is refused, and so is any entry for a dealer whose ledger the company's synced
 * Tally books hold, whose outstanding is Tally's (TC3, question 11 (a): `outstanding_from_tally`).
 * People only.
 */
export const recordDealerOutstanding = defineCommand({
  name: 'sales.dealer_outstanding.record',
  permission: 'sales.credit.write',
  minScope: 'entity',
  peopleOnly: true,
  input: RecordDealerOutstandingInput,
  output: DealerOutstandingDto,
  auditFields: ['outstanding', 'oldestUnpaidInvoiceDate', 'oldestUnpaidInvoiceNo', 'asOf'],
  async handler(ctx: CommandContext, input) {
    await requireDealer(ctx, input.entityId, input.accountId);
    // TC3: a dealer whose ledger the company's synced Tally books hold takes Tally's figure
    // (question 11 (a)); a dealer Tally has no ledger for keeps the entry made here.
    const [fromTally] = (await ctx.tx.execute(
      sql`select app.dealer_outstanding_from_tally(${input.entityId}::smallint,
                                                   ${input.accountId}::uuid) as found`,
    )) as unknown as { found: boolean }[];
    if (fromTally?.found === true) {
      throw new DomainError('conflict', "the dealer's outstanding comes from Tally", {
        reason: 'outstanding_from_tally',
      });
    }
    if (input.asOf > istCalendarDate(ctx.now)) {
      throw new DomainError('validation_failed', 'the outstanding is dated after today', {
        reason: 'outstanding_date_future',
      });
    }
    await lockDealerCredit(ctx, input.entityId, input.accountId);
    const id = newId();
    await ctx.tx.insert(schema.dealerOutstanding).values({
      id,
      entityId: input.entityId,
      accountId: input.accountId,
      outstanding: input.outstanding,
      oldestUnpaidInvoiceDate: input.oldestUnpaidInvoiceDate,
      oldestUnpaidInvoiceNo: input.oldestUnpaidInvoiceNo,
      asOf: input.asOf,
      enteredBy: ctx.principal.id,
    });
    ctx.audit({
      aggregateType: 'dealer_outstanding',
      aggregateId: id,
      entityId: input.entityId,
      after: {
        accountId: input.accountId,
        outstanding: input.outstanding,
        oldestUnpaidInvoiceDate: input.oldestUnpaidInvoiceDate,
        oldestUnpaidInvoiceNo: input.oldestUnpaidInvoiceNo,
        asOf: input.asOf,
      },
    });
    return {
      id,
      accountId: input.accountId,
      entityId: input.entityId,
      outstanding: input.outstanding,
      oldestUnpaidInvoiceDate: input.oldestUnpaidInvoiceDate,
      oldestUnpaidInvoiceNo: input.oldestUnpaidInvoiceNo,
      asOf: input.asOf,
      enteredAt: ctx.now.toISOString(),
      enteredByName: null,
    };
  },
});
