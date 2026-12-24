'use client';

import {
  DndContext,
  DragOverlay,
  MouseSensor,
  pointerWithin,
  useDraggable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragMoveEvent,
} from '@dnd-kit/core';
import type {
  BoardSlotDto,
  QueueItemDto,
  ScheduleBoardDto,
  VisitCheckDto,
} from '@shakti/contracts';
import { useScrolls } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { checkScheduleVisit, moveSlot } from '../../actions/schedule';
import { formatDate } from '../../screens/format';
import { istDay } from '../../screens/ist';
import {
  bookVisitHref,
  dayOfMonth,
  hoursShown,
  istTime,
  minutesInDay,
  moveToDay,
  moveToMinute,
  moveVisitHref,
  visitHref,
  placeOfMove,
  sameMove,
  weekdayOf,
  type SlotMove,
} from '../../screens/schedule';
import { ActFailure } from '../projects/act-failure';
import { ActQuestion } from '../projects/act-question';
import { useQuery } from '../screens/use-command';
import { DayColumns, type Ghost } from './day-columns';
import type { Names } from './use-conflict-words';
import { useNow } from './use-now';
import { useClashAtSave } from './use-clash-at-save';
import { useVisitName } from './use-visit-words';
import { DraggedVisit } from './visit-card';
import { WaitingCard, WaitingList, type WaitingCardProps } from './waiting-list';
import { WeekTable } from './week-table';

export interface BoardProps {
  entityId: number;
  board: ScheduleBoardDto;
  days: readonly string[];
  today: string;
  /** When the page was drawn. */
  now: string;
  names: Names;
  /** The projects that wait for a visit, beside the day; the week has the whole width. */
  waiting: { items: readonly QueueItemDto[]; total: number } | undefined;
}

/** What is dragged: a visit of the board, or a project that waits for one. */
type Dragged = { visit: BoardSlotDto } | { item: QueueItemDto };

/** How long a visit dropped from the waiting list is until its form says otherwise. */
const NEW_VISIT_MIN = 60;

/** The times a project from the waiting list takes, before it has any. */
const NEW_VISIT = {
  startsAt: new Date(0).toISOString(),
  endsAt: new Date(NEW_VISIT_MIN * 60_000).toISOString(),
};

/**
 * The board on a computer, moved by the mouse (docs/runs/phase7/vs-visits.md, points 4 to 7): a
 * visit is dragged to another time, day or person, and a project that waits is dragged on to a
 * time. A free drop asks before it moves; one that clashes opens the form where the reason is
 * given; one from the waiting list opens the booking, filled in. The page of a visit and *Book* do
 * the same by keyboard. `@dnd-kit/core` comes with this module alone.
 */
export function Board({ entityId, board, days, today, now: drawnAt, names, waiting }: BoardProps) {
  const t = useTranslations('schedule');
  const router = useRouter();
  const nameOf = useVisitName();
  const now = useNow(drawnAt);
  const [setScroller, scrolls] = useScrolls();
  const scroller = useRef<HTMLDivElement | null>(null);
  const [dragged, setDragged] = useState<Dragged | undefined>();
  const [ghost, setGhost] = useState<Ghost | undefined>();
  const [moving, setMoving] = useState<{ visit: BoardSlotDto; to: SlotMove } | undefined>();
  const { load, pending, failure } = useQuery<VisitCheckDto>();
  // Only a mouse drags: a finger scrolls the page, and has Move on the visit's own page.
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }));
  const day = days.length === 1 ? days[0] : undefined;
  const landed = useRef<string | undefined>(undefined);
  const stopHolding = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => stopHolding.current?.(), []);
  const cardOf = (visitId: string) =>
    scroller.current?.querySelector<HTMLElement>(`a[href="${visitHref(entityId, visitId)}"]`);
  // Where the visit stands now, once the board is read again: the keyboard goes on from there.
  useEffect(() => {
    if (landed.current === undefined) return;
    scroller.current
      ?.querySelector<HTMLElement>(`a[href="${visitHref(entityId, landed.current)}"]`)
      ?.focus();
    landed.current = undefined;
  }, [board, entityId]);

  // A column that has slid out of sight under the list beside it takes no drop.
  const over = useCallback<CollisionDetection>((args) => {
    const seen = scroller.current?.getBoundingClientRect();
    const at = args.pointerCoordinates;
    if (seen === undefined || at === null) return [];
    const inside =
      at.x >= seen.left && at.x <= seen.right && at.y >= seen.top && at.y <= seen.bottom;
    return inside ? pointerWithin(args) : [];
  }, []);

  /** Where what is dragged would go now. */
  function target(event: DragMoveEvent, what: Dragged): SlotMove | undefined {
    const place = event.over;
    if (place === null) return undefined;
    const [rowId, onDay] = String(place.id).split('|');
    const row = board.rows.find((one) => one.id === rowId);
    if (row === undefined) return undefined;
    const times = 'visit' in what ? what.visit : NEW_VISIT;
    if (day === undefined) return onDay === undefined ? undefined : moveToDay(times, row, onDay);
    const card = event.active.rect.current.translated;
    if (card === null) return undefined;
    const { first, last } = hoursShown(board.slots, day);
    const minute =
      first * 60 + ((card.top - place.rect.top) / place.rect.height) * (last - first) * 60;
    return moveToMinute(times, row, day, Math.min(Math.max(minute, first * 60), last * 60 - 15));
  }

  function moved(event: DragMoveEvent) {
    if (day === undefined || dragged === undefined) return;
    const to = target(event, dragged);
    const at = to === undefined ? undefined : minutesInDay(to, day);
    const next: Ghost | undefined =
      to === undefined || at === undefined
        ? undefined
        : {
            rowId: to.engineerId ?? to.crewId ?? '',
            ...at,
            label: t('board.times', { from: istTime(to.startsAt), to: istTime(to.endsAt) }),
          };
    setGhost((before) =>
      before?.rowId === next?.rowId && before?.from === next?.from ? before : next,
    );
  }

  function dropped(event: DragMoveEvent) {
    const what = dragged;
    finish();
    const to = what === undefined ? undefined : target(event, what);
    if (what === undefined || to === undefined) return;
    if ('item' in what) {
      router.push(bookVisitHref(entityId, what.item.projectId, placeOfMove(to)));
      return;
    }
    const { visit } = what;
    if (sameMove(visit, to)) return;
    load(
      () => checkScheduleVisit({ entityId, slotId: visit.id, projectId: visit.projectId, ...to }),
      ({ conflicts }) => {
        if (conflicts.length === 0) setMoving({ visit, to });
        else router.push(moveVisitHref(entityId, visit.id, placeOfMove(to)));
      },
    );
  }

  function finish() {
    setDragged(undefined);
    setGhost(undefined);
    stopHolding.current?.();
  }

  const nameOfDragged = (data: Record<string, unknown> | undefined) => {
    const what = data as Dragged | undefined;
    if (what === undefined) return t('board.announce.aVisit');
    return nameOf('visit' in what ? what.visit : what.item);
  };
  const placeOf = (id: string | number | undefined) => {
    const [rowId, onDay] = String(id ?? '').split('|');
    const row = board.rows.find((one) => one.id === rowId);
    if (row === undefined) return undefined;
    return onDay === undefined
      ? row.name
      : t('board.announce.place', { name: row.name, day: dayOfMonth(onDay) });
  };
  // The library's own sentences read out ids; these name the customer and the place.
  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      t('board.announce.pickedUp', { name: nameOfDragged(active.data.current) }),
    onDragOver: ({ active, over: at }) => {
      const [name, place] = [nameOfDragged(active.data.current), placeOf(at?.id)];
      return place === undefined
        ? t('board.announce.overNone', { name })
        : t('board.announce.over', { name, place });
    },
    onDragEnd: ({ active, over: at }) => {
      const [name, place] = [nameOfDragged(active.data.current), placeOf(at?.id)];
      return place === undefined
        ? t('board.announce.endNone', { name })
        : t('board.announce.droppedOn', { name, place });
    },
    onDragCancel: ({ active }) =>
      t('board.announce.stopped', { name: nameOfDragged(active.data.current) }),
  };

  return (
    <DndContext
      id="visit-board"
      sensors={sensors}
      collisionDetection={over}
      onDragStart={({ active }) => {
        setDragged(active.data.current as Dragged);
        stopHolding.current = holdClicks();
      }}
      onDragMove={moved}
      onDragEnd={dropped}
      onDragCancel={finish}
      accessibility={{
        announcements,
        screenReaderInstructions: { draggable: t('board.dragHelp') },
      }}
    >
      <div className="flex min-w-0 flex-col gap-3">
        <ActFailure failure={failure} />
        <div className="flex min-w-0 items-start gap-7 max-lg:flex-col">
          <div className="w-full min-w-0 grow">
            <div
              ref={(element) => {
                scroller.current = element;
                setScroller(element);
              }}
              role="region"
              aria-label={t(day === undefined ? 'board.weekLabel' : 'board.label')}
              tabIndex={scrolls ? 0 : undefined}
              className="max-h-dvh overflow-auto"
            >
              {day === undefined ? (
                <WeekTable entityId={entityId} board={board} days={days} today={today} />
              ) : (
                <DayColumns
                  entityId={entityId}
                  board={board}
                  day={day}
                  now={now}
                  names={names}
                  ghost={ghost}
                />
              )}
            </div>
            <p role="status" className="text-text-muted mt-3">
              {pending ? (
                t('board.checking')
              ) : (
                <span className="pointer-coarse:hidden">
                  {t(day === undefined ? 'board.tipWeek' : 'board.tip')}
                </span>
              )}
            </p>
          </div>
          {waiting === undefined ? null : (
            <div className="w-full shrink-0 lg:w-60">
              <WaitingList
                entityId={entityId}
                items={waiting.items}
                total={waiting.total}
                Card={DragWaiting}
              />
            </div>
          )}
        </div>
      </div>
      <DragOverlay dropAnimation={null}>
        {dragged === undefined ? null : 'visit' in dragged ? (
          <DraggedVisit visit={dragged.visit} on={day === undefined ? 'week' : 'day'} />
        ) : (
          <div className="bg-surface border-border cursor-grabbing rounded-md border px-3 shadow-lg">
            <WaitingCard entityId={entityId} item={dragged.item} />
          </div>
        )}
      </DragOverlay>
      {moving === undefined ? null : (
        <MoveQuestion
          entityId={entityId}
          {...moving}
          names={names}
          crews={Object.fromEntries(board.rows.map((row) => [row.id, row.name]))}
          onClose={() => {
            setMoving(undefined);
          }}
          onMoved={() => {
            landed.current = moving.visit.id;
          }}
          returnFocusTo={() => [cardOf(moving.visit.id)]}
        />
      )}
    </DndContext>
  );
}

/** Dropping a card that is a link would open it: no press counts until the drag is over. */
function holdClicks(): () => void {
  const stop = (event: Event) => {
    event.preventDefault();
  };
  window.addEventListener('click', stop, { capture: true });
  return () => {
    // The press that ends the drag comes after its end.
    setTimeout(() => {
      window.removeEventListener('click', stop, { capture: true });
    }, 50);
  };
}

function DragWaiting({ entityId, item }: WaitingCardProps) {
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: `w:${item.projectId}:${item.stepKey}`,
    data: { item },
  });
  return (
    <WaitingCard
      ref={setNodeRef}
      entityId={entityId}
      item={item}
      {...listeners}
      className={isDragging ? 'opacity-50' : 'pointer-fine:cursor-grab'}
    />
  );
}

/** The question a free drop asks: where to, when, with whom, and who is told. */
function MoveQuestion({
  entityId,
  visit,
  to,
  names,
  crews,
  onClose,
  onMoved,
  returnFocusTo,
}: {
  entityId: number;
  visit: BoardSlotDto;
  to: SlotMove;
  names: Names;
  crews: Names;
  onClose: () => void;
  onMoved: () => void;
  returnFocusTo: () => readonly (HTMLElement | null | undefined)[];
}) {
  const t = useTranslations('schedule.drop');
  const someone = useTranslations('schedule')('someone');
  const name = useVisitName()(visit);
  const clash = useClashAtSave('schedule.form');
  const who = (to.engineerId === null ? crews[to.crewId ?? ''] : names[to.engineerId]) ?? someone;
  return (
    <ActQuestion
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      {...clash.question}
      action={moveSlot}
      input={(reason) => ({
        entityId,
        slotId: visit.id,
        ...to,
        overrideReason: clash.overrideReason(reason),
      })}
      title={t('title', {
        weekday: weekdayOf(istDay(new Date(to.startsAt))),
        date: formatDate(to.startsAt),
        time: istTime(to.startsAt),
        who,
      })}
      detail={t(visit.state === 'confirmed' ? 'booked' : 'kept', { name, who })}
      confirmLabel={t('submitMove')}
      done={t('done')}
      onDone={onMoved}
      returnFocusTo={returnFocusTo}
    />
  );
}
