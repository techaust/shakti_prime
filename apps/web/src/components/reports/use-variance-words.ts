'use client';

import { useTranslations } from 'next-intl';
import { isOneOf } from '../../screens/customers';
import type { VarianceWords } from '../../screens/margins';
import { REPORT_SEGMENTS } from '../../screens/reports';

/** The words the job-cost variance's table and file use (`reports.jobCostVariance`). */
export function useVarianceWords(): VarianceWords {
  const t = useTranslations('reports');
  return {
    heading: (column) => t(`jobCostVariance.columns.${column as 'order'}`),
    segment: (segment) =>
      isOneOf(REPORT_SEGMENTS, segment) ? t(`segments.${segment}`) : t('jobCostVariance.noSegment'),
    noEngineer: t('jobCostVariance.noEngineer'),
    hidden: t('jobCostVariance.hidden'),
    flag: (flag) => t(`jobCostVariance.flags.${flag}`),
    totals: t('jobCostVariance.totalsTitle'),
  };
}
