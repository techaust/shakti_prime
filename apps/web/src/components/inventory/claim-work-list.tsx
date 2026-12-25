import type { ClaimWorkRowDto } from '@shakti/contracts';
import { Button, StatusBadge, type StatusTone } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import {
  ACT_OF,
  mayAct,
  warrantyClaimHref,
  type ClaimAct,
  type ClaimRights,
} from '../../screens/warranty';
import { listDay } from './list-day';

interface Standing {
  tone: StatusTone;
  badge: string;
  detail: string | null;
}

type Words = Awaited<ReturnType<typeof getTranslations<'warranty.work'>>>;

/** Where a claim stands, in words: what it waits for, or how it ended. */
function standingOf(t: Words, row: ClaimWorkRowDto): Standing {
  switch (row.waitsFor) {
    case 'product':
      // Whoever sold the goods named the product; which piece failed is still to be found.
      return row.itemName === null
        ? { tone: 'warning', badge: t('product'), detail: t('storeFinds') }
        : { tone: 'warning', badge: t('piece'), detail: row.itemName };
    case 'replacement':
      return { tone: 'warning', badge: t('replacement'), detail: row.itemName };
    case 'send_to_vendor':
      return { tone: 'warning', badge: t('toSend'), detail: row.itemName };
    case 'vendor_answer':
      return {
        tone: row.askVendor ? 'warning' : 'info',
        badge: t(row.askVendor ? 'askVendor' : 'withVendor', { vendor: row.vendorName ?? '' }),
        detail: t('sentAgo', {
          days: row.days ?? 0,
          reference: row.supplierRmaRef ?? 'none',
        }),
      };
    case null:
      if (row.state === 'rejected') {
        return { tone: 'neutral', badge: t('turnedDown'), detail: row.rejectedReason };
      }
      return row.settlement === 'replacement'
        ? {
            tone: 'success',
            badge: t('sentNew'),
            detail:
              row.supplierSerialNo === null ? null : t('serial', { serial: row.supplierSerialNo }),
          }
        : { tone: 'success', badge: t('gaveCredit'), detail: null };
  }
}

/**
 * Warranty claims by who has the next move, the one that waits longest first (docs/03-roadmap-
 * appendix/phase3.md §7.5): the customer, what each waits for, what is wrong, since when, and at
 * most the one button that is the reader's own in that row's company. One whose vendor has to be
 * asked for an answer says so, and stands first by its age. A finished one says how it ended. No cost: a claim's costs are on its page, for whoever reads costs.
 */
export async function ClaimWorkList({
  rows,
  view,
  rightsOf,
  companies,
  now,
}: {
  rows: readonly ClaimWorkRowDto[];
  view: 'with_us' | 'with_vendor' | 'finished';
  rightsOf: (entityId: number) => ClaimRights;
  /** The companies' names, while the list covers several. */
  companies: Readonly<Record<number, string>> | undefined;
  now: Date;
}) {
  const t = await getTranslations('warranty.work');
  const day = await listDay(now);
  const actOf = (row: ClaimWorkRowDto): ClaimAct | undefined => {
    const act = row.waitsFor === null ? undefined : ACT_OF[row.waitsFor];
    return act !== undefined && mayAct(act, rightsOf(row.entityId)) ? act : undefined;
  };
  const finished = view === 'finished';
  const about = (row: ClaimWorkRowDto) =>
    [
      ...(row.village === null ? [] : [row.village]),
      ...(finished && row.itemName !== null ? [row.itemName] : []),
      t('claim', {
        claim: row.claimNo,
        first: row.village === null && !(finished && row.itemName !== null) ? 'yes' : 'no',
      }),
      ...(companies?.[row.entityId] === undefined ? [] : [companies[row.entityId]]),
    ].join(', ');
  return (
    <PlainTable
      caption={t(`caption.${view}`)}
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        {
          id: 'customer',
          header: t('columns.customer'),
          primary: true,
          cell: (row) => (
            <span className="flex min-w-0 flex-col">
              <Link
                href={warrantyClaimHref(row.entityId, row.id)}
                className="font-semibold hover:underline"
              >
                {row.customerName ?? t('customerHidden')}
              </Link>
              <span className="text-text-muted text-body-dense">{about(row)}</span>
            </span>
          ),
        },
        {
          id: 'standing',
          header: finished ? t('columns.ended') : t('columns.waitsFor'),
          cell: (row) => {
            const { tone, badge, detail } = standingOf(t, row);
            return (
              <span className="flex flex-col items-start gap-0.5">
                {/* A long vendor's name takes a second line in place of leaving a phone's card. */}
                <StatusBadge tone={tone} className="h-auto min-h-5 whitespace-normal">
                  {badge}
                </StatusBadge>
                {detail === null ? null : (
                  <span className="text-text-muted text-body-dense">{detail}</span>
                )}
              </span>
            );
          },
        },
        {
          id: 'fault',
          header: t('columns.fault'),
          hideOnPhone: finished,
          cell: (row) => (
            <span className="text-text-muted line-clamp-2 max-w-80">{row.reportedFault}</span>
          ),
        },
        {
          id: 'day',
          header: t(`columns.day.${view}`),
          cell: (row) => (
            <time dateTime={row.since} className="whitespace-nowrap tabular-nums">
              {day(row.since)}
            </time>
          ),
        },
      ]}
      {...(rows.some((row) => actOf(row) !== undefined)
        ? {
            actions: {
              label: t('columns.actions'),
              cell: (row: ClaimWorkRowDto) => {
                const act = actOf(row);
                return act === undefined ? null : (
                  <Button asChild size="sm" variant="secondary">
                    <Link
                      href={warrantyClaimHref(row.entityId, row.id, act)}
                      prefetch={false}
                      aria-label={t('actionOf', { action: t(`acts.${act}`), claim: row.claimNo })}
                    >
                      {t(`acts.${act}`)}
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
