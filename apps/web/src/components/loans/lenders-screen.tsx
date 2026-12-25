'use client';

import type { LenderDto } from '@shakti/contracts';
import { Button, EmptyState, StatusBadge, toast, useFocusTargets } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import type { PageCompany } from '../../screens/company-page';
import { CompanyTabs } from '../companies/company-tabs';
import { PageLayout } from '../shell/page-layout';
import { onDemand } from '../companies/on-demand';

/** The dialog of one lender loads on first use. */
const LenderDialog = onDemand(
  () => import('./lender-dialog').then((m) => m.LenderDialog),
  (props) => {
    props.onClose();
  },
);

/**
 * Settings › Lenders (docs/03-roadmap-appendix/phase4.md §6.2): one company's lenders at a time, by
 * name. The Executive adds a lender; a row opens it, to rename it or to take it out of use (it is
 * then no longer offered for new loans, and the loans that name it keep it). While a company has
 * no lender in use, people type the lender's name when they record a loan.
 */
export function LendersScreen({
  company,
  companies,
  lenders,
}: {
  company: PageCompany;
  companies: readonly PageCompany[];
  lenders: readonly LenderDto[];
}) {
  const t = useTranslations('loans.lenders');
  const router = useRouter();
  const [editing, setEditing] = useState<LenderDto | 'new' | undefined>();
  const addButton = useRef<HTMLButtonElement>(null);
  const names = useFocusTargets<string>();
  return (
    <PageLayout
      title={t('title')}
      description={t('intro')}
      width="detail"
      primary={
        <Button
          ref={addButton}
          onClick={() => {
            setEditing('new');
          }}
        >
          <AddIcon aria-hidden />
          {t('add')}
        </Button>
      }
      tabs={
        <CompanyTabs
          companies={companies}
          current={company.id}
          hrefFor={(id) => `/settings/lenders?company=${String(id)}`}
        />
      }
    >
      {lenders.length === 0 ? (
        <EmptyState title={t('emptyTitle')} message={t('empty')} />
      ) : (
        <PlainTable
          caption={t('captionOf', { company: company.name })}
          rows={lenders}
          rowKey={(lender) => lender.id}
          columns={[
            {
              id: 'name',
              header: t('columns.name'),
              primary: true,
              cell: (lender) => (
                <button
                  ref={names.ref(lender.id)}
                  type="button"
                  aria-label={t('openAria', { name: lender.name })}
                  className="max-md:min-h-control-phone max-w-full text-left font-semibold break-words underline-offset-4 hover:underline"
                  onClick={() => {
                    setEditing(lender);
                  }}
                >
                  {lender.name}
                </button>
              ),
            },
            {
              id: 'state',
              header: t('columns.state'),
              phonePlace: 'end',
              phoneLabel: null,
              cell: (lender) => (
                <StatusBadge tone={lender.isActive ? 'success' : 'neutral'}>
                  {lender.isActive ? t('active') : t('inactive')}
                </StatusBadge>
              ),
            },
          ]}
        />
      )}
      {editing === undefined ? null : (
        <LenderDialog
          entityId={company.id}
          lender={editing === 'new' ? undefined : editing}
          returnFocusTo={() => [editing === 'new' ? addButton.current : names.get(editing.id)]}
          onClose={() => {
            setEditing(undefined);
          }}
          onSaved={(notice) => {
            setEditing(undefined);
            toast.success(notice);
            router.refresh();
          }}
        />
      )}
    </PageLayout>
  );
}
