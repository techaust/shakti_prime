import { commaProblem } from '@shakti/ui/number-value';
import { useTranslations } from 'next-intl';

/**
 * How to write a number whose comma cannot be taken, or undefined when the comma is not what is
 * wrong with it: "1,2" is asked for as 1.2. Of something counted in whole pieces no point is
 * asked for. Said once the number is to be saved, never while it is typed.
 */
export function useCommaWords(): (typed: string, whole?: boolean) => string | undefined {
  const t = useTranslations('common.number');
  return (typed, whole = false) => {
    const problem = commaProblem(typed);
    if (problem === undefined) return undefined;
    return problem.withPoint === undefined || whole
      ? t('noCommas')
      : t('withPoint', { number: problem.withPoint });
  };
}
