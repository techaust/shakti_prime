import {
  hasGrant,
  SEARCH_MIN_CHARS,
  type LinkedVoucherPageDto,
  type ReconQueuePageDto,
} from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { listLinkedVouchers, listReconQueue } from '../../../../actions/reconciliation';
import { ListPlace } from '../../../../components/finance/list-place';
import { MatchedRecords } from '../../../../components/finance/matched-records';
import { RecordsToMatch } from '../../../../components/finance/records-to-match';
import { readLastRead, TallyWorkPage } from '../../../../components/finance/tally-work-page';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { readGrown, searchParam, stepsParam } from '../../../../screens/grown-list';
import { visibleNav } from '../../../../screens/menu-access';
import { moneyCompany } from '../../../../screens/money-company';
import { firstFailure } from '../../../../screens/result';
import { recordsHref, recordsView } from '../../../../screens/tally-work';

export const dynamic = 'force-dynamic';

type Query = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Query;
}): Promise<Metadata> {
  const [t, query] = await Promise.all([getTranslations('tallyWork'), searchParams]);
  return screenTitle(
    navRequires('reconciliation'),
    recordsView(query.view) === 'matched' ? t('tabs.matched') : t('title'),
  );
}

/**
 * Tally work, the records (`finance.recon.write`, docs/03-roadmap-appendix/phase5.md §7.1): those
 * one company received from Tally that found no order by themselves, for Accounts to match, and
 * under `?view=matched` those matched, to undo one matched wrongly.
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
  const opensOrders = visibleNav(permissions).some((item) => item.id === 'orders');
  const [t, waiting, matched] = await Promise.all([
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
  ]);
  const read = waiting ?? matched;
  const failure = read === undefined ? undefined : firstFailure(read);
  const data = read?.ok === true ? read.data : undefined;
  const tab = view === 'waiting' ? 'toMatch' : 'matched';
  // Nothing was ever read is not the same as everything matched.
  const lastRead =
    q === undefined && data?.items.length === 0 ? await readLastRead(entityId) : undefined;
  const none =
    lastRead?.ok === true && lastRead.data.lastReadAt === null && lastRead.data.book === null ? (
      <EmptyState title={t('toMatch.never')} message={t('toMatch.neverNote')} />
    ) : q !== undefined ? (
      <EmptyState
        title={t('toMatch.nothing', { text: q })}
        message={t(`${tab}.nothingNote`)}
        action={
          <Button asChild variant="secondary">
            <Link href={recordsHref(company.param, view)}>{t('clearSearch')}</Link>
          </Button>
        }
      />
    ) : view === 'waiting' ? (
      <EmptyState title={t('toMatch.empty')} message={t('toMatch.emptyNote')} />
    ) : (
      <EmptyState title={t('matched.empty')} message={t('matched.emptyNote')} />
    );
  return (
    <TallyWorkPage
      company={company}
      tab={tab}
      search={{ q }}
      months={hasGrant(permissions, 'finance.cost.read', 'entity')}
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
