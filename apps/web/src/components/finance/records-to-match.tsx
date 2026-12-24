import type { ReconCandidateDto, ReconQueueItemDto } from '@shakti/contracts';
import { fromPaise, toPaise } from '@shakti/domain';
import { Button, StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatRupees } from '../../screens/format';
import { findOrderHref } from '../../screens/tally-work';
import { OrderName } from './order-name';
import { RecordCell, recordWords } from './tally-record';
import { MatchRecord } from './tally-record-questions';

/** The one order a record seems to belong to, which one press may match: none when several fit. */
function onlyOrder(v: ReconQueueItemDto): ReconCandidateDto | undefined {
  return v.state === 'unlinked' && !v.restricted && v.candidates.length === 1
    ? v.candidates[0]
    : undefined;
}

/** A receipt or a credit note of more than the order still owes, which the command refuses. */
const isTooMuch = (v: ReconQueueItemDto, order: ReconCandidateDto) =>
  v.type !== 'sales' && toPaise(v.amount) > toPaise(order.owed);

/**
 * The records from Tally that found no order by themselves, the way each can go: Match where one
 * order seems to be its own, Choose the order where several do, Find the order where none does. A
 * purchase, and a record gone from Tally, only say why nothing is to be done.
 */
export async function RecordsToMatch({
  rows,
  company,
  opensOrders,
}: {
  rows: readonly ReconQueueItemDto[];
  /** The company as the address holds it. */
  company: string | undefined;
  /** The reader may open orders. */
  opensOrders: boolean;
}) {
  const t = await getTranslations('tallyWork');
  const words = await recordWords();
  return (
    <PlainTable
      caption={t('toMatch.caption')}
      rows={rows}
      rowKey={(v) => v.voucherId}
      columns={[
        {
          id: 'record',
          header: t('columns.record'),
          primary: true,
          cell: (v) => <RecordCell record={v} />,
        },
        {
          id: 'amount',
          header: t('columns.amount'),
          align: 'end',
          numeric: true,
          cell: (v) => <span className="font-semibold">{formatRupees(v.amount)}</span>,
        },
        {
          id: 'order',
          header: t('toMatch.belongsTo'),
          cell: (v) => <BelongsTo voucher={v} company={company} opensOrders={opensOrders} />,
        },
      ]}
      actions={{
        label: t('toMatch.action'),
        cell: (v) => {
          if (v.restricted || v.state === 'tombstoned') return null;
          const order = onlyOrder(v);
          return order === undefined || isTooMuch(v, order) ? (
            <Button asChild size="sm" variant="secondary">
              <Link
                href={findOrderHref(company, v.voucherId)}
                prefetch={false}
                aria-label={t('toMatch.findFor', { record: words.nameOf(v) })}
              >
                {t(v.candidates.length > 1 ? 'toMatch.choose' : 'toMatch.find')}
              </Link>
            </Button>
          ) : (
            <MatchRecord
              input={{
                entityId: v.entityId,
                voucherId: v.voucherId,
                refType: order.refType,
                refId: order.refId,
              }}
              {...words.match(v, order)}
            />
          );
        },
      }}
    />
  );
}

/** The orders a record could be of, and what a match would do; or why there is none. */
async function BelongsTo({
  voucher: v,
  company,
  opensOrders,
}: {
  voucher: ReconQueueItemDto;
  company: string | undefined;
  opensOrders: boolean;
}) {
  const t = await getTranslations('tallyWork');
  const note = (text: string) => (
    <span className="text-text-muted text-body-dense break-words">{text}</span>
  );
  if (v.state === 'tombstoned') {
    return (
      <span className="flex flex-col items-start gap-1 max-md:items-end">
        <StatusBadge tone="neutral">{t('toMatch.removed')}</StatusBadge>
        {note(t('toMatch.removedNote'))}
      </span>
    );
  }
  if (v.restricted) return note(t('toMatch.purchase'));
  if (v.candidates.length === 0) {
    return (
      <span className="flex flex-col">
        <span className="text-text-muted">{t('toMatch.none')}</span>
        {note(
          v.buyerOrderNo === null
            ? t('toMatch.noneNote')
            : t('toMatch.noneNumber', { number: v.buyerOrderNo }),
        )}
      </span>
    );
  }
  const only = onlyOrder(v);
  const follows = only === undefined ? undefined : await effect(v, only);
  return (
    <span className="flex flex-col">
      {v.candidates.map((order) => (
        <span key={`${order.refType}:${order.refId}`} className="flex flex-col">
          <OrderName
            entityId={v.entityId}
            order={{ id: order.orderId, soNo: order.soNo }}
            customer={order.customerName}
            opens={opensOrders}
          />
          {note(follows ?? t('toMatch.owes', { owed: formatRupees(order.owed) }))}
        </span>
      ))}
      {only === undefined || isTooMuch(v, only) ? null : (
        <Link
          href={findOrderHref(company, v.voucherId)}
          prefetch={false}
          className="text-accent-text text-body-dense self-start hover:underline max-md:self-end"
        >
          {t('toMatch.another')}
        </Link>
      )}
    </span>
  );
}

/** What stands on the order once this record is matched to it. */
async function effect(v: ReconQueueItemDto, order: ReconCandidateDto): Promise<string> {
  const t = await getTranslations('tallyWork.toMatch');
  if (v.type === 'sales') return t('sale');
  const owed = formatRupees(order.owed);
  if (isTooMuch(v, order)) return t('tooMuch', { owed });
  const rest = toPaise(order.owed) - toPaise(v.amount);
  if (rest === 0n) return t('paysAll');
  return t('leaves', { owed, rest: formatRupees(fromPaise(rest)) });
}
