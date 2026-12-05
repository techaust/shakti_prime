'use client';

import type { ExportReportInput } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { exportReport } from '../../actions/reports';
import { formatDate } from '../../screens/format';
import { varianceTable } from '../../screens/margins';
import { reportCsv } from '../../screens/reports';
import { FailureMessage } from '../screens/failure';
import { saveFile } from '../screens/save-file';
import { useCommand } from '../screens/use-command';
import { useVarianceWords } from './use-variance-words';

/**
 * Download file for job costs against budget (`reports.report.export`, RP1b point 5): asks the
 * server again for the report with the page's filters, through the audited download, and saves
 * its answer as a CSV file in the page's order and words, with FN6's totals as the last line. Over
 * its cap it is refused with the sentence saying to narrow it, never cut short.
 */
export function VarianceDownload({ input, title }: { input: ExportReportInput; title: string }) {
  const t = useTranslations('reports');
  const words = useVarianceWords();
  const download = useCommand(exportReport);

  function save() {
    download.run(input, (answer) => {
      if (answer.report !== 'job_cost_variance') return;
      saveFile(
        t('fileName', { report: title, from: formatDate(answer.from), to: formatDate(answer.to) }),
        reportCsv(varianceTable(answer, words)),
      );
      toast.success(t('downloaded'));
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <Button type="button" variant="secondary" pending={download.pending} onClick={save}>
        {t('download')}
      </Button>
      <FailureMessage failure={download.failure} />
    </div>
  );
}
