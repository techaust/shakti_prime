'use client';

import type { ExitCheckDto, LeadPageDto, LeadQualificationFact } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { DoneIcon, WaitsIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { LEAD_QUALIFICATION_FACTS } from '../../screens/contract-values';
import { customerHref, isOneOf } from '../../screens/customers';
import { useLoadedAhead } from './loaded-ahead';
import { whenHere } from './when-here';

const loadFacts = whenHere(() =>
  import('../leads/qualification-card').then((m) => m.QualificationDialog),
);
const QualificationDialog = dynamic(loadFacts, { loading: () => null });
const OPENS_LATER = [loadFacts];

/**
 * What the lead's stage asks before it moves on, each with a tick or what is still missing. A
 * missing fact is added here, in the qualification card at that fact; the rest is recorded on the
 * customer's page. With nothing asked it draws nothing.
 */
export function ExitChecks({ lead, onAdded }: { lead: LeadPageDto; onAdded: () => void }) {
  const t = useTranslations('calling.checklist');
  useLoadedAhead(OPENS_LATER);
  const common = useTranslations('common');
  const fields = useTranslations('pipelineSettings.stageField');
  const [adding, setAdding] = useState<LeadQualificationFact>();
  const list = useRef<HTMLUListElement>(null);
  if (lead.exitChecks.length === 0) return null;
  const add = ({ field }: ExitCheckDto) => {
    const words = (
      <>
        {t('add')}
        <span className="sr-only"> {fields(field)}</span>
      </>
    );
    return isOneOf(LEAD_QUALIFICATION_FACTS, field) ? (
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          setAdding(field);
        }}
      >
        {words}
      </Button>
    ) : (
      <Button size="sm" variant="secondary" asChild>
        <Link href={customerHref(lead.accountId, lead.entityId)}>{words}</Link>
      </Button>
    );
  };
  return (
    <Section title={t('title')}>
      <ul ref={list} tabIndex={-1} className="flex min-w-0 flex-col outline-none">
        {lead.exitChecks.map((check) => (
          <li
            key={check.field}
            className="border-border flex min-h-11 min-w-0 items-center justify-between gap-3 border-b py-1.5"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              {check.met ? (
                <DoneIcon aria-hidden className="text-success size-4 shrink-0" />
              ) : (
                <WaitsIcon aria-hidden className="text-warning size-4 shrink-0" />
              )}
              <span className="min-w-0 break-words">{fields(check.field)}</span>
            </span>
            {!check.met && lead.can.write ? (
              add(check)
            ) : (
              <span className="text-text-muted shrink-0">{t(check.met ? 'met' : 'missing')}</span>
            )}
          </li>
        ))}
      </ul>
      {adding === undefined ? null : (
        <QualificationDialog
          entityId={lead.entityId}
          opportunityId={lead.opportunityId}
          name={lead.customerName}
          canWrite={lead.can.write}
          closeLabel={common('close')}
          returnFocusTo={() => [list.current]}
          startAt={adding}
          onClose={() => {
            setAdding(undefined);
          }}
          onSaved={() => {
            setAdding(undefined);
            onAdded();
          }}
        />
      )}
    </Section>
  );
}
