import type {
  DcrProblemDto,
  DispatchSheetDto,
  OrderDispatchGatesDto,
  OrderLoanGateDto,
} from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { readDispatchGates } from '../../actions/dispatch-gates';
import { screenAccess } from '../../screens/access';
import { LOAN_GATE_TONE } from '../../screens/loans';
import { firstFailure } from '../../screens/result';
import { RecordCertificateButton } from '../inventory/record-certificate-button';
import { FailureMessage } from '../screens/failure';

/** The sentence of each loan gate answer. */
const LOAN_TEXT = { pending: 'waiting', met: 'met', none: 'none' } as const;

type LoanAnswer = Pick<OrderLoanGateDto, 'dispatch' | 'reason'>;

/** One check: its name, and what it says. */
function Check({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-text-muted text-sm">{label}</dt>
      <dd className="flex flex-wrap items-center gap-2">{children}</dd>
    </div>
  );
}

/** What the loan's answer says of the dispatch. */
async function LoanBadge({ loan }: { loan: LoanAnswer }) {
  const t = await getTranslations('dispatch.gates');
  return (
    <StatusBadge tone={LOAN_GATE_TONE[loan.dispatch]}>
      {loan.reason === 'loan_rejected' ? t('loan.rejected') : t(`loan.${LOAN_TEXT[loan.dispatch]}`)}
    </StatusBadge>
  );
}

/** A payment due before dispatch that is not in, and what lets the goods go; never an amount. */
async function PaymentHold() {
  const t = await getTranslations('dispatch.gates');
  return (
    <Check label={t('paymentLabel')}>
      <StatusBadge tone="warning">{t('payment.waiting')}</StatusBadge>
      <p className="text-sm">{t('payment.waitsFor')}</p>
    </Check>
  );
}

/**
 * What the order's next dispatch waits for, on the order page before a dispatch is made (S4): the
 * payment due before dispatch and the customer's loan, each only while it holds the goods. Nothing
 * is shown while neither does.
 */
export async function OrderDispatchChecks({
  payment,
  loan,
}: Pick<OrderDispatchGatesDto, 'payment' | 'loan'>) {
  const loanHolds = loan?.dispatch === 'pending';
  if (payment !== 'open' && !loanHolds) return null;
  const t = await getTranslations('dispatch.gates');
  return (
    <section aria-labelledby="order-dispatch-checks" className="flex flex-col gap-3">
      <h2 id="order-dispatch-checks" className="text-h3">
        {t('orderTitle')}
      </h2>
      <dl className="flex flex-col gap-4">
        {payment === 'open' ? <PaymentHold /> : null}
        {loanHolds ? (
          <Check label={t('loanLabel')}>
            <LoanBadge loan={loan} />
          </Check>
        ) : null}
      </dl>
    </section>
  );
}

/**
 * The dispatch sheet's checks before it leaves (J8, docs/03-roadmap-appendix/phase4.md §8.1), every
 * reason Send off would refuse it: the e-way bill and the payment due before dispatch while either
 * holds it (never an amount); the customer's loan, as `app.order_loan_gate()` answers it (its state
 * only, never an amount or a lender), with a way to the order's Loan section for a person who may
 * open that order; and the made-in-India (DCR) panels where the order's project or quote is under a
 * DCR scheme, each item or serial that would hold the dispatch with its reason. A holder of
 * `inventory.stock.adjust` records a certificate number on the serials missing one. While any holds
 * the dispatch, Send off is not offered (`DispatchWaits` names what is missing and who records it),
 * and the command would refuse it. A transfer has only the e-way bill's check, and a dispatch
 * nothing holds shows no section.
 */
export async function DispatchGates({ dispatch }: { dispatch: DispatchSheetDto }) {
  const t = await getTranslations('dispatch.gates');
  const result = await readDispatchGates({ entityId: dispatch.entityId, dispatchId: dispatch.id });
  // The page checked the screen; the commands check again in the dispatch's company.
  const { can } = await screenAccess();
  const canRecord =
    can('inventory.stock.adjust', 'entity') &&
    dispatch.state !== 'delivered' &&
    dispatch.state !== 'cancelled';
  if (!result.ok) {
    return (
      <section aria-labelledby="dispatch-gates" className="flex flex-col gap-2">
        <h2 id="dispatch-gates" className="text-h3">
          {t('title')}
        </h2>
        <FailureMessage failure={firstFailure(result)} />
      </section>
    );
  }
  const { loan, salesOrderId } = result.data;
  // A transfer has no order, so no scheme asks for its panels.
  const dcr = dispatch.kind === 'transfer' ? null : result.data.dcr;
  const ewayHold = result.data.eway?.hold ?? null;
  const paymentHolds = result.data.payment === 'open';
  const loanCounts = loan !== null && loan.dispatch !== 'none';
  // Nothing holds or was checked for this dispatch: the sheet stays as it was.
  if (ewayHold === null && !paymentHolds && !loanCounts && !dcr?.required) return null;
  // The order opens for a person of the Orders screen who may read this order (S4).
  const opensOrder = result.data.orderReadable && can('crm.account.read', 'own');
  const missing = (dcr?.problems ?? []).filter(
    (p): p is DcrProblemDto & { serialId: string; serialNo: string } =>
      p.reason === 'dcr_certificate_missing' && p.serialId !== null && p.serialNo !== null,
  );
  return (
    <section aria-labelledby="dispatch-gates" className="flex flex-col gap-3">
      <h2 id="dispatch-gates" className="text-h3">
        {t('title')}
      </h2>
      <dl className="flex flex-col gap-4">
        {ewayHold === null ? null : (
          <Check label={t('ewayLabel')}>
            <StatusBadge tone="warning">{t(`eway.${ewayHold}`)}</StatusBadge>
          </Check>
        )}
        {paymentHolds ? <PaymentHold /> : null}
        {loan === null ? null : (
          <Check label={t('loanLabel')}>
            <LoanBadge loan={loan} />
            {opensOrder && salesOrderId !== null && loanCounts ? (
              <Link
                className="text-accent-text text-sm underline underline-offset-2"
                href={`/orders/${String(dispatch.entityId)}/${salesOrderId}#order-loan` as Route}
              >
                {t('openLoan')}
              </Link>
            ) : null}
          </Check>
        )}
        {dcr === null ? null : (
          <div className="flex flex-col gap-1">
            <dt className="text-text-muted text-sm">{t('panelsLabel')}</dt>
            <dd className="flex flex-col gap-2">
              {!dcr.required ? (
                <p className="text-sm">{t('panels.notRequired')}</p>
              ) : dcr.problems.length === 0 ? (
                <StatusBadge tone="success">{t('panels.ok')}</StatusBadge>
              ) : (
                <>
                  <StatusBadge tone="warning">
                    {t('panels.held', { count: dcr.problems.length })}
                  </StatusBadge>
                  <ul className="flex flex-col gap-1 text-sm" aria-label={t('panels.listLabel')}>
                    {dcr.problems.map((p) => (
                      <li key={`${p.reason}-${p.itemId ?? ''}-${p.serialId ?? ''}`}>
                        {t(`reasons.${p.reason}`, {
                          item: p.itemName ?? p.sku ?? '',
                          serial: p.serialNo ?? '',
                        })}
                      </li>
                    ))}
                  </ul>
                  {canRecord && missing.length > 0 ? (
                    <div>
                      <RecordCertificateButton
                        entityId={dispatch.entityId}
                        serials={missing.map((p) => ({ id: p.serialId, serialNo: p.serialNo }))}
                        label={t('record')}
                      />
                    </div>
                  ) : null}
                </>
              )}
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
