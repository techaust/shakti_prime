'use client';

import { useIsPhone } from '@shakti/ui';
import {
  useStatementsDownload,
  type StatementsDownloadProps,
} from '../reports/statements-download';
import { PageMore } from '../shell/page-more';

/**
 * More about a month that waits to be confirmed: the incentive rules and, on a phone, the month's
 * file, whose button would leave Confirm the month too little of the bar.
 */
export function IncentivesMore({
  label,
  rules,
  download,
}: {
  label: string;
  /** The words of the way to the rules. */
  rules: string;
  download: StatementsDownloadProps;
}) {
  const phone = useIsPhone();
  const { save } = useStatementsDownload(download);
  return (
    <PageMore
      label={label}
      items={[
        ...(phone ? [{ id: 'download', label: download.labels.download, onSelect: save }] : []),
        { id: 'rules', label: rules, href: '/hr/incentive-rules' },
      ]}
    />
  );
}
