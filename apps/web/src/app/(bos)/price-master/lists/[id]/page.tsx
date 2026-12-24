import { StatusBadge } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { WaitBand } from '@shakti/ui/wait-band';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { readPriceSheet } from '../../../../../actions/pricing';
import { NewListButton } from '../../../../../components/pricing/new-list';
import {
  PriceSheet,
  SheetGap,
  SheetNotice,
  SheetTabs,
  TypedPricesHolder,
} from '../../../../../components/pricing/price-sheet';
import { ApproveList, SheetMore } from '../../../../../components/pricing/sheet-actions';
import { ListFailed } from '../../../../../components/sales-lists/list-failed';
import { ListFilters } from '../../../../../components/shell/list-filters';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { canChooseAllCompanies, screenTitle } from '../../../../../screens/access';
import { ITEM_CATEGORIES, SEARCH_MIN_CHARS } from '../../../../../screens/contract-values';
import { formatDate } from '../../../../../screens/format';
import { pricesAccess } from '../../../../../screens/items-access';
import { listNameOf } from '../../../../../screens/price-words';
import {
  isId,
  mayChangeList,
  PRICE_LIST_TONE,
  PRICE_LISTS,
  sheetFilters,
} from '../../../../../screens/prices';
import { firstFailure } from '../../../../../screens/result';
import type { AddressParams } from '../../../../../screens/sales-lists';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 50;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('price-master'),
    (await getTranslations('priceMaster'))('views.lists'),
  );
}

/**
 * One price list (docs/01-blueprint.md §8.3), held against the prices of today: what has no price
 * yet, what changed, and all of it. On a draft an Executive types the prices down and approves it;
 * a list in use is only read here, because a slip on it would reach the next quote.
 */
export default async function PriceListPage({
  params: named,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<AddressParams>;
}) {
  const { id } = await named;
  if (!isId(id)) notFound();
  const params = await searchParams;
  const screen = await pricesAccess(`/lists/${id}`);
  const t = await getTranslations('priceMaster');
  const words = await getTranslations('catalogue');
  const { view: chosen, ...asked } = sheetFilters(params);
  const read = (view: 'not_priced' | 'changed' | 'all') =>
    readPriceSheet({ priceListId: id, limit: PAGE_SIZE, view, ...asked });
  const back = { href: PRICE_LISTS, label: t('views.lists') };

  // It opens on what is left to do: the prices missing from a draft, and otherwise the whole list.
  let view = chosen ?? ('not_priced' as const);
  let sheet = await read(view);
  if (
    sheet.ok &&
    chosen === undefined &&
    (sheet.data.list.state !== 'draft' || sheet.data.counts?.not_priced === 0)
  ) {
    view = 'all';
    sheet = await read(view);
  }
  if (!sheet.ok) {
    if (/_missing$|^not_found$/.test(sheet.error)) notFound();
    return (
      <Page title={t('views.lists')} back={back}>
        <ListFailed
          title={t('failed.sheet')}
          detail={t('failed.detail')}
          failure={firstFailure(sheet)}
        />
      </Page>
    );
  }
  const { list, todayList, startPassed, counts, approvedByName, setByOthers } = sheet.data;
  const listName = listNameOf(t, list, screen.companies);
  const changes = mayChangeList(list, screen);
  const draft = list.state === 'draft';
  // A new list copies the prices in force, never this draft's: typing on it would be lost work.
  const typing = draft && changes && !startPassed;
  const from = formatDate(list.effectiveFrom);
  const period =
    list.effectiveTo === null
      ? t('sheet.from', { from })
      : t('sheet.fromTo', { from, to: formatDate(list.effectiveTo) });
  const input = { priceListId: id, limit: PAGE_SIZE, view, ...asked };
  return (
    <TypedPricesHolder priceListId={id} counts={counts} asked={asked}>
      <Page
        title={listName}
        badge={
          <StatusBadge tone={PRICE_LIST_TONE[list.state]}>{t(`state.${list.state}`)}</StatusBadge>
        }
        description={
          list.state === 'live'
            ? period
            : todayList?.effectiveFrom == null
              ? t('sheet.againstNone', { period })
              : t('sheet.against', { period, since: formatDate(todayList.effectiveFrom) })
        }
        back={back}
        primary={
          typing && (
            <ApproveList
              priceListId={id}
              listName={listName}
              from={from}
              setByOthers={setByOthers ?? []}
            />
          )
        }
        more={
          changes &&
          (draft || list.state === 'scheduled') && (
            <SheetMore priceListId={id} listName={listName} state={list.state} />
          )
        }
        tabs={<SheetTabs priceListId={id} open={view} params={params} />}
      >
        {draft && changes && startPassed ? (
          <WaitBand
            tone="you"
            title={t('sheet.passed.title')}
            detail={t('sheet.passed.detail', { from })}
            action={
              <NewListButton
                companies={screen.companies}
                forEveryCompany={screen.forEveryCompany}
              />
            }
          />
        ) : null}
        <SheetNotice>
          {changes && !draft ? (
            <NoticeBand
              tone="plain"
              title={
                list.state === 'live' ? t('sheet.inUse.title') : t('sheet.later.title', { from })
              }
              detail={[
                t(list.state === 'live' ? 'sheet.inUse.detail' : 'sheet.later.detail'),
                ...(approvedByName === null || list.approvedAt === null
                  ? []
                  : [
                      t('sheet.approvedBy', {
                        name: approvedByName,
                        date: formatDate(list.approvedAt),
                      }),
                    ]),
              ].join(' ')}
            />
          ) : null}
        </SheetNotice>
        {screen.setsPrices && list.open && !changes && canChooseAllCompanies(screen) ? (
          <NoticeBand tone="plain" title={t('groupListNote')} />
        ) : null}
        {typing && asked.q === undefined && asked.category === undefined ? <SheetGap /> : null}
        <ListFilters
          label={t('sheet.findLabel')}
          search={{ param: 'q', label: t('sheet.find'), least: SEARCH_MIN_CHARS }}
          filters={[
            {
              param: 'category',
              label: words('find.category'),
              all: words('find.allCategories'),
              options: [
                ...ITEM_CATEGORIES.map((c) => ({ value: c, label: words(`categories.${c}`) })),
                { value: 'kit', label: t('sheet.kits') },
              ],
            },
          ]}
        />
        {typing ? <p className="text-text-muted">{t('sheet.how')}</p> : null}
        <PriceSheet
          // Another view or search is another list; what is typed and not saved stays with it. So is
          // a draft that is one no longer, whose prices are read afresh.
          key={JSON.stringify({ ...input, typing })}
          first={sheet.data}
          input={input}
          typing={typing}
          listName={listName}
        />
      </Page>
    </TypedPricesHolder>
  );
}
