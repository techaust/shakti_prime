import { hasGrant, type DcrProblemDto, type DispatchSheetDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { readDispatchGates } from '../../actions/dispatch-gates';
import { currentSession } from '../../auth/current-principal';
import { LOAN_GATE_TONE } from '../../screens/loans';
import { firstFailure } from '../../screens/result';
import { RecordCertificateButton } from '../inventory/serial-dcr';
import { FailureMessage } from '../screens/failure';

/** The sentence of each loan gate answer. */
const LOAN_TEXT = { pending: 'waiting', met: 'met', none: 'none' } as const;

/**
 * The dispatch sheet's checks before it leaves (J8, docs/03-roadmap-appendix/phase4.md §8.1): the
 * customer's loan, as `app.order_loan_gate()` answers it (its state only, never an amount or a
 * lender), with a way to the order's Loan section for a reader of the order; and the
 * made-in-India (DCR) panels where the order's project or quote is under a DCR scheme, each item
 * or serial that would hold the dispatch with its reason. A holder of `inventory.stock.adjust`
 * records a certificate number on the serials missing one. Send off stays offered: the command
 * refuses with the catalogue's sentence. A transfer has neither check, and a dispatch neither holds
 * shows no section.
 */
export async function DispatchGates({ dispatch }: { dispatch: DispatchSheetDto }) {
  if (dispatch.kind === 'transfer') return null;
  const t = await getTranslations('dispatch.gates');
  const result = await readDispatchGates({ entityId: dispatch.entityId, dispatchId: dispatch.id });
  const session = await currentSession();
  const grants =
    session?.access.entities.find((e) => e.entityId === dispatch.entityId)?.grants ??
    session?.principal?.permissions ??
    [];
  const canRecord =
    hasGrant(grants, 'inventory.stock.adjust', 'entity') &&
    dispatch.state !== 'delivered' &&
    dispatch.state !== 'cancelled';
  const readsOrder = hasGrant(grants, 'crm.account.read', 'own');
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
  const { loan, dcr, salesOrderId } = result.data;
  // Nothing holds a dispatch with no loan and no DCR scheme: the sheet stays as it was.
  if ((loan === null || loan.dispatch === 'none') && (dcr === null || !dcr.required)) return null;
  const missing = (dcr?.problems ?? []).filter(
    (p): p is DcrProblemDto & { serialId: string; serialNo: string } =>
      p.reason === 'dcr_certificate_missing' && p.serialId !== null && p.serialNo !== null,
  );
  const loanText =
    loan === null
      ? undefined
      : loan.reason === 'loan_rejected'
        ? t('loan.rejected')
        : t(`loan.${LOAN_TEXT[loan.dispatch]}`);
  return (
    <section aria-labelledby="dispatch-gates" className="flex flex-col gap-3">
      <h2 id="dispatch-gates" className="text-h3">
        {t('title')}
      </h2>
      <dl className="flex flex-col gap-4">
        {loan === null || loanText === undefined ? null : (
          <div className="flex flex-col gap-1">
            <dt className="text-text-muted text-sm">{t('loanLabel')}</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={LOAN_GATE_TONE[loan.dispatch]}>{loanText}</StatusBadge>
              {readsOrder && salesOrderId !== null && loan.dispatch !== 'none' ? (
                <Link
                  className="text-accent text-sm underline underline-offset-2"
                  href={`/orders/${String(dispatch.entityId)}/${salesOrderId}#order-loan` as Route}
                >
                  {t('openLoan')}
                </Link>
              ) : null}
            </dd>
          </div>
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
