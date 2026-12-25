import type { ScoreRuleDto } from '@shakti/contracts';
import { useFormatter, useTranslations } from 'next-intl';
import { ruleDraft } from '../../screens/pipeline-settings';

/** A score rule as one line of "A lead that …": "is in Jaipur or Dausa", "asks for 5 HP or more". */
export function useScoreSentence(
  sources: readonly { code: string; name: string }[],
): (rule: ScoreRuleDto) => string {
  const t = useTranslations('pipelineSettings');
  const lines = useTranslations('activity.values.segment');
  const format = useFormatter();
  const either = (names: readonly string[]) => format.list([...names], { type: 'disjunction' });
  return (rule) => {
    const d = ruleDraft(rule);
    const range = d.min !== '' && d.max !== '' ? 'both' : d.min !== '' ? 'min' : 'max';
    const values = { min: d.min, max: d.max };
    switch (d.factor) {
      case 'source':
        return t('scoreLine.source', {
          names: either(
            d.sourceCodes.map((code) => sources.find((s) => s.code === code)?.name ?? code),
          ),
        });
      case 'segment':
        return t('scoreLine.segment', { names: either(d.segments.map((s) => lines(s))) });
      case 'district':
        return t('scoreLine.district', { names: either(d.districts.split(', ')) });
      case 'system_size':
        return t(`scoreLine.size.${range}`, {
          ...values,
          unit: d.unit === 'kw' ? t('unitKw') : t('unitHp'),
        });
      case 'age_days':
        return t(`scoreLine.age.${range}`, values);
    }
  };
}
