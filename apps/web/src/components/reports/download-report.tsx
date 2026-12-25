'use client';

import type { ExportReportInput } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { DownloadIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { formatDate } from '../../screens/format';
import { isPeriodAnswer, reportCsv, reportTable } from '../../screens/reports';
import { PageMore } from '../shell/page-more';
import { useReportDownload } from './use-report-download';
import { useReportWords } from './use-report-words';

/** A report's file in the page's order and words, named by the report and its days. */
function usePeriodReportFile(title: string) {
  const t = useTranslations('reports');
  const words = useReportWords();
  return useReportDownload((answer) =>
    isPeriodAnswer(answer)
      ? {
          name: t('fileName', {
            report: title,
            from: formatDate(answer.from),
            to: formatDate(answer.to),
          }),
          text: reportCsv(reportTable(answer, words)),
        }
      : undefined,
  );
}

/** Download file for a report of the library, with the days and the choices on the page. */
export function DownloadReport({ input, title }: { input: ExportReportInput; title: string }) {
  const t = useTranslations('reports');
  const { pending, save } = usePeriodReportFile(title);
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

/**
 * The second file of "Where leads and orders come from", under More: the orders and their value by
 * source and campaign together, which the page's own file, one tab at a time, does not hold.
 */
export function OrdersByCampaignDownload({
  input,
  label,
  item,
}: {
  input: Extract<ExportReportInput, { report: 'ad_roi' }>;
  /** The More button's name. */
  label: string;
  /** What the file holds, as the menu's line and the file's name. */
  item: string;
}) {
  const { save } = usePeriodReportFile(item);
  return (
    <PageMore
      label={label}
      items={[
        {
          id: 'orders-by-campaign',
          label: item,
          icon: <DownloadIcon aria-hidden />,
          onSelect: () => {
            save(input);
          },
        },
      ]}
    />
  );
}
