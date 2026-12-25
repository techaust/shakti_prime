import type { CountWorkRowDto, CountWorkView } from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatDate } from '../../../screens/format';
import { countHref, countReviewHref, countStateTone } from '../../../screens/stock-counts';
import { ROW_NAME } from '../row-name';

/** What the reader may do with the counts of one company. */
export interface CountRights {
  /** Counts (`inventory.count.record`). */
  count: boolean;
  /** Reviews, posts and cancels (`inventory.stock.adjust`). */
  review: boolean;
}

/**
 * Stock counts, open or finished: the hub, where the count stands with who moves it on, how much of
 * it is counted, and one button. It never says to a counter how many items differ: `differ` is read
 * for a reviewer alone.
 */
export async function CountsList({
  rows,
  view,
  rightsIn,
  differ,
  companies,
}: {
  rows: readonly CountWorkRowDto[];
  view: CountWorkView;
  rightsIn: (entityId: number) => CountRights;
  /** How many items differ in each count that waits for review, for whoever reviews them. */
  differ: ReadonlyMap<string, number>;
  /** The companies' names, while the list covers several. */
  companies: Readonly<Record<number, string>> | undefined;
}) {
  const t = await getTranslations('inventory.counts');
  const left = (row: CountWorkRowDto) =>
    row.progress === null ? undefined : row.progress.toCount + row.progress.recountOpen;

  /** Where the row's hub and its button lead, for a person who has work there or may look. */
  const doorOf = (row: CountWorkRowDto) => {
    const { count, review } = rightsIn(row.entityId);
    const live = row.state === 'open' || row.state === 'counting';
    if (live && count) return { href: countHref(row.entityId, row.id), act: 'openCount' as const };
    if (live && review) return { href: countReviewHref(row.entityId, row.id), act: undefined };
    if (!review) return undefined;
    return {
      href: countReviewHref(row.entityId, row.id),
      act: row.state === 'review' ? ('openReview' as const) : undefined,
    };
  };
  const standing = (row: CountWorkRowDto): { badge: string; detail: string } => {
    const open = left(row);
    const items = differ.get(row.id);
    switch (row.state) {
      case 'open':
        return { badge: t('states.open'), detail: t('storeCounts') };
      case 'counting':
        return {
          badge: open === undefined ? t('states.counting') : t('left', { count: open }),
          detail: open === 0 ? t('storeSends') : t('storeCounts'),
        };
      case 'review':
        return {
          badge: items === undefined ? t('states.review') : t('differ', { count: items }),
          detail: t('managerReviews'),
        };
      case 'posted':
        return {
          badge: t('states.posted'),
          detail: row.itemsCorrected === null ? '' : t('corrected', { count: row.itemsCorrected }),
        };
      case 'cancelled':
        return { badge: t('states.cancelled'), detail: row.cancelReason ?? '' };
    }
  };
  const acts = rows.some((row) => doorOf(row)?.act !== undefined);
  return (
    <PlainTable
      caption={t(`captions.${view}`)}
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        {
          id: 'hub',
          header: t('columns.hub'),
          primary: true,
          cell: (row) => {
            const door = doorOf(row);
            const facts = [
              row.scope === 'hub'
                ? t('scopes.hub')
                : t(`scopes.${row.scope}`, {
                    count: (row.scope === 'bins' ? row.binIds : row.itemIds)?.length ?? 0,
                  }),
              ...(companies?.[row.entityId] === undefined ? [] : [companies[row.entityId]]),
            ];
            return (
              <span className="flex min-w-0 flex-col">
                {door === undefined ? (
                  <span className="font-semibold">{row.hubName}</span>
                ) : (
                  <Link href={door.href} className={ROW_NAME}>
                    {row.hubName}
                  </Link>
                )}
                <span className="text-text-muted text-body-dense">{facts.join(', ')}</span>
              </span>
            );
          },
        },
        {
          id: 'standing',
          header: view === 'open' ? t('columns.standing') : t('columns.result'),
          cell: (row) => {
            const { badge, detail } = standing(row);
            return (
              <span className="flex flex-col items-start gap-0.5">
                <StatusBadge tone={countStateTone(row.state)}>{badge}</StatusBadge>
                {detail === '' ? null : (
                  <span className="text-text-muted text-body-dense">{detail}</span>
                )}
              </span>
            );
          },
        },
        ...(view === 'open' && rows.some((row) => row.progress !== null)
          ? [
              {
                id: 'counted',
                header: t('columns.counted'),
                numeric: true,
                cell: (row: CountWorkRowDto) =>
                  row.progress === null
                    ? ''
                    : t('countedOf', {
                        done: row.progress.itemsInBins - (left(row) ?? 0),
                        all: row.progress.itemsInBins,
                      }),
              },
            ]
          : []),
        {
          id: 'day',
          header: view === 'open' ? t('columns.started') : t('columns.finished'),
          cell: (row) => {
            const day =
              view === 'open' ? row.startedAt : (row.postedAt ?? row.cancelledAt ?? row.startedAt);
            return (
              <time dateTime={day} className="tabular-nums">
                {formatDate(day)}
              </time>
            );
          },
        },
        { id: 'by', header: t('columns.startedBy'), cell: (row) => row.startedByName },
      ]}
      {...(acts
        ? {
            actions: {
              label: t('columns.actions'),
              cell: (row: CountWorkRowDto) => {
                const door = doorOf(row);
                return door?.act === undefined ? null : (
                  <Button asChild size="sm" variant="secondary">
                    <Link
                      href={door.href}
                      prefetch={false}
                      aria-label={t('actionOf', { action: t(door.act), hub: row.hubName })}
                    >
                      {t(door.act)}
                    </Link>
                  </Button>
                );
              },
            },
          }
        : {})}
    />
  );
}
