'use client';

import type { CommissionRuleRowDto, ReferralPartnerRowDto } from '@shakti/contracts';
import { Button, EmptyState, toast, useFocusTargets } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { useState, type ReactNode } from 'react';
import { formatDate, formatRupees } from '../../screens/format';
import { PageLayout } from '../shell/page-layout';

/** The form of a new rule, fetched when it is first opened. */
const CommissionDialog = dynamic(
  () => import('./commission-dialog').then((m) => m.CommissionDialog),
  { loading: () => null },
);

const ADD = 'add';

/**
 * What a referral partner earns (workshop CRM-5): the live rules, the default's and each partner's,
 * and a new one from a date (`crm.commission_rule.set`), which every company shares.
 */
export function CommissionScreen({
  rules,
  coded,
  note,
  tabs,
}: {
  rules: readonly CommissionRuleRowDto[];
  /** Every partner with a code, one of whom a rule may be for. */
  coded: readonly ReferralPartnerRowDto[];
  /** Why no rule can be added from here; undefined when one can. */
  note: ReactNode;
  tabs: ReactNode;
}) {
  const t = useTranslations('pipelineSettings');
  const basisName = useTranslations('pipelineSettings.basis');
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const buttons = useFocusTargets<string>();
  const addButton =
    note === undefined ? (
      <Button
        ref={buttons.ref(ADD)}
        onClick={() => {
          setAdding(true);
        }}
      >
        <AddIcon aria-hidden />
        {t('addCommissionRule')}
      </Button>
    ) : null;

  return (
    <PageLayout
      title={t('referrals')}
      description={t('commissionIntro')}
      width="detail"
      primary={rules.length > 0 ? addButton : null}
      tabs={tabs}
    >
      {note}
      {rules.length === 0 ? (
        <EmptyState title={t('commissionNone')} message={t('commissionEmpty')} action={addButton} />
      ) : (
        <PlainTable<CommissionRuleRowDto>
          caption={t('commission')}
          rows={rules}
          rowKey={(r) => r.id}
          columns={[
            {
              id: 'partner',
              header: t('rulePartner'),
              primary: true,
              cell: (r) => (
                <span className="font-medium">
                  {r.partnerId === null
                    ? t('defaultPartner')
                    : (r.partnerName ?? t('partnerHidden'))}
                </span>
              ),
            },
            { id: 'basis', header: t('paidAs'), phoneLabel: null, cell: (r) => basisName(r.basis) },
            {
              id: 'amount',
              header: t('ruleAmount'),
              align: 'end',
              numeric: true,
              cell: (r) =>
                r.basis === 'percent'
                  ? t('percentValue', { value: r.amount })
                  : formatRupees(r.amount),
            },
            {
              id: 'dates',
              header: t('ruleDates'),
              phoneLabel: null,
              cell: (r) => (
                <span className="text-text-muted">
                  {r.lastDay === null
                    ? t('datesFrom', { from: formatDate(r.effectiveFrom) })
                    : t('datesBetween', {
                        from: formatDate(r.effectiveFrom),
                        to: formatDate(r.lastDay),
                      })}
                </span>
              ),
            },
          ]}
        />
      )}
      {adding ? (
        <CommissionDialog
          coded={coded}
          rules={rules}
          returnFocusTo={() => [buttons.get(ADD)]}
          onClose={() => {
            setAdding(false);
          }}
          onSaved={() => {
            setAdding(false);
            toast.success(t('commissionSaved'));
            router.refresh();
          }}
        />
      ) : null}
    </PageLayout>
  );
}
