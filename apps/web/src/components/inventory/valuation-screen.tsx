'use client';

import type { StockValuationDto, StockValuationRowDto } from '@shakti/contracts';
import { DateInput, EmptyState, Field, Select } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formatRupees } from '../../screens/format';
import { formatQty, istDate, rupeesOfRate } from '../../screens/inventory';
import { useCatalogueText } from '../catalogue/use-spec-text';

/**
 * `/inventory/valuation` (`finance.cost.read`): one company's stock at the close of a date, per
 * hub and category: the quantity held, its value from each movement's own cost, and the average
 * cost that value gives.
 */
export function ValuationScreen({
  valuation,
  companies,
  futureAsked = false,
}: {
  valuation: StockValuationDto;
  /** The address asked for a date after today, which reads as today. */
  futureAsked?: boolean;
  /** The companies the caller may choose between, by id. */
  companies: Record<number, string>;
}) {
  const t = useTranslations('inventory.valuation');
  const catalogue = useCatalogueText();
  const router = useRouter();
  const [problem, setProblem] = useState(false);

  // A choice shows at once.
  const show = (company: string, date: string) => {
    router.push(`/inventory/valuation?company=${company}&date=${date}` as Route);
  };
  const company = String(valuation.entityId);
  const columns: PlainTableColumn<StockValuationRowDto>[] = [
    {
      id: 'hub',
      header: t('columns.hub'),
      primary: true,
      cell: (r) => <span className="font-semibold">{r.hubName}</span>,
    },
    { id: 'category', header: t('columns.category'), cell: (r) => catalogue.category(r.category) },
    {
      id: 'qty',
      header: t('columns.qty'),
      align: 'end',
      numeric: true,
      cell: (r) => formatQty(r.qty),
    },
    {
      id: 'avgCost',
      header: t('columns.avgCost'),
      align: 'end',
      numeric: true,
      cell: (r) => formatRupees(rupeesOfRate(r.avgCost)),
    },
    {
      id: 'value',
      header: t('columns.value'),
      align: 'end',
      numeric: true,
      cell: (r) => formatRupees(r.value),
    },
  ];
  const ids = Object.keys(companies).map(Number);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div role="group" aria-label={t('filters')} className="flex flex-wrap gap-4">
        {ids.length > 1 ? (
          <Field id="valuation-company" label={t('company')}>
            <Select
              value={company}
              onChange={(e) => {
                show(e.currentTarget.value, valuation.asOf);
              }}
            >
              {ids.map((id) => (
                <option key={id} value={id}>
                  {companies[id]}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field
          id="valuation-date"
          label={t('date')}
          helper={t('dateHelper')}
          error={problem ? t('dateInvalid') : undefined}
        >
          <DateInput
            defaultValue={valuation.asOf}
            invalid={problem}
            onValueChange={(iso) => {
              if (iso === undefined) return;
              const later = iso > istDate(new Date());
              setProblem(later);
              if (!later && iso !== valuation.asOf) show(company, iso);
            }}
          />
        </Field>
      </div>
      {futureAsked ? (
        <p role="status" className="text-text-muted">
          {t('dateFuture')}
        </p>
      ) : null}
      {valuation.rows.length === 0 ? (
        <EmptyState title={t('empty')} message={t('emptyNote')} />
      ) : (
        <PlainTable
          caption={t('caption')}
          columns={columns}
          rows={valuation.rows}
          rowKey={(r) => `${r.hubId}/${r.category}`}
          foot={{
            label: t('allTotal'),
            values: { value: formatRupees(valuation.total) },
          }}
        />
      )}
    </div>
  );
}
