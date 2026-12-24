'use client';

import type { ReturnFocusTo } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { ConfirmDialog } from './confirm-dialog';

/** The order form's question before another vendor takes the lines with it. */
export function OrderFormAsks({
  lineCount,
  returnFocusTo,
  onYes,
  onClose,
}: {
  lineCount: number;
  returnFocusTo: ReturnFocusTo;
  onYes: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('procurement.orderForm');
  return (
    <ConfirmDialog
      title={t('vendorTitle')}
      intro={t('vendorIntro', { count: lineCount })}
      confirm={t('vendorConfirm')}
      returnFocusTo={returnFocusTo}
      onConfirm={onYes}
      onClose={onClose}
    />
  );
}
