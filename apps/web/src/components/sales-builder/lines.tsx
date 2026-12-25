'use client';

import type {
  LineAvailabilityDto,
  QuoteLineDto,
  QuoteTotalsDto,
  SupplyKind,
} from '@shakti/contracts';
import { Fold } from '@shakti/ui/fold';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import { formatRupees } from '../../screens/format';
import { AvailabilityValue, availabilityByPosition } from '../inventory/availability';
import { ShortRows } from '../sales-lists/short-rows';
import { SalesTotals } from './totals';

/**
 * The lines of a quote or an order as the server priced and taxed them, for both
 * records: every amount comes from the document or its preview, and nothing is added up here
 * (AGENTS.md §11). A line's amount is before GST, so the amounts add up to "Before GST" beneath.
 */
export function SalesLines({
  lines,
  caption,
  availability,
}: {
  lines: readonly QuoteLineDto[];
  caption: string;
  /** H2: each line's stock, under its name when given. */
  availability?: LineAvailabilityDto | undefined;
}) {
  const t = useTranslations('quotes.lines');
  const stock = availabilityByPosition(availability);
  const what = (line: QuoteLineDto) => (
    <>
      <span className="text-text-muted text-body-dense block font-normal">
        {line.sku}
        {line.worksContract ? `, ${t('asOneJob')}` : null}
      </span>
      {availability === undefined ? null : (
        <span className="block pt-1 font-normal">
          <AvailabilityValue line={stock.get(line.position)} />
        </span>
      )}
    </>
  );
  const quantity = (line: QuoteLineDto) =>
    t(`quantities.${line.unit}`, { count: Number(line.qty) });
  const columns: PlainTableColumn<QuoteLineDto>[] = [
    {
      id: 'item',
      header: t('item'),
      primary: true,
      cell: (line) => (
        <>
          <span className="block font-semibold">{line.description}</span>
          {what(line)}
        </>
      ),
    },
    { id: 'quantity', header: t('quantity'), align: 'end', numeric: true, cell: quantity },
    {
      id: 'rate',
      header: t('rate'),
      align: 'end',
      numeric: true,
      cell: (line) => formatRupees(line.unitPrice),
    },
    {
      id: 'amount',
      header: t('amount'),
      align: 'end',
      numeric: true,
      cell: (line) => formatRupees(line.taxableValue),
    },
  ];
  return (
    <ShortRows
      label={caption}
      rows={lines}
      rowKey={(line) => String(line.position)}
      name={(line) => line.description}
      amount={(line) => formatRupees(line.taxableValue)}
      under={(line) => (
        <>
          <span className="tabular-nums">
            {t('atRate', { quantity: quantity(line), rate: formatRupees(line.unitPrice) })}
          </span>
          {what(line)}
        </>
      )}
    >
      <PlainTable
        caption={caption}
        columns={columns}
        rows={lines}
        rowKey={(line) => String(line.position)}
      />
    </ShortRows>
  );
}

/** The HSN code and the GST of each line, which few people need: behind their name. */
export function LineTaxes({ lines }: { lines: readonly QuoteLineDto[] }) {
  const t = useTranslations('quotes.lines');
  const rate = (line: QuoteLineDto) =>
    line.compositeRuleId === null
      ? t('gstRate', { rate: Number(line.taxRatePct ?? '0') })
      : t('worksContract', {
          goods: Number(line.goodsRatePct ?? '0'),
          services: Number(line.servicesRatePct ?? '0'),
        });
  return (
    <Fold title={t('taxes')}>
      <PlainTable
        caption={t('taxes')}
        columns={[
          { id: 'item', header: t('item'), primary: true, cell: (line) => line.description },
          { id: 'hsn', header: t('hsn'), numeric: true, cell: (line) => line.hsn ?? t('noHsn') },
          { id: 'gst', header: t('gst'), cell: rate },
          {
            id: 'total',
            header: t('withGst'),
            align: 'end',
            numeric: true,
            cell: (line) => formatRupees(line.lineTotal),
          },
        ]}
        rows={lines}
        rowKey={(line) => String(line.position)}
      />
    </Fold>
  );
}

/** The items, what they add up to under one line, and the tax of each behind its name. */
export function LinesWithTotals({
  lines,
  totals,
  supplyKind,
  caption,
  availability,
}: {
  lines: readonly QuoteLineDto[];
  totals: QuoteTotalsDto;
  supplyKind: SupplyKind;
  caption: string;
  availability?: LineAvailabilityDto | undefined;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <SalesLines lines={lines} caption={caption} availability={availability} />
      <div className="w-full max-w-72 self-end max-md:max-w-none">
        <SalesTotals totals={totals} supplyKind={supplyKind} />
      </div>
      <LineTaxes lines={lines} />
    </div>
  );
}
