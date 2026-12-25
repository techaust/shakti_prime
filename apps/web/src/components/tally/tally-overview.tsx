import type { ConnectorHealth } from '@shakti/contracts';
import { Button, EmptyState, StatusBadge, type StatusTone } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { TallyComputers } from '../../actions/tally-computers';
import { formatCount } from '../../screens/format-count';
import { computerStanding, readingOf, type ComputerStanding } from '../../screens/tally-standing';
import { DateTime, momentValues } from '../date-time';
import { ComputerMore, LinkMore } from './tally-asks';

type Computer = TallyComputers['computers'][number];

const HEALTH_TONE = {
  ok: 'success',
  answers: 'neutral',
  closed: 'neutral',
  setAside: 'warning',
  late: 'warning',
  silent: 'danger',
  never_seen: 'neutral',
} as const satisfies Record<ComputerStanding, StatusTone>;

const READING_TONE = {
  problem: 'danger',
  behind: 'danger',
  closed: 'warning',
  setAside: 'warning',
  notKnown: 'neutral',
  notComing: 'warning',
  coming: 'info',
  upToDate: 'success',
} as const satisfies Record<ReturnType<typeof readingOf>, StatusTone>;

/** How many computers with one trouble have a band each; more share one, and their cards say which. */
const BANDS_SHOWN = 2;

/**
 * The office computers that read Tally: the ones that went silent first, with what to say to the
 * office; a card for each; and the companies they read. A computer is changed only while every
 * company is viewed; a company's own link from that company too.
 */
export async function TallyOverview({
  data,
  names,
  note,
}: {
  data: TallyComputers;
  /** Our companies the person works in, by id. */
  names: Record<number, string>;
  /** Why the computers cannot be changed from here, when they cannot. */
  note: string | undefined;
}) {
  const t = await getTranslations('tallyConnectors');
  const { computers, companies, coversGroup } = data;
  const now = Date.parse(data.at);
  const live = computers.filter((c) => c.connector.revokedAt === null);
  const stopped = computers.filter((c) => c.connector.revokedAt !== null);
  const nameOf = (entityId: number) => names[entityId] ?? t('otherCompany');
  return (
    <>
      {(['silent', 'never_seen'] as const).map((health) => {
        const these = live.filter((c) => c.health === health);
        const of = health === 'silent' ? 'silent' : 'never';
        return these.length > BANDS_SHOWN ? (
          <WaitBand
            key={health}
            tone="others"
            title={t(`band.${of}Many`, { count: these.length })}
            detail={t(`band.${of}ManyDetail`)}
            who={t('band.offices')}
          />
        ) : (
          these.map(({ connector }) => (
            <WaitBand
              key={connector.id}
              tone="others"
              title={
                connector.lastHeartbeatAt === null
                  ? t('band.never', { name: connector.name })
                  : t.rich('band.silent', {
                      name: connector.name,
                      ...momentValues(connector.lastHeartbeatAt),
                    })
              }
              detail={t(`band.${of}Detail`)}
              who={t('band.office')}
            />
          ))
        );
      })}
      {note === undefined ? null : <p className="text-text-muted">{note}</p>}
      {live.length === 0 ? (
        <EmptyState
          title={t('none')}
          message={t('noneDetail')}
          {...(coversGroup
            ? {
                action: (
                  <Button asChild>
                    <Link href="/admin/integrations/tally/new">{t('newHeading')}</Link>
                  </Button>
                ),
              }
            : {})}
        />
      ) : (
        <ul aria-label={t('listHeading')} className="grid gap-4 md:grid-cols-2">
          {live.map((c) => (
            <Card
              key={c.connector.id}
              computer={c}
              companies={companies}
              change={coversGroup}
              now={now}
            />
          ))}
        </ul>
      )}
      {live.length === 0 ? null : (
        <Section title={t('companiesHeading')}>
          {companies.length === 0 ? (
            <p className="text-text-muted">{t('noCompanies')}</p>
          ) : (
            <PlainTable
              caption={t('companiesHeading')}
              rows={companies}
              rowKey={(r) => `${r.connectorId} ${String(r.entityId)} ${r.company}`}
              actions={{
                label: t('changeLink'),
                cell: (r) => (
                  <LinkMore
                    connectorId={r.connectorId}
                    entityId={r.entityId}
                    tallyCompany={r.company}
                    companyName={nameOf(r.entityId)}
                  />
                ),
              }}
              columns={[
                {
                  id: 'company',
                  header: t('company'),
                  primary: true,
                  cell: (r) => (
                    <>
                      <span className="font-semibold">{nameOf(r.entityId)}</span>
                      <span className="text-text-muted block">{r.name}</span>
                    </>
                  ),
                },
                { id: 'tally', header: t('inTally'), cell: (r) => r.company },
                {
                  id: 'last',
                  header: t('lastRecords'),
                  cell: (r) =>
                    r.lastBatchAt === null ? (
                      <span className="text-text-muted">{t('noneYet')}</span>
                    ) : (
                      <DateTime value={r.lastBatchAt} />
                    ),
                },
                { id: 'state', header: t('state'), cell: (r) => <Reading row={r} now={now} /> },
              ]}
            />
          )}
        </Section>
      )}
      {stopped.length === 0 ? null : (
        <Section title={t('stoppedHeading')} note={formatCount(stopped.length)}>
          <ul className="flex flex-col gap-1">
            {stopped.map(({ connector }) => (
              <li key={connector.id}>
                {connector.name}{' '}
                <span className="text-text-muted">
                  {t('endsWith', { hint: connector.keyHint })}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

/** One computer: when it was heard from, what it reads and its version, and what is wrong with it. */
async function Card({
  computer: { connector, health },
  companies,
  change,
  now,
}: {
  computer: Computer;
  companies: readonly ConnectorHealth[];
  change: boolean;
  /** When the computers were read. */
  now: number;
}) {
  const t = await getTranslations('tallyConnectors');
  const tally = await getTranslations('integrations.tally');
  const reads = connector.companies.length;
  // What is the computer's own stands on each of its companies' rows alike.
  const own = companies.find((r) => r.connectorId === connector.id);
  const standing = computerStanding(
    health,
    companies.filter((r) => r.connectorId === connector.id),
    now,
  );
  const fact = (id: string, label: string, value: ReactNode) => ({ id, label, value });
  return (
    <li className="border-border bg-surface flex min-w-0 flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-center gap-2.5">
        <h2 className="text-h3 min-w-0 break-words">{connector.name}</h2>
        <StatusBadge tone={HEALTH_TONE[standing]}>{t(`health.${standing}`)}</StatusBadge>
        {change ? (
          <span className="ml-auto">
            <ComputerMore connector={connector} />
          </span>
        ) : null}
      </div>
      <Facts
        items={[
          fact(
            'heard',
            t('lastHeard'),
            connector.lastHeartbeatAt === null ? (
              t('notYet')
            ) : (
              <DateTime value={connector.lastHeartbeatAt} />
            ),
          ),
          fact('reads', t('reads'), t('readsCount', { count: reads })),
          fact(
            'version',
            t('versionLabel'),
            <span data-dynamic>
              {connector.connectorVersion === null
                ? tally('notKnown')
                : own?.updateAvailable === true && own.latestVersion !== null
                  ? t('versionOld', {
                      version: connector.connectorVersion,
                      latest: own.latestVersion,
                    })
                  : own?.latestVersion === connector.connectorVersion
                    ? t('versionLatest', { version: connector.connectorVersion })
                    : connector.connectorVersion}
            </span>,
          ),
          ...((connector.queueDepth ?? 0) > 0
            ? [fact('waiting', t('waitingThere'), formatCount(connector.queueDepth ?? 0))]
            : []),
          ...((connector.heldRows ?? 0) > 0
            ? [
                fact(
                  'held',
                  t('setAside'),
                  <StatusBadge tone="warning">{formatCount(connector.heldRows ?? 0)}</StatusBadge>,
                ),
              ]
            : []),
        ]}
      />
      {own?.updateFailed == null ? null : (
        <p>
          {tally('updateFailed', { version: own.updateFailed.version })}{' '}
          {tally(`updateProblem.${own.updateFailed.problem}`)}
        </p>
      )}
      <p className="text-text-muted">
        {connector.nextKeyHint === null
          ? t('endsWith', { hint: connector.keyHint })
          : t('newEndsWith', { hint: connector.nextKeyHint })}
      </p>
    </li>
  );
}

/** How one company's records are coming in: what is wrong first. */
async function Reading({ row, now }: { row: ConnectorHealth; now: number }) {
  const t = await getTranslations('tallyConnectors.reading');
  const tally = await getTranslations('integrations.tally');
  const reading = readingOf(row, now);
  return (
    <>
      <StatusBadge tone={READING_TONE[reading]}>{t(reading, { count: row.lag ?? 0 })}</StatusBadge>
      {row.problem === null ? null : (
        <span className="text-text-muted block">{tally(`problem.${row.problem}`)}</span>
      )}
      {reading === 'notComing' ? (
        <span className="text-text-muted block">{t('toCome', { count: row.lag ?? 0 })}</span>
      ) : null}
      {reading === 'closed' && row.unreachableSince !== null ? (
        <span className="text-text-muted block" data-dynamic>
          {t.rich('closedSince', momentValues(row.unreachableSince))}
        </span>
      ) : null}
    </>
  );
}
