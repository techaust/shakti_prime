'use client';

import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from '@dnd-kit/core';
import type {
  BoardAwayDto,
  BoardSlotDto,
  ScheduleBoardDto,
  ScheduleRowDto,
} from '@shakti/contracts';
import { cn, EmptyState } from '@shakti/ui';
import { AlertTriangle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, type ReactNode } from 'react';
import { formatDate } from '../../screens/format';
import { istDay } from '../../screens/ist';
import { istTime, moveToCell, slotColumn, slotInRow, type SlotMove } from '../../screens/schedule';

/**
 * The board's grid (docs/03-roadmap-appendix/phase4.md §7.2): a row per engineer or crew, a
 * column per day of the week or per hour of the day, each visit a button in its cell. A visit is
 * dragged to another cell with `@dnd-kit/core` (this module and the library load only once the
 * board is shown); pressing it opens its details, whose Move form is the keyboard's way to every
 * move a drag makes. The pointer must travel a few pixels before a drag starts, so a press is a
 * press.
 */
export function BoardGrid({
  board,
  columns,
  columnLabel,
  range,
  onOpen,
  onDrop,
}: {
  board: ScheduleBoardDto;
  columns: readonly string[];
  columnLabel: (column: string) => string;
  range: 'day' | 'week';
  onOpen: (slot: BoardSlotDto) => void;
  onDrop: (slot: BoardSlotDto, move: SlotMove) => void;
}) {
  const t = useTranslations('schedule.board');
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const day = board.firstDay;
  const crewMembers = useMemo(
    () => new Map(board.crewMembers.map((c) => [c.crewId, c.memberIds])),
    [board.crewMembers],
  );
  const cells = useMemo(() => {
    const map = new Map<string, { slot: BoardSlotDto; movable: boolean }[]>();
    for (const slot of board.slots) {
      for (const row of board.rows) {
        const place = slotInRow(slot, row, crewMembers);
        if (place === undefined) continue;
        const key = `${row.id}|${slotColumn(slot.startsAt, day, range)}`;
        map.set(key, [...(map.get(key) ?? []), { slot, movable: place === 'own' }]);
      }
    }
    return map;
  }, [board.slots, board.rows, crewMembers, day, range]);
  const slotsById = useMemo(() => new Map(board.slots.map((s) => [s.id, s])), [board.slots]);

  /** A cell as a screen reader hears it: its person or crew, and its day or hour. */
  function placeOf(cellId: string | number | undefined): string | undefined {
    if (cellId === undefined) return undefined;
    const [rowId, column] = String(cellId).split('|');
    const row = board.rows.find((r) => r.id === rowId);
    if (row === undefined || column === undefined) return undefined;
    return t('announce.place', { name: row.name, time: columnLabel(column) });
  }

  const projectOf = (id: string | number) =>
    slotsById.get(String(id))?.projectNo ?? t('announce.aVisit');

  // dnd-kit's own announcements name the internal ids; these name the visit and the cell in words.
  const announcements: Announcements = {
    onDragStart: ({ active }) => t('announce.pickedUp', { projectNo: projectOf(active.id) }),
    onDragOver: ({ active, over }) => {
      const place = placeOf(over?.id);
      return place === undefined
        ? t('announce.overNone', { projectNo: projectOf(active.id) })
        : t('announce.over', { projectNo: projectOf(active.id), place });
    },
    onDragEnd: ({ active, over }) => {
      const place = placeOf(over?.id);
      return place === undefined
        ? t('announce.endNone', { projectNo: projectOf(active.id) })
        : t('announce.droppedOn', { projectNo: projectOf(active.id), place });
    },
    onDragCancel: ({ active }) => t('announce.stopped', { projectNo: projectOf(active.id) }),
  };

  function dropped(event: DragEndEvent) {
    const slot = slotsById.get(String(event.active.id));
    const over = event.over === null ? undefined : String(event.over.id);
    if (slot === undefined || over === undefined) return;
    const [rowId, column] = over.split('|');
    const row = board.rows.find((r) => r.id === rowId);
    if (row === undefined || column === undefined) return;
    onDrop(slot, moveToCell(slot, row, column, range));
  }

  if (board.rows.length === 0) {
    return <EmptyState message={board.view === 'engineer' ? t('noEngineers') : t('noCrews')} />;
  }

  return (
    <DndContext
      sensors={sensors}
      onDragEnd={dropped}
      accessibility={{
        announcements,
        screenReaderInstructions: { draggable: t('dragInstructions') },
      }}
    >
      <PhoneAgenda board={board} crewMembers={crewMembers} onOpen={onOpen} />
      <div
        className="border-border overflow-x-auto rounded-md border max-md:hidden"
        role="region"
        aria-label={t('label')}
        tabIndex={0}
      >
        <table className="w-full table-fixed border-collapse text-sm">
          <caption className="sr-only">{t('caption')}</caption>
          <thead>
            <tr className="bg-surface-2">
              <th scope="col" className="w-44 px-2 py-2 text-left font-medium">
                {board.view === 'engineer' ? t('engineer') : t('crew')}
              </th>
              {columns.map((column) => (
                <th key={column} scope="col" className="px-2 py-2 text-left font-medium">
                  {columnLabel(column)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {board.rows.map((row) => (
              <tr key={row.id} className="border-border border-t align-top">
                <th scope="row" className="px-2 py-2 text-left font-normal">
                  <span className="font-medium">{row.name}</span>
                  {row.kind === 'crew' ? (
                    <span className="text-text-muted block text-xs">
                      {t('members', { count: row.memberIds.length })}
                    </span>
                  ) : null}
                </th>
                {columns.map((column) => (
                  <Cell
                    key={column}
                    id={`${row.id}|${column}`}
                    away={awayIn(board.away, row, column, range)}
                    awayLabel={t('away')}
                  >
                    {(cells.get(`${row.id}|${column}`) ?? []).map(({ slot, movable }) =>
                      movable ? (
                        <Chip key={slot.id} slot={slot} onOpen={onOpen} />
                      ) : (
                        <CrewChip key={slot.id} slot={slot} onOpen={onOpen} />
                      ),
                    )}
                  </Cell>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </DndContext>
  );
}

/** Whether the row's person, or a member of its crew, is away for part of the cell's day or hour. */
function awayIn(
  away: readonly BoardAwayDto[],
  row: ScheduleRowDto,
  column: string,
  range: 'day' | 'week',
): boolean {
  const people = row.kind === 'engineer' ? [row.id] : row.memberIds;
  const day = column.slice(0, 10);
  return away.some((a) => {
    if (!people.includes(a.personId)) return false;
    if (range === 'week')
      return istDay(new Date(a.startsAt)) <= day && istDay(new Date(a.endsAt)) >= day;
    const hourStart = Date.parse(`${column}:00:00+05:30`);
    return Date.parse(a.startsAt) < hourStart + 3_600_000 && Date.parse(a.endsAt) > hourStart;
  });
}

function Cell({
  id,
  away,
  awayLabel,
  children,
}: {
  id: string;
  away: boolean;
  awayLabel: string;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <td
      ref={setNodeRef}
      className={cn(
        'border-border h-16 border-l px-1 py-1',
        away && 'bg-surface-3',
        isOver && 'bg-accent-soft',
      )}
    >
      {away ? <span className="text-text-muted block text-xs">{awayLabel}</span> : null}
      <div className="flex flex-col gap-1">{children}</div>
    </td>
  );
}

/**
 * A crew's visit in the row of one of its members (the engineer view): shown so the member's
 * time never looks free, opened like any visit, and moved only from the crew's own row.
 */
function CrewChip({ slot, onOpen }: { slot: BoardSlotDto; onOpen: (slot: BoardSlotDto) => void }) {
  const t = useTranslations('schedule.board');
  const states = useTranslations('schedule.states');
  return (
    <button
      type="button"
      onClick={() => {
        onOpen(slot);
      }}
      aria-label={t('crewChipLabel', {
        projectNo: slot.projectNo,
        from: istTime(slot.startsAt),
        to: istTime(slot.endsAt),
        state: states(slot.state),
        village: slot.village ?? t('noVillage'),
      })}
      className={cn(
        'bg-surface-2 border-border focus-visible:ring-accent flex w-full flex-col rounded-md border border-dotted px-2 py-1 text-left text-xs focus-visible:ring-2 focus-visible:outline-none',
        slot.conflicts.length > 0 && 'border-warning',
      )}
    >
      <span className="font-medium tabular-nums">
        {t('timeRange', { from: istTime(slot.startsAt), to: istTime(slot.endsAt) })}
      </span>
      <span className="tabular-nums">{slot.projectNo}</span>
      <span className="text-text-muted">{t('withCrew')}</span>
    </button>
  );
}

function Chip({ slot, onOpen }: { slot: BoardSlotDto; onOpen: (slot: BoardSlotDto) => void }) {
  const t = useTranslations('schedule.board');
  const states = useTranslations('schedule.states');
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: slot.id,
  });
  const clashes = slot.conflicts.length > 0;
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...listeners}
      {...attributes}
      onClick={() => {
        onOpen(slot);
      }}
      style={
        transform === null
          ? undefined
          : { transform: `translate3d(${String(transform.x)}px, ${String(transform.y)}px, 0)` }
      }
      aria-label={t('chipLabel', {
        projectNo: slot.projectNo,
        from: istTime(slot.startsAt),
        to: istTime(slot.endsAt),
        state: states(slot.state),
        village: slot.village ?? t('noVillage'),
      })}
      className={cn(
        'bg-surface border-border focus-visible:ring-accent flex w-full flex-col rounded-md border px-2 py-1 text-left text-xs focus-visible:ring-2 focus-visible:outline-none',
        slot.state === 'proposed' && 'border-dashed',
        slot.state === 'confirmed' && 'border-accent',
        clashes && 'border-warning',
        isDragging && 'relative z-10 shadow-md',
      )}
    >
      <span className="flex items-center gap-1 font-medium tabular-nums">
        {t('timeRange', { from: istTime(slot.startsAt), to: istTime(slot.endsAt) })}
        {clashes ? <AlertTriangle aria-hidden className="text-warning size-3" /> : null}
      </span>
      <span className="tabular-nums">{slot.projectNo}</span>
      {slot.village === null ? null : <span className="text-text-muted">{slot.village}</span>}
      <span className="text-text-muted">{states(slot.state)}</span>
      {clashes ? <span className="sr-only">{t('clashes')}</span> : null}
    </button>
  );
}

/**
 * The board on a phone (docs/08-design-system.md §5): each row's visits as a list in time order,
 * each opening its details, whose Move form moves it; a phone has no grid to drag across.
 */
function PhoneAgenda({
  board,
  crewMembers,
  onOpen,
}: {
  board: ScheduleBoardDto;
  crewMembers: ReadonlyMap<string, readonly string[]>;
  onOpen: (slot: BoardSlotDto) => void;
}) {
  const t = useTranslations('schedule.board');
  return (
    <ul className="flex flex-col gap-3 md:hidden" aria-label={t('label')}>
      {board.rows.map((row) => {
        const visits = board.slots.filter((s) => slotInRow(s, row, crewMembers) !== undefined);
        return (
          <li key={row.id} className="border-border rounded-md border p-2">
            <p className="font-medium">{row.name}</p>
            {visits.length === 0 ? (
              <p className="text-text-muted text-sm">{t('noVisits')}</p>
            ) : (
              <div className="mt-1 flex flex-col gap-1">
                {visits.map((slot) => (
                  <AgendaItem key={slot.id} slot={slot} onOpen={onOpen} />
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function AgendaItem({
  slot,
  onOpen,
}: {
  slot: BoardSlotDto;
  onOpen: (slot: BoardSlotDto) => void;
}) {
  const t = useTranslations('schedule.board');
  const states = useTranslations('schedule.states');
  return (
    <button
      type="button"
      aria-label={t('chipLabel', {
        projectNo: slot.projectNo,
        from: istTime(slot.startsAt),
        to: istTime(slot.endsAt),
        state: states(slot.state),
        village: slot.village ?? t('noVillage'),
      })}
      onClick={() => {
        onOpen(slot);
      }}
      className={cn(
        'bg-surface border-border focus-visible:ring-accent flex w-full flex-col rounded-md border px-2 py-1 text-left text-sm focus-visible:ring-2 focus-visible:outline-none',
        slot.conflicts.length > 0 && 'border-warning',
      )}
    >
      <span className="font-medium tabular-nums">
        {t('agendaWhen', {
          day: formatDate(slot.startsAt),
          from: istTime(slot.startsAt),
          to: istTime(slot.endsAt),
        })}
      </span>
      <span className="tabular-nums">{slot.projectNo}</span>
      <span className="text-text-muted">
        {t('agendaPlace', { village: slot.village ?? t('noVillage'), state: states(slot.state) })}
      </span>
      {slot.conflicts.length > 0 ? <span className="text-warning">{t('clashes')}</span> : null}
    </button>
  );
}
