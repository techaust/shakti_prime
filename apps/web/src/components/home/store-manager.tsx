import {
  LOW_STOCK_NEEDS,
  TAB_COUNT_LIMIT,
  type DispatchWorkRowDto,
  type HomeGoodsInRowDto,
  type RunningLowRowDto,
} from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { StockCountsIcon } from '@shakti/ui/icons';
import { LimitBar } from '@shakti/ui/limit-bar';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { getTranslations } from 'next-intl/server';
import { homeGoodsOut, homeOpenCounts } from '../../actions/home-work';
import { purchaseHref, PURCHASES_PATH } from '../../screens/buying-links';
import { dispatchHref } from '../../screens/dispatch';
import { formatCount, formatDate } from '../../screens/format';
import { withQuery } from '../../screens/grown-list';
import type { HomeReach } from '../../screens/home-waiting';
import { listCompany } from '../../screens/home-work';
import { formatQty } from '../../screens/inventory';
import { istDay } from '../../screens/ist';
import { quantityWords } from '../../screens/quantity-words';
import { firstFailure } from '../../screens/result';
import { countHref } from '../../screens/stock-counts';
import { FailedPart } from './home-part';
import { LINK } from './link';
import { readGoodsIn, readNow, readRunningLow } from './reads';
import { Rest } from './rest';
import { ScreenLink } from './screen-link';
import { LineButton } from './waiting';

// The store's parts of Home (docs/runs/phase7/vs-home-work.md, points 13 and 14): what goes out,
// what comes in, what runs low and the counts not finished. Each is the first of the list it opens.

/** How many rows a table of Home has before its link opens the rest. */
const ROWS = 5;

/** Who a dispatch is for: the customer with their place, or the hub it goes to. */
export async function dispatchName(row: DispatchWorkRowDto): Promise<string> {
  const t = await getTranslations('home.waiting');
  if (row.customerName === null) return row.toHubName ?? t('customer');
  return row.place === null
    ? row.customerName
    : t('whoPlace', { name: row.customerName, place: row.place });
}

/** The names of some dispatches, read before a table draws its cells. */
export async function dispatchNames(rows: readonly DispatchWorkRowDto[], reach: HomeReach) {
  const names = new Map(
    await Promise.all(rows.map(async (r) => [r.id, await dispatchName(r)] as const)),
  );
  return function NamedDispatch(row: DispatchWorkRowDto) {
    return (
      <ScreenLink
        opens={reach.opens(row.entityId, 'inventory-dispatch')}
        href={dispatchHref(row.id)}
        className={LINK}
      >
        {names.get(row.id)}
      </ScreenLink>
    );
  };
}

/** What is packed and has not left: ready, what it still waits for, or whom to ask. */
export async function GoodsOut({ reach }: { reach: HomeReach }) {
  const out = await homeGoodsOut();
  if (!out.ok) return <FailedPart part="goodsOut" failure={firstFailure(out)} />;
  if (out.data.length === 0) return null;
  const t = await getTranslations('home.goodsOut');
  const holds = await getTranslations('dispatch.work.holds');
  const count = out.data.reduce((n, c) => n + c.count, 0);
  const rows = out.data
    .flatMap((c) => c.rows)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
    .slice(0, ROWS);
  const name = await dispatchNames(rows, reach);
  const list = listCompany(out.data, reach, 'inventory-dispatch');
  return (
    <Section
      title={t('title')}
      {...(count > rows.length
        ? {
            link: (
              <Rest
                href={
                  list &&
                  withQuery('/inventory/dispatch', { ...list, view: 'to_do', kind: 'ready' })
                }
                left={count - rows.length}
              >
                {t('link', { count: formatCount(count) })}
              </Rest>
            ),
          }
        : {})}
    >
      {rows.length === 0 ? (
        <p className="text-text-muted">{t('empty')}</p>
      ) : (
        <PlainTable
          caption={t('title')}
          rows={rows}
          rowKey={(r) => r.id}
          columns={[
            { id: 'for', header: t('for'), primary: true, cell: name },
            {
              id: 'order',
              header: t('order'),
              phoneLabel: null,
              cell: (r) =>
                t(r.soNo === null ? 'transfer' : 'orderItems', {
                  number: r.soNo ?? '',
                  count: r.lines,
                }),
            },
            {
              id: 'state',
              header: t('state'),
              align: 'end',
              phonePlace: 'end',
              phoneLabel: null,
              cell: (r) => {
                const [first, ...others] = r.holds;
                if (first === undefined) {
                  return <StatusBadge tone="success">{t('ready')}</StatusBadge>;
                }
                return (
                  <StatusBadge tone="danger">
                    {first === 'accounts_to_clear'
                      ? t('askAccounts')
                      : others.length === 0
                        ? t('held', { hold: holds(first) })
                        : t('holdsMore', { hold: holds(first), count: others.length })}
                  </StatusBadge>
                );
              },
            },
          ]}
        />
      )}
    </Section>
  );
}

/** The purchase orders on their way, the first due first. */
export async function GoodsIn({ reach }: { reach: HomeReach }) {
  const [goods, now] = await Promise.all([readGoodsIn(), readNow()]);
  if (!goods.ok) return <FailedPart part="goodsIn" failure={firstFailure(goods)} />;
  if (goods.data.length === 0) return null;
  const t = await getTranslations('home.goodsIn');
  const today = istDay(now);
  const count = goods.data.reduce((n, g) => n + g.count, 0);
  const due = (r: HomeGoodsInRowDto) => r.expectedAt ?? '9999-12-31';
  const rows = goods.data
    .flatMap((g) => g.rows.map((r) => ({ ...r, entityId: g.entityId })))
    .sort((a, b) => due(a).localeCompare(due(b)))
    .slice(0, ROWS);
  const list = listCompany(goods.data, reach, 'procurement');
  return (
    <Section
      title={t('title')}
      {...(count > rows.length
        ? {
            link: (
              <Rest
                href={list && withQuery(PURCHASES_PATH, { ...list, view: 'due' })}
                left={count - rows.length}
              >
                {t('link', { count: formatCount(count) })}
              </Rest>
            ),
          }
        : {})}
    >
      {rows.length === 0 ? (
        <p className="text-text-muted">{t('empty')}</p>
      ) : (
        <PlainTable
          caption={t('title')}
          rows={rows}
          rowKey={(r) => r.id}
          columns={[
            {
              id: 'goods',
              header: t('goods'),
              primary: true,
              cell: (r) => {
                const text =
                  r.moreItems === 0
                    ? r.firstItem
                    : t('goodsMore', { item: r.firstItem, count: r.moreItems });
                return (
                  <ScreenLink
                    opens={reach.opens(r.entityId, 'procurement')}
                    href={purchaseHref(r.id)}
                    className={LINK}
                  >
                    {text}
                  </ScreenLink>
                );
              },
            },
            { id: 'vendor', header: t('vendor'), phoneLabel: null, cell: (r) => r.vendorName },
            {
              id: 'state',
              header: t('state'),
              align: 'end',
              phonePlace: 'end',
              phoneLabel: null,
              cell: (r) =>
                r.daysLate !== null ? (
                  <StatusBadge tone="danger">{t('late', { count: r.daysLate })}</StatusBadge>
                ) : r.expectedAt === null ? (
                  <StatusBadge tone="neutral">{t('noDay')}</StatusBadge>
                ) : r.expectedAt === today ? (
                  <StatusBadge tone="info">{t('today')}</StatusBadge>
                ) : (
                  <StatusBadge tone="neutral">
                    {t(r.expectedAt < today ? 'wasDue' : 'dueOn', {
                      date: formatDate(r.expectedAt),
                    })}
                  </StatusBadge>
                ),
            },
          ]}
        />
      )}
    </Section>
  );
}

const LOW_SHOWN = 3;

/** The order of Stock's own list: the most pressing need first, and within one need by name. */
const byNeed = (a: RunningLowRowDto, b: RunningLowRowDto) =>
  LOW_STOCK_NEEDS.indexOf(a.need) - LOW_STOCK_NEEDS.indexOf(b.need) ||
  a.itemName.localeCompare(b.itemName, 'en-IN');

/**
 * The items at or under the level to buy more at, or short for orders, the most pressing of every
 * company first. What a live count hides from who counts is not said to be enough.
 */
export async function RunningLow({ reach }: { reach: HomeReach }) {
  const low = await readRunningLow();
  if (!low.ok) return <FailedPart part="runningLow" failure={firstFailure(low)} />;
  const rows = low.data.flatMap((c) => c.items).sort(byNeed);
  const counted = [...new Set(low.data.flatMap((c) => c.hiddenHubs.map((h) => h.hubName)))];
  // A figure of nothing is left out: the whole set stays with Stock.
  if (rows.length === 0 && counted.length === 0) return null;
  const t = await getTranslations('home.low');
  const needs = await getTranslations('inventory.lowList');
  const qty = quantityWords(await getTranslations('procurement.qty'));
  const count = low.data.reduce((n, c) => n + (c.count ?? c.items.length), 0);
  // Stock counts so far and no further.
  const many = low.data.some((c) => (c.count ?? 0) >= TAB_COUNT_LIMIT);
  const list = listCompany(low.data, reach, 'inventory-stock');
  /** The hub where it is shortest against its level; none where only an order waits for it. */
  const shortest = (row: RunningLowRowDto) =>
    [...row.lowAt].sort(
      (a, b) => Number(a.free) / Number(a.reorderLevel) - Number(b.free) / Number(b.reorderLevel),
    )[0];
  const shown = rows.slice(0, LOW_SHOWN);
  return (
    <Section
      title={t('title')}
      {...(count > shown.length
        ? {
            link: (
              <Rest
                href={list && withQuery('/inventory/stock', { ...list, view: 'low' })}
                left={count - shown.length}
                atLeast={many}
              >
                {t(many ? 'linkMany' : 'link', { count: formatCount(count) })}
              </Rest>
            ),
          }
        : {})}
    >
      <ul className="flex flex-col gap-4 empty:hidden">
        {shown.map((row) => {
          const hub = shortest(row);
          return (
            <li key={`${String(row.entityId)}/${row.itemId}`} className="min-w-0">
              {hub === undefined ? (
                <>
                  <p className="break-words">{row.itemName}</p>
                  <p className="text-text-muted text-body-dense">
                    {needs(`needs.${row.need}`, {
                      orders: row.waiting.orders,
                      qty: formatQty(row.waiting.qty),
                    })}
                  </p>
                </>
              ) : (
                <LimitBar
                  label={t('at', { item: row.itemName, hub: hub.hubName })}
                  text={t('of', {
                    free: formatQty(hub.free),
                    level: qty(hub.reorderLevel, row.unit),
                  })}
                  value={Number(hub.free)}
                  goal={Number(hub.reorderLevel)}
                  metText={null}
                />
              )}
            </li>
          );
        })}
      </ul>
      {shown.some((row) => row.lowAt.length > 0) ? (
        <p className="text-text-muted text-body-dense">{t('note')}</p>
      ) : null}
      {counted.length === 0 ? null : (
        <p className="text-text-muted text-body-dense">
          {t('counted', { hubs: counted.join(', '), count: counted.length })}
        </p>
      )}
    </Section>
  );
}

/** The counts not finished: how far each is, and the way on. */
export async function StockCounts({ reach }: { reach: HomeReach }) {
  const counts = await homeOpenCounts();
  if (!counts.ok) return <FailedPart part="counts" failure={firstFailure(counts)} />;
  // What there is still to count comes before what waits for its check by somebody else.
  const rows = counts.data
    .flatMap((c) => c.rows)
    .sort(
      (a, b) =>
        Number(a.state === 'review') - Number(b.state === 'review') ||
        Date.parse(b.startedAt) - Date.parse(a.startedAt),
    );
  if (rows.length === 0) return null;
  const t = await getTranslations('home.counts');
  const count = counts.data.reduce((n, c) => n + c.count, 0);
  const list = listCompany(counts.data, reach, 'inventory-counts');
  return (
    <Section
      title={t('title')}
      {...(count > LOW_SHOWN
        ? {
            link: (
              <Rest
                href={list && withQuery('/inventory/counts', { ...list, view: 'open' })}
                left={count - LOW_SHOWN}
              >
                {t('link', { count: formatCount(count) })}
              </Rest>
            ),
          }
        : {})}
    >
      <TodoList label={t('title')}>
        {rows.slice(0, LOW_SHOWN).map((row) => {
          const { progress } = row;
          const left = progress === null ? 0 : progress.toCount + progress.recountOpen;
          const checks = row.state === 'review';
          return (
            <TodoItem
              key={row.id}
              icon={<StockCountsIcon />}
              title={row.hubName}
              detail={
                checks
                  ? t('review')
                  : progress === null && row.state !== 'open'
                    ? t('going')
                    : progress === null || progress.itemsInBins === 0
                      ? t('open')
                      : t('counted', {
                          counted: progress.itemsInBins - Math.min(left, progress.itemsInBins),
                          count: progress.itemsInBins,
                        })
              }
              // Who counts does not check: a count that waits for its check is out of their hands.
              {...(checks || !reach.opens(row.entityId, 'inventory-counts')
                ? {}
                : {
                    action: (
                      <LineButton
                        href={countHref(row.entityId, row.id)}
                        word={t('goOn')}
                        what={t('of', { hub: row.hubName })}
                      />
                    ),
                  })}
            />
          );
        })}
      </TodoList>
    </Section>
  );
}
