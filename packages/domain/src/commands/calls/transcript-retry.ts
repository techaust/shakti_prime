import { DomainError, RetryCallTranscriptDto, RetryCallTranscriptInput } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { requireEntity } from '../crm/opportunity-shared';

/**
 * `calls.transcript.retry` (`crm.lead.read`, for people only): a person who reads a call asks for
 * its failed transcript again, through `app.retry_call_transcript()`, which checks that their
 * grant covers the call's lead and clears the failure, so a second press finds nothing failed and
 * is never paid for twice. A request lost with its worker counts as failed after an hour
 * (`CALL_TRANSCRIPT_REQUEST_MINUTES`). The summary worker tries again from `calls.transcript.requested`,
 * under the Co-pilot's own switch, coverage and spending limit as for any call.
 */
export const retryCallTranscript = defineCommand({
  name: 'calls.transcript.retry',
  permission: 'crm.lead.read',
  minScope: 'own',
  peopleOnly: true,
  input: RetryCallTranscriptInput,
  output: RetryCallTranscriptDto,
  auditFields: ['transcriptRetried'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const [row] = (await ctx.tx.execute(sql`
      select app.retry_call_transcript(${input.entityId}::smallint,
                                       ${input.providerCallId}::uuid) as outcome`)) as unknown as {
      outcome: string;
    }[];
    switch (row?.outcome) {
      case 'requested':
        break;
      case 'missing':
        throw new DomainError('not_found', `provider call ${input.providerCallId} is not visible`, {
          reason: 'provider_call_missing',
        });
      case 'not_failed':
        throw new DomainError('conflict', 'the call has no failed transcript', {
          reason: 'call_transcript_not_failed',
        });
      case 'final':
        throw new DomainError('conflict', 'the recording itself cannot be transcribed', {
          reason: 'call_transcript_final',
        });
      case 'recording_gone':
        throw new DomainError('conflict', 'the call recording is no longer kept', {
          reason: 'call_recording_gone',
        });
      default:
        throw new DomainError('internal', 'the transcript retry answered no outcome');
    }
    ctx.audit({
      aggregateType: 'provider_call',
      aggregateId: input.providerCallId,
      entityId: input.entityId,
      after: { transcriptRetried: true },
    });
    ctx.emit({
      type: 'calls.transcript.requested',
      entityId: input.entityId,
      aggregateType: 'provider_call',
      aggregateId: input.providerCallId,
      payload: { requestedById: ctx.principal.id },
    });
    return { providerCallId: input.providerCallId, requestedAt: ctx.now.toISOString() };
  },
});
