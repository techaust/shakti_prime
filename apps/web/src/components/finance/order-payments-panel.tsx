'use client';

import type { OrderPaymentsDto, PaymentMilestoneDto, ProformaDto } from '@shakti/contracts';
import { Button, StatusBadge, toast } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { getOrderPayments, issueProforma, planMilestones } from '../../actions/finance';
import { formatDate, formatDateTime, formatRupees } from '../../screens/format';
import { MILESTONE_STATE_TONE, milestoneOpen, PROFORMA_STATE_TONE } from '../../screens/finance';
import { useOpenFile } from '../files/use-open-file';
import { Day } from '../sales-lists/day';
import { FailureMessage } from '../screens/failure';
import { settle } from '../screens/settle';
import { useRecord, useRecordCommand } from '../screens/record-watch';
import type { CommandFailure } from '../screens/use-command';
import { useFollowing } from '../screens/use-following';
import { PageMore } from '../shell/page-more';
import type { PaymentDialogTarget } from './payment-dialogs';

/** The reason dialogs load on first use, so the order page carries none of their code until then. */
const PaperGaps = dynamic(() => import('../files/paper-gaps').then((m) => m.PaperGaps));
const PaymentDialog = dynamic(() => import('./payment-dialogs').then((m) => m.PaymentDialog));

/**
 * The order's Payments tab (docs/03-roadmap-appendix/phase5.md §6.1, PRD FIN-01): whether the
 * dispatch waits for a payment, the order's payments as its terms planned them, each with its
 * state, and its proformas with their PDFs. Accounts issue and cancel a proforma and plan the
 * payments of an order the platform has not planned; the Executive waives a payment still
 * waiting for money, or lets the goods go before it is in. Every amount is the server's; nothing is added up here.
 */
export function OrderPaymentsPanel({ initial }: { initial: OrderPaymentsDto }) {
  const t = useTranslations('finance');
  const router = useRouter();
  const [view, setView] = useFollowing(initial);
  // Read again after a refusal, or not known after a lost answer: nothing is offered meanwhile.
  const held = useRecord().standing !== 'known';
  const [dialog, setDialog] = useState<PaymentDialogTarget | undefined>();
  const [failure, setFailure] = useState<CommandFailure | undefined>();
  const issue = useRecordCommand(issueProforma);
  const plan = useRecordCommand(planMilestones);
  const pdf = useOpenFile();
  const ref = { entityId: view.entityId, orderId: view.orderId };

  async function reload(saved: string) {
    setDialog(undefined);
    toast.success(saved);
    // The order's page says what it waits for above, which this may have changed.
    router.refresh();
    const result = await settle(() => getOrderPayments(ref));
    if (result.ok) {
      setView(result.data);
      setFailure(undefined);
    } else {
      setFailure((previous) => ({
        error: result.error,
        reference: result.reference,
        attempt: (previous?.attempt ?? 0) + 1,
      }));
    }
  }

  return (
    <section aria-labelledby="order-payments" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="order-payments" className="text-h3">
          {t('tab.title')}
        </h2>
        <div className="flex flex-wrap gap-2">
          {view.canPlan ? (
            <Button
              size="sm"
              variant="secondary"
              pending={plan.pending}
              disabled={held}
              onClick={() => {
                plan.run(ref, () => void reload(t('tab.planned')));
              }}
            >
              {t('tab.plan')}
            </Button>
          ) : null}
          {view.canIssue ? (
            <Button
              size="sm"
              variant="secondary"
              pending={issue.pending}
              disabled={held}
              onClick={() => {
                issue.run(ref, () => void reload(t('tab.issued')));
              }}
            >
              {t('tab.issue')}
            </Button>
          ) : null}
        </div>
      </div>
      {view.milestones.length === 0 && view.dispatchGate === 'clear' ? null : (
        <p>
          <StatusBadge tone={view.dispatchGate === 'open' ? 'warning' : 'success'}>
            {view.dispatchGate === 'open' ? t('tab.dispatchOpen') : t('tab.dispatchClear')}
          </StatusBadge>
        </p>
      )}
      <FailureMessage failure={issue.failure ?? plan.failure ?? pdf.failure ?? failure} />
      {view.canIssue ? <PaperGaps paper={{ paper: 'proforma', entityId: view.entityId }} /> : null}
      {view.planFailure === null ? null : (
        <p role="status" className="border-warning bg-warning-soft rounded-lg border p-3">
          {t(`tab.planFailed.${view.planFailure}`)}
        </p>
      )}

      {view.milestones.length === 0 ? (
        <p className="text-text-muted">
          {view.canPlan ? t('tab.notPlannedConfirmed') : t('tab.notPlanned')}
        </p>
      ) : (
        <Milestones
          milestones={view.milestones}
          canWaive={view.canWaive && !held}
          onAsk={(kind, milestone) => {
            setDialog({ kind, milestone });
          }}
        />
      )}

      <h3 className="font-medium">{t('tab.proformasHeading')}</h3>
      {view.proformas.length === 0 ? (
        <p className="text-text-muted">{t('tab.noProformas')}</p>
      ) : (
        <PlainTable
          caption={t('tab.proformasCaption')}
          columns={[
            {
              id: 'number',
              header: t('tab.columns.number'),
              primary: true,
              cell: (proforma) => <ProformaName proforma={proforma} />,
            },
            {
              id: 'state',
              header: t('tab.columns.status'),
              cell: (proforma) => <ProformaState proforma={proforma} />,
            },
            {
              id: 'total',
              header: t('tab.columns.total'),
              numeric: true,
              align: 'end',
              cell: (proforma) => formatRupees(proforma.totals.grandTotal),
            },
          ]}
          rows={view.proformas}
          rowKey={(proforma) => proforma.id}
          actions={{
            label: t('tab.columns.actions'),
            cell: (proforma) => (
              <ProformaActions
                proforma={proforma}
                canCancel={view.canCancelProforma && !held}
                opening={pdf.opening}
                onOpen={(fileId) => {
                  pdf.open(fileId);
                }}
                onCancel={() => {
                  setDialog({ kind: 'cancel', proforma });
                }}
              />
            ),
          }}
        />
      )}

      {dialog === undefined || !offered(dialog, view) ? null : (
        <PaymentDialog
          target={dialog}
          onClose={() => {
            setDialog(undefined);
          }}
          onDone={(saved) => void reload(saved)}
        />
      )}
    </section>
  );
}

/** Whether the payment or the proforma is still one to act on, once the page has been read again. */
function offered(target: PaymentDialogTarget, view: OrderPaymentsDto): boolean {
  if (target.kind !== 'cancel') {
    const now = view.milestones.find((m) => m.id === target.milestone.id);
    if (!view.canWaive || now === undefined) return false;
    return target.kind === 'waive' ? milestoneOpen(now.state) : holdsGoods(now);
  }
  const now = view.proformas.find((p) => p.id === target.proforma.id);
  return view.canCancelProforma && now?.state === 'issued';
}

/** Whether the goods wait for this payment, so that an Executive may let them go without it. */
const holdsGoods = (m: PaymentMilestoneDto) =>
  m.dueRule === 'before_dispatch' && m.letGoAt === null && milestoneOpen(m.state);

type FinanceT = ReturnType<typeof useTranslations<'finance'>>;

/** Its number, and under it when it was issued and by whom. */
function ProformaName({ proforma }: { proforma: ProformaDto }) {
  const t = useTranslations('finance.tab');
  return (
    <>
      <span className="block font-semibold whitespace-nowrap tabular-nums">
        {proforma.proformaNo}
      </span>
      <span className="text-text-muted text-body-dense block font-normal">
        <time dateTime={proforma.issuedAt} className="whitespace-nowrap tabular-nums">
          {formatDateTime(proforma.issuedAt)}
        </time>
        {proforma.issuedByName === null
          ? null
          : `, ${t('issuedBy', { name: proforma.issuedByName })}`}
      </span>
    </>
  );
}

function ProformaState({ proforma }: { proforma: ProformaDto }) {
  const t = useTranslations('finance');
  return (
    <span className="flex flex-col items-start gap-1">
      <StatusBadge tone={PROFORMA_STATE_TONE[proforma.state]}>
        {t(`proformaState.${proforma.state}`)}
      </StatusBadge>
      {proforma.cancelReason === null ? null : (
        <span className="text-text-muted text-sm">
          {t('tab.cancelledBy', {
            name: proforma.cancelledByName ?? '',
            reason: proforma.cancelReason,
          })}
        </span>
      )}
    </span>
  );
}

function ProformaActions({
  proforma,
  canCancel,
  opening,
  onOpen,
  onCancel,
}: {
  proforma: ProformaDto;
  canCancel: boolean;
  opening: boolean;
  onOpen: (fileId: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('finance.tab');
  return (
    <div className="flex items-center gap-2 md:justify-end">
      {proforma.pdfFileId === null ? (
        proforma.state === 'issued' ? (
          <p role="status" className="text-text-muted text-sm">
            {t('pdfWaiting')}
          </p>
        ) : null
      ) : (
        <Button
          size="sm"
          variant="secondary"
          pending={opening}
          onClick={() => {
            if (proforma.pdfFileId !== null) onOpen(proforma.pdfFileId);
          }}
        >
          {t('open')}
        </Button>
      )}
      {canCancel && proforma.state === 'issued' ? (
        <PageMore
          label={t('moreProforma', { number: proforma.proformaNo })}
          items={[{ id: 'cancel', label: t('cancelProforma'), serious: true, onSelect: onCancel }]}
        />
      ) : null}
    </div>
  );
}

/** When a payment is due, in words: its rule, and the loan state it waits for. */
function dueText(milestone: PaymentMilestoneDto, t: FinanceT): string {
  const days = milestone.dueDays ?? 0;
  // Each invoice is a payment of its own, with the day it is due after.
  const rule =
    milestone.invoicedOn === null
      ? t(`dueRule.${milestone.dueRule}`, { days })
      : t('tab.afterInvoiceOf', { days, date: formatDate(milestone.invoicedOn) });
  return milestone.loanGate === 'none'
    ? rule
    : t('tab.waitsForLoan', { rule, state: milestone.loanGate });
}

function Milestones({
  milestones,
  canWaive,
  onAsk,
}: {
  milestones: PaymentMilestoneDto[];
  canWaive: boolean;
  onAsk: (kind: 'waive' | 'letGo', milestone: PaymentMilestoneDto) => void;
}) {
  const t = useTranslations('finance');
  const waivable = (m: PaymentMilestoneDto) => canWaive && milestoneOpen(m.state);
  return (
    <PlainTable
      caption={t('tab.milestonesCaption')}
      columns={[
        {
          id: 'payment',
          header: t('tab.columns.payment'),
          primary: true,
          cell: (m) => (
            <>
              <span className="block font-semibold">{m.label}</span>
              <span className="text-text-muted text-body-dense block font-normal">
                {m.percent === null
                  ? t('tab.fixed')
                  : t('tab.percent', { percent: Number(m.percent) })}
              </span>
            </>
          ),
        },
        {
          id: 'state',
          header: t('tab.columns.status'),
          phoneLabel: null,
          cell: (m) => (
            <span className="flex flex-col items-start gap-1">
              <StatusBadge tone={MILESTONE_STATE_TONE[m.state]}>
                {t(`state.${m.state}`)}
              </StatusBadge>
              {m.waiveReason === null ? null : (
                <span className="text-text-muted text-sm">
                  {t('tab.waivedBy', { name: m.waivedByName ?? '', reason: m.waiveReason })}
                </span>
              )}
              {m.letGoReason === null ? null : (
                <span className="text-text-muted text-sm">
                  {t('tab.letGoBy', { name: m.letGoByName ?? '', reason: m.letGoReason })}
                </span>
              )}
            </span>
          ),
        },
        {
          id: 'due',
          header: t('tab.columns.due'),
          cell: (m) => (
            <>
              {dueText(m, t)}
              {m.dueOn === null ? null : (
                <span className="text-text-muted text-body-dense block">
                  <Day at={m.dueOn} />
                </span>
              )}
            </>
          ),
        },
        {
          id: 'amount',
          header: t('tab.columns.amount'),
          numeric: true,
          align: 'end',
          phonePlace: 'end',
          cell: (m) => formatRupees(m.amount),
        },
        {
          id: 'paid',
          header: t('tab.columns.paid'),
          numeric: true,
          align: 'end',
          phonePlace: 'line',
          cell: (m) => formatRupees(m.paidAmount),
        },
      ]}
      rows={milestones}
      rowKey={(m) => m.id}
      {...(milestones.some(waivable)
        ? {
            actions: {
              label: t('tab.columns.actions'),
              cell: (m: PaymentMilestoneDto) =>
                waivable(m) ? (
                  <div className="flex flex-wrap gap-2 md:justify-end">
                    {holdsGoods(m) ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          onAsk('letGo', m);
                        }}
                        aria-label={t('tab.letGoNamed', { payment: m.label })}
                      >
                        {t('tab.letGo')}
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        onAsk('waive', m);
                      }}
                      aria-label={t('tab.waiveNamed', { payment: m.label })}
                    >
                      {t('tab.waive')}
                    </Button>
                  </div>
                ) : null,
            },
          }
        : {})}
    />
  );
}
