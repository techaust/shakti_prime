import {
  CallTranscriptFailureSchema,
  FINAL_TRANSCRIPT_FAILURES,
  type CallTranscriptFailure,
  type CallTranscriptStateDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, inArray, isNotNull, isNull, or } from 'drizzle-orm';

/** Whether asking again can change a failure (`app.retry_call_transcript()` refuses the rest). */
export function transcriptMayRetry(failure: CallTranscriptFailure): boolean {
  return !(FINAL_TRANSCRIPT_FAILURES as readonly CallTranscriptFailure[]).includes(failure);
}

/**
 * Of the provider calls named (a timeline page's, at most 200), those whose transcript failed or
 * was asked for again and is waiting, read under the reader's own policy (`provider_calls_read`,
 * with the call's lead). A call never tried, or with its transcript, is left out.
 */
export async function callTranscriptStates(
  ctx: Pick<RequestContext, 'tx'>,
  providerCallIds: readonly string[],
): Promise<Map<string, CallTranscriptStateDto>> {
  if (providerCallIds.length === 0) return new Map();
  const pc = schema.providerCalls;
  const rows = await ctx.tx
    .select({ id: pc.id, entityId: pc.entityId, failure: pc.transcriptFailure })
    .from(pc)
    .where(
      and(
        inArray(pc.id, [...new Set(providerCallIds)].slice(0, 200)),
        isNull(pc.transcriptFileId),
        or(isNotNull(pc.transcriptFailure), isNotNull(pc.transcriptRequestedAt)),
      ),
    );
  return new Map(
    rows.map((r): [string, CallTranscriptStateDto] => {
      if (r.failure === null) return [r.id, { state: 'requested', entityId: r.entityId }];
      const failure = CallTranscriptFailureSchema.parse(r.failure);
      return [
        r.id,
        { state: 'failed', entityId: r.entityId, failure, canRetry: transcriptMayRetry(failure) },
      ];
    }),
  );
}
