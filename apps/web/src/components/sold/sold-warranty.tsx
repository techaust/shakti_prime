import type { SoldClaimStanding, SoldWarrantyDto } from '@shakti/contracts';
import { StatusBadge, type StatusTone } from '@shakti/ui';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ActionResult } from '../../actions/result';
import { formatDate } from '../../screens/format';
import { orderHref } from '../../screens/orders';
import { RaiseSoldClaimButton } from './raise-sold-claim-button';
import { SoldPart } from './sold-part';

const TONE: Record<SoldClaimStanding, StatusTone> = {
  with_stores: 'accent',
  looked_at: 'info',
  replaced: 'success',
  rejected: 'neutral',
};

/**
 * The warranty of the orders a person sold (docs/runs/phase7/fu-seller-sees.md): the claims raised
 * for their goods and where each stands, and a new claim for goods that were delivered.
 */
export async function SoldWarranty({
  entityId,
  answer,
  showOrder,
}: {
  entityId: number;
  answer: ActionResult<SoldWarrantyDto>;
  showOrder: boolean;
}) {
  const t = await getTranslations('soldOrders.warranty');
  const free = answer.ok ? answer.data.goods.filter((g) => !g.claimWaits) : [];
  return (
    <SoldPart
      id="sold-warranty"
      title={t('sectionTitle')}
      answer={answer}
      actions={
        free.length === 0 ? undefined : (
          <RaiseSoldClaimButton entityId={entityId} goods={free} showOrder={showOrder} />
        )
      }
      empty={(found) => (found.goods.length + found.claims.length === 0 ? t('empty') : null)}
    >
      {(found) => (
        <>
          {found.goods.length > 0 && free.length === 0 ? (
            <p className="text-text-muted">{t('allWaiting')}</p>
          ) : null}
          {found.claims.length === 0 ? (
            <p className="text-text-muted">{t('noClaims')}</p>
          ) : (
            <ul aria-label={t('claimsCaption')} className="flex flex-col gap-4">
              {found.claims.map((c) => (
                <li key={c.claimNo} className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium tabular-nums">{c.claimNo}</span>
                    <StatusBadge tone={TONE[c.standing]}>
                      {t(`standings.${c.standing}`)}
                    </StatusBadge>
                  </div>
                  <span>{c.product}</span>
                  <span className="text-text-muted break-words">{c.fault}</span>
                  <span className="text-text-muted text-body-dense">
                    {t('raisedOn', { date: formatDate(c.raisedOn) })}
                    {showOrder ? (
                      <>
                        {' · '}
                        <Link
                          href={orderHref(entityId, c.orderId)}
                          className="text-accent-text tabular-nums hover:underline"
                        >
                          {t('ofOrder', { soNo: c.soNo })}
                        </Link>
                      </>
                    ) : null}
                  </span>
                  {c.standing === 'rejected' ? <span>{t('rejectedNote')}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </SoldPart>
  );
}
