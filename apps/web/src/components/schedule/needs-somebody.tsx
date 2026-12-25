import type { VisitsWithoutPersonDto } from '@shakti/contracts';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { dayWithName } from '../../screens/calendar-days';
import { istDay } from '../../screens/ist';
import { istTime, moveVisitHref } from '../../screens/schedule';
import { useVisitName } from './use-visit-words';

/**
 * *Somebody else has to go* (docs/runs/phase7/fu-booked-and-away.md): the visits to come whose
 * person cannot come, whatever day is shown, until each is given to somebody. Never why they cannot.
 */
export function NeedsSomebody({
  entityId,
  read: { visits, total },
}: {
  entityId: number;
  read: VisitsWithoutPersonDto;
}) {
  const t = useTranslations('schedule.needsSomebody');
  const nameOf = useVisitName();
  if (total === 0) return null;
  return (
    <Section
      title={t('title', { count: total })}
      note={visits.length < total ? t('more', { count: total - visits.length }) : undefined}
    >
      <TodoList label={t('title', { count: total })}>
        {visits.map((visit) => {
          const name = nameOf(visit);
          return (
            <TodoItem
              key={visit.id}
              title={t('when', {
                name,
                day: dayWithName(istDay(new Date(visit.startsAt))),
                time: istTime(visit.startsAt),
              })}
              detail={t(visit.ofCrew ? 'detailCrew' : 'detail', { who: visit.who })}
              action={
                <Link
                  href={moveVisitHref(entityId, visit.id)}
                  aria-label={t('chooseFor', { name })}
                  className="text-accent-text inline-flex items-center font-medium underline-offset-4 hover:underline"
                >
                  {t('choose')}
                </Link>
              }
            />
          );
        })}
      </TodoList>
    </Section>
  );
}
