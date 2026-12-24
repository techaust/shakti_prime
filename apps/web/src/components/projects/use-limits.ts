import type { ChecklistItem } from '@shakti/contracts';
import { useTranslations } from 'next-intl';

/** The limits of a number in a checklist, in words: "At most 5"; none for an answer without. */
export function useLimits(): (item: Pick<ChecklistItem, 'min' | 'max'>) => string | undefined {
  const t = useTranslations('projects.qc');
  return ({ min, max }) => {
    if (min !== null && max !== null) return t('range', { min, max });
    if (min !== null) return t('atLeast', { min });
    return max === null ? undefined : t('atMost', { max });
  };
}
