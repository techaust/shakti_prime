import type { LeftSignInDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { formatDate } from '../../screens/format';
import { leftFacts, leftStep } from '../../screens/leaving';

/**
 * What is said of somebody who left and can still sign in: on Home and among the people who need
 * somebody (`LeftSignIns`), and on their own page. The reader's own line says who to ask.
 */
export function useLeftWords(
  companies: Readonly<Record<number, string>>,
  selfId: string,
): {
  title: (person: LeftSignInDto) => string;
  detail: (person: LeftSignInDto) => string;
} {
  const t = useTranslations('leaving.signIns');
  return {
    title: (person) => {
      const { leftOn } = leftFacts(person, companies);
      if (person.takenOff) return t('takenOffTitle', { name: person.name });
      return leftOn === null
        ? t('titleNoDay', { name: person.name })
        : t('title', { name: person.name, date: formatDate(leftOn) });
    },
    detail: (person) => {
      if (leftStep(person, selfId) === 'another_executive') return t('own');
      const { leftOn, where } = leftFacts(person, companies);
      if (person.takenOff) {
        return leftOn === null ? t('takenOffNoDay') : t('takenOff', { date: formatDate(leftOn) });
      }
      return person.onStaffElsewhere ? t('elsewhere', { where }) : t('hasRole', { where });
    },
  };
}
