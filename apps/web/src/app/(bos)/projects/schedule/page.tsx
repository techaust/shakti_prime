import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listProjectPeople } from '../../../../actions/projects';
import {
  listCrews,
  listUnavailability,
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
import { isDay, scheduleTab, weekStart, type BoardState } from '../../../../screens/schedule';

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
 * The map's raster tiles, from the environment (`SCHEDULE_MAP_TILE_URL`, an `https` address with
 * `{z}`, `{x}` and `{y}`; a vendor's key stays in the environment, never in the repository).
 * Undefined when unset or not such an address: the board then offers no map.
 */
function mapTileUrl(): string | undefined {
  const url = process.env.SCHEDULE_MAP_TILE_URL?.trim() ?? '';
  return /^https:\/\/[^\s]+\{z\}[^\s]*\{x\}[^\s]*\{y\}/.test(url) ? url : undefined;
}

/**
 * The scheduling board (docs/03-roadmap-appendix/phase4.md §7.2, PRD PRJ-04), for the company's
 * schedulers (`projects.schedule.write`): `?company=`, `tab` (board, queue, away, crews), `day`,
 * `range` (day or week) and `view` (engineers or crews). Each tab reads only what it shows.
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
  const [people, crews, board, queue, away, mapOn] = await Promise.all([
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
  ]);
  const failed = firstFailure(
    ...[people, crews, board, queue, away, mapOn].filter((r) => r !== undefined),
  );
  const tiles = mapOn?.ok === true && mapOn.data ? mapTileUrl() : undefined;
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
