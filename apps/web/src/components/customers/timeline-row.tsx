'use client';

import type { ActivityDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { SIZING_KINDS, TASK_KINDS } from '../../screens/contract-values';
import { isOneOf as oneOf } from '../../screens/customers';
import { formatDateTime } from '../../screens/format';
import { transcriptStateOf } from '../calling/call-transcript-state';

// Few rows have a recording or something to say of its transcript, so each part is fetched with the
// first row that does; one that does not arrive leaves the row as it is, never the page and a call
// in progress with it.
const nothing = () => null;
const CallTranscript = dynamic(
  () =>
    import('../calling/call-transcript').then(
      (m) => m.CallTranscript,
      () => nothing,
    ),
  { loading: nothing },
);
const PlayRecording = dynamic(
  () =>
    import('../calling/play-recording').then(
      (m) => m.PlayRecording,
      () => nothing,
    ),
  { loading: nothing },
);

/** A timeline row in words: what happened, a detail when it has one, who and when. */
export function TimelineRow({ item }: { item: ActivityDto }) {
  const t = useTranslations('customers');
  const sizingT = useTranslations('sizing');
  const tagName = item.payload.tagName;
  const kind = item.payload.kind;
  const transcript = item.type === 'call_logged' ? transcriptStateOf(item.payload) : undefined;
  const enquiry = item.type === 'lead_created' || item.type === 'enquiry_repeated';
  const { askedByName, asker, nameGiven, reasonGiven } = item.payload;
  const detail =
    item.type === 'note'
      ? item.body
      : enquiry && asker === 'other'
        ? typeof nameGiven === 'string'
          ? t('timeline.askedAs', { name: nameGiven })
          : t('timeline.anotherAsked')
        : enquiry && asker === 'unknown'
          ? t('timeline.askerUnknown')
          : typeof reasonGiven === 'string'
            ? reasonGiven
            : typeof tagName === 'string'
              ? t('timeline.tagDetail', { name: tagName })
              : item.type === 'sizing_recorded' &&
                  typeof kind === 'string' &&
                  oneOf(SIZING_KINDS, kind)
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
    <li className="border-border flex min-w-0 flex-col gap-0.5 border-l-2 pl-3">
      <span className="font-medium">
        {(item.type === 'enquiry_repeated' || item.type === 'person_set') &&
        typeof askedByName === 'string'
          ? t(`timeline.askedBy.${item.type}`, { name: askedByName })
          : t(`timeline.type.${item.type}`)}
      </span>
      {detail === null ? null : <span className="break-words whitespace-pre-line">{detail}</span>}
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
      <span className="text-text-muted text-xs">
        {t('timeline.by', {
          name: item.actorName ?? t('timeline.someone'),
          when: formatDateTime(item.createdAt),
        })}
      </span>
    </li>
  );
}
