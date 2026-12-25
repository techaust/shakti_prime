import type { StockCountMovementDto, StockCountReviewDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { NoticeBand } from '@shakti/ui/notice-band';
import { PlainTable } from '@shakti/ui/plain-table';
import { WaitBand } from '@shakti/ui/wait-band';
import { getTranslations } from 'next-intl/server';
import { formatDateTime, formatRupees } from '../../../screens/format';
import { formatQty } from '../../../screens/inventory';
import { oneOf } from '../../../screens/words';
import { STOCK_REASONS } from '../../../screens/contract-values';
import { formatSignedQty, type ReviewItem } from '../../../screens/stock-counts';
import { CountAgainButton, PostCountButton } from './review-buttons';

const signed = (qty: string) => formatSignedQty(qty, formatQty);
/** What the records held: a movement during the count may have taken them below zero. */
const held = (qty: string) => signed(qty).replace(/^\+/, '');

/**
 * What the count waits for: the rest of the counting, a line that cannot be posted, or the
 * Inventory Manager's own check, with the button that posts it. A finished count waits for nothing.
 */
export async function ReviewBand({
  review,
  items,
}: {
  review: StockCountReviewDto;
  items: readonly ReviewItem[];
}) {
  const t = await getTranslations('inventory.counts.review.band');
  const { count, progress } = review;
  const left = progress.toCount + progress.recountOpen;
  const refused = items.filter((item) => item.refusal !== null).length;
  const differ = items.filter((item) => item.differs).length;
  if (count.state === 'cancelled') {
    return (
      <NoticeBand
        tone="plain"
        title={t('cancelled')}
        {...(count.cancelReason === null ? {} : { detail: count.cancelReason })}
      />
    );
  }
  if (count.state === 'posted') return null;
  if (progress.itemsInBins === 0 && count.state !== 'review') {
    return (
      <WaitBand tone="others" title={t('none')} detail={t('noneNote')} who={t('storeCounts')} />
    );
  }
  if (left > 0 || count.state !== 'review') {
    return (
      <WaitBand
        tone="others"
        title={
          progress.recountOpen > 0 && progress.toCount === 0
            ? t('askedAgain', { count: progress.recountOpen })
            : left === 0
              ? t('toSend')
              : t('left', { count: left, all: progress.itemsInBins })
        }
        detail={t('leftNote')}
        who={left === 0 ? t('storeSends') : t('storeCounts')}
      />
    );
  }
  if (refused > 0) {
    return (
      <WaitBand tone="failed" title={t('refused', { count: refused })} detail={t('refusedNote')} />
    );
  }
  return (
    <WaitBand
      tone="you"
      title={differ === 0 ? t('same') : t('differ', { count: differ, all: items.length })}
      detail={differ === 0 ? t('sameNote') : t('differNote')}
      action={<PostCountButton>{t('post')}</PostCountButton>}
    />
  );
}

/**
 * The items of a count against the records, each with its serial numbers that differ, what moved in
 * its bin meanwhile and why it cannot be posted. `value` adds what each difference is worth at cost,
 * for whoever reads costs.
 */
export async function ReviewItems({
  items,
  caption,
  asksAgain,
  value,
}: {
  items: readonly ReviewItem[];
  caption: string;
  /** Each may still be asked for again. */
  asksAgain: boolean;
  value: boolean;
}) {
  const t = await getTranslations('inventory.counts.review');
  const errors = await getTranslations('errors');
  const facts = (item: ReviewItem) =>
    [
      t('inBin', { bin: item.binCode }),
      ...(item.missing.length === 0
        ? []
        : [t('missing', { count: item.missing.length, serials: item.missing.join(', ') })]),
      ...(item.extra.length === 0
        ? []
        : [t('extra', { count: item.extra.length, serials: item.extra.join(', ') })]),
      ...item.foundFrom.map(({ serialNo, bin, hub }) =>
        t('foundFrom', { serial: serialNo, bin, hub }),
      ),
      ...(Number(item.moved) === 0 ? [] : [t('moved', { qty: signed(item.moved) })]),
      ...(item.firstCount === null
        ? item.countedTwice
          ? [t('twice')]
          : []
        : [t('firstCount', { qty: formatQty(item.firstCount) })]),
    ].join(' ');
  return (
    <PlainTable
      caption={caption}
      rows={items}
      rowKey={(item) => item.id}
      columns={[
        {
          id: 'item',
          header: t('columns.item'),
          primary: true,
          cell: (item) => (
            <span className="flex min-w-0 flex-col">
              <span className="font-semibold break-words">{item.itemName}</span>
              <span className="text-text-muted text-body-dense">{facts(item)}</span>
              {item.refusal === null ? null : (
                <span className="text-warning">{errors(item.refusal)}</span>
              )}
            </span>
          ),
        },
        {
          id: 'records',
          header: t('columns.records'),
          align: 'end',
          numeric: true,
          cell: (item) => held(item.expected),
        },
        {
          id: 'counted',
          header: t('columns.counted'),
          align: 'end',
          numeric: true,
          cell: (item) =>
            item.recountOpen ? (
              <StatusBadge tone="warning">{t('recountOpen')}</StatusBadge>
            ) : item.counted === null ? (
              <span className="text-text-muted">{t('notCounted')}</span>
            ) : (
              formatQty(item.counted)
            ),
        },
        {
          id: 'difference',
          header: t('columns.difference'),
          align: 'end',
          numeric: true,
          cell: (item) =>
            item.difference === null ? (
              ''
            ) : (
              <span
                className={
                  item.differs
                    ? `font-semibold ${Number(item.difference) > 0 ? 'text-success' : 'text-danger'}`
                    : 'text-text-muted'
                }
              >
                {signed(item.difference)}
              </span>
            ),
        },
        ...(value
          ? [
              {
                id: 'value',
                header: t('columns.value'),
                align: 'end' as const,
                numeric: true,
                cell: (item: ReviewItem) =>
                  item.value === null ? (
                    <span className="text-text-muted">{t('noCost')}</span>
                  ) : (
                    formatRupees(item.value)
                  ),
              },
            ]
          : []),
      ]}
      {...(asksAgain
        ? {
            actions: {
              label: t('columns.actions'),
              cell: (item: ReviewItem) =>
                item.counted === null || item.recountOpen ? null : (
                  <CountAgainButton
                    binId={item.binId}
                    itemId={item.itemId}
                    itemName={item.itemName}
                    binCode={item.binCode}
                  />
                ),
            },
          }
        : {})}
    />
  );
}

/** What the differences are worth together, and why a unit found in another bin is not in it. */
export async function ReviewValue({
  value,
  items,
}: {
  value: string;
  items: readonly ReviewItem[];
}) {
  const t = await getTranslations('inventory.counts.review');
  return (
    <div className="flex flex-col gap-1 text-right">
      <p className="font-semibold">{t('netValue', { value: formatRupees(value) })}</p>
      {items.some((item) => item.foundElsewhere) ? (
        <p className="text-text-muted">{t('foundElsewhere')}</p>
      ) : null}
    </div>
  );
}

/** The stock that moved in the counted bins meanwhile, which the differences already allow for. */
export async function CountMovements({
  movements,
  more,
}: {
  movements: readonly StockCountMovementDto[];
  more: boolean;
}) {
  if (movements.length === 0) return null;
  const t = await getTranslations('inventory.counts.review');
  const reasons = await getTranslations('inventory.reasons');
  return (
    <Fold title={t('movementsCaption')} count={movements.length}>
      <div className="flex flex-col gap-3 pt-2">
        <PlainTable
          caption={t('movementsCaption')}
          rows={movements}
          rowKey={(movement) => movement.id}
          columns={[
            {
              id: 'item',
              header: t('movementColumns.item'),
              primary: true,
              cell: (m) => (m.serialNo === null ? m.sku : `${m.sku}, ${m.serialNo}`),
            },
            {
              id: 'reason',
              header: t('movementColumns.reason'),
              cell: (m) => (oneOf(STOCK_REASONS, m.reason) ? reasons(m.reason) : ''),
            },
            { id: 'from', header: t('movementColumns.from'), cell: (m) => m.fromBinCode ?? '' },
            { id: 'to', header: t('movementColumns.to'), cell: (m) => m.toBinCode ?? '' },
            {
              id: 'when',
              header: t('movementColumns.movedAt'),
              cell: (m) => <time dateTime={m.movedAt}>{formatDateTime(m.movedAt)}</time>,
            },
            {
              id: 'qty',
              header: t('movementColumns.qty'),
              align: 'end',
              numeric: true,
              cell: (m) => formatQty(m.qty),
            },
          ]}
        />
        {more ? <p className="text-text-muted">{t('moreMovements')}</p> : null}
      </div>
    </Fold>
  );
}
