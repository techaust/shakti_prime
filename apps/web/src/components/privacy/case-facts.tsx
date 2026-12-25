import type { PrivacyRequestDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatDate } from '../../screens/format';
import { privacySubjectHref } from '../../screens/privacy';
import { usePrivacyText } from './use-privacy-text';
import { useSubjectText } from './use-subject-text';

// What a privacy case says of itself, drawn on the server so that the page ships no script for it.

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-text-muted text-sm">{label}</dt>
      <dd className="break-words whitespace-pre-line">{children}</dd>
    </div>
  );
}

/** Who asked, what for, the day it is due, who handles it and how it was closed. */
export function CaseFacts({ request }: { request: PrivacyRequestDto }) {
  const t = useTranslations('privacy.case');
  const text = usePrivacyText();
  const { person, known } = useSubjectText(request);
  const href = privacySubjectHref(request.subject, request.entityId);
  return (
    <>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <Fact label={t('person')}>
          {href === null ? (
            person
          ) : (
            <Link href={href} className="text-accent-text hover:underline">
              {person}
            </Link>
          )}
          <span className="text-text-muted block text-sm">
            {text.subject(request.subject.kind)}
          </span>
          {known === '' ? null : <span className="text-text-muted block text-sm">{known}</span>}
        </Fact>
        <Fact label={t('due')}>{formatDate(request.dueOn)}</Fact>
        <Fact label={t('details')}>{request.details}</Fact>
        <Fact label={t('handledBy')}>{request.handledBy ?? t('notTaken')}</Fact>
        {request.answer === null ? null : <Fact label={t('answerShown')}>{request.answer}</Fact>}
        {request.refusedReason === null ? null : (
          <Fact label={t('refusedReason')}>{request.refusedReason}</Fact>
        )}
      </dl>
      <p className="text-text-muted text-sm">{t('dueNote')}</p>
      {request.kind === 'correction' &&
      request.state !== 'answered' &&
      request.state !== 'refused' ? (
        <p className="text-sm">{t('correctionNote')}</p>
      ) : null}
    </>
  );
}
