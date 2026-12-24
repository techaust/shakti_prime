'use client';

import type {
  MilestoneStep,
  MilestoneTemplateDto,
  PaymentTermsDto,
  Segment,
} from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { ChangeIcon } from '@shakti/ui/icons';
import { PlainTable } from '@shakti/ui/plain-table';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import type { PageCompany } from '../../screens/company-page';
import { SEGMENTS } from '../../screens/contract-values';
import { formatDate, formatRupees } from '../../screens/format';
import { CompanyTabs } from '../companies/company-tabs';
import { Page } from '../shell/page';

/**
 * Settings › Payment terms (docs/03-roadmap-appendix/phase5.md §6.1, question 6 (a)): one company's
 * terms for one kind of order at a time. The version in force is shown with its payments, or the
 * standard terms where the company has published none, and the earlier ones are folded under it.
 * Change terms opens the form of a new version, which orders confirmed from then on follow.
 */
export function PaymentTermsScreen({
  company,
  companies,
  terms,
  initialLine,
}: {
  company: PageCompany;
  companies: readonly PageCompany[];
  terms: PaymentTermsDto;
  initialLine: Segment;
}) {
  const t = useTranslations('finance.terms');
  const parts = useTranslations('settingsParts');
  const [line, setLine] = useState(initialLine);
  const versions = terms.templates.filter((x) => x.segment === line);
  const [current, ...earlier] = versions;
  const here = (entityId: number) =>
    `/settings/payment-terms?company=${String(entityId)}&line=${line}` as const;
  return (
    <Page
      title={t('title')}
      description={t('description')}
      width="detail"
      primary={
        <Button asChild>
          <Link href={`${here(company.id)}&edit=terms`}>
            <ChangeIcon aria-hidden />
            {t('edit')}
          </Link>
        </Button>
      }
      tabs={<CompanyTabs companies={companies} current={company.id} hrefFor={here} />}
    >
      <RadioField
        legend={t('segment')}
        name="line"
        look="chips"
        value={line}
        onValueChange={(next) => {
          setLine(next);
          // The address follows, so the way back and a shared link keep the kind of order.
          const address = new URLSearchParams(window.location.search);
          address.set('line', next);
          window.history.replaceState(null, '', `?${address.toString()}`);
        }}
        options={SEGMENTS.map((value) => ({ value, label: parts(`lines.${value}`) }))}
      />
      <div className="flex flex-col gap-2">
        <p className="text-text-muted" role="status">
          {current === undefined ? t('defaultTerms') : <VersionLine version={current} />}
        </p>
        <StepsTable caption={t('stepsCaption')} steps={current?.steps ?? terms.defaultSteps} />
      </div>
      {earlier.length === 0 ? null : (
        <Fold title={t('history')} count={earlier.length}>
          <div className="flex flex-col gap-4">
            {earlier.map((version) => (
              <div key={version.id} className="flex flex-col gap-1">
                <p className="text-text-muted">
                  <VersionLine version={version} />
                </p>
                <StepsTable
                  caption={t('versionCaption', { version: version.version })}
                  steps={version.steps}
                />
              </div>
            ))}
          </div>
        </Fold>
      )}
    </Page>
  );
}

function VersionLine({ version }: { version: MilestoneTemplateDto }) {
  return useTranslations('finance.terms')('version', {
    version: version.version,
    date: formatDate(new Date(version.publishedAt)),
    name: version.publishedByName ?? '',
  });
}

function StepsTable({ caption, steps }: { caption: string; steps: readonly MilestoneStep[] }) {
  const t = useTranslations('finance');
  return (
    <PlainTable
      caption={caption}
      rows={steps}
      rowKey={(step) => step.key}
      columns={[
        {
          id: 'payment',
          header: t('terms.columns.payment'),
          cell: (step) => <span className="font-medium">{step.label}</span>,
          primary: true,
        },
        {
          id: 'share',
          header: t('terms.columns.share'),
          cell: (step) =>
            step.percent === null
              ? formatRupees(step.amount ?? '0.00')
              : t('tab.percent', { percent: step.percent }),
          align: 'end',
          numeric: true,
        },
        {
          id: 'due',
          header: t('terms.columns.due'),
          cell: (step) => t(`dueRule.${step.dueRule}`, { days: step.dueDays ?? 0 }),
        },
        {
          id: 'loan',
          header: t('terms.columns.loan'),
          cell: (step) => t(`loanGate.${step.loanGate}`),
        },
      ]}
    />
  );
}
