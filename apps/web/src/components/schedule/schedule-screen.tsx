'use client';

import type {
  BoardSlotDto,
  CrewDto,
  ProjectVisitsDto,
  QueueItemDto,
  ScheduleBoardDto,
  ScheduleQueueDto,
  UnavailabilityDto,
  VisitCheckDto,
} from '@shakti/contracts';
import { Button, cn, Field, Select, Skeleton, toast } from '@shakti/ui';
import type { Route } from 'next';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { checkScheduleVisit, moveSlot } from '../../actions/schedule';
import {
  addDays,
  boardColumns,
  dayInWords,
  dayPoints,
  clashAtSave,
  sameMove,
  type DroppedAt,
  scheduleHref,
  SCHEDULE_TABS,
  type BoardState,
  type SlotMove,
} from '../../screens/schedule';
import { formatDate } from '../../screens/format';
import { istDay } from '../../screens/ist';
import { FailureMessage } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';
import { AwayPanel } from './away-panel';
import { CrewsPanel } from './crews-panel';
import { QueuePanel } from './queue-panel';
import { useVisitStepName } from './use-visit-step-name';
import { VisitForm, type VisitTarget } from './visit-form';

// The grid and its drag layer (`@dnd-kit/core`), and the map (MapLibre), load only once shown, so
// the page's own script stays within its budget (docs/03-roadmap-appendix/phase4.md §7.2).
// A visit's details load when one is opened.
const SlotDialog = dynamic(() => import('./slot-dialog').then((m) => m.SlotDialog));
const BoardGrid = dynamic(() => import('./board-grid').then((m) => m.BoardGrid), {
  ssr: false,
  loading: () => <Skeleton className="h-96 w-full" />,
});
const DayMap = dynamic(() => import('./day-map').then((m) => m.DayMap), {
  ssr: false,
  loading: () => <Skeleton className="h-80 w-full" />,
});

const DAY_FORMAT = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

/** A board column's heading: the day for a week, the hour for a day. */
function columnLabel(column: string, range: 'day' | 'week'): string {
  return range === 'week'
    ? DAY_FORMAT.format(new Date(`${column}T00:00:00Z`))
    : `${column.slice(11, 13)}:00`;
}

/** What a visit is for, as its label names it. */
type Purpose = Pick<QueueItemDto, 'projectNo' | 'stepKey' | 'stepTitle' | 'subsidyStage'>;

export interface SchedulePeople {
  /** Every person of the company, for crews and time away. */
  all: readonly { id: string; name: string }[];
  /** The company's Field Engineers, for a visit. */
  engineers: readonly { id: string; name: string }[];
}

/**
 * `/projects/schedule` (docs/03-roadmap-appendix/phase4.md §7.2, PRD PRJ-04), for the company's
 * schedulers: the board of a day or a week by engineer or by crew, where a visit is dragged to
 * another cell or opened to confirm, move, cancel or record it done; the steps waiting for a
 * visit; the people's time away; and the crews. The map of the day shows behind the
 * `schedule_map` flag.
 */
export function ScheduleScreen({
  state,
  companies,
  board,
  queue,
  bookFor,
  away,
  crews,
  people,
  mapTileUrl,
  today,
  now,
}: {
  state: BoardState;
  companies: Record<number, string>;
  board: ScheduleBoardDto | undefined;
  queue: ScheduleQueueDto | undefined;
  /** The project whose page asked to book a visit: the form opens for it. */
  bookFor: ProjectVisitsDto | undefined;
  away: readonly UnavailabilityDto[] | undefined;
  crews: readonly CrewDto[];
  people: SchedulePeople;
  /** The map's tile address when the `schedule_map` flag is on and a tile address is set. */
  mapTileUrl: string | undefined;
  today: string;
  now: string;
}) {
  const t = useTranslations('schedule');
  const stepName = useVisitStepName();
  const router = useRouter();
  const [open, setOpen] = useState<BoardSlotDto | undefined>();
  const [visit, setVisit] = useState<VisitTarget | undefined>(() =>
    bookFor?.next ? newVisit({ ...bookFor, ...bookFor.next }) : undefined,
  );
  const [showMap, setShowMap] = useState(false);
  const check = useQuery<VisitCheckDto>();
  const move = useCommand(moveSlot);

  const names = useMemo(
    () => new Map([...people.all, ...(board?.people ?? [])].map((p) => [p.id, p.name])),
    [people.all, board?.people],
  );
  const nameOf = (id: string) => names.get(id) ?? t('someone');
  const crewNames = new Map(crews.map((c) => [c.id, c.name]));
  const assigneeName = (s: { engineerId: string | null; crewId: string | null }) =>
    s.engineerId !== null ? nameOf(s.engineerId) : (crewNames.get(s.crewId ?? '') ?? t('someone'));
  const assignees = { engineers: people.engineers, crews };

  /** Closes the visit form; one a project's page opened also leaves the address, so it stays closed. */
  function closeVisit() {
    setVisit(undefined);
    if (bookFor !== undefined) router.replace(scheduleHref(state));
  }

  function refreshed(message: string) {
    setOpen(undefined);
    closeVisit();
    toast.success(message);
    router.refresh();
  }

  function slotLabel(s: Purpose) {
    return t('slotLabel', {
      projectNo: s.projectNo,
      step: stepName(s),
    });
  }

  /** A new visit's form, for what waits for it. */
  function newVisit(item: Purpose & Pick<QueueItemDto, 'projectId' | 'milestoneId'>): VisitTarget {
    return {
      mode: 'propose',
      entityId: state.entityId,
      projectId: item.projectId,
      milestoneId: item.milestoneId,
      subsidyStage: item.subsidyStage,
      label: slotLabel(item),
    };
  }

  /** A drop: saved at once when it clashes with nothing, else the visit form asks a reason. */
  function dropped(slot: BoardSlotDto, to: SlotMove) {
    if (sameMove(slot, to)) return;
    const askReason = (clash: Pick<DroppedAt, 'conflicts' | 'refused'>) => {
      setVisit({
        mode: 'move',
        entityId: state.entityId,
        slot,
        label: slotLabel(slot),
        dropped: { ...to, ...clash },
      });
    };
    check.load(
      () =>
        checkScheduleVisit({
          entityId: state.entityId,
          slotId: slot.id,
          projectId: slot.projectId,
          ...to,
        }),
      (answer) => {
        if (answer.conflicts.length === 0) {
          move.run(
            { entityId: state.entityId, slotId: slot.id, ...to },
            () => {
              refreshed(t('moved'));
            },
            {
              onFailed: (failure) => {
                if (clashAtSave(failure)) askReason({ conflicts: [], refused: true });
              },
            },
          );
          return;
        }
        askReason({ conflicts: answer.conflicts });
      },
    );
  }

  const ids = Object.keys(companies).map(Number);
  const go = (next: Partial<BoardState>) => scheduleHref({ ...state, ...next });
  const step = state.range === 'week' ? 7 : 1;
  // One array per board and day, so the map is built once and not again on every render.
  const points = useMemo(
    () => (board === undefined ? [] : dayPoints(board.slots, state.day)),
    [board, state.day],
  );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <nav aria-label={t('tabsLabel')} className="border-border flex flex-wrap gap-1 border-b">
        {SCHEDULE_TABS.map((tab) => (
          <Link
            key={tab}
            href={go({ tab })}
            aria-current={state.tab === tab ? 'page' : undefined}
            className={cn(
              'text-text-muted hover:text-text -mb-px rounded-t-md border-b-2 border-transparent px-3 py-2 font-medium',
              state.tab === tab && 'border-accent text-text',
            )}
          >
            {t(`tabs.${tab}`)}
          </Link>
        ))}
      </nav>
      {ids.length > 1 ? (
        <div className="max-w-xs">
          <Field id="schedule-company" label={t('company')}>
            <Select
              value={String(state.entityId)}
              onChange={(e) => {
                router.push(go({ entityId: Number(e.currentTarget.value) }));
              }}
            >
              {ids.map((id) => (
                <option key={id} value={id}>
                  {companies[id]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      ) : null}
      {state.tab === 'board' && board !== undefined ? (
        <section className="flex flex-col gap-3" aria-label={t('tabs.board')}>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              className="text-accent-text hover:underline"
              href={go({ day: addDays(state.day, -step) })}
            >
              {state.range === 'week' ? t('previousWeek') : t('previousDay')}
            </Link>
            <Link className="text-accent-text hover:underline" href={go({ day: today })}>
              {t('today')}
            </Link>
            <Link
              className="text-accent-text hover:underline"
              href={go({ day: addDays(state.day, step) })}
            >
              {state.range === 'week' ? t('nextWeek') : t('nextDay')}
            </Link>
            <Choice
              current={state.range}
              label={t('rangeLabel')}
              options={[
                ['day', t('rangeDay'), go({ range: 'day' })],
                ['week', t('rangeWeek'), go({ range: 'week' })],
              ]}
            />
            <Choice
              current={state.view}
              label={t('viewLabel')}
              options={[
                ['engineer', t('viewEngineers'), go({ view: 'engineer' })],
                ['crew', t('viewCrews'), go({ view: 'crew' })],
              ]}
            />
          </div>
          {state.range === 'day' ? (
            <p className="font-medium">{dayInWords(board.firstDay)}</p>
          ) : null}
          <p className="text-text-muted text-sm">{t('boardHelp')}</p>
          {board.truncated ? (
            <p role="status" className="text-warning text-sm">
              {t('truncated')}
            </p>
          ) : null}
          <FailureMessage failure={check.failure} />
          <FailureMessage failure={move.failure} />
          <BoardGrid
            board={board}
            columns={boardColumns(board.firstDay, state.range)}
            columnLabel={(column) => columnLabel(column, state.range)}
            range={state.range}
            onOpen={setOpen}
            onDrop={dropped}
          />
          {mapTileUrl === undefined ? null : (
            <section className="flex flex-col gap-2" aria-label={t('map.heading')}>
              <div>
                <Button
                  variant="secondary"
                  aria-expanded={showMap}
                  onClick={() => {
                    setShowMap((v) => !v);
                  }}
                >
                  {showMap ? t('map.hideMap') : t('map.showMap', { day: formatDate(state.day) })}
                </Button>
              </div>
              {showMap ? (
                points.length === 0 ? (
                  <p className="text-text-muted text-sm">{t('map.none')}</p>
                ) : (
                  <DayMap tileUrl={mapTileUrl} points={points} />
                )
              ) : null}
              {showMap ? (
                <ul className="text-text-muted text-sm">
                  {board.slots
                    .filter((s) => s.lat === null && istDay(new Date(s.startsAt)) === state.day)
                    .slice(0, 50)
                    .map((s) => (
                      <li key={s.id}>
                        {t('map.noPlace', {
                          projectNo: s.projectNo,
                          village: s.village ?? t('map.noVillage'),
                        })}
                      </li>
                    ))}
                </ul>
              ) : null}
            </section>
          )}
        </section>
      ) : null}
      {state.tab === 'queue' && queue !== undefined ? (
        <QueuePanel
          entityId={state.entityId}
          queue={queue}
          onBook={(item) => {
            setVisit(newVisit(item));
          }}
        />
      ) : null}
      {state.tab === 'away' && away !== undefined ? (
        <AwayPanel
          entityId={state.entityId}
          items={away}
          people={people.all}
          today={today}
          onChanged={refreshed}
        />
      ) : null}
      {state.tab === 'crews' ? (
        <CrewsPanel
          entityId={state.entityId}
          crews={crews}
          people={people.all}
          onChanged={refreshed}
        />
      ) : null}
      {open === undefined ? null : (
        <SlotDialog
          slot={open}
          entityId={state.entityId}
          assigneeName={assigneeName(open)}
          now={now}
          nameOf={nameOf}
          onMove={() => {
            setVisit({
              mode: 'move',
              entityId: state.entityId,
              slot: open,
              label: slotLabel(open),
            });
            setOpen(undefined);
          }}
          onClose={() => {
            setOpen(undefined);
          }}
          onDone={refreshed}
        />
      )}
      {visit === undefined ? null : (
        <VisitForm
          target={visit}
          assignees={assignees}
          today={state.day < today ? today : state.day}
          nameOf={nameOf}
          onClose={closeVisit}
          onDone={(saved) => {
            refreshed(
              visit.mode === 'move'
                ? t('moved')
                : saved.state === 'confirmed'
                  ? t('booked')
                  : t('proposed'),
            );
          }}
        />
      )}
    </div>
  );
}

/** Two or more views as links, the current one marked. */
function Choice({
  current,
  label,
  options,
}: {
  current: string;
  label: string;
  options: readonly (readonly [string, string, Route])[];
}) {
  return (
    <nav aria-label={label} className="border-border flex overflow-hidden rounded-md border">
      {options.map(([key, text, href]) => (
        <Link
          key={key}
          href={href}
          aria-current={current === key ? 'page' : undefined}
          className={cn(
            'px-3 py-1 text-sm',
            current === key ? 'bg-accent text-accent-fg' : 'hover:bg-highlight',
          )}
        >
          {text}
        </Link>
      ))}
    </nav>
  );
}
