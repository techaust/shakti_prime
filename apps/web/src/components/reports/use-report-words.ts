'use client';

import { useTranslations } from 'next-intl';
import { isOneOf } from '../../screens/customers';
import { REPORT_SEGMENTS, type ReportWords } from '../../screens/reports';
import { CUSTOMER_LOAN_STATES } from '../../screens/contract-values';
import { useStepName } from '../projects/use-step-name';
import { wordsOf } from '../../screens/audit';

/**
 * The words a report's table and file use, from the catalogue (`reports`, `loans`, `projects`,
 * `subsidy`).
 */
export function useReportWords(): ReportWords {
  const t = useTranslations('reports');
  const loans = useTranslations('loans');
  const subsidy = useTranslations('subsidy');
  const step = useStepName();
  return {
    heading: (column) => t(`columns.${column as 'leads'}`),
    groupName: (group) => t(`groups.${group}`),
    noneOf: (group) => t(`none.${group}`),
    segment: (segment) =>
      isOneOf(REPORT_SEGMENTS, segment) ? t(`segments.${segment}`) : wordsOf(segment),
    loanState: (state) =>
      isOneOf(CUSTOMER_LOAN_STATES, state) ? loans(`state.${state}`) : wordsOf(state),
    stage: (stage) => subsidy(`stages.${stage}`),
    gate: (gate) => subsidy(`gates.${gate}`),
    step,
    totals: t('totals'),
  };
}
