import type {
  ArrivalDto,
  PurchaseArrivalsDto,
  PurchaseOrderDto,
  PurchaseOrderLineDto,
  PurchaseOrderLineWithRateDto,
  PurchaseOrderTotalsDto,
  PurchaseOrderWithRatesDto,
} from '@shakti/contracts';
import { StatusBadge, type CardField } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { Fold } from '@shakti/ui/fold';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatDate, formatDateTime, formatPhone, formatRupees } from '../../screens/format';
import { formatQty, serialHref } from '../../screens/inventory';
import { vendorHref } from '../../screens/buying-links';
import { formatRate } from '../../screens/procurement';
import { quantityWords } from '../../screens/quantity-words';
import { hasRates, outstanding, plainQty } from '../../screens/purchase-orders';
import { CallButton } from './call-button';

/** This many serial numbers stand under a line; more are behind their count. */
const SERIALS_SHOWN = 6;
/** This many receipts are open; the earlier ones are behind their count. */
const RECEIPTS_SHOWN = 3;

const muted = 'text-text-muted text-body-dense';
const link = 'text-accent-text underline-offset-4 hover:underline';

type Line = PurchaseOrderLineDto & Partial<PurchaseOrderLineWithRateDto>;

/** What was ordered; its rates and amounts only where the order arrived with them. */
async function OrderLines({ order }: { order: PurchaseOrderDto | PurchaseOrderWithRatesDto }) {
  const t = await getTranslations('buying.order.lines');
  const words = quantityWords(await getTranslations('procurement.qty'));
  const withRates = hasRates(order);
  const lines: readonly Line[] = order.lines;
  // While goods come in the count is of them; before that, of what was asked for.
  const counting = lines.some((line) => Number(line.qtyReceived) > 0);
  const columns: PlainTableColumn<Line>[] = [
    {
      id: 'item',
      header: t('item'),
      primary: true,
      cell: (line) => {
        const left = outstanding(line.qty, line.qtyReceived);
        return (
          <span className="flex min-w-0 flex-col">
            <span className="font-semibold">{line.itemName}</span>
            <span className={muted}>
              {[
                line.sku,
                t('hsn', { code: line.hsn }),
                line.taxRatePct === null
                  ? t('noGst')
                  : t('gst', { rate: plainQty(line.taxRatePct) }),
              ].join(', ')}
            </span>
            {counting && order.state === 'partially_received' && left !== '0' ? (
              <span className="text-danger text-body-dense">
                {t('toCome', { qty: words(left, line.purchaseUnit) })}
              </span>
            ) : null}
          </span>
        );
      },
    },
    {
      id: 'qty',
      header: counting ? t('received') : t('qty'),
      align: 'end',
      numeric: true,
      cell: (line) =>
        counting
          ? t('receivedOf', {
              received: formatQty(line.qtyReceived),
              qty: words(line.qty, line.purchaseUnit),
            })
          : words(line.qty, line.purchaseUnit),
    },
    ...(withRates
      ? ([
          {
            id: 'rate',
            header: t('rate'),
            align: 'end',
            numeric: true,
            cell: (line) =>
              line.unitRate == null ? (
                <span className="text-text-muted">{t('noRate')}</span>
              ) : (
                formatRate(line.unitRate)
              ),
          },
          {
            id: 'amount',
            header: t('amount'),
            align: 'end',
            numeric: true,
            cell: (line) =>
              line.amount == null ? (
                <span className="text-text-muted">{t('noAmount')}</span>
              ) : (
                formatRupees(line.amount)
              ),
          },
        ] satisfies PlainTableColumn<Line>[])
      : []),
  ];
  return (
    <Section title={t('title')} note={String(lines.length)}>
      <PlainTable caption={t('title')} rows={lines} rowKey={(line) => line.id} columns={columns} />
      {withRates && order.totals !== null ? <Sums totals={order.totals} /> : null}
    </Section>
  );
}

/** The amounts as the tax engine worked them out: before GST, its parts, and the total. */
async function Sums({ totals }: { totals: PurchaseOrderTotalsDto }) {
  const t = await getTranslations('buying.order.sums');
  const line = (label: string, amount: string, strong = false) => (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-text-muted">{label}</dt>
      <dd className={`text-right tabular-nums ${strong ? 'text-h3 font-semibold' : 'font-medium'}`}>
        {amount}
      </dd>
    </div>
  );
  return (
    <dl className="ml-auto flex w-full max-w-xs flex-col gap-2 pt-1">
      {line(t('before'), formatRupees(totals.subtotal))}
      {totals.igst === '0.00' ? (
        <>
          {line(t('cgst'), formatRupees(totals.cgst))}
          {line(t('sgst'), formatRupees(totals.sgst))}
        </>
      ) : (
        line(t('igst'), formatRupees(totals.igst))
      )}
      {totals.roundOff === '0.00' ? null : line(t('rounding'), formatRupees(totals.roundOff))}
      {line(t('total'), formatRupees(totals.grandTotal), true)}
    </dl>
  );
}

/** One receipt: when, by whom and on which invoice, then what came with its bin and serials. */
async function Arrival({ receipt, entityId }: { receipt: ArrivalDto; entityId: number }) {
  const t = await getTranslations('buying.order.arrivals');
  const words = quantityWords(await getTranslations('procurement.qty'));
  const serials = (line: ArrivalDto['lines'][number]) => (
    <span className={`${muted} break-words`}>
      {line.serials.map((serial, i) => (
        <span key={serial.id}>
          {i === 0 ? null : ', '}
          <Link href={serialHref(entityId, serial.id)} prefetch={false} className={link}>
            {serial.serialNo}
          </Link>
        </span>
      ))}
    </span>
  );
  const invoice =
    receipt.vendorInvoiceNo === null
      ? t('noInvoice')
      : receipt.vendorInvoiceDate === null
        ? t('invoice', { number: receipt.vendorInvoiceNo })
        : t('invoiceOf', {
            number: receipt.vendorInvoiceNo,
            date: formatDate(receipt.vendorInvoiceDate),
          });
  return (
    <section aria-label={receipt.grnNo} className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h3 className="font-semibold">{receipt.grnNo}</h3>
        {receipt.state === 'reversed' ? (
          <StatusBadge tone="danger">{t('reversed')}</StatusBadge>
        ) : null}
        <p className="text-text-muted">
          <time dateTime={receipt.receivedAt}>{formatDateTime(receipt.receivedAt)}</time>
          {receipt.receivedByName === null
            ? '.'
            : `, ${t('by', { name: receipt.receivedByName })}`}{' '}
          {invoice}
        </p>
      </div>
      {receipt.reversal === null ? null : (
        <p className="text-text-muted break-words">
          {t(receipt.reversal.byName === null ? 'takenBack' : 'takenBackBy', {
            name: receipt.reversal.byName ?? '',
            when: formatDateTime(receipt.reversal.at),
          })}{' '}
          {t('why', { reason: receipt.reversal.reason })}
        </p>
      )}
      <PlainTable
        caption={t('caption', { number: receipt.grnNo })}
        rows={receipt.lines}
        rowKey={(line) => line.id}
        columns={[
          {
            id: 'item',
            header: t('item'),
            primary: true,
            cell: (line) => (
              <span className="flex min-w-0 flex-col">
                <span className="font-semibold">{line.itemName}</span>
                {line.serials.length === 0 ? null : line.serials.length <= SERIALS_SHOWN ? (
                  serials(line)
                ) : (
                  <Fold
                    title={
                      <span className={muted}>
                        {t('serialCount', { count: line.serials.length })}
                      </span>
                    }
                  >
                    {serials(line)}
                  </Fold>
                )}
              </span>
            ),
          },
          {
            id: 'bin',
            header: t('bin'),
            cell: (line) => (line.held ? t('held', { bin: line.binCode }) : line.binCode),
          },
          {
            id: 'qty',
            header: t('qty'),
            align: 'end',
            numeric: true,
            cell: (line) => words(line.qty, line.purchaseUnit),
          },
        ]}
      />
    </section>
  );
}

/** What came in on the order, the newest receipt first. */
export async function Arrivals({
  arrivals,
  entityId,
}: {
  arrivals: PurchaseArrivalsDto;
  entityId: number;
}) {
  const t = await getTranslations('buying.order.arrivals');
  const { receipts } = arrivals;
  if (receipts.length === 0) return null;
  const drawn = (list: readonly ArrivalDto[]) =>
    list.map((receipt) => <Arrival key={receipt.id} receipt={receipt} entityId={entityId} />);
  const earlier = receipts.slice(RECEIPTS_SHOWN);
  return (
    <Section title={t('title')} note={String(receipts.length)}>
      <div className="flex flex-col gap-6">
        {drawn(receipts.slice(0, RECEIPTS_SHOWN))}
        {earlier.length === 0 ? null : (
          <Fold title={t('earlier', { count: earlier.length })}>
            <div className="flex flex-col gap-6 pt-2">{drawn(earlier)}</div>
          </Fold>
        )}
      </div>
    </Section>
  );
}

/** Where it goes, when, and who did what with it. */
async function Delivery({ order }: { order: PurchaseOrderDto | PurchaseOrderWithRatesDto }) {
  const t = await getTranslations('buying.order.delivery');
  const facts: CardField[] = [
    { id: 'hub', label: t('hub'), value: order.hubName },
    {
      id: 'due',
      label: t('due'),
      value: order.expectedAt === null ? t('noDay') : formatDate(order.expectedAt),
      numeric: true,
    },
    {
      id: 'drafted',
      label: t('drafted'),
      value: order.source === 'reorder' ? t('byStockCheck') : (order.draftedByName ?? t('someone')),
    },
    ...(order.approvedAt === null
      ? []
      : [
          {
            id: 'approved',
            label: t('approved'),
            value: t('whoOn', {
              name: order.approvedByName ?? t('someone'),
              date: formatDate(order.approvedAt),
            }),
          },
        ]),
    ...(order.sentAt === null
      ? []
      : [
          {
            id: 'sent',
            label: t('sent'),
            value: t(order.sentVia === 'email' ? 'byEmailOn' : 'byHandOn', {
              date: formatDate(order.sentAt),
            }),
          },
        ]),
  ];
  return (
    <Section title={t('title')}>
      <Facts items={facts} />
      {order.notes === null ? null : (
        <Facts layout="stacked" items={[{ id: 'note', label: t('note'), value: order.notes }]} />
      )}
    </Section>
  );
}

/** Whom to call about the order, one press away. */
async function WhoToCall({
  order,
  person,
}: {
  order: PurchaseOrderDto;
  person: PurchaseArrivalsDto['person'];
}) {
  const t = await getTranslations('buying.order.call');
  return (
    <Section title={t('title')} link={<Link href={vendorHref(order.vendorId)}>{t('vendor')}</Link>}>
      {person === null ? (
        <p className="text-text-muted">{t('nobody')}</p>
      ) : (
        <div className="flex flex-col items-start gap-2">
          <p>
            <span className="font-semibold">{person.name}</span>
            {person.role === null ? null : `, ${person.role}`}
          </p>
          {person.phone === null ? (
            <p className="text-text-muted">{t('noNumber')}</p>
          ) : (
            <CallButton
              phone={person.phone}
              label={t('callPerson', { name: person.name, number: formatPhone(person.phone) })}
            >
              {formatPhone(person.phone)}
            </CallButton>
          )}
        </div>
      )}
    </Section>
  );
}

/**
 * An order's page (docs/03-roadmap-appendix/phase3.md §7.2), rendered on the server: its lines and
 * sums, what came in, where it goes and whom to call. Rates, amounts and the tax split are printed
 * only when the order arrived with them, which `getPurchaseOrder` does only for a holder of
 * `procurement.rate.read`; for anyone else nothing says that there is more.
 */
export function OrderSheet({
  order,
  arrivals,
  children,
}: {
  order: PurchaseOrderDto | PurchaseOrderWithRatesDto;
  /** What came in and whom to call; undefined when it could not be read, which `children` says. */
  arrivals: PurchaseArrivalsDto | undefined;
  children?: ReactNode;
}) {
  return (
    // By the page's own width in the reader's text size, so that large text has the whole of it.
    <div className="@container min-w-0">
      <div className="grid min-w-0 gap-x-9 gap-y-8 @3xl:grid-cols-[minmax(0,5fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-8">
          <OrderLines order={order} />
          {arrivals === undefined ? null : (
            <Arrivals arrivals={arrivals} entityId={order.entityId} />
          )}
          {children}
        </div>
        <div className="flex min-w-0 flex-col gap-8">
          <Delivery order={order} />
          {arrivals === undefined ? null : <WhoToCall order={order} person={arrivals.person} />}
        </div>
      </div>
    </div>
  );
}
