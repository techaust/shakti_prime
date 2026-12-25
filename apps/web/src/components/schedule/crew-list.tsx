import type { CrewListItemDto } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { PeopleIcon } from '@shakti/ui/icons';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { formatDate } from '../../screens/format';
import { crewHref, istTime, visitHref } from '../../screens/schedule';
import type { Names } from './use-conflict-words';
import { useVisitName } from './use-visit-words';

/** The people of a crew in a sentence, who leads it first. */
export function useCrewPeople(
  names: Names,
): (crew: { leadId: string; memberIds: readonly string[] }) => string {
  const t = useTranslations('schedule.crews');
  const someone = useTranslations('schedule')('someone');
  return ({ leadId, memberIds }) => {
    const nameOf = (id: string) => names[id] ?? someone;
    const others = memberIds.filter((id) => id !== leadId).map(nameOf);
    const lead = nameOf(leadId);
    return others.length === 0
      ? t('leads', { lead })
      : t('leadsWith', {
          lead,
          people: new Intl.ListFormat('en-IN', { type: 'conjunction' }).format(others),
        });
  };
}

/** The company's crews: who is in each, and its next visit. */
export function CrewList({
  entityId,
  crews,
  names,
}: {
  entityId: number;
  crews: readonly CrewListItemDto[];
  names: Names;
}) {
  const t = useTranslations('schedule.crews');
  // Somebody who left the company stands in their crews until they are taken off.
  const people = useCrewPeople({
    ...names,
    ...Object.fromEntries(
      crews.flatMap((crew) => crew.members.map((one): [string, string] => [one.id, one.name])),
    ),
  });
  const nameOf = useVisitName();
  if (crews.length === 0) {
    return <EmptyState icon={<PeopleIcon />} title={t('emptyTitle')} message={t('empty')} />;
  }
  return (
    <TodoList label={t('label')}>
      {crews.map((crew) => (
        <TodoItem
          key={crew.id}
          icon={<PeopleIcon />}
          title={crew.name}
          detail={
            <>
              <span className="block">{people(crew)}</span>
              {crew.nextVisit === null ? (
                <span className="block">{t('noNext')}</span>
              ) : (
                <Link
                  href={visitHref(entityId, crew.nextVisit.id)}
                  className="text-accent-text inline-flex min-h-6 items-center hover:underline"
                >
                  {t('next', {
                    day: formatDate(crew.nextVisit.startsAt),
                    from: istTime(crew.nextVisit.startsAt),
                    name: nameOf(crew.nextVisit),
                  })}
                </Link>
              )}
            </>
          }
          action={
            <Button asChild size="sm" variant="secondary">
              <Link
                href={crewHref(entityId, crew.id)}
                aria-label={t('changeFor', { crew: crew.name })}
              >
                {t('change')}
              </Link>
            </Button>
          }
        />
      ))}
    </TodoList>
  );
}
