'use client';

import type { OrderPaperDto } from '@shakti/contracts';
import { Button, EmptyState, StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import { formatDate } from '../../screens/format';
import { useOpenFile } from '../files/use-open-file';
import { FailureMessage } from '../screens/failure';

/** The papers an order has, each opened in a tab of its own; none is made here. */
export function OrderPapers({ papers }: { papers: readonly OrderPaperDto[] }) {
  const t = useTranslations('orders.papers');
  const file = useOpenFile();
  if (papers.length === 0) {
    return <EmptyState title={t('emptyTitle')} message={t('emptyDetail')} />;
  }
  return (
    <div className="flex flex-col gap-3">
      <FailureMessage failure={file.failure} />
      <PlainTable
        caption={t('caption')}
        columns={[
          {
            id: 'paper',
            header: t('columns.paper'),
            primary: true,
            cell: (paper) => (
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{t(`kinds.${paper.kind}`)}</span>
                {paper.cancelled ? <StatusBadge>{t('cancelled')}</StatusBadge> : null}
              </span>
            ),
          },
          { id: 'number', header: t('columns.number'), numeric: true, cell: (paper) => paper.no },
          {
            id: 'day',
            header: t('columns.day'),
            numeric: true,
            cell: (paper) => formatDate(paper.at),
          },
        ]}
        rows={papers}
        rowKey={(paper) => paper.fileId}
        actions={{
          label: t('columns.open'),
          cell: (paper) => (
            <Button
              variant="secondary"
              size="sm"
              aria-label={t('openNamed', { paper: t(`kinds.${paper.kind}`), number: paper.no })}
              onClick={() => {
                file.open(paper.fileId);
              }}
            >
              {t('open')}
            </Button>
          ),
        }}
      />
    </div>
  );
}
