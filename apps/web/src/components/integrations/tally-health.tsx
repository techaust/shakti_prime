'use client';

import type { ConnectorHealth } from '@shakti/contracts';
import {
  DataGrid,
  EmptyState,
  StatusBadge,
  type DataGridColumn,
  type StatusTone,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { formatCount } from '../../screens/format-count';
import { comesIn, readingOf, type Reading } from '../../screens/tally-standing';
import { DateTime, momentValues } from '../date-time';

/** How a connector's heartbeat shows: silent in red, late in amber, checking in in green. */
const HEALTH_TONES: Record<ConnectorHealth['health'], StatusTone> = {
  ok: 'success',
  late: 'warning',
  silent: 'danger',
  never_seen: 'neutral',
};

/** What the last column says of a company while Tally is open; a trouble has words of its own. */
const READING_WORDS = {
  upToDate: 'noProblem',
  coming: 'noProblem',
  setAside: 'someSetAside',
  notComing: 'noneComes',
  problem: 'notKnown',
  behind: 'notKnown',
  notKnown: 'notKnown',
} as const satisfies Partial<Record<Reading, string>>;

/**
 * Integration health's Tally section (TC2, TC4): each company a Tally connector serves, with the
 * connector's last check-in, when the company's records last arrived, how far the BOS is behind
 * Tally, the records waiting on the office PC and the ones it set aside, the connector's version
 * against the latest release with its last update that failed, and why the connector is not
 * reading the company, if it is not.
 */
export function TallyHealth({
  connectors,
  companies,
  at,
}: {
  connectors: readonly ConnectorHealth[];
  companies: Record<number, string>;
  /** When the connections were read. */
  at: string;
}) {
  const t = useTranslations('integrations.tally');
  const now = Date.parse(at);
  const columns: DataGridColumn<ConnectorHealth>[] = [
    { id: 'connector', header: t('columns.connector'), cell: (r) => r.name, primary: true },
    {
      id: 'company',
      header: t('columns.company'),
      cell: (r) => (
        <span>
          {companies[r.entityId] ?? t('otherCompany')}
          <span className="block text-text-muted">{r.company}</span>
        </span>
      ),
    },
    {
      id: 'health',
      header: t('columns.health'),
      cell: (r) => (
        // Green says more than "on time": Tally is open there too, and its records come in.
        <StatusBadge
          tone={
            r.health === 'ok' && !comesIn(readingOf(r, now)) ? 'neutral' : HEALTH_TONES[r.health]
          }
        >
          {t(`health.${r.health}`)}
        </StatusBadge>
      ),
    },
    {
      id: 'heartbeat',
      header: t('columns.lastCheckIn'),
      cell: (r) =>
        r.lastHeartbeatAt === null ? (
          <span className="text-text-muted">{t('never')}</span>
        ) : (
          <DateTime value={r.lastHeartbeatAt} />
        ),
    },
    {
      id: 'lastSync',
      header: t('columns.lastSync'),
      cell: (r) =>
        r.lastBatchAt === null ? (
          <span className="text-text-muted">{t('never')}</span>
        ) : (
          <DateTime value={r.lastBatchAt} />
        ),
    },
    {
      id: 'lag',
      header: t('columns.behind'),
      numeric: true,
      cell: (r) =>
        r.lag === null ? (
          <span className="text-text-muted">{t('notKnown')}</span>
        ) : (
          <span data-dynamic>{formatCount(r.lag)}</span>
        ),
    },
    {
      id: 'waiting',
      header: t('columns.waiting'),
      numeric: true,
      cell: (r) => <span data-dynamic>{formatCount(r.queueDepth)}</span>,
    },
    {
      id: 'held',
      header: t('columns.setAside'),
      cell: (r) =>
        r.heldRows > 0 ? (
          <StatusBadge tone="warning">{t('setAside', { count: r.heldRows })}</StatusBadge>
        ) : (
          <span className="text-text-muted">{t('noneSetAside')}</span>
        ),
    },
    {
      id: 'version',
      header: t('columns.version'),
      cell: (r) => (
        <span className="flex flex-col items-start gap-1">
          {r.connectorVersion === null ? (
            <span className="text-text-muted">{t('notKnown')}</span>
          ) : (
            <span data-dynamic>{r.connectorVersion}</span>
          )}
          {r.updateAvailable && r.latestVersion !== null ? (
            <StatusBadge tone="warning">
              {t('updateWaiting', { version: r.latestVersion })}
            </StatusBadge>
          ) : null}
          {r.updateFailed === null ? null : (
            <span className="text-sm">
              {t('updateFailed', { version: r.updateFailed.version })}{' '}
              {t(`updateProblem.${r.updateFailed.problem}`)}
            </span>
          )}
        </span>
      ),
    },
    {
      id: 'problem',
      header: t('columns.problem'),
      cell: (r) => {
        if (r.problem !== null) return t(`problem.${r.problem}`);
        const reading = readingOf(r, now);
        if (reading === 'closed') {
          return (
            <span data-dynamic>
              {r.unreachableSince === null
                ? t('closed')
                : t.rich('closedSince', momentValues(r.unreachableSince))}
            </span>
          );
        }
        return <span className="text-text-muted">{t(READING_WORDS[reading])}</span>;
      },
    },
  ];
  return (
    <section aria-labelledby="integrations-tally" className="flex flex-col gap-3">
      <h2 id="integrations-tally" className="text-h3">
        {t('heading')}
      </h2>
      <p className="text-text-muted">{t('intro')}</p>
      <DataGrid
        caption={t('caption')}
        columns={columns}
        rows={connectors}
        rowKey={(r) => `${r.connectorId}-${String(r.entityId)}-${r.company}`}
        empty={<EmptyState message={t('empty')} />}
      />
    </section>
  );
}
