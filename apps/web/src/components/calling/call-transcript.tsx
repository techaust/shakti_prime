'use client';

import type { CallTranscriptFailure, CallTranscriptStateDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { retryCallTranscript } from '../../actions/dialling';
import { CALL_TRANSCRIPT_FAILURE_VALUES } from '../../screens/contract-values';
import { isOneOf } from '../../screens/customers';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';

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

/**
 * On a call's timeline row: why its recording has no transcript, with Try again where trying again
 * can change it (`calls.transcript.retry`, for whoever reads the call), or that one is on its way
 * again. A call with its transcript, or never tried, shows nothing.
 */
export function CallTranscript({
  providerCallId,
  transcript,
}: {
  providerCallId: string;
  transcript: CallTranscriptStateDto;
}) {
  const t = useTranslations('customers.timeline.transcript');
  const retry = useCommand(retryCallTranscript);
  const [asked, setAsked] = useState(false);
  const failure: CallTranscriptFailure | undefined =
    transcript.state === 'failed' && !asked ? transcript.failure : undefined;
  return (
    <span className="flex flex-col gap-1">
      <span role="status" className="text-body">
        {failure === undefined ? t('requested') : t(`failed.${failure}`)}
      </span>
      {transcript.state === 'failed' && transcript.canRetry && !asked ? (
        <Button
          size="sm"
          variant="secondary"
          className="self-start"
          pending={retry.pending}
          onClick={() => {
            retry.run({ entityId: transcript.entityId, providerCallId }, () => {
              setAsked(true);
            });
          }}
        >
          {t('retry')}
        </Button>
      ) : null}
      <FailureMessage failure={retry.failure} />
    </span>
  );
}
