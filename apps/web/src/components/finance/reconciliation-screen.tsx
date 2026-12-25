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
  EmptyState,
  Field,
  Select,
  StatusBadge,
  toast,
  useFocusTargets,
  type DataGridColumn,
} from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  linkVoucher,
  listLinkedVouchers,
  listReconQueue,
  unlinkVoucher,
} from '../../actions/reconciliation';
import { formatDate, formatRupees } from '../../screens/format';
import { orderHref } from '../../screens/orders';
import { RECON_PAGE_SIZE } from '../../screens/reconciliation';
import { FailureMessage } from '../screens/failure';
import { mayBeSaved } from '../screens/settle';
import { useCommand, useQuery } from '../screens/use-command';

// The questions before a link or an unlink, and the search for an order, load on first use.
const LinkDialog = dynamic(() => import('./reconciliation-dialogs').then((m) => m.LinkDialog), {
  loading: () => null,
});
const UnlinkDialog = dynamic(() => import('./reconciliation-dialogs').then((m) => m.UnlinkDialog), {
  loading: () => null,
});
const FindOrderDialog = dynamic(
  () => import('./reconciliation-dialogs').then((m) => m.FindOrderDialog),
  { loading: () => null },
);

/** The record a dialog is open for: an order suggested or found, one to find, or a link to undo. */
type Open =
  | {
      kind: 'link';
      voucher: ReconQueueItemDto;
      target: ReconCandidateDto;
      /** The button the keyboard goes back to: this order's Link, or Find the order. */
      opener: string;
    }
  | { kind: 'find'; voucher: ReconQueueItemDto }
  | { kind: 'unlink'; voucher: LinkedVoucherDto };

const suggestionKey = (voucherId: string, c: ReconCandidateDto) =>
  `${voucherId}:${c.refType}:${c.refId}`;

/**
 * Reconciliation (TC3, docs/03-roadmap-appendix/phase5.md §7.1, `finance.recon.write`): the Tally
 * records of one company the platform could not match to an order on its own, each with the
 * orders it could belong to, which Accounts link here; and the records linked, newest first, to
 * unlink one linked wrongly. A link pays the order's payments from a receipt, reduces what is owed
 * from a credit note, and marks a dispatched order invoiced from a sale; an unlink takes all of it
 * back. Both ask first, naming the record and the order, an order found by its number too. An
 * unlink undoes only the link its question named; a link or unlink refused reads both lists again,
 * since a colleague may have changed them. A record that left its list leaves the keyboard on that
 * list's heading.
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
  const [open, setOpen] = useState<Open | undefined>();
  const done = useRef(false);
  const openers = useFocusTargets<string>();
  const waitingHeading = useRef<HTMLHeadingElement>(null);
  const linkedHeading = useRef<HTMLHeadingElement>(null);
  const waitingQuery = useQuery<ReconQueuePageDto>();
  const linkedQuery = useQuery<LinkedVoucherPageDto>();
  // Each question is a form of its own, so none opens with the refusal of another.
  const link = useCommand(
    linkVoucher,
    open?.kind === 'link' ? suggestionKey(open.voucher.voucherId, open.target) : undefined,
  );
  const unlink = useCommand(
    unlinkVoucher,
    open?.kind === 'unlink' ? open.voucher.linkId : undefined,
  );

  const loadWaiting = waitingQuery.load;
  const loadLinked = linkedQuery.load;
  const reload = useCallback(() => {
    loadWaiting(() => listReconQueue({ entityId, limit: RECON_PAGE_SIZE }), setWaiting);
    loadLinked(() => listLinkedVouchers({ entityId, limit: RECON_PAGE_SIZE }), setLinked);
  }, [entityId, loadWaiting, loadLinked]);

  const refused = link.failure ?? unlink.failure;
  useEffect(() => {
    if (refused !== undefined && !mayBeSaved(refused)) reload();
  }, [refused, reload]);

  const ask = (next: Open) => {
    done.current = false;
    setOpen(next);
  };
  const close = () => {
    setOpen(undefined);
  };

  const linkTo = (voucher: ReconQueueItemDto, target: ReconCandidateDto) => {
    link.run(
      { entityId, voucherId: voucher.voucherId, refType: target.refType, refId: target.refId },
      () => {
        done.current = true;
        close();
        toast.success(t('linked', { order: target.soNo }));
        reload();
      },
    );
  };

  const unlinkFrom = (voucher: LinkedVoucherDto) => {
    unlink.run({ entityId, voucherId: voucher.voucherId, linkId: voucher.linkId }, () => {
      done.current = true;
      close();
      toast.success(t('unlinked'));
      reload();
    });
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
                  ref={openers.ref(suggestionKey(v.voucherId, c))}
                  size="sm"
                  variant="secondary"
                  aria-label={t('linkLabel', { record: v.voucherNo, order: c.soNo })}
                  onClick={() => {
                    ask({
                      kind: 'link',
                      voucher: v,
                      target: c,
                      opener: suggestionKey(v.voucherId, c),
                    });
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
            ref={openers.ref(v.voucherId)}
            size="sm"
            variant="ghost"
            aria-label={t('findOrderLabel', { record: v.voucherNo })}
            onClick={() => {
              ask({ kind: 'find', voucher: v });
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
          ref={openers.ref(v.voucherId)}
          size="sm"
          variant="secondary"
          aria-label={t('unlinkLabel', { record: v.voucherNo })}
          onClick={() => {
            ask({ kind: 'unlink', voucher: v });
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
        <h2
          id={`${id}-waiting`}
          ref={waitingHeading}
          tabIndex={-1}
          className="text-h2 outline-none"
        >
          {t('waitingHeading')}
        </h2>
        <p className="text-sm text-text-muted">{t('waitingIntro')}</p>
        <FailureMessage failure={waitingQuery.failure} />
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
        <h2 id={`${id}-linked`} ref={linkedHeading} tabIndex={-1} className="text-h2 outline-none">
          {t('linkedHeading')}
        </h2>
        <p className="text-sm text-text-muted">{t('linkedIntro')}</p>
        <FailureMessage failure={linkedQuery.failure} />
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
      {open === undefined ? null : open.kind === 'link' ? (
        <LinkDialog
          voucher={open.voucher}
          target={open.target}
          pending={link.pending}
          failure={link.failure}
          returnFocusTo={() => [
            done.current ? undefined : openers.get(open.opener),
            waitingHeading.current,
          ]}
          onConfirm={() => {
            linkTo(open.voucher, open.target);
          }}
          onClose={close}
        />
      ) : open.kind === 'find' ? (
        <FindOrderDialog
          entityId={entityId}
          voucher={open.voucher}
          returnFocusTo={() => [openers.get(open.voucher.voucherId), waitingHeading.current]}
          onLink={(target) => {
            const { voucher } = open;
            ask({ kind: 'link', voucher, target, opener: voucher.voucherId });
          }}
          onClose={close}
        />
      ) : (
        <UnlinkDialog
          voucher={open.voucher}
          pending={unlink.pending}
          failure={unlink.failure}
          returnFocusTo={() => [
            done.current ? undefined : openers.get(open.voucher.voucherId),
            linkedHeading.current,
          ]}
          onConfirm={() => {
            unlinkFrom(open.voucher);
          }}
          onClose={close}
        />
      )}
    </div>
  );
}
