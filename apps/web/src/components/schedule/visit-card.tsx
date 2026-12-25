import type { BoardSlotDto } from '@shakti/contracts';
import { cn } from '@shakti/ui';
import { WentWrongIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ComponentProps } from 'react';
import { isClash, visitHref } from '../../screens/schedule';
import { useShortClash } from './use-conflict-words';
import { useVisitWords } from './use-visit-words';

/** The look of each state; a clash comes before it, since it is what a person must look at. */
const LOOK = {
  proposed: 'bg-surface border-accent border-dashed',
  confirmed: 'bg-accent-soft border-transparent',
  done: 'bg-surface-3 border-transparent',
  cancelled: 'bg-surface-3 border-transparent',
} as const;

export function clashes(visit: Pick<BoardSlotDto, 'state' | 'conflicts'>): boolean {
  return (
    visit.conflicts.some(isClash) && (visit.state === 'proposed' || visit.state === 'confirmed')
  );
}

export interface VisitCardProps {
  entityId: number;
  visit: BoardSlotDto;
  /** A crew's visit in the place of one of its people, where it is not moved. */
  member?: boolean;
  /** `day` says its times, where its height is its length; `week` its start and its state. */
  on: 'day' | 'week';
  /** Too short a visit for more than one line. */
  short?: boolean;
  /** Beside others at the same time: too narrow for a name, so the hour leads. */
  narrow?: boolean;
}

/** What a visit's card says: the customer first, then what for, where and when. */
function CardWords({
  visit,
  member = false,
  on,
  short = false,
  narrow = false,
}: Omit<VisitCardProps, 'entityId'>) {
  const t = useTranslations('schedule');
  const words = useVisitWords()(visit);
  const clash = clashes(visit);
  const clashWords = useShortClash()(visit.conflicts);
  const place = visit.village;
  const from = words.from;
  const second = clash
    ? 'text-danger'
    : visit.state === 'confirmed'
      ? 'text-accent-text'
      : 'text-text-muted';
  const lines =
    on === 'day'
      ? [
          place === null ? words.work : t('board.workPlace', { work: words.work, place }),
          words.times,
          clash ? clashWords : visit.state === 'confirmed' ? undefined : words.state,
        ]
      : [
          place === null ? from : t('board.timePlace', { time: from, place }),
          visit.state === 'confirmed' && !clash
            ? words.work
            : t('board.workState', {
                work: words.work,
                state: clash ? t('clash.word') : words.state,
              }),
        ];
  return (
    <>
      <span className={cn('text-text font-semibold', (short || narrow) && 'shrink-0 truncate')}>
        {clash ? (
          <WentWrongIcon aria-hidden className="text-danger mr-1 inline size-3 align-[-1px]" />
        ) : null}
        {narrow ? from : short ? `${words.customer}, ${from}` : words.customer}
      </span>
      <span className={cn('flex flex-col', second, short && 'sr-only')}>
        {[narrow ? words.customer : undefined, ...lines, member ? t('board.withCrew') : undefined]
          .filter((line) => line !== undefined)
          .map((line) => (
            <span key={line} className={cn(narrow && 'truncate')}>
              {line}
            </span>
          ))}
      </span>
    </>
  );
}

const box =
  'text-caption flex min-w-0 flex-col overflow-hidden rounded-md border px-2 py-1 text-left [overflow-wrap:anywhere]';

const lookOf = (visit: BoardSlotDto) =>
  clashes(visit) ? 'bg-surface border-danger' : LOOK[visit.state];

/** A visit on the board: a link to its page, with the mouse's drag handed in by the board. */
export function VisitCard({
  entityId,
  className,
  visit,
  ...words
}: VisitCardProps & Omit<ComponentProps<typeof Link>, 'href' | 'children'> & Record<never, never>) {
  const { member, on, short, narrow, ...props } = words;
  const said = useVisitWords()(visit);
  return (
    <Link
      {...props}
      href={visitHref(entityId, visit.id)}
      // The browser's own dragging of a link would take the place of the board's.
      draggable={false}
      // A narrow or a short card cuts its words: the mouse is told them whole.
      title={`${said.name}, ${said.times}`}
      className={cn(
        box,
        narrow === true && 'px-1',
        'hover:border-border-strong',
        lookOf(visit),
        className,
      )}
    >
      <CardWords
        visit={visit}
        on={on}
        {...(member === undefined ? {} : { member })}
        {...(short === undefined ? {} : { short })}
        {...(narrow === undefined ? {} : { narrow })}
      />
    </Link>
  );
}

/** The card under the mouse while it is dragged. */
export function DraggedVisit({ visit, on }: { visit: BoardSlotDto; on: 'day' | 'week' }) {
  return (
    <div className={cn(box, 'h-full cursor-grabbing shadow-lg', lookOf(visit))}>
      <CardWords visit={visit} on={on} />
    </div>
  );
}
