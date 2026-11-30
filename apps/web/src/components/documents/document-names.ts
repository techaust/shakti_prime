'use client';

import { useTranslations } from 'next-intl';
import { DOCUMENT_REQUIREMENT_KEYS, DOCUMENT_STEPS } from '../../screens/document-values';

const isOne = <T extends string>(list: readonly T[], value: string): value is T =>
  (list as readonly string[]).includes(value);

/** A step's and a requirement's names from the catalogue; both lists are closed, so none is missed. */
export function useDocumentNames() {
  const docs = useTranslations('documents');
  return {
    stepName: (key: string): string => (isOne(DOCUMENT_STEPS, key) ? docs(`step.${key}`) : ''),
    requirementName: (key: string): string =>
      isOne(DOCUMENT_REQUIREMENT_KEYS, key) ? docs(`requirement.${key}`) : '',
  };
}
