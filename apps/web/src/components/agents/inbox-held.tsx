'use client';

import type { InboxItemDto } from '@shakti/contracts';
import { HeldNotice } from '@shakti/ui/held-notice';
import { useTranslations } from 'next-intl';
import { groupOf, kindOf, type InboxPress } from '../../screens/inbox';
import { HOLD_MS, type Hold } from '../screens/use-held';

/** The answer that waits its ten seconds: what happens when they are up, and Undo. */
export function InboxHeld({
  hold,
  item,
  onUndo,
}: {
  hold: Hold<InboxPress>;
  /** The item the answer is about. */
  item: InboxItemDto | undefined;
  onUndo: () => void;
}) {
  const t = useTranslations('agentInbox');
  const text = (seconds: number): string => {
    if (hold.held === null) return '';
    const { decision } = hold.held.input;
    if (decision === 'dismiss') return t('item.goesAway', { seconds });
    const kind = item === undefined ? 'other' : kindOf(groupOf(item));
    return t(`kinds.${kind}.${decision === 'approve' ? 'goes' : 'stays'}`, { seconds });
  };
  return (
    <HeldNotice
      held={hold.held}
      endsAt={hold.endsAt}
      seconds={HOLD_MS / 1000}
      pauseProps={hold.pauseProps}
      text={text}
      hint={t('held.hint')}
      keyHint={t('held.key')}
      undoLabel={t('held.undo')}
      onUndo={onUndo}
    />
  );
}
