'use client';

import type { ExportInventoryReportInput } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { DownloadIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { exportInventoryReport } from '../../actions/inventory-reports';
import { useSayError } from '../../i18n/use-error-words';
import { reportCsv, reportTable, type ReportWords } from '../../screens/inventory-reports';
import { saveFile } from '../screens/save-file';
import { useCommand } from '../screens/use-command';

/**
 * A stock report's Download file (H4, PRD RPT-02): asks the server for the whole report through
 * the audited `inventory.report.export`, under the person's own grants, and saves its answer as a
 * CSV file in the page's columns and words. More than 10,000 rows is refused with a sentence that
 * says to narrow the filters, in a message beside the page, since the button is in its header.
 * Shown only to a holder of `reports.export`.
 */
export function InventoryReportDownload({
  input,
  words,
  fileName,
  label,
  done,
}: {
  input: ExportInventoryReportInput;
  words: ReportWords;
  fileName: string;
  label: string;
  done: string;
}) {
  const sayError = useSayError();
  const app = useTranslations('app');
  const download = useCommand(exportInventoryReport);
  function save() {
    download.run(
      input,
      (answer) => {
        saveFile(fileName, reportCsv(reportTable(answer, words)));
        toast.success(done);
      },
      {
        onFailed: ({ error, reference }) => {
          toast.error(sayError(error, reference), {
            ...(reference === undefined ? {} : { description: app('reference', { reference }) }),
          });
        },
      },
    );
  }
  return (
    <Button variant="secondary" pending={download.pending} onClick={save}>
      <DownloadIcon aria-hidden />
      {label}
    </Button>
  );
}
