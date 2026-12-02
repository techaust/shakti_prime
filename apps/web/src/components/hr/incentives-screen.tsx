'use client';

import type {
  IncentiveAccrualState,
  IncentiveMonthPageDto,
  IncentivePayeeRowDto,
  IncentiveStatementDto,
  IncentiveStatementLineDto,
} from '@shakti/contracts';
import {
  Button,
  DataGrid,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  Select,
  StatusBadge,
  Textarea,
  toast,
  type DataGridColumn,
  type StatusTone,
} from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import { cancelIncentive, confirmIncentiveMonth } from '../../actions/incentives';
import { INCENTIVE_REASON_MAX } from '../../screens/contract-values';
import { formatDate, formatPhone, formatRupees } from '../../screens/format';
import { incentivesHref } from '../../screens/incentives';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

interface MonthChoice {
  month: string;
  label: string;
  confirmed: boolean;
}

const STATE_TONE: Record<IncentiveAccrualState, StatusTone> = {
  accrued: 'info',
  released: 'success',
  withdrawn: 'warning',
  cancelled: 'neutral',
};

/** A number of units as people read it: `3`, `2.5`, `12.275`. */
function units(value: string | null): string {
  if (value === null) return '';
  return value.includes('.') ? value.replace(/\.?0+$/, '') : value;
}

/**
 * `/hr/incentives`: a company's closed months; for HR and the Executive the month's people and
 * partners with what each earned and HR's confirmation, and any one's statement; for everyone
 * else their own statement. The server chose the rows the reader may read.
 */
export function IncentivesScreen({
  entityId,
  companies,
  months,
  month,
  page,
  statement,
  own,
  canManage,
  firstPage,
}: {
  entityId: number;
  companies: { id: number; name: string }[];
  months: MonthChoice[];
  month: MonthChoice | undefined;
  page: IncentiveMonthPageDto | undefined;
  statement: IncentiveStatementDto | undefined;
  /** The reader sees their own statement only. */
  own: boolean;
  canManage: boolean;
  /** The list shows a page after the first, so it offers the way back. */
  firstPage: boolean;
}) {
  const t = useTranslations('incentives');
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);

  function choose(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const company = Number(formText(form, 'company') || String(entityId));
    const chosen = formText(form, 'month');
    router.push(
      (company !== entityId || chosen === ''
        ? `/hr/incentives?company=${String(company)}`
        : incentivesHref(company, chosen)) as Route,
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <form onSubmit={choose} className="flex flex-col gap-3" aria-label={t('filters')}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {companies.length > 1 ? (
            <Field id="incentives-company" label={t('company')}>
              <Select name="company" defaultValue={String(entityId)}>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          {months.length > 0 ? (
            <Field id="incentives-month" label={t('month')}>
              <Select name="month" defaultValue={month?.month}>
                {months.map((m) => (
                  <option key={m.month} value={m.month}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
        </div>
        <div>
          <Button type="submit">{t('apply')}</Button>
        </div>
      </form>

      {month === undefined ? (
        <EmptyState message={t('noMonths')} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <p role="status" className="text-text-muted text-sm">
              {month.confirmed ? t('confirmed') : t('notConfirmed')}
            </p>
            {canManage && !month.confirmed ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setConfirming(true);
                }}
              >
                {t('confirmMonth')}
              </Button>
            ) : null}
          </div>
          {page === undefined ? null : (
            <PayeesTable entityId={entityId} month={month} page={page} firstPage={firstPage} />
          )}
          {statement === undefined ? null : (
            <Statement
              statement={statement}
              own={own}
              monthLabel={month.label}
              canCancel={canManage}
            />
          )}
          {confirming ? (
            <ConfirmDialog
              entityId={entityId}
              month={month}
              onClose={() => {
                setConfirming(false);
              }}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

function PayeesTable({
  entityId,
  month,
  page,
  firstPage,
}: {
  entityId: number;
  month: MonthChoice;
  page: IncentiveMonthPageDto;
  firstPage: boolean;
}) {
  const t = useTranslations('incentives');
  const columns: DataGridColumn<IncentivePayeeRowDto>[] = [
    {
      id: 'name',
      header: t('columns.name'),
      primary: true,
      cell: (r) => (
        <span className="flex flex-col">
          <Link
            className="text-primary underline"
            href={
              incentivesHref(entityId, month.month, { payee: { kind: r.kind, id: r.id } }) as Route
            }
          >
            {r.name ?? t('unnamed')}
          </Link>
          {r.kind === 'partner' ? (
            <span className="text-text-muted text-sm">{t('partner')}</span>
          ) : null}
          {r.leftOn === null ? null : (
            <span className="text-text-muted text-sm">
              {t('statement.leftOn', { date: formatDate(r.leftOn) })}
            </span>
          )}
        </span>
      ),
    },
    {
      id: 'earned',
      header: t('columns.earned'),
      numeric: true,
      cell: (r) => formatRupees(r.totals.earned),
    },
    {
      id: 'released',
      header: t('columns.released'),
      numeric: true,
      cell: (r) => formatRupees(r.totals.released),
    },
    {
      id: 'waiting',
      header: t('columns.waiting'),
      numeric: true,
      cell: (r) => formatRupees(r.totals.waiting),
    },
    {
      id: 'withdrawn',
      header: t('columns.withdrawn'),
      numeric: true,
      cell: (r) => formatRupees(r.totals.withdrawn),
    },
  ];
  return (
    <section className="flex flex-col gap-3">
      <DataGrid
        caption={t('payeesCaption', { month: month.label })}
        columns={columns}
        rows={page.rows}
        rowKey={(r) => `${r.kind}:${r.id}`}
        empty={<EmptyState message={t('noPayees')} />}
      />
      <div className="flex flex-wrap gap-3">
        {firstPage ? (
          <Link
            className="text-primary underline"
            href={incentivesHref(entityId, month.month) as Route}
          >
            {t('firstPage')}
          </Link>
        ) : null}
        {page.nextCursor === null ? null : (
          <Link
            className="text-primary underline"
            href={incentivesHref(entityId, month.month, { cursor: page.nextCursor }) as Route}
          >
            {t('nextPage')}
          </Link>
        )}
      </div>
    </section>
  );
}

function Statement({
  statement,
  own,
  monthLabel,
  canCancel,
}: {
  statement: IncentiveStatementDto;
  own: boolean;
  monthLabel: string;
  canCancel: boolean;
}) {
  const t = useTranslations('incentives');
  const [cancelling, setCancelling] = useState<IncentiveStatementLineDto | undefined>();
  const { payee, totals } = statement;
  const name = payee.name ?? t('unnamed');

  const what = (line: IncentiveStatementLineDto) => {
    if (line.metric === null) return t('statement.commission');
    return t(`metric.${line.metric}`);
  };
  const columns: DataGridColumn<IncentiveStatementLineDto>[] = [
    {
      id: 'what',
      header: t('statement.columns.what'),
      primary: true,
      cell: (l) => (
        <span className="flex flex-col">
          <span>{what(l)}</span>
          {l.outcome === 'no_target' ? (
            <span className="text-text-muted text-sm">{t('statement.noTarget')}</span>
          ) : l.outcome === 'below_slab' ? (
            <span className="text-text-muted text-sm">{t('statement.belowSlab')}</span>
          ) : l.releaseOn === null ? null : (
            <span className="text-text-muted text-sm">
              {t(`statement.releaseOn.${l.releaseOn}`)}
            </span>
          )}
        </span>
      ),
    },
    { id: 'order', header: t('statement.columns.order'), cell: (l) => l.orderNo ?? '' },
    {
      id: 'target',
      header: t('statement.columns.target'),
      numeric: true,
      cell: (l) => units(l.target),
    },
    {
      id: 'actual',
      header: t('statement.columns.actual'),
      numeric: true,
      cell: (l) => units(l.actual),
    },
    {
      id: 'slab',
      header: t('statement.columns.slab'),
      cell: (l) => (l.slabPct === null ? '' : t('statement.slab', { pct: units(l.slabPct) })),
    },
    {
      id: 'rate',
      header: t('statement.columns.rate'),
      numeric: true,
      cell: (l) => (l.rate === null ? '' : formatRupees(l.rate)),
    },
    {
      id: 'units',
      header: t('statement.columns.units'),
      numeric: true,
      cell: (l) => units(l.measure),
    },
    {
      id: 'amount',
      header: t('statement.columns.amount'),
      numeric: true,
      cell: (l) => formatRupees(l.amount),
    },
    {
      id: 'state',
      header: t('statement.columns.state'),
      cell: (l) =>
        l.outcome === 'earned' ? (
          <span className="flex flex-col items-start gap-1">
            <StatusBadge tone={STATE_TONE[l.state]}>{t(`state.${l.state}`)}</StatusBadge>
            {l.settledByCreditNote && l.state === 'accrued' ? (
              <span className="text-text-muted text-sm">{t('statement.settledByCreditNote')}</span>
            ) : null}
            {canCancel && l.settledByCreditNote && l.metric === null && l.state !== 'cancelled' ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setCancelling(l);
                }}
              >
                {t('statement.cancelCommission')}
              </Button>
            ) : null}
          </span>
        ) : (
          ''
        ),
    },
  ];

  return (
    <section aria-labelledby="incentive-statement" className="flex flex-col gap-3">
      <h2 id="incentive-statement" className="text-h2">
        {own ? t('statement.own', { month: monthLabel }) : t('statement.title', { name })}
      </h2>
      <div className="text-text-muted flex flex-col gap-1 text-sm">
        {own ? null : <p>{t('statement.of', { month: monthLabel })}</p>}
        {payee.leftOn === null ? null : (
          <p>{t('statement.leftOn', { date: formatDate(payee.leftOn) })}</p>
        )}
        {payee.phone !== null ? (
          <p>{t('statement.phone', { phone: formatPhone(payee.phone) })}</p>
        ) : payee.phoneLast4 !== null ? (
          <p>{t('statement.phoneEnding', { digits: payee.phoneLast4 })}</p>
        ) : null}
        <p>
          {t('statement.totals', {
            earned: formatRupees(totals.earned),
            released: formatRupees(totals.released),
            waiting: formatRupees(totals.waiting),
            withdrawn: formatRupees(totals.withdrawn),
          })}
        </p>
      </div>
      <DataGrid
        caption={t('statement.caption')}
        columns={columns}
        rows={statement.lines}
        rowKey={(l) => l.accrualId}
        empty={<EmptyState message={own ? t('statement.empty') : t('statement.emptyPayee')} />}
      />
      {cancelling === undefined ? null : (
        <CancelDialog
          entityId={statement.entityId}
          line={cancelling}
          onClose={() => {
            setCancelling(undefined);
          }}
        />
      )}
    </section>
  );
}

function ConfirmDialog({
  entityId,
  month,
  onClose,
}: {
  entityId: number;
  month: MonthChoice;
  onClose: () => void;
}) {
  const t = useTranslations('incentives');
  const common = useTranslations('common');
  const router = useRouter();
  const { run, pending, failure } = useCommand(confirmIncentiveMonth);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    run({ entityId, month: month.month }, (done) => {
      toast.success(t('confirmDone', { month: month.label, count: done.released }));
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('confirmTitle', { month: month.label })}</DialogTitle>
            <DialogDescription>{t('confirmIntro')}</DialogDescription>
          </DialogHeader>
          <FailureMessage failure={failure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CancelDialog({
  entityId,
  line,
  onClose,
}: {
  entityId: number;
  line: IncentiveStatementLineDto;
  onClose: () => void;
}) {
  const t = useTranslations('incentives');
  const common = useTranslations('common');
  const router = useRouter();
  const { run, pending, failure } = useCommand(cancelIncentive);
  const { fieldError, formFailure } = useFieldFailure(failure, ['reason']);
  const [missing, setMissing] = useState(false);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const reason = formText(new FormData(e.currentTarget), 'reason').trim();
    if (reason === '') {
      setMissing(true);
      return;
    }
    setMissing(false);
    run({ entityId, accrualId: line.accrualId, reason }, () => {
      toast.success(t('statement.cancelDone'));
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('statement.cancelTitle')}</DialogTitle>
            <DialogDescription>{t('statement.cancelIntro')}</DialogDescription>
          </DialogHeader>
          <Field
            id="incentive-cancel-reason"
            label={t('statement.reason')}
            error={missing ? t('statement.reasonMissing') : fieldError('reason')}
          >
            <Textarea name="reason" maxLength={INCENTIVE_REASON_MAX} rows={2} required />
          </Field>
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('statement.cancelSubmit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
