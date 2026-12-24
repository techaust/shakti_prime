'use client';

import { useTranslations } from 'next-intl';
import { wordsOf } from '../../screens/words';
import {
  PRIVACY_KEPT_REASONS,
  PRIVACY_KEPT_RECORDS,
  PRIVACY_REQUEST_KINDS,
  PRIVACY_REQUEST_STATES,
  PRIVACY_SUBJECT_KINDS,
} from '../../screens/contract-values';

export function oneOf<T extends string>(values: readonly T[], value: string): value is T {
  return (values as readonly string[]).includes(value);
}

/** The words of a case's kind, person, state, and an erasure's kept records and reasons. */
export function usePrivacyText() {
  const t = useTranslations('privacy');
  return {
    kind: (k: string) => (oneOf(PRIVACY_REQUEST_KINDS, k) ? t(`kinds.${k}`) : wordsOf(k)),
    subject: (k: string) => (oneOf(PRIVACY_SUBJECT_KINDS, k) ? t(`subjects.${k}`) : wordsOf(k)),
    state: (s: string) => (oneOf(PRIVACY_REQUEST_STATES, s) ? t(`states.${s}`) : wordsOf(s)),
    kept: (r: string) => (oneOf(PRIVACY_KEPT_RECORDS, r) ? t(`kept.${r}`) : wordsOf(r)),
    why: (r: string) => (oneOf(PRIVACY_KEPT_REASONS, r) ? t(`why.${r}`) : wordsOf(r)),
  };
}
