'use client';

import type { ExportReportInput } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { DownloadIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { formatDate } from '../../screens/format';
import { varianceTable } from '../../screens/margins';
import { reportCsv } from '../../screens/reports';
import { useReportDownload } from './use-report-download';
import { useVarianceWords } from './use-variance-words';

/**
 * Download file for job costs against budget (RP1b point 5): every job of the days with every
 * column, or the jobs added up as the page shows them, with the totals as the last line.
 */
export function VarianceDownload({ input, title }: { input: ExportReportInput; title: string }) {
  const t = useTranslations('reports');
  const words = useVarianceWords();
  const { pending, save } = useReportDownload((answer) =>
    answer.report === 'job_cost_variance'
      ? {
          name: t('fileName', {
            report: title,
            from: formatDate(answer.from),
            to: formatDate(answer.to),
          }),
          text: reportCsv(varianceTable(answer, words)),
        }
      : undefined,
  );
  return (
    <Button
      variant="secondary"
      pending={pending}
      onClick={() => {
        save(input);
      }}
    >
      <DownloadIcon aria-hidden />
      {t('download')}
    </Button>
  );
}
