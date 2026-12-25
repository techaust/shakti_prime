'use client';

import type { ActivityDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { CallTranscript, transcriptStateOf } from './call-transcript';
import { NearTime } from './near-time';
import { PlayRecording } from './play-recording';

/** One thing that happened, the time at the left: a call by its outcome, with its recording. */
function Row({ item }: { item: ActivityDto }) {
  const t = useTranslations('customers.timeline');
  const { payload } = item;
  const call = item.type === 'call_logged';
  const outcome = call && typeof payload.outcomeName === 'string' ? payload.outcomeName : undefined;
  const transcript = call ? transcriptStateOf(payload) : undefined;
  const providerCallId =
    call && typeof payload.providerCallId === 'string' ? payload.providerCallId : undefined;
  return (
    <li className="border-border flex min-w-0 flex-col gap-x-4 gap-y-0.5 border-b py-2.5 first:pt-0 @md:flex-row">
      <span className="text-text-muted block shrink-0 tabular-nums first-letter:uppercase @md:w-32">
        <NearTime value={item.createdAt} />
      </span>
      <span className="flex min-w-0 flex-col items-start gap-1">
        <span className="font-medium break-words">{outcome ?? t(`type.${item.type}`)}</span>
        {item.type === 'note' && item.body !== null ? (
          <span className="break-words whitespace-pre-line">{item.body}</span>
        ) : null}
        <span className="text-text-muted">{item.actorName ?? t('someone')}</span>
        {providerCallId !== undefined && typeof payload.recordingCompany === 'number' ? (
          <PlayRecording entityId={payload.recordingCompany} providerCallId={providerCallId} />
        ) : null}
        {transcript !== undefined && providerCallId !== undefined ? (
          <CallTranscript
            key={transcript.state}
            providerCallId={providerCallId}
            transcript={transcript}
          />
        ) : null}
      </span>
    </li>
  );
}

/** What happened on a lead, the newest first. */
export function Happened({ label, items }: { label: string; items: readonly ActivityDto[] }) {
  return (
    <div className="@container">
      <ol aria-label={label} className="flex min-w-0 flex-col">
        {items.map((item) => (
          <Row key={item.id} item={item} />
        ))}
      </ol>
    </div>
  );
}
