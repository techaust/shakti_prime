import { hasGrant, type DispatchWorkRowDto, type PermissionGrant } from '@shakti/contracts';
import { Button, StatusBadge, type StatusTone } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { dispatchActHref, dispatchHref, pickHref, type DispatchTab } from '../../screens/dispatch';
import { dayWords, EWAY_HOLDS } from './dispatch-words';

/** Whom a dispatch goes to: its customer, or the hub a transfer goes to. */
async function goesTo(row: DispatchWorkRowDto, company: string | undefined) {
  const t = await getTranslations('dispatch');
  const name =
    row.kind === 'transfer'
      ? t('toHub', { hub: row.toHubName ?? '' })
      : (row.customerName ?? row.soNo ?? t('orderHidden'));
  const facts = [
    t('number', { number: row.dispatchNo }),
    ...(row.soNo === null ? [] : [row.soNo]),
    ...(row.kind === 'delivery' ? [] : [t(`kinds.${row.kind}`)]),
    ...(company === undefined ? [] : [company]),
  ];
  return (
    <span className="flex min-w-0 flex-col">
      <Link href={dispatchHref(row.id)} className="font-semibold hover:underline">
        {name}
      </Link>
      <span className="text-text-muted text-body-dense">{facts.join(', ')}</span>
    </span>
  );
}

interface Standing {
  tone: StatusTone;
  badge: string;
  detail: string;
  /** The one button that is this person's: where it leads, and its words. */
  action?: { href: Route; label: string };
}

/** Where a dispatch stands: what it waits for, who moves it on, and the reader's own button. */
async function standingOf(
  row: DispatchWorkRowDto,
  grants: readonly PermissionGrant[],
  now: Date,
): Promise<Standing> {
  const t = await getTranslations('dispatch.work');
  const day = await dayWords(now);
  const can = (key: Parameters<typeof hasGrant>[1]) => hasGrant(grants, key, 'entity');
  const sends = can('inventory.dispatch.write');
  const bills = can('inventory.eway.write');
  const act = (name: 'eway' | 'depart' | 'deliver' | 'ready', label: string) => ({
    action: { href: dispatchActHref(row.id, name), label },
  });
  const left = row.lines - row.linesPicked;
  switch (row.state) {
    case 'draft':
      return left > 0
        ? {
            tone: 'info',
            badge: t('toPick', { left, lines: row.lines }),
            detail: t('storePicks'),
            ...(sends ? { action: { href: pickHref(row.id), label: t('pick') } } : {}),
          }
        : {
            tone: 'info',
            badge: t('picked'),
            detail: t('storeReadies'),
            ...(sends ? act('ready', t('markReady')) : {}),
          };
    case 'ready': {
      const [hold] = row.holds;
      if (hold === undefined) {
        return {
          tone: 'success',
          badge: t('ready'),
          detail: t('inPlace'),
          ...(sends ? act('depart', t('sendOff')) : {}),
        };
      }
      return {
        tone: 'warning',
        badge: t(`holds.${hold}`),
        detail: t(`movedOnBy.${hold}`),
        ...(EWAY_HOLDS.has(hold) && bills ? act('eway', t('recordBill')) : {}),
      };
    }
    case 'in_transit': {
      const until = row.ewayValidUntil;
      if (row.ewayLapsing && until !== null) {
        return {
          tone: 'danger',
          badge: Date.parse(until) <= now.getTime() ? t('billOver') : t('billEnds'),
          detail: t('billUntil', { when: day(until) }),
          ...(bills
            ? act('eway', t('recordBill'))
            : sends
              ? act('deliver', t('recordArrival'))
              : {}),
        };
      }
      return {
        tone: 'info',
        badge: row.kind === 'collect' ? t('collected') : t('onTheRoad'),
        detail: t('fromHub', { hub: row.fromHubName }),
        ...(sends ? act('deliver', t('recordArrival')) : {}),
      };
    }
    case 'delivered':
      return {
        tone: 'success',
        badge: t('delivered'),
        detail: t('fromHub', { hub: row.fromHubName }),
      };
    case 'cancelled':
      return {
        tone: 'neutral',
        badge: t('cancelled'),
        detail: t('fromHub', { hub: row.fromHubName }),
      };
  }
}

/** The day a row is known by: waiting since, left, or delivered. */
function dayOf(row: DispatchWorkRowDto): string {
  if (row.state === 'delivered') return row.deliveredAt ?? row.createdAt;
  return row.state === 'in_transit' ? (row.departedAt ?? row.createdAt) : row.createdAt;
}

/**
 * A tab of Dispatch, or what a search found: whom each goes to, where it stands with who moves it
 * on, and at most the one button that is the reader's own in that row's company.
 */
export async function DispatchWorkList({
  rows,
  tab,
  grantsOf,
  companies,
  now,
}: {
  rows: readonly DispatchWorkRowDto[];
  /** The tab shown; left out for a search, whose rows are in any state. */
  tab?: DispatchTab;
  /** The reader's grants in a company. */
  grantsOf: (entityId: number) => readonly PermissionGrant[];
  /** The companies' names, while the list covers several. */
  companies: Readonly<Record<number, string>> | undefined;
  now: Date;
}) {
  const t = await getTranslations('dispatch.work');
  const day = await dayWords(now);
  const drawn = new Map(
    await Promise.all(
      rows.map(async (row) => {
        const [name, standing] = await Promise.all([
          goesTo(row, companies?.[row.entityId]),
          standingOf(row, grantsOf(row.entityId), now),
        ]);
        return [row.id, { name, standing }] as const;
      }),
    ),
  );
  const acts = [...drawn.values()].some(({ standing }) => standing.action !== undefined);
  return (
    <PlainTable
      caption={tab === undefined ? t('found') : t(`tabs.${tab}`)}
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        {
          id: 'customer',
          header: t('columns.customer'),
          primary: true,
          cell: (row) => drawn.get(row.id)?.name,
        },
        {
          id: 'standing',
          header: tab === 'to_do' ? t('columns.waitsFor') : t('columns.standing'),
          cell: (row) => {
            const standing = drawn.get(row.id)?.standing;
            return standing === undefined ? null : (
              <span className="flex flex-col items-start gap-0.5">
                <StatusBadge tone={standing.tone}>{standing.badge}</StatusBadge>
                <span className="text-text-muted text-body-dense">{standing.detail}</span>
              </span>
            );
          },
        },
        {
          id: 'place',
          header: t('columns.goesTo'),
          cell: (row) =>
            row.kind === 'collect'
              ? t('collects')
              : ((row.kind === 'transfer' ? row.toHubName : row.place) ?? (
                  <span className="text-text-muted">{t('noPlace')}</span>
                )),
        },
        {
          id: 'day',
          header: tab === undefined ? t('columns.last') : t(`columns.day.${tab}`),
          cell: (row) => (
            <time dateTime={dayOf(row)} className="tabular-nums">
              {day(dayOf(row))}
            </time>
          ),
        },
      ]}
      {...(acts
        ? {
            actions: {
              label: t('columns.actions'),
              cell: (row: DispatchWorkRowDto) => {
                const action = drawn.get(row.id)?.standing.action;
                return action === undefined ? null : (
                  <Button asChild size="sm" variant="secondary">
                    <Link
                      href={action.href}
                      prefetch={false}
                      aria-label={t('actionOf', {
                        action: action.label,
                        number: String(row.dispatchNo),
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
