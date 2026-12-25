'use client';

import type { LineAvailabilityDto, OrderLineWithoutPricesDto } from '@shakti/contracts';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { AvailabilityValue, availabilityByPosition } from '../inventory/availability';
import { ShortRows } from '../sales-lists/short-rows';

/** The items and quantities to pack, each with its stock; nothing here has a price to show. */
export function ItemsToPack({
  lines,
  availability,
}: {
  lines: readonly OrderLineWithoutPricesDto[];
  /** Each line's availability, as the reader may see it. */
  availability: LineAvailabilityDto | undefined;
}) {
  const t = useTranslations('quotes.lines');
  const page = useTranslations('orders.page');
  const stock = useTranslations('holds.availability');
  const byPosition = availabilityByPosition(availability);
  const quantity = (line: OrderLineWithoutPricesDto) =>
    t(`quantities.${line.unit}`, { count: Number(line.qty) });
  const columns: PlainTableColumn<OrderLineWithoutPricesDto>[] = [
    {
      id: 'item',
      header: t('item'),
      primary: true,
      cell: (line) => (
        <>
          <span className="block font-semibold">{line.description}</span>
          <span className="text-text-muted text-body-dense block font-normal">{line.sku}</span>
        </>
      ),
    },
    {
      id: 'quantity',
      header: t('quantity'),
      align: 'end',
      numeric: true,
      cell: quantity,
    },
    ...(availability === undefined
      ? []
      : [
          {
            id: 'stock',
            header: stock('column'),
            cell: (line: OrderLineWithoutPricesDto) => (
              <AvailabilityValue line={byPosition.get(line.position)} />
            ),
          },
        ]),
  ];
  return (
    <Section title={page('items')}>
      <ShortRows
        label={page('items')}
        rows={lines}
        rowKey={(line) => line.id}
        name={(line) => line.description}
        amount={quantity}
        under={(line) => (
          <>
            {line.sku}
            {availability === undefined ? null : (
              <AvailabilityValue line={byPosition.get(line.position)} />
            )}
          </>
        )}
      >
        <PlainTable
          caption={page('items')}
          columns={columns}
          rows={lines}
          rowKey={(line) => line.id}
        />
      </ShortRows>
    </Section>
  );
}
