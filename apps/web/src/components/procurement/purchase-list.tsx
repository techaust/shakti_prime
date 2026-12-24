import type { PurchaseOrderWorthDto, PurchaseWorkRowDto } from '@shakti/contracts';
import { Button, StatusBadge, type StatusTone } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { PurchaseView } from '../../screens/buying-list';
import { formatDate, formatRupees } from '../../screens/format';
import { purchaseHref } from '../../screens/buying-links';

const muted = 'text-text-muted text-body-dense';

/** What the reader does with a company's purchase orders. */
export interface PurchaseRights {
  /** Writes orders: adds rates and sends. */
  writes: boolean;
  approves: boolean;
  receives: boolean;
}

/** An order's worth, for a reader of supplier rates alone. */
export type PurchaseWorth = Pick<PurchaseOrderWorthDto, 'totals' | 'approvalHolds'>;

interface Standing {
  tone: StatusTone;
  badge: string;
  detail: string;
  /** The one button that is this person's. */
  action?: { href: Route; label: string };
}

/**
 * Where an order stands: what it waits for, who moves it on, and the reader's own button. That a rate
 * is missing is said only from `worth`, which nobody without the right to rates is ever given.
 */
export async function standingOf(
  row: PurchaseWorkRowDto,
  rights: PurchaseRights,
  worth: PurchaseWorth | undefined,
): Promise<Standing> {
  const t = await getTranslations('buying.work');
  const receive = rights.receives
    ? { action: { href: purchaseHref(row.id, 'receive'), label: t('receive') } }
    : {};
  switch (row.waitsFor) {
    case 'late':
      return {
        tone: 'danger',
        badge: t('late', { days: row.daysLate ?? 1 }),
        detail:
          row.personName === null ? t('askVendor') : t('callPerson', { name: row.personName }),
        ...receive,
      };
    case 'reorder':
    case 'approval': {
      if (row.vendorArchived) {
        return {
          tone: 'danger',
          badge: t('vendorArchived'),
          detail: t('onlyCancel'),
          ...(rights.writes ? { action: { href: purchaseHref(row.id), label: t('open') } } : {}),
        };
      }
      const drafted = row.waitsFor === 'reorder';
      if (worth?.totals === null) {
        return {
          tone: 'warning',
          badge: t('ratesMissing'),
          detail: drafted ? t('ranLow') : t('addedLater'),
          ...(rights.writes
            ? { action: { href: purchaseHref(row.id, 'edit'), label: t('addRates') } }
            : {}),
        };
      }
      const mine = rights.approves && worth?.approvalHolds.length === 0;
      const own = rights.approves && worth?.approvalHolds.includes('po_self_approval') === true;
      return {
        tone: 'warning',
        badge: t('toApprove'),
        detail: mine
          ? t('waitsForYou')
          : own
            ? t('youDrafted')
            : drafted
              ? t('ranLow')
              : t('someoneApproves'),
        ...(mine ? { action: { href: purchaseHref(row.id), label: t('review') } } : {}),
      };
    }
    case 'send':
      return {
        tone: 'info',
        badge: t('toSend'),
        detail:
          row.approvedAt === null
            ? t('approved')
            : t('approvedOn', { date: formatDate(row.approvedAt) }),
        ...(rights.writes
          ? { action: { href: purchaseHref(row.id, 'send'), label: t('send') } }
          : {}),
      };
    case 'goods':
      return row.state === 'partially_received'
        ? {
            tone: 'info',
            badge: t('partly'),
            detail:
              row.lastReceipt === null
                ? t('restToCome')
                : t('lastCame', { date: formatDate(row.lastReceipt.receivedAt) }),
            ...receive,
          }
        : {
            tone: 'info',
            badge: t('onItsWay'),
            detail: row.sentAt === null ? t('sent') : t('sentOn', { date: formatDate(row.sentAt) }),
            ...receive,
          };
    case null:
      return {
        tone: row.state === 'received' ? 'success' : 'neutral',
        badge: t(
          `ended.${row.state === 'cancelled' || row.state === 'closed' ? row.state : 'received'}`,
        ),
        detail:
          row.lastReceipt === null
            ? t('nothingCame')
            : t('receipt', { number: row.lastReceipt.grnNo }),
      };
  }
}

/** The vendor first, as people speak of an order, and the order's number under the name. */
function VendorAndNumber({
  row,
  company,
}: {
  row: PurchaseWorkRowDto;
  company: string | undefined;
}) {
  return (
    <span className="flex min-w-0 flex-col">
      <Link href={purchaseHref(row.id)} className="font-semibold hover:underline">
        {row.vendorName}
      </Link>
      <span className={muted}>{company === undefined ? row.poNo : `${row.poNo}, ${company}`}</span>
    </span>
  );
}

/**
 * A tab of Purchase orders (docs/03-roadmap-appendix/phase3.md §7.2): the vendor, what the order
 * waits for with who moves it on, its first item and the day it is due; the total with GST where
 * `worth` was read; and at most the one button that is the reader's own in that row's company.
 */
export async function PurchaseList({
  rows,
  tab,
  rightsOf,
  companies,
  worth,
}: {
  rows: readonly PurchaseWorkRowDto[];
  tab: PurchaseView;
  /** What the reader does in a company. */
  rightsOf: (entityId: number) => PurchaseRights;
  /** The companies' names, while the list covers several. */
  companies: Readonly<Record<number, string>> | undefined;
  /** What each order comes to, by its id; left out for whoever reads no rate, with its column. */
  worth: ReadonlyMap<string, PurchaseWorth> | undefined;
}) {
  const t = await getTranslations('buying.work');
  const past = tab === 'received';
  const standings = new Map(
    await Promise.all(
      rows.map(
        async (row) =>
          [row.id, await standingOf(row, rightsOf(row.entityId), worth?.get(row.id))] as const,
      ),
    ),
  );
  const twoLines = (first: ReactNode, second: ReactNode) => (
    <span className="flex min-w-0 flex-col">
      <span>{first}</span>
      <span className={muted}>{second}</span>
    </span>
  );
  const unknown = (words: string) => <span className="text-text-muted">{words}</span>;
  const date = (value: string) => (
    <time dateTime={value} className="md:whitespace-nowrap tabular-nums">
      {formatDate(value)}
    </time>
  );
  const columns: PlainTableColumn<PurchaseWorkRowDto>[] = [
    {
      id: 'vendor',
      header: t('columns.vendor'),
      primary: true,
      cell: (row) => <VendorAndNumber row={row} company={companies?.[row.entityId]} />,
    },
    {
      id: 'standing',
      header: past ? t('columns.standing') : t('columns.waitsFor'),
      phoneLabel: null,
      phonePlace: 'own',
      cell: (row) => {
        const standing = standings.get(row.id);
        const total = worth?.get(row.id)?.totals?.grandTotal;
        return standing === undefined ? null : (
          <span className="flex flex-col items-start gap-0.5">
            <StatusBadge tone={standing.tone}>{standing.badge}</StatusBadge>
            <span className={muted}>{standing.detail}</span>
            {/* A phone's card says the day and the total here, as the approved drawing folds them. */}
            {past || row.expectedAt === null ? null : (
              <span className={`${muted} @md:hidden`}>
                {t('dueOn', { date: formatDate(row.expectedAt) })}
              </span>
            )}
            {total === undefined ? null : (
              <span className="tabular-nums @md:hidden">
                {t('totalOf', { amount: formatRupees(total) })}
              </span>
            )}
          </span>
        );
      },
    },
    past
      ? {
          id: 'invoice',
          header: t('columns.invoice'),
          cell: (row) => row.lastReceipt?.vendorInvoiceNo ?? unknown(t('noInvoice')),
        }
      : {
          id: 'items',
          header: t('columns.items'),
          cell: (row) =>
            row.moreItems === 0
              ? row.firstItem
              : twoLines(row.firstItem, t('moreItems', { count: row.moreItems })),
        },
    {
      id: 'day',
      hideOnPhone: !past,
      header: past ? t('columns.received') : t('columns.due'),
      cell: (row) => {
        const day = past ? (row.lastReceipt?.receivedAt ?? null) : row.expectedAt;
        return day === null ? unknown(past ? t('never') : t('noDay')) : date(day);
      },
    },
    ...(worth === undefined
      ? []
      : [
          {
            id: 'total',
            hideOnPhone: true,
            header: t('columns.total'),
            align: 'end' as const,
            numeric: true,
            cell: (row: PurchaseWorkRowDto) => {
              const total = worth.get(row.id)?.totals?.grandTotal;
              return total === undefined ? unknown(t('noTotal')) : formatRupees(total);
            },
          },
        ]),
  ];
  const acts = [...standings.values()].some(({ action }) => action !== undefined);
  return (
    <PlainTable
      caption={t(`tabs.${tab}`)}
      rows={rows}
      rowKey={(row) => row.id}
      columns={columns}
      {...(acts
        ? {
            actions: {
              label: t('columns.actions'),
              cell: (row: PurchaseWorkRowDto) => {
                const action = standings.get(row.id)?.action;
                return action === undefined ? null : (
                  <Button asChild size="sm" variant="secondary">
                    <Link
                      href={action.href}
                      prefetch={false}
                      aria-label={t('actionOf', {
                        action: action.label,
                        number: row.poNo,
                        vendor: row.vendorName,
                      })}
                    >
                      {action.label}
                    </Link>
                  </Button>
                );
              },
            },
          }
        : {})}
    />
  );
}
