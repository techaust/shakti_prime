import type {
  PurchaseWorkRowDto,
  VendorContactDto,
  VendorDto,
  VendorQuoteDto,
} from '@shakti/contracts';
import { Button, EmptyState, StatusBadge, type CardField } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { Fold } from '@shakti/ui/fold';
import { NoticeBand } from '@shakti/ui/notice-band';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatDate, formatPhone, formatRupees } from '../../screens/format';
import { formatRate, QUOTE_STATUS_TONE } from '../../screens/procurement';
import { purchaseHref } from '../../screens/buying-links';
import { quantityWords } from '../../screens/quantity-words';
import type { SuppliedRow } from '../../screens/vendor-supplies';
import { CallButton } from './call-button';
import { standingOf, type PurchaseWorth } from './purchase-list';
import { SuppliesPlace, VendorMore, VendorTaskButton, type VendorMoreItem } from './vendor-tasks';

const muted = 'text-text-muted text-body-dense';
const link = 'text-accent-text underline-offset-4 hover:underline';

/** What the reader may do with this vendor. */
export interface VendorRights {
  writes: boolean;
  /** Records and withdraws quotes in at least one company. */
  quotes: boolean;
}

/**
 * Says over the page that the vendor is off the list. One the undo of an import took off comes back
 * with the next file that holds its GSTIN, so whoever may change vendors can keep it archived.
 */
export async function VendorArchived({ mayKeep }: { mayKeep: boolean }) {
  const t = await getTranslations('buying.vendor.archived');
  return (
    <NoticeBand
      tone="plain"
      title={t('title')}
      detail={t(mayKeep ? 'undone' : 'note')}
      action={
        mayKeep ? (
          <VendorTaskButton task={{ do: 'keepArchived' }}>{t('keep')}</VendorTaskButton>
        ) : undefined
      }
    />
  );
}

/** The orders open with the vendor, each with where it stands; its total for a reader of rates. */
export async function VendorOrders({
  rows,
  worth,
  companies,
  all,
  more,
}: {
  rows: readonly PurchaseWorkRowDto[];
  worth: ReadonlyMap<string, PurchaseWorth> | undefined;
  /** The companies' names, while the page covers several. */
  companies: Readonly<Record<number, string>> | undefined;
  /** The vendor's orders in the list of purchase orders. */
  all: Route;
  /** There are more open orders than these. */
  more: boolean;
}) {
  const [t, work] = await Promise.all([
    getTranslations('buying.vendor.orders'),
    getTranslations('buying.work'),
  ]);
  const standings = new Map(
    await Promise.all(
      rows.map(
        async (row) =>
          [
            row.id,
            await standingOf(
              row,
              { writes: false, approves: false, receives: false },
              worth?.get(row.id),
            ),
          ] as const,
      ),
    ),
  );
  const columns: PlainTableColumn<PurchaseWorkRowDto>[] = [
    {
      id: 'order',
      header: t('order'),
      primary: true,
      cell: (row) => (
        <span className="flex min-w-0 flex-col">
          <Link href={purchaseHref(row.id)} className="font-semibold hover:underline">
            {row.poNo}
          </Link>
          <span className={muted}>
            {[
              row.moreItems === 0
                ? row.firstItem
                : t('items', { item: row.firstItem, count: row.moreItems }),
              ...(companies === undefined ? [] : [companies[row.entityId] ?? '']),
            ].join(', ')}
          </span>
        </span>
      ),
    },
    {
      id: 'standing',
      header: work('columns.standing'),
      phoneLabel: null,
      cell: (row) => {
        const standing = standings.get(row.id);
        return standing === undefined ? null : (
          <StatusBadge tone={standing.tone}>{standing.badge}</StatusBadge>
        );
      },
    },
    {
      id: 'due',
      header: work('columns.due'),
      numeric: true,
      cell: (row) =>
        row.expectedAt === null ? (
          <span className="text-text-muted">{work('noDay')}</span>
        ) : (
          <time dateTime={row.expectedAt} className="md:whitespace-nowrap">
            {formatDate(row.expectedAt)}
          </time>
        ),
    },
    ...(worth === undefined
      ? []
      : ([
          {
            id: 'total',
            header: work('columns.total'),
            align: 'end',
            numeric: true,
            cell: (row) => {
              const total = worth.get(row.id)?.totals?.grandTotal;
              return total === undefined ? (
                <span className="text-text-muted">{work('noTotal')}</span>
              ) : (
                formatRupees(total)
              );
            },
          },
        ] satisfies PlainTableColumn<PurchaseWorkRowDto>[])),
  ];
  return (
    <Section
      title={t('title')}
      {...(rows.length === 0 || more ? {} : { note: String(rows.length) })}
      link={<Link href={all}>{more ? t('seeAll') : t('past')}</Link>}
    >
      {rows.length === 0 ? (
        <p className="text-text-muted">{t('none')}</p>
      ) : (
        <PlainTable caption={t('title')} rows={rows} rowKey={(row) => row.id} columns={columns} />
      )}
    </Section>
  );
}

/** For whom a quote was given, when the page covers more than one company. */
type QuotedTo = (entityId: number | null) => string | undefined;

/** Until when a quote holds, or that it has ended or not begun. */
function validity(
  quote: VendorQuoteDto,
  t: Awaited<ReturnType<typeof getTranslations<'buying.vendor.supplies'>>>,
) {
  const day = (iso: string) => (
    <time dateTime={iso} className="md:whitespace-nowrap">
      {formatDate(iso)}
    </time>
  );
  if (quote.status === 'live') return day(quote.validUntil);
  if (quote.status === 'upcoming') {
    return (
      <span className="flex flex-col items-start gap-0.5">
        <StatusBadge tone={QUOTE_STATUS_TONE.upcoming}>
          {t.rich('from', { day: () => day(quote.validFrom) })}
        </StatusBadge>
        <span className={muted}>{t.rich('until', { day: () => day(quote.validUntil) })}</span>
      </span>
    );
  }
  return (
    <StatusBadge tone={quote.status === 'expired' ? 'warning' : 'neutral'}>
      {quote.status === 'expired'
        ? t.rich('ended', { day: () => day(quote.validUntil) })
        : t('withdrawn')}
    </StatusBadge>
  );
}

/**
 * What the vendor supplies. A reader of rates sees each item with its quote; anyone else the items
 * alone, with nothing to say that a rate exists.
 */
export async function VendorSupplies({
  rows,
  earlier,
  rates,
  rights,
  quotedTo,
}: {
  rows: readonly SuppliedRow[];
  earlier: readonly VendorQuoteDto[];
  /** The reader reads supplier rates. */
  rates: boolean;
  rights: VendorRights;
  quotedTo: QuotedTo;
}) {
  const [t, kinds, units, each] = await Promise.all([
    getTranslations('buying.vendor.supplies'),
    getTranslations('procurement.categories'),
    getTranslations('procurement.qty'),
    getTranslations('procurement.perUnit'),
  ]);
  const words = quantityWords(units);
  const title = rates ? t('titleRates') : t('title');
  const known = new Set<string>();
  const columns: PlainTableColumn<SuppliedRow>[] = [
    {
      id: 'item',
      header: t('item'),
      primary: true,
      cell: (row) => {
        const company = row.quote === undefined ? undefined : quotedTo(row.quote.entityId);
        return (
          <span className="flex min-w-0 flex-col">
            <span className="font-semibold">{row.name}</span>
            <span className={muted}>
              {[
                row.sku,
                ...(row.code === null ? [] : [t('theirCode', { code: row.code })]),
                ...(row.preferred ? [t('preferred')] : []),
                ...(company === undefined ? [] : [company]),
              ].join(', ')}
            </span>
            {row.listed ? null : <span className={muted}>{t('notListed')}</span>}
          </span>
        );
      },
    },
    ...(rates
      ? ([
          {
            id: 'least',
            header: t('least'),
            cell: ({ quote }) =>
              quote === undefined ? (
                <span className="text-text-muted">{t('noQuote')}</span>
              ) : (
                <span className="flex min-w-0 flex-col">
                  <span>{quote.moq === null ? t('any') : words(quote.moq, quote.unit)}</span>
                  {quote.leadTimeDays === null ? null : (
                    <span className={muted}>{t('within', { count: quote.leadTimeDays })}</span>
                  )}
                </span>
              ),
          },
          {
            id: 'until',
            header: t('validUntil'),
            cell: ({ quote }) =>
              quote === undefined ? (
                <span className="text-text-muted">{t('noDay')}</span>
              ) : (
                validity(quote, t)
              ),
          },
          {
            id: 'rate',
            header: t('rate'),
            align: 'end',
            numeric: true,
            cell: ({ quote }) =>
              quote === undefined ? (
                <span className="text-text-muted">{t('noRate')}</span>
              ) : (
                <span className="flex flex-col">
                  <span>{formatRate(quote.rate)}</span>
                  <span className={muted}>{each(quote.unit)}</span>
                  {quote.packInUse ? null : <span className={muted}>{t('otherPack')}</span>}
                </span>
              ),
          },
        ] satisfies PlainTableColumn<SuppliedRow>[])
      : ([
          {
            id: 'kind',
            header: t('kind'),
            cell: (row) => (row.kind === undefined ? '' : kinds(row.kind)),
          },
        ] satisfies PlainTableColumn<SuppliedRow>[])),
  ];
  const menus = new Map(
    rows.map((row) => {
      const { quote } = row;
      const first = !known.has(row.itemId);
      known.add(row.itemId);
      const items: VendorMoreItem[] = [
        ...(rights.writes && !row.listed && first
          ? [
              {
                id: 'add',
                label: t('more.add'),
                task: { do: 'addToList' as const, itemId: row.itemId, itemName: row.name },
              },
            ]
          : []),
        ...(rights.quotes
          ? [
              {
                id: 'quote',
                label: t('more.quote'),
                task: { do: 'quote' as const, itemId: row.itemId },
              },
            ]
          : []),
        ...(quote?.fileId == null
          ? []
          : [
              {
                id: 'document',
                label: t('more.document'),
                task: { do: 'document' as const, fileId: quote.fileId },
              },
            ]),
        ...(rights.writes && row.listed && first
          ? [
              {
                id: 'takeOff',
                label: t('more.takeOff'),
                task: { do: 'takeOff' as const, itemId: row.itemId, itemName: row.name },
              },
            ]
          : []),
        ...(rights.quotes && quote !== undefined && quote.status !== 'expired'
          ? [
              {
                id: 'withdraw',
                label: t('more.withdraw'),
                serious: true,
                task: { do: 'withdraw' as const, quote: { id: quote.id, itemName: row.name } },
              },
            ]
          : []),
      ];
      return [row.key, items] as const;
    }),
  );
  return (
    <Section title={title} {...(rows.length === 0 ? {} : { note: String(rows.length) })}>
      <SuppliesPlace label={title}>
        {rows.length === 0 ? (
          <EmptyState
            title={t('empty.title')}
            message={rights.writes ? t('empty.next') : t('empty.note')}
            {...(rights.writes
              ? {
                  action: <VendorTaskButton task={{ do: 'item' }}>{t('add')}</VendorTaskButton>,
                }
              : {})}
          />
        ) : (
          <>
            <PlainTable
              caption={title}
              rows={rows}
              rowKey={(row) => row.key}
              columns={columns}
              {...([...menus.values()].some((items) => items.length > 0)
                ? {
                    actions: {
                      label: t('actions'),
                      cell: (row: SuppliedRow) => (
                        <VendorMore
                          label={t('more.label', { item: row.name })}
                          items={menus.get(row.key) ?? []}
                        />
                      ),
                    },
                  }
                : {})}
            />
            {rights.writes ? (
              <div>
                <VendorTaskButton task={{ do: 'item' }}>{t('add')}</VendorTaskButton>
              </div>
            ) : null}
          </>
        )}
        {earlier.length === 0 ? null : (
          <Fold title={t('earlier')} count={earlier.length}>
            <PlainTable
              caption={t('earlier')}
              rows={earlier}
              rowKey={(quote) => quote.id}
              columns={[
                {
                  id: 'item',
                  header: t('item'),
                  primary: true,
                  cell: (quote) => (
                    <span className="flex min-w-0 flex-col">
                      <span className="font-semibold">{quote.itemName}</span>
                      <span className={muted}>
                        {[quote.sku, quotedTo(quote.entityId) ?? []].flat().join(', ')}
                      </span>
                    </span>
                  ),
                },
                { id: 'until', header: t('was'), cell: (quote) => validity(quote, t) },
                {
                  id: 'rate',
                  header: t('rate'),
                  align: 'end',
                  numeric: true,
                  cell: (quote) => (
                    <span className="flex flex-col">
                      <span>{formatRate(quote.rate)}</span>
                      <span className={muted}>{each(quote.unit)}</span>
                      {quote.packInUse ? null : <span className={muted}>{t('otherPack')}</span>}
                    </span>
                  ),
                },
              ]}
              {...(earlier.some((quote) => quote.fileId !== null)
                ? {
                    actions: {
                      label: t('actions'),
                      cell: (quote: VendorQuoteDto) => (
                        <VendorMore
                          label={t('more.label', { item: quote.itemName })}
                          items={
                            quote.fileId === null
                              ? []
                              : [
                                  {
                                    id: 'document',
                                    label: t('more.document'),
                                    task: { do: 'document', fileId: quote.fileId },
                                  },
                                ]
                          }
                        />
                      ),
                    },
                  }
                : {})}
            />
          </Fold>
        )}
      </SuppliesPlace>
    </Section>
  );
}

/** The people at the vendor, each one press away. */
export async function VendorPeople({
  contacts,
  rights,
}: {
  contacts: readonly VendorContactDto[];
  rights: VendorRights;
}) {
  const t = await getTranslations('buying.vendor.people');
  return (
    <Section title={t('title')}>
      {contacts.length === 0 ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-text-muted">{t('nobody')}</p>
          {rights.writes ? (
            <VendorTaskButton task={{ do: 'people' }}>{t('add')}</VendorTaskButton>
          ) : null}
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {contacts.map(({ id, name, role, phone, email }) => (
            <li key={id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <span className="flex min-w-0 flex-col">
                <span className="font-semibold">{name}</span>
                {role === null ? null : <span className={muted}>{role}</span>}
                {email === null ? null : (
                  <a
                    href={`mailto:${email}`}
                    className={`${link} max-md:min-h-control-phone break-all max-md:inline-flex max-md:items-center`}
                  >
                    {email}
                  </a>
                )}
                {phone === null && email === null ? (
                  <span className={muted}>{t('noNumber')}</span>
                ) : null}
              </span>
              {phone === null ? null : (
                <CallButton
                  phone={phone}
                  label={t('callPerson', { name, number: formatPhone(phone) })}
                >
                  {formatPhone(phone)}
                </CallButton>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** How the vendor is paid, how soon it delivers, and what its invoice carries. */
export async function VendorTerms({ vendor }: { vendor: VendorDto }) {
  const t = await getTranslations('buying.vendor.terms');
  const { line1, line2, city, pin } = vendor.address;
  const address = [line1, line2, [city, pin].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const days = (count: number | null) => (count === null ? t('unknown') : t('days', { count }));
  const facts: CardField[] = [
    { id: 'pay', label: t('pay'), value: days(vendor.paymentTermsDays) },
    { id: 'lead', label: t('lead'), value: days(vendor.leadTimeDays) },
    { id: 'gstin', label: t('gstin'), value: vendor.gstin ?? t('noGstin'), numeric: true },
    ...(vendor.gstin === null && vendor.pan !== null
      ? [{ id: 'pan', label: t('pan'), value: vendor.pan, numeric: true }]
      : []),
  ];
  return (
    <Section title={t('title')}>
      <Facts items={facts} />
      <Facts
        layout="stacked"
        items={[
          { id: 'address', label: t('address'), value: address === '' ? t('unknown') : address },
          ...(vendor.notes === null ? [] : [{ id: 'note', label: t('note'), value: vendor.notes }]),
        ]}
      />
    </Section>
  );
}

/** A plain link that looks like the page's button. */
export function NewOrderButton({ vendorId, children }: { vendorId: string; children: string }) {
  return (
    <Button asChild>
      <Link href={`/procurement/orders/new?vendor=${vendorId}` as Route}>{children}</Link>
    </Button>
  );
}
