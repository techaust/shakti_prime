'use client';

import { CallTranscript, transcriptStateOf } from './call-transcript';
import { PlayRecording } from './play-recording';

/** On a call's timeline row: its recording, for whoever may hear it, and what became of its transcript. */
export function RecordedCall({
  providerCallId,
  payload,
}: {
  providerCallId: string;
  payload: Readonly<Record<string, unknown>>;
}) {
  const transcript = transcriptStateOf(payload);
  return (
    <>
      {typeof payload.recordingCompany === 'number' ? (
        <PlayRecording entityId={payload.recordingCompany} providerCallId={providerCallId} />
      ) : null}
      {transcript === undefined ? null : (
        <CallTranscript
          key={transcript.state}
          providerCallId={providerCallId}
          transcript={transcript}
        />
      )}
    </>
  );
}
