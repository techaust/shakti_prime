'use client';

import type {
  LinkedVoucherDto,
  LinkedVoucherPageDto,
  ReconCandidateDto,
  ReconQueueItemDto,
  ReconQueuePageDto,
} from '@shakti/contracts';
import {
  Button,
  DataGrid,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  Input,
  Select,
  StatusBadge,
  toast,
  type DataGridColumn,
} from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useId, useState, type SyntheticEvent } from 'react';
import {
  searchReconTargets,
  linkVoucher,
  listLinkedVouchers,
  listReconQueue,
  unlinkVoucher,
} from '../../actions/reconciliation';
import { formatDate, formatRupees } from '../../screens/format';
import { orderHref } from '../../screens/orders';
import { RECON_PAGE_SIZE } from '../../screens/reconciliation';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery } from '../screens/use-command';

/**
 * Reconciliation (TC3, docs/03-roadmap-appendix/phase5.md §7.1, `finance.recon.write`): the Tally
 * records of one company the platform could not match to an order on its own, each with the
 * orders it could belong to, which Accounts link here; and the records linked, newest first, to
 * unlink one linked wrongly. A link pays the order's payments from a receipt, reduces what is owed
 * from a credit note, and marks a dispatched order invoiced from a sale; an unlink takes all of it
 * back.
 */
export function ReconciliationScreen({
  entityId,
  companies,
  initialWaiting,
  initialLinked,
}: {
  entityId: number;
  /** The companies the caller may choose between, by id. */
  companies: Record<number, string>;
  initialWaiting: ReconQueuePageDto;
  initialLinked: LinkedVoucherPageDto;
}) {
  const t = useTranslations('reconciliation');
  const common = useTranslations('common');
  const router = useRouter();
  const id = useId();
  const [waiting, setWaiting] = useState(initialWaiting);
  const [linked, setLinked] = useState(initialLinked);
  const [linking, setLinking] = useState<ReconQueueItemDto | undefined>();
  const waitingQuery = useQuery<ReconQueuePageDto>();
  const linkedQuery = useQuery<LinkedVoucherPageDto>();
  const link = useCommand(linkVoucher);
  const unlink = useCommand(unlinkVoucher);

  const loadWaiting = waitingQuery.load;
  const loadLinked = linkedQuery.load;
  const reload = useCallback(() => {
    loadWaiting(() => listReconQueue({ entityId, limit: RECON_PAGE_SIZE }), setWaiting);
    loadLinked(() => listLinkedVouchers({ entityId, limit: RECON_PAGE_SIZE }), setLinked);
  }, [entityId, loadWaiting, loadLinked]);

  const linkTo = (voucher: ReconQueueItemDto, target: ReconCandidateDto) => {
    link.run(
      { entityId, voucherId: voucher.voucherId, refType: target.refType, refId: target.refId },
      () => {
        setLinking(undefined);
        toast.success(t('linked', { order: target.soNo }));
        reload();
      },
    );
  };

  const voucherCells = {
    date: (v: { voucherDate: string }) => (
      <time dateTime={v.voucherDate} data-dynamic>
        {formatDate(v.voucherDate)}
      </time>
    ),
    record: (v: {
      voucherNo: string;
      type: ReconQueueItemDto['type'];
      partyName: string | null;
    }) => (
      <span>
        <span className="block" data-dynamic>
          {t(`voucherType.${v.type}`)} {v.voucherNo === '' ? t('noNumber') : v.voucherNo}
        </span>
        <span className="block text-text-muted" data-dynamic>
          {v.partyName ?? t('noParty')}
        </span>
      </span>
    ),
    amount: (v: { amount: string }) => <span data-dynamic>{formatRupees(v.amount)}</span>,
  };

  const waitingColumns: DataGridColumn<ReconQueueItemDto>[] = [
    { id: 'date', header: t('columns.date'), cell: voucherCells.date },
    { id: 'record', header: t('columns.record'), primary: true, cell: voucherCells.record },
    { id: 'amount', header: t('columns.amount'), numeric: true, cell: voucherCells.amount },
    {
      id: 'orderNo',
      header: t('columns.orderNo'),
      cell: (v) => <span data-dynamic>{v.buyerOrderNo ?? t('noOrderNo')}</span>,
    },
    {
      id: 'suggested',
      header: t('columns.suggested'),
      cell: (v) => {
        if (v.state === 'tombstoned') {
          return <StatusBadge tone="warning">{t('removedInTally')}</StatusBadge>;
        }
        if (v.restricted) return <span className="text-text-muted">{t('purchase')}</span>;
        if (v.candidates.length === 0) {
          return <span className="text-text-muted">{t('noSuggestion')}</span>;
        }
        return (
          <ul className="flex flex-col gap-2">
            {v.candidates.map((c) => (
              <li key={`${c.refType}:${c.refId}`} className="flex flex-wrap items-center gap-2">
                <span data-dynamic>
                  {t('candidate', {
                    order: c.soNo,
                    customer: c.customerName ?? t('customerHidden'),
                    owed: formatRupees(c.owed),
                  })}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  pending={link.pending}
                  aria-label={t('linkLabel', { record: v.voucherNo, order: c.soNo })}
                  onClick={() => {
                    linkTo(v, c);
                  }}
                >
                  {t('link')}
                </Button>
              </li>
            ))}
          </ul>
        );
      },
    },
    {
      id: 'actions',
      header: <span className="sr-only">{t('columns.actions')}</span>,
      align: 'end',
      cell: (v) =>
        v.state === 'unlinked' && !v.restricted ? (
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('findOrderLabel', { record: v.voucherNo })}
            onClick={() => {
              setLinking(v);
            }}
          >
            {t('findOrder')}
          </Button>
        ) : null,
    },
  ];

  const linkedColumns: DataGridColumn<LinkedVoucherDto>[] = [
    { id: 'date', header: t('columns.date'), cell: voucherCells.date },
    { id: 'record', header: t('columns.record'), primary: true, cell: voucherCells.record },
    { id: 'amount', header: t('columns.amount'), numeric: true, cell: voucherCells.amount },
    {
      id: 'order',
      header: t('columns.order'),
      cell: (v) =>
        v.soNo === null ? (
          <span className="text-text-muted">{t('orderHidden')}</span>
        ) : (
          <Link
            href={orderHref(v.entityId, v.orderId)}
            className="text-accent-text hover:underline"
            data-dynamic
          >
            {v.soNo}
          </Link>
        ),
    },
    { id: 'how', header: t('columns.how'), cell: (v) => t(`method.${v.method}`) },
    {
      id: 'actions',
      header: <span className="sr-only">{t('columns.actions')}</span>,
      align: 'end',
      cell: (v) => (
        <Button
          size="sm"
          variant="secondary"
          pending={unlink.pending}
          aria-label={t('unlinkLabel', { record: v.voucherNo })}
          onClick={() => {
            unlink.run({ entityId, voucherId: v.voucherId }, () => {
              toast.success(t('unlinked'));
              reload();
            });
          }}
        >
          {t('unlink')}
        </Button>
      ),
    },
  ];

  const ids = Object.keys(companies).map(Number);
  const more = (
    page: { nextCursor: string | null },
    pending: boolean,
    onLoadMore: (cursor: string) => void,
  ) =>
    page.nextCursor === null
      ? undefined
      : {
          label: common('loadMore'),
          pending,
          onLoadMore: () => {
            if (page.nextCursor !== null) onLoadMore(page.nextCursor);
          },
        };

  return (
    <div className="flex min-w-0 flex-col gap-8">
      {ids.length > 1 ? (
        <div className="max-w-xs">
          <Field id={`${id}-company`} label={t('company')}>
            <Select
              value={String(entityId)}
              onChange={(e) => {
                router.push(`/finance/reconciliation?company=${e.currentTarget.value}` as Route);
              }}
            >
              {ids.map((company) => (
                <option key={company} value={company}>
                  {companies[company]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      ) : null}
      <section aria-labelledby={`${id}-waiting`} className="flex flex-col gap-3">
        <h2 id={`${id}-waiting`} className="text-h2">
          {t('waitingHeading')}
        </h2>
        <p className="text-sm text-text-muted">{t('waitingIntro')}</p>
        <FailureMessage failure={link.failure ?? waitingQuery.failure} />
        <DataGrid
          caption={t('waitingCaption')}
          columns={waitingColumns}
          rows={waiting.items}
          rowKey={(v) => v.voucherId}
          empty={<EmptyState message={t('waitingEmpty')} />}
          loadMore={more(waiting, waitingQuery.pending, (cursor) => {
            waitingQuery.load(
              () => listReconQueue({ entityId, limit: RECON_PAGE_SIZE, cursor }),
              (next) => {
                setWaiting((all) => ({ ...next, items: [...all.items, ...next.items] }));
              },
            );
          })}
        />
      </section>
      <section aria-labelledby={`${id}-linked`} className="flex flex-col gap-3">
        <h2 id={`${id}-linked`} className="text-h2">
          {t('linkedHeading')}
        </h2>
        <p className="text-sm text-text-muted">{t('linkedIntro')}</p>
        <FailureMessage failure={unlink.failure ?? linkedQuery.failure} />
        <DataGrid
          caption={t('linkedCaption')}
          columns={linkedColumns}
          rows={linked.items}
          rowKey={(v) => v.voucherId}
          empty={<EmptyState message={t('linkedEmpty')} />}
          loadMore={more(linked, linkedQuery.pending, (cursor) => {
            linkedQuery.load(
              () => listLinkedVouchers({ entityId, limit: RECON_PAGE_SIZE, cursor }),
              (next) => {
                setLinked((all) => ({ ...next, items: [...all.items, ...next.items] }));
              },
            );
          })}
        />
      </section>
      {linking === undefined ? null : (
        <FindOrderDialog
          entityId={entityId}
          voucher={linking}
          pending={link.pending}
          failure={link.failure}
          onLink={(target) => {
            linkTo(linking, target);
          }}
          onClose={() => {
            setLinking(undefined);
          }}
        />
      )}
    </div>
  );
}

/** Link a waiting record to an order the platform did not suggest, found by its number. */
function FindOrderDialog({
  entityId,
  voucher,
  pending,
  failure,
  onLink,
  onClose,
}: {
  entityId: number;
  voucher: ReconQueueItemDto;
  pending: boolean;
  failure: ReturnType<typeof useCommand>['failure'];
  onLink: (target: ReconCandidateDto) => void;
  onClose: () => void;
}) {
  const t = useTranslations('reconciliation');
  const common = useTranslations('common');
  const id = useId();
  const search = useQuery<ReconCandidateDto[]>();
  const [found, setFound] = useState<ReconCandidateDto[] | undefined>();

  function find(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const number = formText(new FormData(e.currentTarget), 'number').trim();
    if (number === '') return;
    search.load(() => searchReconTargets({ entityId, number }), setFound);
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')}>
        <DialogHeader>
          <DialogTitle>{t('findTitle')}</DialogTitle>
          <DialogDescription>
            {t('findIntro', {
              record: voucher.voucherNo === '' ? t('noNumber') : voucher.voucherNo,
              amount: formatRupees(voucher.amount),
            })}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={find} className="flex flex-col gap-4" noValidate>
          <Field
            id={`${id}-number`}
            label={t('findNumber')}
            helper={t('findHint')}
            actions={
              <Button type="submit" variant="secondary" pending={search.pending}>
                {t('find')}
              </Button>
            }
          >
            <Input name="number" maxLength={60} autoComplete="off" required />
          </Field>
        </form>
        <FailureMessage failure={failure ?? search.failure} />
        {found === undefined ? null : found.length === 0 ? (
          <p className="text-sm text-text-muted">{t('findNone')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {found.map((c) => (
              <li key={`${c.refType}:${c.refId}`} className="flex flex-wrap items-center gap-2">
                <span data-dynamic>
                  {t('candidate', {
                    order: c.soNo,
                    customer: c.customerName ?? t('customerHidden'),
                    owed: formatRupees(c.owed),
                  })}
                </span>
                <Button
                  size="sm"
                  pending={pending}
                  aria-label={t('linkLabel', { record: voucher.voucherNo, order: c.soNo })}
                  onClick={() => {
                    onLink(c);
                  }}
                >
                  {t('link')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
