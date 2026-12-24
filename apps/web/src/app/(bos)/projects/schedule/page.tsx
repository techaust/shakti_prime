import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listProjectPeople } from '../../../../actions/projects';
import {
  listCrews,
  listUnavailability,
  projectVisits,
  scheduleBoard,
  scheduleMapOn,
  scheduleQueue,
} from '../../../../actions/schedule';
import { testNow } from '../../../../actions/support';
import { ScheduleScreen } from '../../../../components/schedule/schedule-screen';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { istDay } from '../../../../screens/ist';
import { firstFailure } from '../../../../screens/result';
import {
  isDay,
  mapTileUrlFrom,
  offeredMapTiles,
  scheduleTab,
  weekStart,
  type BoardState,
} from '../../../../screens/schedule';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('projects-schedule'),
    (await getTranslations('schedule'))('title'),
  );
}

function one(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/**
 * The scheduling board (docs/03-roadmap-appendix/phase4.md §7.2, PRD PRJ-04), for the company's
 * schedulers (`projects.schedule.write`): `?company=`, `tab` (board, queue, away, crews), `day`,
 * `range` (day or week) and `view` (engineers or crews). Each tab reads only what it shows.
 * `project`, from a project's page, opens Book a visit with that project chosen.
 */
export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('projects-schedule'));
  const { principal, access, activeEntityId } = screen;
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const now = (await testNow()) ?? new Date();
  const today = istDay(now);
  const day = one(query.day);
  const state: BoardState = {
    entityId,
    tab: scheduleTab(one(query.tab)),
    day: isDay(day) ? day : today,
    range: one(query.range) === 'day' ? 'day' : 'week',
    view: one(query.view) === 'crew' ? 'crew' : 'engineer',
  };
  const t = await getTranslations('schedule');
  const names = companyNames(access);
  const projectId = one(query.project);
  const [people, crews, board, queue, away, mapOn, chosen] = await Promise.all([
    listProjectPeople({ entityId }),
    listCrews({ entityId }),
    state.tab === 'board'
      ? scheduleBoard({
          entityId,
          firstDay: state.range === 'week' ? weekStart(state.day) : state.day,
          days: state.range === 'week' ? 7 : 1,
          view: state.view,
        })
      : undefined,
    state.tab === 'queue' ? scheduleQueue({ entityId }) : undefined,
    state.tab === 'away' ? listUnavailability({ entityId }) : undefined,
    state.tab === 'board' ? scheduleMapOn({ entityId }) : undefined,
    projectId === undefined ? undefined : projectVisits({ entityId, projectId }),
  ]);
  const failed = firstFailure(
    ...[people, crews, board, queue, away, mapOn].filter((r) => r !== undefined),
  );
  // The map only with the company's schedule_map flag on and a tile address set (off by default).
  const tiles = offeredMapTiles(mapOn?.ok === true && mapOn.data, mapTileUrlFrom(process.env));
  return (
    <Page title={t('title')} description={t('intro')}>
      {people.ok && crews.ok && failed === undefined ? (
        <ScheduleScreen
          key={JSON.stringify(state)}
          state={state}
          companies={Object.fromEntries(
            principal.entityIds.map((id) => [id, names[id] ?? String(id)]),
          )}
          board={board?.ok === true ? board.data : undefined}
          queue={queue?.ok === true ? queue.data : undefined}
          bookFor={chosen?.ok === true ? chosen.data : undefined}
          away={away?.ok === true ? away.data.items : undefined}
          crews={crews.data.crews}
          people={{
            all: people.data.people,
            engineers: people.data.people.filter((p) => p.roleKey === 'field_engineer'),
          }}
          mapTileUrl={tiles}
          today={today}
          now={now.toISOString()}
        />
      ) : (
        <FailureMessage failure={failed} />
      )}
    </Page>
  );
}
