import {
  DomainError,
  RecordTranscriptFailureDto,
  RecordTranscriptFailureInput,
  TRANSCRIPT_FAILURE_OUTCOMES,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { assertEntityInScope } from '../imports/shared';

/**
 * `calls.transcript.record_failure` (the platform's `calls.process`): a completed call's recording
 * could not be turned into text, and why, as a code (never the speech service's own message),
 * through `app.record_transcript_failure()`. Kept only while the call has no transcript, so a late
 * failure never hides one; the same failure again changes nothing. Read with the call by whoever
 * reads the lead.
 */
export const recordTranscriptFailure = defineCommand({
  name: 'calls.transcript.record_failure',
  permission: 'calls.process',
  minScope: 'entity',
  input: RecordTranscriptFailureInput,
  output: RecordTranscriptFailureDto,
  auditFields: ['transcriptFailure'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const [row] = (await ctx.tx.execute(sql`
      select app.record_transcript_failure(${input.entityId}::smallint, ${input.providerCallId}::uuid,
                                           ${input.failure}::text) as outcome`)) as unknown as {
      outcome: string;
    }[];
    const outcome = TRANSCRIPT_FAILURE_OUTCOMES.find((o) => o === row?.outcome);
    if (outcome === undefined) {
      throw new DomainError('internal', 'the transcript failure answered no outcome');
    }
    if (outcome === 'recorded') {
      ctx.audit({
        aggregateType: 'provider_call',
        aggregateId: input.providerCallId,
        entityId: input.entityId,
        after: { transcriptFailure: input.failure },
      });
    }
    return { providerCallId: input.providerCallId, outcome };
  },
});
