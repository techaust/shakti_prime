import type { CallTranscriptStateDto } from '@shakti/contracts';
import { CALL_TRANSCRIPT_FAILURE_VALUES } from '../../screens/contract-values';
import { isOneOf } from '../../screens/customers';

/** What a call's timeline row says of its transcript (`callTranscriptStates`), if anything. */
export function transcriptStateOf(
  payload: Readonly<Record<string, unknown>>,
): CallTranscriptStateDto | undefined {
  const {
    transcriptState: state,
    transcriptCompany: entityId,
    transcriptFailure: failure,
    transcriptCanRetry: canRetry,
  } = payload;
  if (typeof entityId !== 'number') return undefined;
  if (state === 'requested') return { state, entityId };
  return state === 'failed' &&
    typeof failure === 'string' &&
    isOneOf(CALL_TRANSCRIPT_FAILURE_VALUES, failure) &&
    typeof canRetry === 'boolean'
    ? { state, entityId, failure, canRetry }
    : undefined;
}
