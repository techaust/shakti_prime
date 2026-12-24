'use client';

import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useErrorWords } from '../../i18n/use-error-words';
import type { InView } from '../screens/company-tabs';
import type { CompanyOption } from './menu-triggers';
import { useOtherTab } from './use-other-tab';

export interface OtherTabProps {
  companies: readonly CompanyOption[];
  /** The company the page was drawn for, or null for all of them. */
  shown: InView;
}

/**
 * Follows the company chosen in another tab (`useOtherTab()`), and asks where something is in hand
 * here. For `other-tab-company.tsx`, which says when.
 */
export function OtherTabQuestion({ companies, shown }: OtherTabProps) {
  const t = useTranslations('shell.otherTab');
  const { mine, theirs, pending, failure, stay, follow } = useOtherTab({ shown });
  const words = useErrorWords(failure?.error);
  if (theirs === undefined) return null;
  const name = (company: InView) =>
    companies.find((c) => c.entityId === company)?.label ?? t('all');
  return (
    <Question
      open
      title={t('title', { company: name(theirs.company) })}
      detail={t('detail', { company: name(mine) })}
      keepLabel={t('stay')}
      confirmLabel={t('change')}
      // What is not saved does not come back.
      serious
      pending={pending}
      error={
        failure === undefined ? undefined : words(failure.error, { reference: failure.reference })
      }
      failed={t('failed', { company: name(mine) })}
      // The way out keeps what is in hand, so it needs no second question.
      onOpenChange={(open) => {
        if (!open) stay();
      }}
      onConfirm={follow}
    />
  );
}
