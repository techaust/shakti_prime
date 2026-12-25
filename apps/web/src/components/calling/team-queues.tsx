import type { CallingTeamDto, TeamQueueDto } from '@shakti/contracts';
import { Button, EmptyState, StatusBadge } from '@shakti/ui';
import { LimitBar } from '@shakti/ui/limit-bar';
import { PlainTable } from '@shakti/ui/plain-table';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { callerQueueHref } from '../../screens/calling';
import { formatCount } from '../../screens/format-count';
import { BADGE_WRAPS } from './badge-wraps';
import { NearTime } from './time-beside';

/** Late first calls and calls that are due, in one badge, and since when the oldest waits. */
function Behind({ row }: { row: TeamQueueDto }) {
  const t = useTranslations('calling.team');
  const behind = row.due + row.late;
  const away = row.presence === 'away';
  return (
    <span className="flex min-w-0 flex-col items-start gap-0.5">
      <span className="flex min-w-0 flex-wrap gap-1.5">
        {behind === 0 ? (
          away ? null : (
            <StatusBadge tone="success">{t('onTime')}</StatusBadge>
          )
        ) : (
          <StatusBadge tone={row.late > 0 ? 'danger' : 'warning'} className={BADGE_WRAPS}>
            {[
              row.late > 0 ? t('firstLate', { count: row.late }) : undefined,
              row.due > 0 ? t('callsDue', { count: row.due }) : undefined,
            ]
              .filter((part) => part !== undefined)
              .join(', ')}
          </StatusBadge>
        )}
        {away ? <StatusBadge>{t('away')}</StatusBadge> : null}
      </span>
      {row.behindSince === null ? null : (
        <span className="text-text-muted text-body-dense">
          {t('oldest')} <NearTime value={row.behindSince} />
        </span>
      )}
    </span>
  );
}

/** Calls made today, against the day's target where the company has set one. */
function CallsToday({ row }: { row: TeamQueueDto }) {
  const t = useTranslations('calling.team');
  const made = formatCount(row.callsToday);
  if (row.dailyTarget === null || row.dailyTarget <= 0) return made;
  return (
    <LimitBar
      label={<span className="sr-only">{t('callsToday')}</span>}
      text={t('ofTarget', { made, target: formatCount(row.dailyTarget) })}
      value={row.callsToday}
      goal={row.dailyTarget}
      metText={t('targetMet')}
    />
  );
}

/**
 * Each caller of a team with what they are behind on, the most behind first: on Calling, and on the
 * team lead's Home. A press on a name opens that person's calls.
 */
export function CallersTable({
  people,
  companies,
  showCompany,
  inTeam,
}: {
  people: readonly TeamQueueDto[];
  companies: Record<number, string>;
  showCompany: boolean;
  /** Without a team a team lead sees nobody, which the empty table says. */
  inTeam: boolean;
}) {
  const t = useTranslations('calling.team');
  const common = useTranslations('common');
  if (people.length === 0) {
    return inTeam ? (
      <EmptyState title={t('emptyTitle')} message={t('empty')} />
    ) : (
      <EmptyState message={common('notInTeam')} />
    );
  }
  return (
    <>
      <PlainTable
        caption={t('caption')}
        rows={people}
        rowKey={(row) => `${row.callerId}-${String(row.entityId)}`}
        columns={[
          {
            id: 'caller',
            header: t('caller'),
            primary: true,
            cell: (row) => (
              <Link
                href={callerQueueHref(row.callerId, row.entityId)}
                className="max-md:min-h-control-phone inline-flex min-w-0 flex-col justify-center underline-offset-4 hover:underline"
              >
                <span className="font-medium">{row.callerName}</span>
                {showCompany ? (
                  <span className="text-text-muted text-body-dense">{companies[row.entityId]}</span>
                ) : null}
              </Link>
            ),
          },
          {
            id: 'behind',
            header: t('behind'),
            phonePlace: 'own',
            phoneLabel: null,
            cell: (row) => <Behind row={row} />,
          },
          {
            id: 'waiting',
            header: t('toCall'),
            align: 'end',
            numeric: true,
            phonePlace: 'end',
            cell: (row) => formatCount(row.waiting),
          },
          {
            id: 'today',
            header: t('callsToday'),
            align: 'end',
            numeric: true,
            phonePlace: 'line',
            cell: (row) => <CallsToday row={row} />,
          },
        ]}
      />
      <p className="text-text-muted text-body-dense">{t('openName')}</p>
    </>
  );
}

/**
 * The team as its lead opens Calling (PRD TEL-01; docs/runs/phase7/vs-leads.md, point 7): the leads
 * nobody has, then each caller.
 */
export function TeamQueues({
  team,
  companies,
  showCompany,
  inTeam,
}: {
  team: CallingTeamDto;
  companies: Record<number, string>;
  showCompany: boolean;
  /** Without a team a team lead sees nobody, which the empty table says. */
  inTeam: boolean;
}) {
  const t = useTranslations('calling.team');
  const nobody = team.unowned.filter((company) => company.leads > 0);
  const count = nobody.reduce((sum, company) => sum + company.leads, 0);
  const oldest = nobody.flatMap((company) => company.oldestAt ?? []).sort()[0];
  return (
    <>
      {count === 0 ? null : (
        <WaitBand
          tone="you"
          title={t('nobody', { count })}
          {...(oldest === undefined
            ? {}
            : {
                detail: (
                  <>
                    {t('oldestCame')} <NearTime value={oldest} />
                  </>
                ),
              })}
          action={
            <Button asChild>
              <Link href="/leads">{t('giveOut')}</Link>
            </Button>
          }
        />
      )}
      <CallersTable
        people={team.people}
        companies={companies}
        showCompany={showCompany}
        inTeam={inTeam}
      />
    </>
  );
}
