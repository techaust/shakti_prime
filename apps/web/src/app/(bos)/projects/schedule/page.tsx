import type { ScheduleBoardDto, ScheduleCountsDto } from '@shakti/contracts';
import { Button, Skeleton } from '@shakti/ui';
import { AddIcon, LeaveIcon, LookIcon } from '@shakti/ui/icons';
import type { MoreItem } from '@shakti/ui/more-menu';
import { BoardSkeleton, ListSkeleton } from '@shakti/ui/skeletons';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { listProjectPeople } from '../../../../actions/projects';
import type { ActionResult } from '../../../../actions/result';
import {
  listCrews,
  listUnavailability,
  listVisitsWithoutPerson,
  scheduleBoard,
  scheduleCounts,
  scheduleMapOn,
  scheduleQueue,
} from '../../../../actions/schedule';
import { ReadFailed } from '../../../../components/projects/read-failed';
import { Agenda } from '../../../../components/schedule/agenda';
import { AwayList } from '../../../../components/schedule/away-list';
import { ClashBand } from '../../../../components/schedule/clash-band';
import { CompanyRow } from '../../../../components/schedule/company-row';
import { CrewList } from '../../../../components/schedule/crew-list';
import { DayBar } from '../../../../components/schedule/day-bar';
import { MapOfDay } from '../../../../components/schedule/map-of-day';
import { NeedsSomebody } from '../../../../components/schedule/needs-somebody';
import { NoRows } from '../../../../components/schedule/no-rows';
import { ScheduleBoard } from '../../../../components/schedule/schedule-board';
import { ScheduleTabs } from '../../../../components/schedule/schedule-tabs';
import { clashes } from '../../../../components/schedule/visit-card';
import { WaitingList } from '../../../../components/schedule/waiting-list';
import { Page } from '../../../../components/shell/page';
import { PageMore } from '../../../../components/shell/page-more';
import { navRequires } from '../../../../nav';
import { companyNames, screenTitle, screenAccess } from '../../../../screens/access';
import { istDay } from '../../../../screens/ist';
import { firstFailure } from '../../../../screens/result';
import {
  bookVisitHref,
  crewHref,
  dayPoints,
  isId,
  mapTileUrlFrom,
  minutesInDay,
  offeredMapTiles,
  recordAwayHref,
  scheduleAddress,
  scheduleHref,
  weekDaysShown,
  weekStart,
  type ScheduleAddress,
} from '../../../../screens/schedule';
import { openSchedule } from '../../../../screens/schedule-company';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('projects-schedule'),
    (await getTranslations('schedule'))('title'),
  );
}

type Counts = Promise<ActionResult<ScheduleCountsDto>>;

/**
 * The visit schedule (docs/runs/phase7/vs-visits.md, points 1 to 10; docs/03-roadmap-appendix/phase4.md
 * §7.2) of one company, for whoever books its visits: the day by the hour with the projects that
 * wait for a visit beside it, the week, the people's time away and the crews. Each view reads only
 * what it shows.
 */
export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, query, entityId, now } = await openSchedule(
    await screenAccess(navRequires('projects-schedule')),
    searchParams,
  );
  const today = istDay(now);
  const address: ScheduleAddress = { entityId, ...scheduleAddress(query, today) };
  if (query.tab === 'queue') {
    // The waiting list had a tab of its own, which a project's page opened with the project chosen.
    const { project } = query;
    redirect(
      typeof project === 'string' && isId(project)
        ? bookVisitHref(entityId, project)
        : `${scheduleHref(address)}#waiting`,
    );
  }
  const { tab } = address;
  const onBoard = tab === 'day' || tab === 'week';
  const counts = scheduleCounts();
  // The map only where the company's switch is on and a tile address is set (off by default).
  const mapOn = tab === 'day' ? await scheduleMapOn({ entityId }) : undefined;
  const tiles = offeredMapTiles(mapOn?.ok === true && mapOn.data, mapTileUrlFrom(process.env));
  const t = await getTranslations('schedule');
  const names = companyNames(access);
  const more: MoreItem[] = [];
  if (tab !== 'away') {
    more.push({
      id: 'away',
      label: t('recordAway'),
      icon: <LeaveIcon />,
      href: recordAwayHref(entityId),
    });
  }
  if (tiles !== undefined) {
    more.push({
      id: 'map',
      label: t(address.map === true ? 'more.hideMap' : 'more.showMap'),
      icon: <LookIcon />,
      href: scheduleHref({ ...address, map: address.map !== true }),
    });
  }
  const main = onBoard
    ? { href: bookVisitHref(entityId), label: t('bookVisit') }
    : tab === 'away'
      ? { href: recordAwayHref(entityId), label: t('recordAway') }
      : { href: crewHref(entityId), label: t('newCrew') };
  return (
    <Page
      title={t('title')}
      primary={
        <Button asChild>
          <Link href={main.href}>
            <AddIcon aria-hidden />
            {main.label}
          </Link>
        </Button>
      }
      more={more.length === 0 ? undefined : <PageMore label={t('more.label')} items={more} />}
      tabs={
        <Suspense fallback={<ScheduleTabs address={address} />}>
          <CountedTabs address={address} counts={counts} />
        </Suspense>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        {principal.entityIds.length > 1 ? (
          <Suspense fallback={<Skeleton className="h-control max-md:h-control-phone max-w-md" />}>
            <Companies
              address={address}
              companies={principal.entityIds.map((id) => ({ id, name: names[id] ?? '' }))}
              counts={counts}
            />
          </Suspense>
        ) : null}
        <Suspense
          key={JSON.stringify(address)}
          fallback={
            onBoard ? (
              <BoardSkeleton label={t('loading')} columns={5} />
            ) : (
              <ListSkeleton label={t('loading')} />
            )
          }
        >
          {onBoard ? (
            <BoardView address={address} now={now} counts={counts} tiles={tiles} />
          ) : tab === 'away' ? (
            <AwayView entityId={entityId} today={today} />
          ) : (
            <CrewView entityId={entityId} />
          )}
        </Suspense>
      </div>
    </Page>
  );
}

const countsOf = (read: ActionResult<ScheduleCountsDto>, entityId: number) =>
  read.ok ? read.data.companies.find((company) => company.entityId === entityId) : undefined;

async function CountedTabs({ address, counts }: { address: ScheduleAddress; counts: Counts }) {
  return <ScheduleTabs address={address} counts={countsOf(await counts, address.entityId)} />;
}

async function Companies({
  address,
  companies,
  counts,
}: {
  address: ScheduleAddress;
  companies: readonly { id: number; name: string }[];
  counts: Counts;
}) {
  const read = await counts;
  return (
    <CompanyRow
      address={address}
      companies={companies.map((company) => ({
        ...company,
        waiting: countsOf(read, company.id)?.waiting,
      }))}
    />
  );
}

/** One engineer's rows and visits when the address names one the board knows, else everybody's. */
function narrowed(board: ScheduleBoardDto, who: ScheduleAddress['who']): ScheduleBoardDto {
  const id = who?.startsWith('e:') === true ? who.slice(2) : undefined;
  const rows = id === undefined ? [] : board.rows.filter((row) => row.id === id);
  if (rows.length === 0) return board;
  const crews = new Set(
    board.crewMembers.filter((crew) => crew.memberIds.includes(id ?? '')).map((c) => c.crewId),
  );
  return {
    ...board,
    rows,
    slots: board.slots.filter(
      (visit) => visit.engineerId === id || (visit.crewId !== null && crews.has(visit.crewId)),
    ),
  };
}

async function BoardView({
  address,
  now,
  counts,
  tiles,
}: {
  address: ScheduleAddress;
  now: Date;
  counts: Counts;
  tiles: string | undefined;
}) {
  const { entityId, day, who } = address;
  const week = address.tab === 'week';
  // The crews' rows hold no engineers, whom the filter still offers.
  const [read, queue, crews, without, counted, people] = await Promise.all([
    scheduleBoard({
      entityId,
      firstDay: week ? weekStart(day) : day,
      days: week ? 7 : 1,
      view: who === 'crews' ? 'crew' : 'engineer',
    }),
    week ? undefined : scheduleQueue({ entityId }),
    listCrews({ entityId }),
    listVisitsWithoutPerson({ entityId }),
    counts,
    who === 'crews' ? listProjectPeople({ entityId }) : undefined,
  ]);
  const failed = firstFailure(...[read, queue, crews, without].filter((r) => r !== undefined));
  if (!read.ok || !crews.ok || !without.ok || queue?.ok === false)
    return <ReadFailed failure={failed} />;
  const t = await getTranslations('schedule.board');
  const board = narrowed(read.data, who);
  const days = week ? weekDaysShown(day, board.slots) : [day];
  const today = istDay(now);
  const names = Object.fromEntries(
    [...read.data.people, ...read.data.rows].map((person) => [person.id, person.name]),
  );
  // The board's own, so that a visit of a crew archived since still says whose it is.
  const crewNames: Record<string, string> = Object.fromEntries([
    ...crews.data.crews.map((crew): [string, string] => [crew.id, crew.name]),
    ...board.crewMembers.map((crew): [string, string] => [crew.crewId, crew.name]),
  ]);
  const waiting =
    queue === undefined
      ? undefined
      : {
          items: queue.data.items,
          total: countsOf(counted, entityId)?.waiting ?? queue.data.items.length,
        };
  // A visit whose person cannot come is said once, among those somebody else has to go on.
  const needing = new Set(without.data.visits.map((visit) => visit.id));
  const clashing = board.slots.filter(
    (visit) => !needing.has(visit.id) && clashes(visit) && Date.parse(visit.endsAt) > now.getTime(),
  );
  const points = dayPoints(board.slots, day);
  return (
    <>
      <DayBar
        address={address}
        days={days}
        today={today}
        holiday={week ? undefined : board.holidays.find((one) => one.day === day)?.name}
        engineers={
          people === undefined
            ? read.data.rows.map(({ id, name }) => ({ id, name }))
            : people.ok
              ? people.data.people
                  .filter(
                    (person) => person.standing === 'goes' && person.roleKey === 'field_engineer',
                  )
                  .map(({ id, name }) => ({ id, name }))
              : []
        }
      />
      <NeedsSomebody entityId={entityId} read={without.data} />
      <ClashBand
        key={clashing.map((visit) => visit.id).join()}
        entityId={entityId}
        visits={clashing}
        names={names}
        day={week ? undefined : address.day}
      />
      {board.truncated ? <p className="text-text-muted">{t('truncated')}</p> : null}
      {tiles === undefined || address.map !== true ? null : (
        <MapOfDay
          tileUrl={tiles}
          points={points}
          missing={board.slots.filter(
            (visit) =>
              (visit.lat === null || visit.lng === null) && minutesInDay(visit, day) !== undefined,
          )}
        />
      )}
      {board.rows.length === 0 ? <NoRows address={address} /> : null}
      {/* A phone has the list by the hour; the board, which the mouse moves, is a computer's. */}
      <div className="flex min-w-0 flex-col gap-8 md:hidden">
        {board.rows.length === 0 ? null : (
          <Agenda entityId={entityId} board={board} days={days} names={names} crews={crewNames} />
        )}
        {waiting === undefined ? null : (
          <WaitingList id="waiting" entityId={entityId} {...waiting} />
        )}
      </div>
      <div className="max-md:hidden">
        {board.rows.length > 0 ? (
          <ScheduleBoard
            entityId={entityId}
            board={board}
            days={days}
            today={today}
            now={now.toISOString()}
            names={names}
            waiting={waiting}
          />
        ) : waiting === undefined ? null : (
          <WaitingList entityId={entityId} {...waiting} />
        )}
      </div>
    </>
  );
}

async function AwayView({ entityId, today }: { entityId: number; today: string }) {
  const [away, people] = await Promise.all([
    listUnavailability({ entityId }),
    listProjectPeople({ entityId }),
  ]);
  if (!away.ok || !people.ok) return <ReadFailed failure={firstFailure(away, people)} />;
  return (
    <AwayList
      entityId={entityId}
      items={away.data.items}
      names={Object.fromEntries(people.data.people.map((person) => [person.id, person.name]))}
      today={today}
    />
  );
}

async function CrewView({ entityId }: { entityId: number }) {
  const [crews, people] = await Promise.all([
    listCrews({ entityId }),
    listProjectPeople({ entityId }),
  ]);
  if (!crews.ok || !people.ok) return <ReadFailed failure={firstFailure(crews, people)} />;
  return (
    <CrewList
      entityId={entityId}
      crews={crews.data.crews}
      names={Object.fromEntries(people.data.people.map((person) => [person.id, person.name]))}
    />
  );
}
