import type { ReturnWorkRowDto } from '@shakti/contracts';
import { Button, StatusBadge, type StatusTone } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { returnActHref, returnHref } from '../../screens/returns';
import { listDay } from '../inventory/list-day';

/** What the reader does with a company's returns: takes customers' goods in, sends goods to vendors. */
export interface ReturnRights {
  customer: boolean;
  supplier: boolean;
}

interface Standing {
  tone: StatusTone;
  badge: string;
  detail: string;
  /** The one button that is this person's: where it leads, and its words. */
  action?: { href: Route; label: string };
}

type Words = Awaited<ReturnType<typeof getTranslations<'returns.work'>>>;

/** The first item of a return, and how many more there are. */
const itemsOf = (t: Words, row: ReturnWorkRowDto) =>
  row.lines > 1 ? t('firstAndMore', { item: row.firstItem, count: row.lines - 1 }) : row.firstItem;

/** Where a return stands: what it waits for, who moves it on, and the reader's own button. */
function standingOf(t: Words, row: ReturnWorkRowDto, rights: ReturnRights): Standing {
  const mine = row.kind === 'customer' ? rights.customer : rights.supplier;
  const act = (href: Route, label: string) => (mine ? { action: { href, label } } : {});
  switch (row.waitsFor) {
    case 'receive':
      return {
        tone: 'info',
        badge: t('notHere'),
        detail: t('storeTakesIn'),
        ...act(returnActHref(row.id, 'receive'), t('takeIn')),
      };
    case 'decide':
      return {
        tone: 'warning',
        badge: t('toDecide', { count: row.linesToDecide }),
        detail: t('storeDecides'),
        ...act(returnHref(row.id), t('decide')),
      };
    case 'send':
      return {
        tone: 'info',
        badge: t('notSent'),
        detail: t('storeSends'),
        ...act(returnActHref(row.id, 'send'), t('send')),
      };
    case null:
      if (row.state === 'cancelled') {
        return {
          tone: 'neutral',
          badge: t('cancelled'),
          detail: row.cancelReason ?? itemsOf(t, row),
        };
      }
      return {
        tone: 'success',
        badge: row.state === 'sent' ? t('sent') : t('decided'),
        detail: itemsOf(t, row),
      };
  }
}

/**
 * The returns that wait for something, or those that are over: from whom or to whom, where each
 * stands with who moves it on, why it comes back, since when, and at most the one button that is
 * the reader's own in that row's company.
 */
export async function ReturnWorkList({
  rows,
  finished,
  rightsOf,
  companies,
  now,
}: {
  rows: readonly ReturnWorkRowDto[];
  finished: boolean;
  /** What the reader does in a company. */
  rightsOf: (entityId: number) => ReturnRights;
  /** The companies' names, while the list covers several. */
  companies: Readonly<Record<number, string>> | undefined;
  now: Date;
}) {
  const t = await getTranslations('returns.work');
  const day = await listDay(now);
  const drawn = new Map(rows.map((row) => [row.id, standingOf(t, row, rightsOf(row.entityId))]));
  const acts = [...drawn.values()].some((standing) => standing.action !== undefined);
  const about = (row: ReturnWorkRowDto) =>
    [
      t(`about.${row.kind}`, { number: String(row.returnNo) }),
      ...(companies?.[row.entityId] === undefined ? [] : [companies[row.entityId]]),
    ].join(', ');
  const dayOf = (row: ReturnWorkRowDto) =>
    row.waitsFor === null || row.waitsFor === 'decide' ? row.stateChangedAt : row.createdAt;
  return (
    <PlainTable
      caption={finished ? t('finished') : t('toDo')}
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        {
          id: 'who',
          header: t('columns.who'),
          primary: true,
          cell: (row) => (
            <span className="flex min-w-0 flex-col">
              <Link href={returnHref(row.id)} className="font-semibold hover:underline">
                {row.party ?? t('partyHidden')}
              </Link>
              <span className="text-text-muted text-body-dense">{about(row)}</span>
            </span>
          ),
        },
        {
          id: 'standing',
          header: finished ? t('columns.decided') : t('columns.waitsFor'),
          cell: (row) => {
            const standing = drawn.get(row.id);
            return standing === undefined ? null : (
              <span className="flex flex-col items-start gap-0.5">
                <StatusBadge tone={standing.tone}>{standing.badge}</StatusBadge>
                <span className="text-text-muted text-body-dense">{standing.detail}</span>
              </span>
            );
          },
        },
        {
          id: 'reason',
          header: t('columns.reason'),
          hideOnPhone: finished,
          cell: (row) => (
            <span className="text-text-muted line-clamp-2 max-w-80">{row.reason}</span>
          ),
        },
        {
          id: 'day',
          header: finished ? t('columns.finished') : t('columns.since'),
          cell: (row) => (
            <time dateTime={dayOf(row)} className="whitespace-nowrap tabular-nums">
              {day(dayOf(row))}
            </time>
          ),
        },
      ]}
      {...(acts
        ? {
            actions: {
              label: t('columns.actions'),
              cell: (row: ReturnWorkRowDto) => {
                const action = drawn.get(row.id)?.action;
                return action === undefined ? null : (
                  <Button asChild size="sm" variant="secondary">
                    <Link
                      href={action.href}
                      prefetch={false}
                      aria-label={t('actionOf', {
                        action: action.label,
                        number: String(row.returnNo),
                      })}
                    >
                      {action.label}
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
