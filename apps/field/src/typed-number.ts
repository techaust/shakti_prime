import { commaProblem, withoutCommas } from '@shakti/contracts';
import { t } from './i18n';

/**
 * A number a person types on the phone, by the website's own rule for commas: 1,200 is twelve
 * hundred, and "6,5" is asked for again. The keyboard cannot decide it: `decimal-pad` only asks
 * for a keyboard with a decimal key, and React Native takes whatever the keyboard or a paste gives
 * (`InternalKeyListener` in its `ReactEditText`), a comma too.
 */
export function numberTyped(typed: string): number | undefined {
  const plain = withoutCommas(typed);
  if (plain === undefined || plain === '') return undefined;
  const value = Number(plain);
  return Number.isFinite(value) ? value : undefined;
}

/** How to write a number whose comma cannot be taken, or undefined when the comma is not wrong. */
export function commaWords(typed: string): string | undefined {
  const problem = commaProblem(typed);
  if (problem === undefined) return undefined;
  return problem.withPoint === undefined
    ? t('number.noCommas')
    : t('number.withPoint', { number: problem.withPoint });
}
