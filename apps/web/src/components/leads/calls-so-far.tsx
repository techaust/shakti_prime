'use client';

import type { LeadPageDto } from '@shakti/contracts';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { Happened } from '../calling/happened';

/** The calls of the lead among the last things that happened, and the rest on the customer's page. */
export function CallsSoFar({ lead }: { lead: LeadPageDto }) {
  const t = useTranslations('leadPage.calls');
  const calls = lead.recentActivity.filter((item) => item.type === 'call_logged');
  return (
    <Section
      title={t('title')}
      {...(calls.length > 0 && calls.length < lead.counts.calls
        ? { note: t('newest', { shown: calls.length, total: lead.counts.calls }) }
        : {})}
    >
      {calls.length === 0 ? (
        <p className="text-text-muted">{t(lead.counts.calls === 0 ? 'none' : 'earlier')}</p>
      ) : (
        <Happened label={t('title')} items={calls} />
      )}
    </Section>
  );
}
