import type { CompanyPaperDetail, EntityDto } from '@shakti/contracts';
import { EmptyState, StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import Link from 'next/link';

/** A company, and what its papers print without. */
export interface CompanyRow {
  company: EntityDto;
  missing: readonly CompanyPaperDetail[];
}

/** Whether a company's papers can be printed whole, in its badge's words. */
export function PapersBadge({ missing }: { missing: readonly CompanyPaperDetail[] }) {
  const t = useTranslations('companies');
  return missing.length === 0 ? (
    <StatusBadge tone="success">{t('papersReady')}</StatusBadge>
  ) : (
    <StatusBadge tone="warning">{t('missing', { count: missing.length })}</StatusBadge>
  );
}

/** Settings › Companies: which companies can print a whole quote; a row opens the company. */
export function CompaniesTable({ rows }: { rows: readonly CompanyRow[] }) {
  const t = useTranslations('companies');
  if (rows.length === 0) return <EmptyState message={t('empty')} />;
  return (
    <PlainTable
      caption={t('caption')}
      rows={rows}
      rowKey={({ company }) => String(company.id)}
      columns={[
        {
          id: 'name',
          header: t('columns.name'),
          primary: true,
          cell: ({ company }) => (
            <Link
              href={`/settings/companies/${String(company.id)}`}
              className="font-semibold underline-offset-4 hover:underline"
            >
              {company.legalName}
            </Link>
          ),
        },
        {
          id: 'brand',
          header: t('columns.brand'),
          cell: ({ company }) => company.brandName,
          hideOnPhone: true,
        },
        {
          id: 'state',
          header: t('columns.state'),
          cell: ({ company }) => company.stateCode,
          numeric: true,
          hideOnPhone: true,
        },
        {
          id: 'status',
          header: t('columns.status'),
          phonePlace: 'end',
          phoneLabel: null,
          cell: ({ missing }) => <PapersBadge missing={missing} />,
        },
      ]}
    />
  );
}
