'use client';

import type {
  OutboxTypeHealth,
  WhatsAppBudgetHealth,
  WhatsAppNumberHealth,
} from '@shakti/contracts';
import {
  DataGrid,
  EmptyState,
  StatusBadge,
  type DataGridColumn,
  type StatusTone,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { MESSAGING_REFUSALS } from '../../screens/contract-values';
import { isOneOf } from '../../screens/customers';
import { LIMITS } from '../../screens/connection-limits';
import { formatCount } from '../../screens/format-count';
import { DateTime } from '../date-time';

const QUALITY_TONE: Record<WhatsAppNumberHealth['quality'], StatusTone> = {
  green: 'success',
  yellow: 'warning',
  red: 'danger',
  unknown: 'neutral',
};

/**
 * Integration health › WhatsApp (docs/03-roadmap-appendix/phase2.md §6.1): each company's number
 * with its quality and its templates waiting for review or turned down; the portfolio's daily limit
 * and how much of it is used; the last days' messages not sent, by the check that held them back, and
 * those that wait to go out.
 * Counts change from minute to minute, so screenshots mask them.
 */
export function WhatsAppHealth({
  numbers,
  budget,
  outgoing,
  unread,
  companies,
}: {
  numbers: WhatsAppNumberHealth[];
  budget: WhatsAppBudgetHealth;
  /** The messages that still wait to go out, or were held back; undefined when there is none. */
  outgoing: OutboxTypeHealth | undefined;
  /** What went out today could not be read, so nothing is said of it. */
  unread: boolean;
  companies: Record<number, string>;
}) {
  const t = useTranslations('integrations.whatsapp');
  const parts = useTranslations('integrations');
  const thread = useTranslations('messaging.thread');
  const count = (n: number) => <span data-dynamic>{formatCount(n)}</span>;
  const columns: DataGridColumn<WhatsAppNumberHealth>[] = [
    {
      id: 'company',
      header: t('columns.company'),
      cell: (r) => companies[r.entityId] ?? '',
      primary: true,
    },
    {
      id: 'quality',
      header: t('columns.quality'),
      cell: (r) => (
        <StatusBadge tone={QUALITY_TONE[r.quality]}>{t(`quality.${r.quality}`)}</StatusBadge>
      ),
    },
    {
      id: 'pending',
      header: t('columns.pending'),
      cell: (r) => count(r.templatesPending),
      numeric: true,
    },
    {
      id: 'rejected',
      header: t('columns.rejected'),
      cell: (r) => count(r.templatesRejected),
      numeric: true,
    },
    {
      id: 'updated',
      header: t('columns.updated'),
      cell: (r) => (
        <span data-dynamic>
          {r.updatedAt === null ? t('never') : <DateTime value={r.updatedAt} />}
        </span>
      ),
    },
  ];
  const notSent = [
    { why: 'failed', n: budget.failed },
    { why: 'waiting', n: outgoing?.pending ?? 0 },
    { why: 'heldBack', n: outgoing?.deadLettered ?? 0 },
  ] as const;
  const refused = budget.refusals.filter((r) => isOneOf(MESSAGING_REFUSALS, r.refusal));
  return (
    <section aria-labelledby="integrations-whatsapp" className="flex flex-col gap-3">
      <h2 id="integrations-whatsapp" className="text-h3">
        {t('heading')}
      </h2>
      <p className="text-text-muted text-sm">
        {unread
          ? parts('partUnread')
          : budget.limitReported
            ? t('budget', { used: formatCount(budget.used), limit: formatCount(budget.limit) })
            : t('budgetStarting', {
                used: formatCount(budget.used),
                limit: formatCount(budget.limit),
              })}
      </p>
      {numbers.length === 0 ? (
        <EmptyState message={t('noNumbers')} />
      ) : (
        <DataGrid
          caption={t('caption')}
          columns={columns}
          rows={numbers}
          rowKey={(r) => r.channelId}
          empty={t('noNumbers')}
        />
      )}
      {/* Further from the list it follows than from what it heads. */}
      <h3 className="pt-4 font-medium">{t('notSentHeading', { days: LIMITS.lostForDays })}</h3>
      {unread ? (
        <p className="text-text-muted">{parts('partUnread')}</p>
      ) : notSent.every(({ n }) => n === 0) && refused.length === 0 ? (
        <p className="text-text-muted text-sm">{t('noneHeld')}</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {refused.map((r) => (
            <li key={r.refusal}>
              {thread(`refusal.${r.refusal}`)} {count(r.count)}
            </li>
          ))}
          {notSent.map(({ why, n }) =>
            n === 0 ? null : (
              <li key={why}>
                {t(why)} {count(n)}
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}
