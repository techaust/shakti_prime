import { hasGrant } from '@shakti/contracts';
import { Button, EmptyState, StatusBadge } from '@shakti/ui';
import { PrintIcon, StockCountsIcon } from '@shakti/ui/icons';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getStockCountReview } from '../../../../../../actions/stock-counts';
import {
  CountFailure,
  CountMore,
  CountTasks,
} from '../../../../../../components/inventory/counts/count-tasks';
import {
  CountMovements,
  ReviewBand,
  ReviewItems,
} from '../../../../../../components/inventory/counts/review-parts';
import { ReadFailed } from '../../../../../../components/screens/read-failed';
import { Page } from '../../../../../../components/shell/page';
import { navRequires } from '../../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../../screens/access';
import { companyParam } from '../../../../../../screens/customers';
import { formatDate, formatRupees } from '../../../../../../screens/format';
import { firstFailure } from '../../../../../../screens/result';
import {
  countHref,
  countReviewHref,
  countSheetHref,
  countStateTone,
  foundOutsideCount,
  linesChangingStock,
  reviewItems,
} from '../../../../../../screens/stock-counts';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-counts'),
    (await getTranslations('inventory.counts.review'))('title'),
  );
}

/**
 * The review of a count (`inventory.stock.adjust`, docs/03-roadmap-appendix/phase3.md §7.3): it opens
 * on the items that differ from what the records held when they were counted, with every item in the
 * second tab (`?view=all`). An item may be asked for again; then the count is posted or cancelled.
 * What the differences are worth at cost (`?view=value`) is shown only with `finance.cost.read`, and
 * the sheet to sign once the count is posted.
 */
export default async function CountReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, activeEntityId, can } = await screenAccess(
    navRequires('inventory-counts'),
  );
  if (!can('inventory.stock.adjust', 'entity')) notFound();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const result = await getStockCountReview(entityId, { countId: id });
  if (!result.ok && result.error === 'stock_count_missing') notFound();
  const t = await getTranslations('inventory.counts.review');
  const list = await getTranslations('inventory.counts');
  const back = { href: '/inventory/counts', label: list('title') };
  if (!result.ok) {
    return (
      <Page title={t('title')} back={back}>
        <ReadFailed
          title={t('failed')}
          failure={firstFailure(result) ?? { error: 'internal', attempt: 0 }}
        />
      </Page>
    );
  }
  const review = result.data;
  const { count, lines } = review;
  const grants =
    access.entities.find((entity) => entity.entityId === entityId)?.grants ?? principal.permissions;
  const counts = hasGrant(grants, 'inventory.count.record', 'entity');
  const live = count.state === 'open' || count.state === 'counting' || count.state === 'review';
  const items = reviewItems(lines);
  // An item that cannot be posted, or is being counted again, stays in sight beside those that differ.
  const differing = items.filter(
    (item) => item.differs || item.recountOpen || item.refusal !== null,
  );
  const value = query.view === 'value' && review.showsValues;
  const all = query.view === 'all';
  const shown = all ? items : differing;
  const href = countReviewHref(entityId, count.id);
  const viewHref = (view: string) => `${href}&view=${view}` as Route;
  const posted = count.state === 'posted';
  const finishedAt = count.postedAt ?? count.cancelledAt;
  const what =
    count.scope === 'hub'
      ? list('scopes.hub')
      : list(`scopes.${count.scope}`, {
          count: (count.scope === 'bins' ? count.binIds : count.itemIds)?.length ?? 0,
        });
  return (
    <CountTasks
      entityId={entityId}
      countId={count.id}
      state={count.state}
      changes={linesChangingStock(lines)}
      itemsDiffer={items.filter((item) => item.differs).length}
      missing={lines.flatMap((line) =>
        line.serialNo !== null && line.variance !== null && Number(line.variance) < 0
          ? [{ lineId: line.lineId, serialNo: line.serialNo }]
          : [],
      )}
    >
      <Page
        title={count.hubName}
        badge={
          <StatusBadge tone={countStateTone(count.state)}>
            {list(`states.${count.state}`)}
          </StatusBadge>
        }
        description={
          finishedAt === null
            ? t('about', {
                what,
                date: formatDate(count.startedAt),
                name: count.startedByName,
              })
            : t('aboutFinished', {
                what,
                date: formatDate(finishedAt),
                name: count.startedByName,
              })
        }
        back={back}
        {...(posted
          ? {
              secondary: (
                <Button asChild variant="secondary">
                  <Link href={countSheetHref(entityId, count.id)} target="_blank">
                    <PrintIcon aria-hidden />
                    {t('print')}
                    <span className="sr-only">{t('newTab')}</span>
                  </Link>
                </Button>
              ),
            }
          : counts && (count.state === 'open' || count.state === 'counting')
            ? {
                secondary: (
                  <Button asChild variant="secondary">
                    <Link href={countHref(entityId, count.id)}>
                      <StockCountsIcon aria-hidden />
                      {t('countLink')}
                    </Link>
                  </Button>
                ),
              }
            : {})}
        more={
          <CountMore
            label={t('more')}
            links={
              review.showsValues
                ? [{ id: 'value', label: t('atCost'), href: viewHref('value') }]
                : []
            }
            cancels={live}
          />
        }
        tabs={
          <PageTabs label={t('sections')}>
            <PageTab asChild current={!all && !value} count={String(differing.length)}>
              <Link href={href}>{posted ? t('tabs.corrected') : t('tabs.differences')}</Link>
            </PageTab>
            <PageTab asChild current={all} count={String(items.length)}>
              <Link href={viewHref('all')}>{t('tabs.all')}</Link>
            </PageTab>
            {value ? (
              <PageTab asChild current>
                <Link href={viewHref('value')}>{t('tabs.value')}</Link>
              </PageTab>
            ) : null}
          </PageTabs>
        }
      >
        <ReviewBand review={review} items={items} />
        <CountFailure />
        {posted && count.postNote !== null ? (
          <p className="text-text-muted">{t('postedNote', { note: count.postNote })}</p>
        ) : null}
        {shown.length === 0 ? (
          <EmptyState
            title={items.length === 0 ? t('noLines') : t('noDifference')}
            message={items.length === 0 ? t('noLinesNote') : t('noDifferenceNote')}
          />
        ) : (
          <ReviewItems
            items={shown}
            caption={all ? t('tabs.all') : posted ? t('tabs.corrected') : t('tabs.differences')}
            asksAgain={count.state === 'counting' || count.state === 'review'}
            value={value}
          />
        )}
        {value && review.netValue !== null ? (
          <div className="flex flex-col gap-1 text-right">
            <p className="font-semibold">
              {t('netValue', { value: formatRupees(review.netValue) })}
            </p>
            {foundOutsideCount(items) ? (
              <p className="text-text-muted">{t('foundElsewhere')}</p>
            ) : null}
          </div>
        ) : null}
        <CountMovements movements={review.movements} more={review.moreMovements} />
      </Page>
    </CountTasks>
  );
}
