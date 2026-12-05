'use client';

import { Button, toast } from '@shakti/ui';
import { exportReport } from '../../actions/reports';
import { formatDate } from '../../screens/format';
import { statementsTable } from '../../screens/margins';
import { reportCsv } from '../../screens/reports';
import { FailureMessage } from '../screens/failure';
import { saveFile } from '../screens/save-file';
import { useCommand } from '../screens/use-command';

/** The words of the download, read on the server from `reports` (HR › Incentives loads none). */
export interface StatementsDownloadLabels {
  download: string;
  downloaded: string;
  fileName: string;
  headings: Record<string, string>;
  kinds: { person: string; partner: string };
  unnamed: string;
}

/**
 * Download file for a closed month's incentive statements (`reports.report.export`, RP1b point 6),
 * in HR › Incentives' page actions: asks the server again for the month's payees through the
 * audited download and saves them as a CSV file, a line per payee as HR3 lists them. The file
 * carries names and amounts, never a phone; over its cap it is refused, never cut short.
 */
export function StatementsDownload({
  entityId,
  month,
  labels,
}: {
  entityId: number;
  month: string;
  labels: StatementsDownloadLabels;
}) {
  const download = useCommand(exportReport);

  function save() {
    download.run({ report: 'incentive_statements', entityId, filters: { month } }, (answer) => {
      if (answer.report !== 'incentive_statements') return;
      saveFile(
        labels.fileName,
        reportCsv(
          statementsTable(answer, {
            heading: (column) => labels.headings[column] ?? column,
            kind: (kind) => labels.kinds[kind],
            unnamed: labels.unnamed,
            date: formatDate,
          }),
        ),
      );
      toast.success(labels.downloaded);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <Button type="button" variant="secondary" pending={download.pending} onClick={save}>
        {labels.download}
      </Button>
      <FailureMessage failure={download.failure} />
    </div>
  );
}
