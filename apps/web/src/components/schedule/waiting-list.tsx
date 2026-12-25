import type { QueueItemDto } from '@shakti/contracts';
import { Button, cn } from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ComponentProps, ComponentType } from 'react';
import { formatCount } from '../../screens/format-count';
import { bookVisitHref } from '../../screens/schedule';
import { useVisitStepName } from './use-visit-step-name';
import { useVisitName } from './use-visit-words';

/** How many stand open; the rest are behind their number. */
const SHOWN = 8;

export interface WaitingCardProps {
  entityId: number;
  item: QueueItemDto;
}

/** A project that waits for a visit: whose, what for, since when, and Book. */
export function WaitingCard({
  entityId,
  item,
  className,
  ...props
}: WaitingCardProps & Omit<ComponentProps<'div'>, 'children'>) {
  const t = useTranslations('schedule.waiting');
  const name = useVisitName()(item);
  const work = useVisitStepName()(item);
  return (
    <div {...props} className={cn('flex min-w-0 items-center gap-3 py-3', className)}>
      <div className="min-w-0 grow [overflow-wrap:anywhere]">
        <p className="font-semibold">{name}</p>
        <p className="text-text-muted text-body-dense">{work}</p>
        <p
          data-dynamic
          className={cn('text-body-dense', item.late ? 'text-danger' : 'text-text-muted')}
        >
          {t(item.late ? 'late' : 'days', { count: item.daysWaited })}
        </p>
      </div>
      <Button asChild size="sm" variant="secondary">
        <Link
          href={bookVisitHref(entityId, item.projectId)}
          aria-label={t('bookFor', { name })}
          draggable={false}
        >
          {t('book')}
        </Link>
      </Button>
    </div>
  );
}

/**
 * The projects whose step waits for a visit, the longest first: beside the day on a computer, under
 * it on a phone.
 */
export function WaitingList({
  entityId,
  items,
  total,
  Card = WaitingCard,
  id,
}: {
  entityId: number;
  items: readonly QueueItemDto[];
  /** How many wait in all: the list holds the first hundred. */
  total: number;
  /** The card, which on the board can be dragged on to a time. */
  Card?: ComponentType<WaitingCardProps>;
  id?: string;
}) {
  const t = useTranslations('schedule.waiting');
  const rest = items.slice(SHOWN);
  const list = (of: readonly QueueItemDto[]) => (
    <ul className="flex flex-col">
      {of.map((item) => (
        <li
          key={`${item.projectId}:${item.stepKey}`}
          className="border-border border-b last:border-b-0"
        >
          <Card entityId={entityId} item={item} />
        </li>
      ))}
    </ul>
  );
  return (
    <section id={id} aria-label={t('title')} className="flex min-w-0 scroll-mt-20 flex-col">
      <h2 className="text-h3 flex items-baseline gap-2">
        {t('title')}
        <span data-dynamic className="text-text-muted text-body-dense font-normal tabular-nums">
          {formatCount(total)}
        </span>
      </h2>
      {items.length === 0 ? <p className="text-text-muted py-3">{t('none')}</p> : null}
      {list(items.slice(0, SHOWN))}
      {rest.length === 0 ? null : (
        <Fold title={t('more', { count: rest.length })}>{list(rest)}</Fold>
      )}
      {total > items.length ? (
        <p className="text-text-muted text-body-dense py-2">
          {t('notShown', { shown: items.length })}
        </p>
      ) : null}
    </section>
  );
}
