'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ConfirmDialog } from './confirm-dialog';

export interface LeaveWords {
  title: string;
  body: string;
  /** The button that keeps the person here, where "Keep editing" is not what it does. */
  stay?: string;
}

/**
 * Asks before changes nobody has saved are thrown away (`useLeaveGuard`). In a file of its own, as
 * its words are a group of their own: only the parts of the app that guard a page are sent them.
 */
export function LeaveQuestion({
  words,
  onStay,
  onLeave,
}: {
  /** What is lost, where it is something else than changes a form has not saved. */
  words?: LeaveWords | undefined;
  onStay: () => void;
  onLeave: () => void;
}) {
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
      title={words?.title ?? t('title')}
      submitLabel={t('leave')}
      cancelLabel={words?.stay ?? t('keep')}
      closeLabel={common('close')}
      danger
      returnFocusTo={() => [
        asker === document.body ? null : asker,
        document.activeElement === document.body ? document.getElementById('main-content') : null,
      ]}
      onConfirm={onLeave}
      onClose={onStay}
    >
      {words?.body ?? t('body')}
    </ConfirmDialog>
  );
}
