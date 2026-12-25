import type { PrivacyRequestDto } from '@shakti/contracts';
import { Facts } from '@shakti/ui/facts';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { formatDate } from '../../screens/format';
import { privacySubjectHref } from '../../screens/privacy';
import { usePrivacyText } from './use-privacy-text';
import { useSubjectText } from './use-subject-text';

// What a privacy case says of itself, drawn on the server so that the page ships no script for it.

/** Who asked, what for, the day it is due, who handles it and how it was closed. */
export function CaseFacts({ request }: { request: PrivacyRequestDto }) {
  const t = useTranslations('privacy.case');
  const text = usePrivacyText();
  const { person, known } = useSubjectText(request);
  const href = privacySubjectHref(request.subject, request.entityId);
  const said = (id: string, label: string, words: string | null) =>
    words === null
      ? []
      : [{ id, label, value: <span className="whitespace-pre-line">{words}</span> }];
  return (
    <>
      <div className="max-w-form">
        <Facts
          items={[
            {
              id: 'person',
              label: t('person'),
              value: (
                <>
                  {href === null ? person : <Link href={href}>{person}</Link>}
                  <span className="text-text-muted block">
                    {text.subject(request.subject.kind)}
                  </span>
                  {known === '' ? null : <span className="text-text-muted block">{known}</span>}
                </>
              ),
            },
            { id: 'due', label: t('due'), value: formatDate(request.dueOn) },
            ...said('details', t('details'), request.details),
            { id: 'handledBy', label: t('handledBy'), value: request.handledBy ?? t('notTaken') },
            ...said('answer', t('answerShown'), request.answer),
            ...said('refused', t('refusedReason'), request.refusedReason),
          ]}
        />
      </div>
      <p className="text-text-muted">{t('dueNote')}</p>
    </>
  );
}
