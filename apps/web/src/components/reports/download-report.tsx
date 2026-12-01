'use client';

import type { ExportReportInput } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { exportReport } from '../../actions/reports';
import { formatDate } from '../../screens/format';
import { reportCsv, reportTable } from '../../screens/reports';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { useReportWords } from './use-report-words';

/** Saves text as a file in the person's downloads. */
export function saveFile(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Download file for a report of the library (`reports.report.export`): asks the server again for
 * the report with the page's filters, through the audited download, and saves its answer as a CSV
 * file in the page's order and words. A report with more rows than a file holds is refused with a
 * sentence saying to narrow it.
 */
export function DownloadReport({ input, title }: { input: ExportReportInput; title: string }) {
  const t = useTranslations('reports');
  const words = useReportWords();
  const download = useCommand(exportReport);

  function save() {
    download.run(input, (answer) => {
      if (answer.report === 'stock_valuation') return;
      saveFile(
        t('fileName', { report: title, from: formatDate(answer.from), to: formatDate(answer.to) }),
        reportCsv(reportTable(answer, words)),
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
