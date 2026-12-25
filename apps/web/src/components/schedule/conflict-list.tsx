import type { ScheduleConflictDto } from '@shakti/contracts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import { isClash } from '../../screens/schedule';
import { useConflictWords, type Names } from './use-conflict-words';

/** The clashes of a time, or of the people who join a crew, each in a sentence. */
export function ConflictList({
  conflicts,
  before,
  names,
  of = 'visit',
}: {
  conflicts: readonly ScheduleConflictDto[];
  /** Those shown before the save was refused: any other is said to be new. */
  before?: readonly ScheduleConflictDto[] | undefined;
  names: Names;
  of?: 'visit' | 'crew';
}) {
  const t = useTranslations(of === 'crew' ? 'schedule.crews.clashes' : 'schedule.conflicts');
  const said = useConflictWords(names, of)(conflicts, before);
  if (conflicts.length === 0) return null;
  // Nobody is booked twice: it is only that somebody left, or cannot sign in yet.
  const going = conflicts.every(({ kind }) => kind === 'cannot_go' || kind === 'no_sign_in');
  if (!conflicts.some(isClash)) {
    return (
      <WaitBand
        tone="others"
        title={t('askedTitle')}
        detail={said.join(' ')}
        who={t('askedNext')}
      />
    );
  }
  return (
    <NoticeBand
      tone="failed"
      title={going ? t('notGoing') : t('title', { count: said.length })}
      detail={said.join(' ')}
    />
  );
}
