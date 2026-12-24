'use client';

import type { ActivityDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { SIZING_KINDS, TASK_KINDS } from '../../screens/contract-values';
import { isOneOf as oneOf } from '../../screens/customers';
import { formatDateTime } from '../../screens/format';
import { CallTranscript, transcriptStateOf } from '../calling/call-transcript';
import { PlayRecording } from '../calling/play-recording';

/** A timeline row in words: what happened, a detail when it has one, who and when. */
export function TimelineRow({ item }: { item: ActivityDto }) {
  const t = useTranslations('customers');
  const sizingT = useTranslations('sizing');
  const tagName = item.payload.tagName;
  const kind = item.payload.kind;
  const transcript = item.type === 'call_logged' ? transcriptStateOf(item.payload) : undefined;
  const detail =
    item.type === 'note'
      ? item.body
      : typeof tagName === 'string'
        ? t('timeline.tagDetail', { name: tagName })
        : item.type === 'sizing_recorded' && typeof kind === 'string' && oneOf(SIZING_KINDS, kind)
          ? t(
              item.payload.inBounds === true
                ? 'timeline.sizingInBounds'
                : 'timeline.sizingOutOfBounds',
              {
                kind: sizingT(`kind.${kind}`),
              },
            )
          : typeof kind === 'string' && oneOf(TASK_KINDS, kind)
            ? t(`tasks.kind.${kind}`)
            : item.type === 'call_logged' && typeof item.payload.outcomeName === 'string'
              ? t('timeline.callDetail', { outcome: item.payload.outcomeName })
              : null;
  return (
    <li className="border-border grid grid-cols-1 gap-x-4 gap-y-0.5 border-b py-3 last:border-b-0 sm:grid-cols-[8.5rem_minmax(0,1fr)]">
      <time dateTime={item.createdAt} className="text-text-muted text-body-dense tabular-nums">
        {formatDateTime(item.createdAt)}
      </time>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium">{t(`timeline.type.${item.type}`)}</span>
        {detail === null ? null : (
          <span className="break-words whitespace-pre-line">{detail}</span>
        )}
        {item.type === 'call_logged' &&
        typeof item.payload.providerCallId === 'string' &&
        typeof item.payload.recordingCompany === 'number' ? (
          <PlayRecording
            entityId={item.payload.recordingCompany}
            providerCallId={item.payload.providerCallId}
          />
        ) : null}
        {transcript !== undefined && typeof item.payload.providerCallId === 'string' ? (
          <CallTranscript
            key={transcript.state}
            providerCallId={item.payload.providerCallId}
            transcript={transcript}
          />
        ) : null}
        <span className="text-text-muted text-body-dense">
          {item.actorName ?? t('timeline.someone')}
        </span>
      </div>
    </li>
  );
}
