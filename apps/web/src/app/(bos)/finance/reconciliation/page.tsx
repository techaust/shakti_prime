import {
  hasGrant,
  SEARCH_MIN_CHARS,
  type LinkedVoucherPageDto,
  type MoneyToGiveBackPageDto,
  type ReconQueuePageDto,
} from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  listLinkedVouchers,
  listMoneyToGiveBack,
  listReconQueue,
} from '../../../../actions/reconciliation';
import { ListPlace } from '../../../../components/finance/list-place';
import { MatchedRecords } from '../../../../components/finance/matched-records';
import { MoneyToGiveBack } from '../../../../components/finance/money-to-give-back';
import { RecordsToMatch } from '../../../../components/finance/records-to-match';
import { TallyWorkPage, type TallyWorkTab } from '../../../../components/finance/tally-work-page';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { readGrown, searchParam, stepsParam } from '../../../../screens/grown-list';
import { visibleNav } from '../../../../screens/menu-access';
import { moneyCompany } from '../../../../screens/money-company';
import { firstFailure } from '../../../../screens/result';
import { recordsHref, recordsView, type RecordsView } from '../../../../screens/tally-work';

export const dynamic = 'force-dynamic';

const TAB_OF: Record<RecordsView, Extract<TallyWorkTab, 'toMatch' | 'matched' | 'toGiveBack'>> = {
  waiting: 'toMatch',
  matched: 'matched',
  'give-back': 'toGiveBack',
};

type Query = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Query;
}): Promise<Metadata> {
  const [t, query] = await Promise.all([getTranslations('tallyWork'), searchParams]);
  const view = recordsView(query.view);
  return screenTitle(
    navRequires('reconciliation'),
    view === 'waiting' ? t('title') : t(`tabs.${TAB_OF[view]}`),
  );
}

/**
 * Tally work, the records (`finance.recon.write`, docs/03-roadmap-appendix/phase5.md §7.1): those
 * one company received from Tally that found no order by themselves, for Accounts to match, and
 * under `?view=matched` those matched, to undo one matched wrongly. `?view=give-back` holds what
 * customers paid that no order has a use for, for whoever sees to payments
 * (`finance.payment.write`).
 */
export default async function ReconciliationPage({ searchParams }: { searchParams: Query }) {
  const screen = await screenAccess(navRequires('reconciliation'));
  const query = await searchParams;
  const company = moneyCompany(screen, query.company);
  const { entityId } = company;
  const view = recordsView(query.view);
  const steps = stepsParam(query.show);
  const q = searchParam(query.q, SEARCH_MIN_CHARS);
  const searched = q === undefined ? {} : { q };
  const { permissions } = screen.principal;
  const settles = hasGrant(permissions, 'finance.payment.write', 'entity');
  if (view === 'give-back' && !settles) notFound();
  const opensOrders = visibleNav(permissions).some((item) => item.id === 'orders');
  const [t, waiting, matched, money] = await Promise.all([
    getTranslations('tallyWork'),
    view === 'waiting'
      ? readGrown<ReconQueuePageDto['items'][number], ReconQueuePageDto>(steps, (page) =>
          listReconQueue({ entityId, ...searched, ...page }),
        )
      : undefined,
    view === 'matched'
      ? readGrown<LinkedVoucherPageDto['items'][number], LinkedVoucherPageDto>(steps, (page) =>
          listLinkedVouchers({ entityId, ...searched, ...page }),
        )
      : undefined,
    view === 'give-back'
      ? readGrown<MoneyToGiveBackPageDto['items'][number], MoneyToGiveBackPageDto>(steps, (page) =>
          listMoneyToGiveBack({ entityId, ...searched, ...page }),
        )
      : undefined,
  ]);
  const read = waiting ?? matched ?? money;
  const failure = read === undefined ? undefined : firstFailure(read);
  const data = read?.ok === true ? read.data : undefined;
  const tab = TAB_OF[view];
  const none =
    q !== undefined ? (
      <EmptyState
        title={t(view === 'give-back' ? 'toGiveBack.nothing' : 'toMatch.nothing', { text: q })}
        message={t(`${tab}.nothingNote`)}
        action={
          <Button asChild variant="secondary">
            <Link href={recordsHref(company.param, view)}>{t('clearSearch')}</Link>
          </Button>
        }
      />
    ) : (
      <EmptyState title={t(`${tab}.empty`)} message={t(`${tab}.emptyNote`)} />
    );
  return (
    <TallyWorkPage
      company={company}
      tab={tab}
      search={{ q }}
      months={hasGrant(permissions, 'finance.cost.read', 'entity')}
      settles={settles}
    >
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {data === undefined ? null : (
        <ListPlace label={t(`${tab}.caption`)}>
          {data.items.length === 0 ? none : null}
          {waiting?.ok === true && waiting.data.items.length > 0 ? (
            <RecordsToMatch
              rows={waiting.data.items}
              company={company.param}
              opensOrders={opensOrders}
            />
          ) : null}
          {matched?.ok === true && matched.data.items.length > 0 ? (
            <MatchedRecords rows={matched.data.items} opensOrders={opensOrders} />
          ) : null}
          {money?.ok === true && money.data.items.length > 0 ? (
            <MoneyToGiveBack
              rows={money.data.items}
              entityId={entityId}
              company={company.param}
              opensOrders={opensOrders}
            />
          ) : null}
          <GrowList
            shown={data.items.length}
            steps={steps}
            more={data.nextCursor !== null}
            href={recordsHref(company.param, view, { q, show: String(steps + 1) })}
          />
        </ListPlace>
      )}
    </TallyWorkPage>
  );
}
