'use client';

import { useTranslations } from 'next-intl';
import { useErrorWords } from '../../i18n/use-error-words';
import type { CommandFailure } from '../screens/use-command';

/**
 * A refusal about one of the serial numbers scanned, with that number before its sentence: among
 * twelve on the shelf the person must know which one. Any other failure stays as it is. Undefined
 * while the sentence may still come, as everywhere.
 */
export function useSerialFailure(failure: CommandFailure | undefined): CommandFailure | undefined {
  const serial = failure?.serialNo;
  const words = useErrorWords(serial === undefined ? undefined : failure?.error);
  const t = useTranslations('inventory.shelf');
  if (failure === undefined || serial === undefined) return failure;
  const sentence = words(failure.error, { reference: failure.reference });
  if (sentence === undefined) return undefined;
  return { ...failure, sentence: t('aboutSerial', { serial, sentence }) };
}
