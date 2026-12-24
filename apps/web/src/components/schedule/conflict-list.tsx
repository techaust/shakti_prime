import type { ScheduleConflictDto } from '@shakti/contracts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import { useConflictWords, type Names } from './use-conflict-words';

/** The clashes of a time, or of the people who join a crew, each in a sentence. */
export function ConflictList({
  conflicts,
  names,
  of = 'visit',
}: {
  conflicts: readonly ScheduleConflictDto[];
  names: Names;
  of?: 'visit' | 'crew';
}) {
  const t = useTranslations(of === 'crew' ? 'schedule.crews.clashes' : 'schedule.conflicts');
  const said = useConflictWords(names, of)(conflicts);
  if (conflicts.length === 0) return null;
  return (
    <NoticeBand tone="failed" title={t('title', { count: said.length })} detail={said.join(' ')} />
  );
}
