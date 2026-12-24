'use client';

import type { ActivityDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { SIZING_KINDS, TASK_KINDS } from '../../screens/contract-values';
import { isOneOf as oneOf } from '../../screens/customers';
import { formatDateTime } from '../../screens/format';

// Few calls have a recording or something to say of its transcript, so that part is fetched with
// the first that does; when it does not arrive the row stands without it, and never takes the page
// and a call in progress with it.
const nothing = () => null;
const RecordedCall = dynamic(
  () =>
    import('../calling/recorded-call').then(
      (m) => m.RecordedCall,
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
      (item.payload.recordingCompany ?? item.payload.transcriptState) !== undefined ? (
        <RecordedCall providerCallId={item.payload.providerCallId} payload={item.payload} />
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
