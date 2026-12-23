import type { ListQuoteViewInput, QuoteView } from '@shakti/contracts';
import { QUOTE_EXPIRY_NOTICE_MS, seesOthersSales } from '@shakti/domain';
import { Button, EmptyState } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { listSalespeople } from '../../../actions/orders';
import { listQuoteView } from '../../../actions/quotes';
import { QuotesList } from '../../../components/quotes/quotes-list';
import { ListFailed } from '../../../components/sales-lists/list-failed';
import { ViewTabs } from '../../../components/sales-lists/view-tabs';
import { ListFilters } from '../../../components/shell/list-filters';
import { Page } from '../../../components/shell/page';
import { navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import { QUOTE_VIEWS, SEARCH_MIN_CHARS } from '../../../screens/contract-values';
import { opensSoonestFirst, quoteViewOf } from '../../../screens/quote-list';
import { firstFailure } from '../../../screens/result';
import { idOf, one, searchedFor, viewHref, type AddressParams } from '../../../screens/sales-lists';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 50;
const DAY_MS = 86_400_000;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('quotes'), (await getTranslations('quotes'))('list.title'));
}

/** What the address asks for; a word it does not know is as if it were not there. */
function inputOf(params: AddressParams, view: QuoteView): ListQuoteViewInput {
  const q = searchedFor(params);
  const madeBy = idOf(params, 'by');
  const sort = one(params, 'sort');
  return {
    view,
    limit: PAGE_SIZE,
    ...(q === undefined ? {} : { q }),
    ...(madeBy === undefined ? {} : { madeBy }),
    ...(sort === 'newest' || sort === 'runs_out' ? { order: sort } : {}),
  };
}

/**
 * Quotes (docs/03-roadmap-appendix/phase1.md §7.3): the quotes of the caller's leads. It opens on
 * the ones a person must follow up, soonest to run out first; the views, the search, whose they are
 * and the order stand in the address. New quote asks first who it is for.
 */
export default async function QuotesPage({
  searchParams,
}: {
  searchParams: Promise<AddressParams>;
}) {
  const { principal, access, can } = await screenAccess(navRequires('quotes'));
  const t = await getTranslations('quotes.list');
  const params = await searchParams;
  const open = quoteViewOf(params);
  const input = inputOf(params, open);
  const others = seesOthersSales(principal);
  const [page, people] = await Promise.all([
    listQuoteView(input),
    others ? listSalespeople() : undefined,
  ]);
  const counts = page.ok ? page.data.counts : null;
  const waiting = counts?.follow_up ?? 0;
  const makes = can('sales.quote.create', 'own');
  const narrowed = input.q !== undefined || input.madeBy !== undefined;
  const soonest = opensSoonestFirst(open);
  return (
    <Page
      title={t('title')}
      primary={
        makes && (
          <Button asChild>
            <Link href="/quotes/new">
              <AddIcon aria-hidden />
              {t('newQuote')}
            </Link>
          </Button>
        )
      }
      tabs={
        <ViewTabs
          label={t('viewsLabel')}
          open={open}
          views={QUOTE_VIEWS.map((view) => ({
            id: view,
            name: t(`views.${view}`),
            href: viewHref('/quotes', view, params),
            count: counts?.[view],
            urgentText:
              view === 'follow_up' && waiting > 0 ? t('urgent', { count: waiting }) : undefined,
          }))}
        />
      }
    >
      <ListFilters
        label={t('find')}
        search={{ param: 'q', label: t('search'), least: SEARCH_MIN_CHARS }}
        filters={[
          ...(people?.ok === true && people.data.length > 0
            ? [
                {
                  param: 'by',
                  label: t('columns.madeBy'),
                  all: t('anyone'),
                  options: people.data.map((p) => ({ value: p.id, label: p.name })),
                },
              ]
            : []),
          {
            param: 'sort',
            label: t('order'),
            all: t(soonest ? 'soonest' : 'newest'),
            options: [
              soonest
                ? { value: 'newest', label: t('newest') }
                : { value: 'runs_out', label: t('soonest') },
            ],
          },
        ]}
      />
      {!page.ok ? (
        <ListFailed
          title={t('failedTitle')}
          detail={t('failedDetail')}
          failure={firstFailure(page)}
        />
      ) : page.data.items.length === 0 ? (
        narrowed ? (
          <EmptyState title={t('nothingTitle')} message={t('nothingDetail')} />
        ) : (
          <EmptyState
            title={t(`empty.${open}.title`)}
            message={t(`empty.${open}.detail`, { days: QUOTE_EXPIRY_NOTICE_MS / DAY_MS })}
            action={
              makes ? (
                <Button asChild variant="secondary">
                  <Link href="/quotes/new">{t('newQuote')}</Link>
                </Button>
              ) : undefined
            }
          />
        )
      ) : (
        <>
          {page.data.searchCapped ? (
            <p role="status" className="text-text-muted">
              {t('searchCapped')}
            </p>
          ) : null}
          <QuotesList
            // Another view, search or choice is another list, with its own next pages.
            key={JSON.stringify(input)}
            first={page.data}
            input={input}
            now={new Date().toISOString()}
            companies={principal.entityIds.length > 1 ? companyNames(access) : undefined}
            showMaker={others}
          />
        </>
      )}
    </Page>
  );
}
