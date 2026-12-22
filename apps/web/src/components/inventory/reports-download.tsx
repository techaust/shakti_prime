'use client';

import type { ExportInventoryReportInput } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { exportInventoryReport } from '../../actions/inventory-reports';
import { reportCsv, reportTable, type ReportWords } from '../../screens/inventory-reports';
import { FailureMessage } from '../screens/failure';
import { saveFile } from '../screens/save-file';
import { useCommand } from '../screens/use-command';

/**
 * A stock report's Download file (H4, PRD RPT-02): asks the server for the whole report through
 * the audited `inventory.report.export`, under the person's own grants, and saves its answer as a
 * CSV file in the page's columns and words. More than 10,000 rows is refused with a sentence that
 * says to narrow the filters. Shown only to a holder of `reports.export`.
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
  const download = useCommand(exportInventoryReport);
  function save() {
    download.run(input, (answer) => {
      saveFile(fileName, reportCsv(reportTable(answer, words)));
      toast.success(done);
    });
  }
  return (
    <div className="flex flex-col gap-2">
      <Button type="button" variant="secondary" pending={download.pending} onClick={save}>
        {label}
      </Button>
      <FailureMessage failure={download.failure} />
    </div>
  );
}
