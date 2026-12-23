'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ConfirmDialog } from './confirm-dialog';

/**
 * Asks before changes nobody has saved are thrown away (`useLeaveGuard`). In a file of its own, as
 * its words are a group of their own: only the parts of the app that guard a page are sent them.
 */
export function LeaveQuestion({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  const t = useTranslations('unsaved');
  const common = useTranslations('common');
  // Asked from many places, so what held focus is read as it opens. When that has gone, as a link
  // does with the phone's menu, the page's own content takes the keyboard's place, unless what was
  // left for has taken it already (My expenses' New claim, after Back to your claims).
  const [asker] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  return (
    <ConfirmDialog
      title={t('title')}
      submitLabel={t('leave')}
      cancelLabel={t('keep')}
      closeLabel={common('close')}
      danger
      returnFocusTo={() => [
        asker === document.body ? null : asker,
        document.activeElement === document.body ? document.getElementById('main-content') : null,
      ]}
      onConfirm={onLeave}
      onClose={onStay}
    >
      {t('body')}
    </ConfirmDialog>
  );
}
