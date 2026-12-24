import {
  CALL_SUMMARY_HOLD_OUTCOMES,
  CALL_SUMMARY_HOLD_SECONDS,
  DomainError,
  HoldCallSummaryDto,
  HoldCallSummaryInput,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { assertEntityInScope } from '../imports/shared';

/**
 * `calls.summary.hold` (the platform's `calls.process`): one summary run holds a completed call
 * while it pays for its transcription and summary, through `app.hold_call_summary()`, and lets go
 * at its end, so a redelivery and a person's try-again at the same moment never both pay. A hold
 * ends by itself after `CALL_SUMMARY_HOLD_SECONDS`. It is the platform's own bookkeeping, so it
 * writes no audit row.
 */
export const holdCallSummary = defineCommand({
  name: 'calls.summary.hold',
  permission: 'calls.process',
  minScope: 'entity',
  input: HoldCallSummaryInput,
  output: HoldCallSummaryDto,
  auditFields: [],
  auditWhen: 'changed',
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const seconds = input.hold ? CALL_SUMMARY_HOLD_SECONDS : 0;
    const [row] = (await ctx.tx.execute(sql`
      select app.hold_call_summary(${input.entityId}::smallint, ${input.providerCallId}::uuid,
                                   ${input.claimId}::uuid, ${seconds}::integer) as outcome`)) as unknown as {
      outcome: string;
    }[];
    const outcome = CALL_SUMMARY_HOLD_OUTCOMES.find((o) => o === row?.outcome);
    if (outcome === undefined) {
      throw new DomainError('internal', 'the summary hold answered no outcome');
    }
    return { providerCallId: input.providerCallId, outcome };
  },
});
