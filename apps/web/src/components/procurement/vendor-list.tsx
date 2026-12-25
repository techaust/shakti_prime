import type { VendorWorkRowDto, VendorWorkView } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatCount, formatPhone } from '../../screens/format';
import { vendorHref } from '../../screens/buying-links';
import { CallButton } from './call-button';

const muted = 'text-text-muted text-body-dense';
/** As many kinds of goods as a row names; the vendor's page has every item. */
const GOODS_NAMED = 3;

/**
 * A tab of Vendors: who they are, whom to call, what they supply and how soon, and the orders open
 * with them, the late ones first to be seen. The row's button starts the call.
 */
export async function VendorList({
  rows,
  view,
}: {
  rows: readonly VendorWorkRowDto[];
  view: VendorWorkView;
}) {
  const [t, kinds] = await Promise.all([
    getTranslations('buying.vendors'),
    getTranslations('procurement.categories'),
  ]);
  const unknown = (words: string) => <span className="text-text-muted">{words}</span>;
  const columns: PlainTableColumn<VendorWorkRowDto>[] = [
    {
      id: 'vendor',
      header: t('columns.vendor'),
      primary: true,
      cell: (row) => (
        <span className="flex min-w-0 flex-col">
          <Link href={vendorHref(row.id)} className="font-semibold hover:underline">
            {row.name}
          </Link>
          {row.city === null ? null : <span className={muted}>{row.city}</span>}
        </span>
      ),
    },
    {
      id: 'person',
      header: t('columns.person'),
      cell: ({ person }) =>
        person === null ? (
          unknown(t('nobody'))
        ) : (
          <span className="flex min-w-0 flex-col">
            <span>{person.name}</span>
            {person.role === null ? null : <span className={muted}>{person.role}</span>}
          </span>
        ),
    },
    ...(view === 'contractors'
      ? []
      : ([
          {
            id: 'goods',
            header: t('columns.goods'),
            cell: ({ goods }) =>
              goods.length === 0
                ? unknown(t('noGoods'))
                : goods.length > GOODS_NAMED
                  ? t('goodsMore', {
                      kinds: goods
                        .slice(0, GOODS_NAMED)
                        .map((kind) => kinds(kind))
                        .join(', '),
                      count: goods.length - GOODS_NAMED,
                    })
                  : goods.map((kind) => kinds(kind)).join(', '),
          },
        ] satisfies PlainTableColumn<VendorWorkRowDto>[])),
    ...(view === 'suppliers'
      ? ([
          {
            id: 'lead',
            header: t('columns.lead'),
            hideOnPhone: true,
            cell: ({ leadTimeDays }) =>
              leadTimeDays === null ? unknown(t('noLead')) : t('days', { count: leadTimeDays }),
          },
        ] satisfies PlainTableColumn<VendorWorkRowDto>[])
      : []),
    // Left out, with its heading, for whoever reads no purchase order.
    ...(view === 'archived' || rows.every((row) => row.orders === null)
      ? []
      : ([
          {
            id: 'orders',
            header: t('columns.orders'),
            numeric: true,
            cell: ({ orders }) =>
              orders === null || orders.open === 0 ? (
                unknown(t('noOrders'))
              ) : (
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {formatCount(orders.open)}
                  {orders.late === 0 ? null : (
                    <StatusBadge tone="danger">{t('late', { count: orders.late })}</StatusBadge>
                  )}
                </span>
              ),
          },
        ] satisfies PlainTableColumn<VendorWorkRowDto>[])),
  ];
  const calls = view !== 'archived' && rows.some((row) => row.person?.phone != null);
  return (
    <PlainTable
      caption={t(`tabs.${view}`)}
      rows={rows}
      rowKey={(row) => row.id}
      columns={columns}
      {...(calls
        ? {
            actions: {
              label: t('columns.actions'),
              cell: ({ person, name }: VendorWorkRowDto) =>
                person?.phone == null ? null : (
                  <CallButton
                    phone={person.phone}
                    label={t('callOf', {
                      name: person.name,
                      vendor: name,
                      number: formatPhone(person.phone),
                    })}
                  >
                    {t('call')}
                  </CallButton>
                ),
            },
          }
        : {})}
    />
  );
}
