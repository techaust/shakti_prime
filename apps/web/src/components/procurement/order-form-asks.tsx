'use client';

import type { ReturnFocusTo } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { ConfirmDialog } from './confirm-dialog';

/** The order form's questions before typed work is lost: another vendor, or leaving the page. */
export function OrderFormAsks({
  kind,
  lineCount,
  returnFocusTo,
  onYes,
  onClose,
}: {
  kind: 'vendor' | 'leave';
  lineCount: number;
  returnFocusTo: ReturnFocusTo;
  onYes: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('procurement.orderForm');
  return (
    <ConfirmDialog
      title={t(kind === 'vendor' ? 'vendorTitle' : 'leaveTitle')}
      intro={kind === 'vendor' ? t('vendorIntro', { count: lineCount }) : t('leaveIntro')}
      confirm={t(kind === 'vendor' ? 'vendorConfirm' : 'leaveConfirm')}
      returnFocusTo={returnFocusTo}
      onConfirm={onYes}
      onClose={onClose}
    />
  );
}
