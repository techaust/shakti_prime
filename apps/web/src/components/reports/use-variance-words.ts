'use client';

import { useTranslations } from 'next-intl';
import { isOneOf } from '../../screens/customers';
import type { VarianceWords } from '../../screens/margins';
import { REPORT_SEGMENTS } from '../../screens/reports';

/** The words the job-cost variance's table and file use (`reports.jobCostVariance`). */
export function useVarianceWords(): VarianceWords {
  const t = useTranslations('reports');
  const jobs = useTranslations('reports.jobCostVariance');
  return {
    heading: (column) => jobs(`columns.${column as 'order'}`),
    segment: (segment) =>
      isOneOf(REPORT_SEGMENTS, segment) ? t(`segments.${segment}`) : jobs('noSegment'),
    noEngineer: jobs('noEngineer'),
    hidden: jobs('hidden'),
    flag: (flag) => jobs(`flags.${flag}`),
    totals: jobs('totalsTitle'),
  };
}
