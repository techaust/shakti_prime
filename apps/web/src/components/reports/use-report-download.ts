'use client';

import type { ExportReportInput, ReportDto } from '@shakti/contracts';
import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { exportReport } from '../../actions/reports';
import type { ErrorKey } from '../../i18n/types';
import { saveFile } from '../screens/save-file';
import { useCommand } from '../screens/use-command';

/**
 * Saves a report as a file: asks the server for it again, through the audited download
 * (`reports.report.export`), and saves what `file` makes of the answer. It is pressed in the
 * page's header, or in the bar at a phone's foot, so what went wrong is said in a message beside
 * the page and not under the button. Over its limit a report is refused, never cut short.
 */
export function useReportDownload(
  file: (answer: ReportDto) => { name: string; text: string } | undefined,
) {
  const t = useTranslations('reports');
  const errors = useTranslations('errors');
  const app = useTranslations('app');
  const download = useCommand(exportReport);
  return {
    pending: download.pending,
    save: (input: ExportReportInput) => {
      download.run(
        input,
        (answer) => {
          const made = file(answer);
          if (made === undefined) return;
          saveFile(made.name, made.text);
          toast.success(t('downloaded'));
        },
        {
          onFailed: ({ error, reference }) => {
            toast.error(errors(error as ErrorKey), {
              ...(reference === undefined
                ? {}
                : { description: app('reference', { reference }) }),
            });
          },
        },
      );
    },
  };
}
