'use client';

import type { PriceSheetDto, PriceSheetRowDto, ReadPriceSheetInput } from '@shakti/contracts';
import { EmptyState } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { NoticeBand } from '@shakti/ui/notice-band';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { readPriceSheet } from '../../actions/pricing';
import { formatDateTime, formatRupees } from '../../screens/format';
import { PRICES, recordHref, sheetHref } from '../../screens/prices';
import { PRICE_SHEET_VIEWS } from '../../screens/contract-values';
import type { AddressParams } from '../../screens/sales-lists';
import { RecordLink } from '../catalogue/record-link';
import { useCatalogueText } from '../catalogue/use-spec-text';
import { PagedRows } from '../sales-lists/paged-rows';
import { ViewTabs } from '../sales-lists/view-tabs';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { PriceBox } from './price-box';
import { PriceCell } from './price-cells';
import { useTypedPrices, type TypedPrices } from './use-typed-prices';

const Typed = createContext<TypedPrices | undefined>(undefined);

/** The prices being typed on this page, for its header, its views and its rows alike. */
export function useTyped(): TypedPrices {
  const typed = use(Typed);
  if (typed === undefined) throw new Error('outside a price list that is typed down');
  return typed;
}

/** Holds what is typed on a list while its views and its search change around it. */
export function TypedPricesHolder({
  priceListId,
  counts,
  asked,
  children,
}: {
  priceListId: string;
  counts: PriceSheetDto['counts'];
  asked: Pick<ReadPriceSheetInput, 'q' | 'category'>;
  children: ReactNode;
}) {
  const router = useRouter();
  const onNoLongerDraft = useCallback(() => {
    router.refresh();
  }, [router]);
  const typed = useTypedPrices({ priceListId, counts, asked, onNoLongerDraft });
  // A list that is a draft no longer keeps the page, to say what was not saved.
  const guard = useLeaveGuard(typed.unsaved.length > 0, {
    goOnceSaved: typed.closed === undefined,
  });
  const patient = usePatience(guard.question !== null && typed.onlyOnTheWay);
  return (
    <Typed value={typed}>
      {children}
      <p role="status" className="sr-only">
        {typed.said}
      </p>
      {patient ? null : guard.question}
    </Typed>
  );
}

/** How long a page asked for waits on a save before the question about it is shown. */
const SAVE_WAITS_MS = 1000;

/** Whether what `waits` has only just begun to. */
function usePatience(waits: boolean): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!waits) return;
    const timer = setTimeout(() => {
      setOver(true);
    }, SAVE_WAITS_MS);
    return () => {
      clearTimeout(timer);
      setOver(false);
    };
  }, [waits]);
  return waits && !over;
}

/** The views of the list, with how many each holds as the prices are saved. */
export function SheetTabs({
  priceListId,
  open,
  params,
}: {
  priceListId: string;
  open: (typeof PRICE_SHEET_VIEWS)[number];
  params: AddressParams;
}) {
  const t = useTranslations('priceMaster.sheet.views');
  const { counts } = useTyped();
  return (
    <ViewTabs
      label={t('label')}
      open={open}
      views={PRICE_SHEET_VIEWS.map((view) => ({
        id: view,
        name: t(view),
        href: sheetHref(priceListId, view, params),
        count: counts?.[view],
      }))}
    />
  );
}

/** What the draft still lacks, for whoever types it; gone with the last price. */
export function SheetGap() {
  const t = useTranslations('priceMaster.sheet.gap');
  const { counts, closed } = useTyped();
  if (closed !== undefined || counts === null || counts.not_priced === 0) return null;
  return (
    <WaitBand tone="others" title={t('title', { count: counts.not_priced })} detail={t('detail')} />
  );
}

/**
 * The page's word on a list whose prices are not typed (`children`), and in its place, for whoever
 * was typing as the list was approved or withdrawn, who did it, when, and what was not saved.
 */
export function SheetNotice({ children }: { children: ReactNode }) {
  const t = useTranslations('priceMaster.sheet.closed');
  const { closed, notSaved } = useTyped();
  const band = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The box the keyboard was in is gone.
    if (closed !== undefined) band.current?.focus();
  }, [closed]);
  if (closed === undefined) return children;
  const { approvedAt, approvedByName: name } = closed;
  return (
    <div ref={band} role="alert" tabIndex={-1} className="outline-none">
      <NoticeBand
        tone="failed"
        title={
          approvedAt === null
            ? t('withdrawn')
            : name === null
              ? t('approved', { time: formatDateTime(approvedAt) })
              : t('approvedBy', { name, time: formatDateTime(approvedAt) })
        }
        detail={
          <>
            {t(approvedAt === null ? 'withdrawnDetail' : 'detail')}
            {notSaved.length === 0 ? null : (
              <span className="mt-2 block">
                {t('notSaved', { count: notSaved.length })}
                {notSaved.map((row) => (
                  <span key={row.id} className="text-text block break-words">
                    {t('notSavedLine', { name: row.name, typed: row.typed })}
                  </span>
                ))}
              </span>
            )}
          </>
        }
      />
    </div>
  );
}

/** How a price differs from today's: the amount is the server's, never worked out here. */
function Change({ row, typing }: { row: PriceSheetRowDto; typing: boolean }) {
  const t = useTranslations('priceMaster.sheet');
  // Where prices are only read, the column before this one says that there is no price.
  if (row.price === null && !typing) {
    return <span className="text-text-muted font-normal">{t('none')}</span>;
  }
  if (row.price === null) return <span className="text-danger">{t('noPrice')}</span>;
  if (row.today === null) return t('first');
  if (row.change === null) return null;
  if (/^-?0\.00$/.test(row.change)) return <span className="text-text-muted">{t('same')}</span>;
  const less = row.change.startsWith('-');
  return t(less ? 'less' : 'more', { amount: formatRupees(row.change.replace(/^-/, '')) });
}

/**
 * The rows of one view of a price list: what each item or kit sells for today, its price on this
 * list and the difference. On a draft the price is a box. A row stays where it is after its price
 * is saved, until the view is opened again, so nothing moves away under the hand; one that is not
 * saved stays in sight in every view.
 */
export function PriceSheet({
  first,
  input,
  typing: opened,
  listName,
}: {
  first: PriceSheetDto;
  input: ReadPriceSheetInput;
  /** The prices are typed here: a draft, by who may change it. */
  typing: boolean;
  listName: string;
}) {
  const t = useTranslations('priceMaster.sheet');
  const text = useCatalogueText();
  const prices = useTyped();
  const { forgetRows } = prices;
  // This page's rows are read afresh, so they stand before what was read of them on the last one.
  useEffect(forgetRows, [forgetRows]);
  const typing = opened && prices.closed === undefined;
  const columns: PlainTableColumn<PriceSheetRowDto>[] = [
    {
      id: 'name',
      header: t('columns.name'),
      primary: true,
      cell: (row) => {
        const under = `${row.sku} · ${row.kind === 'kit' ? t('kit') : text.unit(row.unit)}`;
        // While prices are typed the name is no link, so that Tab goes from box to box.
        return typing ? (
          <>
            <span className="font-semibold break-words">{row.name}</span>
            <span className="text-text-muted text-body-dense block font-normal">{under}</span>
          </>
        ) : (
          <RecordLink
            href={recordHref(PRICES, row.kind === 'item' ? 'items' : 'kits', row.id)}
            name={row.name}
            under={under}
          />
        );
      },
    },
    {
      id: 'today',
      header: t('columns.today'),
      align: 'end',
      numeric: true,
      cell: (row) =>
        row.today === null ? (
          <span className="text-text-muted font-normal">{t('none')}</span>
        ) : (
          formatRupees(row.today)
        ),
    },
    {
      id: 'price',
      header: t(typing ? 'columns.typed' : 'columns.price'),
      phonePlace: typing ? 'own' : 'end',
      align: 'end',
      numeric: true,
      cell: (row) =>
        typing ? <PriceBox row={row} prices={prices} /> : <PriceCell price={row.price} />,
    },
    {
      id: 'change',
      header: t('columns.change'),
      phonePlace: typing ? 'end' : 'line',
      // What a price typed changes says so itself; on a list in use it may be the word None.
      ...(typing ? { phoneLabel: null } : {}),
      align: 'end',
      numeric: true,
      cell: (row) => <Change row={row} typing={typing} />,
    },
  ];
  return (
    <PagedRows<PriceSheetRowDto>
      first={first}
      more={(cursor) => readPriceSheet({ ...input, cursor })}
    >
      {(read) => {
        const inView = new Set(read.map((row) => row.id));
        const kept = prices.unsaved.flatMap((id) => {
          const row = prices.rows[id];
          return row === undefined || inView.has(id) ? [] : [row];
        });
        const rows = [...kept, ...read.map((row) => prices.rows[row.id] ?? row)];
        const narrowed = input.q !== undefined || input.category !== undefined;
        return rows.length === 0 ? (
          <EmptyState
            message={narrowed ? t('noMatch') : t(`empty.${input.view ?? 'not_priced'}`)}
          />
        ) : (
          <PlainTable
            caption={t('caption', { list: listName })}
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
          />
        );
      }}
    </PagedRows>
  );
}
