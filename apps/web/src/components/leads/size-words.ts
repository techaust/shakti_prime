'use client';

import type { LeadPageDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { formatCount } from '../../screens/format-count';

/** The size that fits, in words: "2.7 kWp", "5 HP"; nothing while the lead has none. */
export function useSizeWords(): (size: LeadPageDto['size']) => string | undefined {
  const t = useTranslations('leadPage.size');
  return (size) =>
    size === null
      ? undefined
      : size.kind === 'pump' && size.hp !== null
        ? t('hp', { hp: formatCount(size.hp) })
        : size.kwp === null
          ? undefined
          : t('kwp', { kwp: formatCount(size.kwp) });
}
