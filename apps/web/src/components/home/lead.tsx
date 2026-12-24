import type { TargetMetric, TargetPeriod, TeamProgressDto } from '@shakti/contracts';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import type { Route } from 'next';
import Link from 'next/link';
import { cache } from 'react';
import { teamProgress } from '../../actions/targets';
import { callerQueueHref } from '../../screens/calling';
import { TARGET_METRICS, TARGET_PERIODS } from '../../screens/contract-values';
import { formatCount } from '../../screens/format';
import { metricNumber, teamStay } from '../../screens/home';
import { homeListHref } from '../../screens/home-waiting';
import { firstFailure } from '../../screens/result';
import { FailedPart } from './home-part';
import { PeriodChoice } from './period-choice';
import { hasTargets } from './progress';
import { LINK } from './link';
import { readTeamQueues, readWaiting } from './reads';
import { TargetBars } from './targets';

// The Sales Team Lead's figures (docs/runs/phase7/vs-home.md point 11): one table of the callers,
// their queues beside what they did, and the team's own targets.

/** The page's own answers, one a company, shared by the table and the targets. */
const readTeams = cache(async (entities: string, period: TargetPeriod, metric: TargetMetric) => {
  const answers = await Promise.all(
    entities
      .split(',')
      .filter((id) => id !== '')
      .map((id) => teamProgress({ entityId: Number(id), period, metric })),
  );
  const failure = firstFailure(...answers);
  return failure === undefined
    ? { ok: true as const, data: answers.flatMap((a) => (a.ok ? a.data : [])) }
    : { ok: false as const, failure };
});

const callersHref = (period: TargetPeriod, metric: TargetMetric) =>
  `/home?period=${period}&metric=${metric}` as Route;

interface TeamView {
  entityIds: readonly number[];
  period: TargetPeriod;
  metric: TargetMetric;
  companies: Record<number, string>;
}

/** Where a team's name says which team a block is of: only where there are several. */
const teamName = (team: TeamProgressDto, companies: Record<number, string>) =>
  [companies[team.entityId], team.teamName].filter(Boolean).join(', ');

type Row = TeamProgressDto['leaderboard'][number];

/**
 * Who worked in the team: their name, which opens their queue where the lead sees one, why somebody
 * in the team shows no target, and the day they came or left.
 */
async function Person({ row, queue }: { row: Row; queue: Route | undefined }) {
  const t = await getTranslations('home.lead');
  const stay = teamStay(row);
  return (
    <span className="flex flex-col items-start gap-x-2">
      {queue === undefined ? (
        <span className="font-medium">{row.callerName}</span>
      ) : (
        <Link href={queue} className="font-medium underline-offset-4 hover:underline">
          {row.callerName}
        </Link>
      )}
      {row.whyNoTarget === null && stay === null ? null : (
        <span className="text-text-muted text-body-dense flex flex-wrap gap-x-2 font-normal">
          {row.whyNoTarget === null ? null : <span>{t(`noTarget.${row.whyNoTarget}`)}</span>}
          {stay === null ? null : (
            <span>
              {stay.words === 'between'
                ? t('stay.between', { from: stay.from, to: stay.to })
                : t(`stay.${stay.words}`, { date: stay.date })}
            </span>
          )}
        </span>
      )}
    </span>
  );
}

export async function Callers({ entityIds, period, metric, companies }: TeamView) {
  const [teams, queues, waiting] = await Promise.all([
    readTeams(entityIds.join(','), period, metric),
    readTeamQueues(),
    readWaiting(),
  ]);
  if (!teams.ok) return <FailedPart part="callers" failure={teams.failure} />;
  if (!queues.ok) return <FailedPart part="callers" failure={firstFailure(queues)} />;
  if (!waiting.ok) return <FailedPart part="callers" failure={firstFailure(waiting)} />;
  const calls = waiting.data.filter((p) => p.kind === 'team_calls_late');
  const t = await getTranslations('home.callers');
  const lead = await getTranslations('home.lead');
  const p = await getTranslations('home.progress');
  const names = await getTranslations('targets.metric');
  const common = await getTranslations('common');
  return (
    <Section title={t('title')}>
      <PeriodChoice
        legend={t('period')}
        value={period}
        options={TARGET_PERIODS.map((value) => ({
          value,
          label: p(`period.${value}`),
          href: callersHref(value, metric),
        }))}
      />
      {teams.data.length === 0 ? <p className="text-text-muted">{common('notInTeam')}</p> : null}
      {teams.data.map((team) => {
        const queueOf = (callerId: string) =>
          queues.data.find((q) => q.callerId === callerId && q.entityId === team.entityId);
        // The queue of one who left the team is no longer the lead's to see.
        const seen = (row: Row) => row.inTeam || queueOf(row.callerId) !== undefined;
        const late = calls.find((p) => p.entityId === team.entityId)?.people ?? [];
        return (
          <div key={team.teamId} className="flex min-w-0 flex-col gap-2">
            {teams.data.length > 1 ? (
              <h3 className="font-semibold">{teamName(team, companies)}</h3>
            ) : null}
            {team.leaderboard.some((row) => teamStay(row) !== null) ? (
              <p className="text-text-muted text-body-dense">{lead('stayNote')}</p>
            ) : null}
            {team.leaderboard.length === 0 ? (
              <p className="text-text-muted">{t('empty')}</p>
            ) : (
              <PlainTable
                caption={t('caption', { period: p(`period.${period}`) })}
                sortLabel={t('sort')}
                rows={team.leaderboard}
                rowKey={(row) => row.callerId}
                columns={[
                  {
                    id: 'caller',
                    header: t('caller'),
                    primary: true,
                    cell: (row) => (
                      <Person
                        row={row}
                        queue={seen(row) ? callerQueueHref(row.callerId, team.entityId) : undefined}
                      />
                    ),
                  },
                  ...TARGET_METRICS.map((m) => ({
                    id: m,
                    header: names(m),
                    // On a phone the row's one figure is what the callers stand in order of.
                    ...(m === metric ? { phonePlace: 'end' as const } : { hideOnPhone: true }),
                    align: 'end' as const,
                    numeric: true,
                    sort: {
                      by: <Link href={callersHref(period, m)} scroll={false} />,
                      ...(m === metric ? { now: { order: 'desc' as const, text: t('most') } } : {}),
                    },
                    cell: (row: Row) => {
                      const own = row.metrics.find((x) => x.metric === m);
                      if (own === undefined) return '0';
                      const actual = metricNumber(m, own.actual);
                      return own.target === null
                        ? actual
                        : p('of', { actual, target: metricNumber(m, own.target) });
                    },
                  })),
                  {
                    id: 'due',
                    header: t('due'),
                    align: 'end',
                    numeric: true,
                    phonePlace: 'line',
                    cell: (row) => {
                      const count = late.find((p) => p.person?.id === row.callerId)?.count ?? 0;
                      if (count === 0) return seen(row) ? formatCount(0) : '';
                      return (
                        <Link
                          href={homeListHref('team_calls_late', {
                            entityId: team.entityId,
                            personId: row.callerId,
                          })}
                          className={LINK}
                          aria-label={t('dueList', { name: row.callerName, count })}
                        >
                          {formatCount(count)}
                        </Link>
                      );
                    },
                  },
                  {
                    id: 'waiting',
                    header: t('waiting'),
                    align: 'end',
                    numeric: true,
                    phonePlace: 'line',
                    cell: (row) =>
                      seen(row) ? formatCount(queueOf(row.callerId)?.waiting ?? 0) : '',
                  },
                ]}
              />
            )}
          </div>
        );
      })}
    </Section>
  );
}

const TEAM_TITLE = { day: 'teamDay', week: 'teamWeek', month: 'teamMonth' } as const;

export async function TeamTargets({ entityIds, period, metric, companies }: TeamView) {
  const teams = await readTeams(entityIds.join(','), period, metric);
  if (!teams.ok) return <FailedPart part="targets" failure={teams.failure} />;
  if (teams.data.length === 0) return null;
  const t = await getTranslations('home.targets');
  return (
    <Section title={t(TEAM_TITLE[period])}>
      {teams.data.map((team) => (
        <div key={team.teamId} className="flex flex-col gap-3">
          {teams.data.length > 1 ? (
            <h3 className="font-semibold">{teamName(team, companies)}</h3>
          ) : null}
          {hasTargets(team.team) ? (
            <TargetBars metrics={team.team} />
          ) : (
            <p className="text-text-muted">{t('teamNone')}</p>
          )}
        </div>
      ))}
    </Section>
  );
}
