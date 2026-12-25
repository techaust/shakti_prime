'use client';

import type { StockCountReviewDto, StockCountState } from '@shakti/contracts';
import { toast, type ReturnFocusTo } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { getStockCountReview } from '../../../actions/stock-counts';
import { SaveFailure } from '../../screens/save-failure';
import { useQuery } from '../../screens/use-command';
import { CancelCountDialog } from './cancel-count-dialog';
import type { CountKey } from './count-tasks';

/**
 * Cancelling a count, from the press on. One that nobody had started when the page was read is read
 * again first: what is counted since would be lost unsaid.
 */
export function CancelCount({
  entityId,
  countId,
  state,
  returnFocusTo,
  onFailed,
  onClose,
}: CountKey & {
  state: StockCountState;
  returnFocusTo: ReturnFocusTo;
  /** Why it could not be read, for the page to say. */
  onFailed: (failure: ReactNode) => void;
  onClose: () => void;
}) {
  const t = useTranslations('inventory.counts');
  const router = useRouter();
  const [asks, setAsks] = useState(state !== 'open');
  const { load, failure } = useQuery<StockCountReviewDto>();
  const read = useEffectEvent(() => {
    if (asks) return;
    load(
      () => getStockCountReview(entityId, { countId }),
      ({ count }) => {
        if (count.state === 'open') {
          setAsks(true);
          return;
        }
        toast.error(t('cancelMovedOn'));
        onClose();
        router.refresh();
      },
    );
  });
  useEffect(() => {
    read();
  }, []);
  const notRead = useEffectEvent(() => {
    if (failure === undefined) return;
    onFailed(<SaveFailure failure={failure} />);
    onClose();
  });
  useEffect(() => {
    notRead();
  }, [failure]);
  return asks ? (
    <CancelCountDialog
      entityId={entityId}
      countId={countId}
      returnFocusTo={returnFocusTo}
      onClose={onClose}
      onCancelled={() => {
        router.refresh();
      }}
    />
  ) : null;
}
