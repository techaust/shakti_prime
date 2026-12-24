import type { ScheduleConflictDto } from '@shakti/contracts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import { useConflictWords, type Names } from './use-conflict-words';

/** The clashes of a time, each in a sentence: who, and what it clashes with. */
export function ConflictList({
  conflicts,
  names,
}: {
  conflicts: readonly ScheduleConflictDto[];
  names: Names;
}) {
  const t = useTranslations('schedule.conflicts');
  const words = useConflictWords(names);
  if (conflicts.length === 0) return null;
  return (
    <NoticeBand
      tone="failed"
      title={t('title', { count: conflicts.length })}
      detail={conflicts.map(words).join(' ')}
    />
  );
}
