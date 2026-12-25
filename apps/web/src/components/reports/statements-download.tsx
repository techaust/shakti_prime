'use client';

import { Button, toast } from '@shakti/ui';
import { exportReport } from '../../actions/reports';
import { formatDate } from '../../screens/format';
import { statementsTable } from '../../screens/margins';
import { reportCsv } from '../../screens/reports';
import { useFailureText } from '../finance/use-failure-text';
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
export function StatementsDownload(props: StatementsDownloadProps) {
  const { save, pending } = useStatementsDownload(props);
  return (
    <Button type="button" variant="secondary" pending={pending} onClick={save}>
      {props.labels.download}
    </Button>
  );
}

export interface StatementsDownloadProps {
  entityId: number;
  month: string;
  labels: StatementsDownloadLabels;
}

/** The download itself, for the page's button and, on a phone, the same under More. */
export function useStatementsDownload({ entityId, month, labels }: StatementsDownloadProps) {
  const download = useCommand(exportReport);
  const failureText = useFailureText();

  function save() {
    download.run(
      { report: 'incentive_statements', entityId, filters: { month } },
      (answer) => {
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
      },
      {
        onFailed: (failure) => {
          toast.error(failureText(failure));
        },
      },
    );
  }

  return { save, pending: download.pending };
}
