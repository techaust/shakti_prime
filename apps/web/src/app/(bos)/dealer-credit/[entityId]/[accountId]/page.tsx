import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { readDealerStanding } from '../../../../../actions/dealer-credit';
import { dealerCreditHistory } from '../../../../../actions/orders';
import { DealerAction, DealerMore } from '../../../../../components/dealer-credit/dealer-actions';
import {
  CreditFacts,
  EarlierFigures,
  HeldOrders,
  LimitUse,
  OldestInvoice,
} from '../../../../../components/dealer-credit/dealer-parts';
import { StandingBadge } from '../../../../../components/dealer-credit/standing';
import { ListFailed } from '../../../../../components/sales-lists/list-failed';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam } from '../../../../../screens/customers';
import { DEALER_CREDIT } from '../../../../../screens/dealer-credit';
import { isId } from '../../../../../screens/prices';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('dealer-credit'),
    (await getTranslations('dealerCredit'))('title'),
  );
}

/**
 * One dealer in one company (docs/03-roadmap-appendix/phase1.md §8.3): what holds their orders, how
 * the limit is used, where the figures come from and the ones entered before. A held order is
 * released on its own page, so that one place decides.
 */
export default async function DealerPage({
  params,
}: {
  params: Promise<{ entityId: string; accountId: string }>;
}) {
  const { principal, access } = await screenAccess(navRequires('dealer-credit'));
  const named = await params;
  const entityId = companyParam(named.entityId);
  const { accountId } = named;
  if (entityId === undefined || !principal.entityIds.includes(entityId) || !isId(accountId)) {
    notFound();
  }
  const [answer, history] = await Promise.all([
    readDealerStanding({ entityId, accountId }),
    dealerCreditHistory({ entityId, accountId }),
  ]);
  const t = await getTranslations('dealerCredit');
  const back = { href: DEALER_CREDIT, label: t('title') };
  if (!answer.ok) {
    if (/_missing$|^not_found$/.test(answer.error)) notFound();
    return (
      <Page title={t('title')} back={back}>
        <ListFailed
          title={t('failed.dealer')}
          detail={t('failed.detail')}
          failure={firstFailure(answer)}
        />
      </Page>
    );
  }
  const dealer = answer.data;
  const company = companyNames(access)[entityId] ?? '';
  const terms = (look: 'main' | 'beside') => (
    <DealerAction kind="terms" look={look} dealer={dealer} company={company} />
  );
  return (
    <Page
      title={dealer.name}
      badge={<StandingBadge dealer={dealer} />}
      description={
        dealer.town === null
          ? t('one.whatNoTown', { company })
          : t('one.what', { town: dealer.town, company })
      }
      back={back}
      width="detail"
      primary={
        dealer.fromTally ? (
          terms('main')
        ) : (
          <DealerAction kind="dues" look="main" dealer={dealer} company={company} />
        )
      }
      secondary={dealer.fromTally ? undefined : terms('beside')}
      more={<DealerMore dealer={dealer} />}
    >
      <HeldOrders dealer={dealer} />
      {/* On a phone the figures of today come before the ones of the past. */}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:grid-rows-[auto_1fr]">
        <LimitUse dealer={dealer} />
        <div className="flex min-w-0 flex-col gap-6 lg:row-span-2">
          <CreditFacts dealer={dealer} />
          <OldestInvoice dealer={dealer} />
        </div>
        {history.ok ? (
          <EarlierFigures history={history.data} fromTally={dealer.fromTally} />
        ) : (
          <ListFailed
            title={t('failed.earlier')}
            detail={t('failed.detail')}
            failure={firstFailure(history)}
          />
        )}
      </div>
    </Page>
  );
}
