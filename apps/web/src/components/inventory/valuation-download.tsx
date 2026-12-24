'use client';

import { Button, toast } from '@shakti/ui';
import { DownloadIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { exportReport } from '../../actions/reports';
import { formatDate } from '../../screens/format';
import { valuationCsv } from '../../screens/reports';
import { useCatalogueText } from '../catalogue/use-spec-text';
import { FailureMessage } from '../screens/failure';
import { saveFile } from '../screens/save-file';
import { useCommand } from '../screens/use-command';

/**
 * Download file for the stock valuation (RP1a point 4.7): asks the server again through the
 * audited download (`reports.report.export`, which reads `readStockValuation` under the caller's
 * `finance.cost.read`) and saves its answer as a CSV file in the screen's order.
 */
export function ValuationDownload({ entityId, asOf }: { entityId: number; asOf: string }) {
  const t = useTranslations('inventory.valuation');
  const catalogue = useCatalogueText();
  const download = useCommand(exportReport);

  function save() {
    download.run({ report: 'stock_valuation', entityId, filters: { asOf } }, (answer) => {
      if (answer.report !== 'stock_valuation') return;
      saveFile(
        t('fileName', { date: formatDate(answer.asOf) }),
        valuationCsv(answer, {
          hub: t('columns.hub'),
          category: t('columns.category'),
          qty: t('columns.qty'),
          avgCost: t('columns.avgCost'),
          value: t('columns.value'),
          categoryName: (category) => catalogue.category(category),
          totals: t('allTotal'),
        }),
      );
      toast.success(t('downloaded'));
    });
  }

  return (
    <div className="flex flex-col gap-2 max-md:[&>button]:w-full">
      <Button type="button" variant="secondary" pending={download.pending} onClick={save}>
        <DownloadIcon aria-hidden />
        {t('download')}
      </Button>
      <FailureMessage failure={download.failure} />
    </div>
  );
}
