'use client';

import type { AgeingKind } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { DownloadIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { exportAgeing } from '../../actions/collections';
import { ageingCsv } from '../../screens/collections';
import { formatCount, formatDate } from '../../screens/format';
import { useCommand } from '../screens/use-command';
import { saveCsv } from './save-csv';
import { useFailureText } from './use-failure-text';

/**
 * Download the list (`reports.export`): the server is asked again through the audited export, and
 * its answer is saved as a file with a column for each age: everyone who owes, of the kind chosen,
 * whatever tab or search the page is on, which the word after it says.
 */
export function PaymentsDueDownload({ entityId, kind }: { entityId: number; kind: AgeingKind }) {
  const t = useTranslations('collections.ageing');
  const failureText = useFailureText();
  const download = useCommand(exportAgeing);

  function save() {
    download.run(
      { entityId, kind },
      (answer) => {
        const [first, second, third] = answer.bucketDays;
        const csv = ageingCsv(answer, {
          customer: t('columns.customer'),
          kind: t('columns.kind'),
          buckets: [
            t('bucket.first', { to: first }),
            t('bucket.middle', { from: first + 1, to: second }),
            t('bucket.middle', { from: second + 1, to: third }),
            t('bucket.beyond', { from: third }),
          ],
          total: t('columns.total'),
          kindOf: (dealer) => (dealer ? t('kindOf.dealer') : t('kindOf.customer')),
          hidden: t('hidden'),
          totals: t('totals'),
        });
        saveCsv(t('fileName', { date: formatDate(answer.asOf) }), csv);
        toast.success(
          answer.truncated
            ? t('downloadedPart', { count: formatCount(answer.rows.length) })
            : t('downloaded', { kind }),
        );
      },
      {
        onFailed: (failure) => {
          toast.error(failureText(failure));
        },
      },
    );
  }

  return (
    <Button type="button" variant="secondary" pending={download.pending} onClick={save}>
      <DownloadIcon aria-hidden />
      {t('download')}
    </Button>
  );
}
