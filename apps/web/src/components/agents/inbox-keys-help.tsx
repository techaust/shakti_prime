'use client';

import { useTranslations } from 'next-intl';
import { KeysFold } from '../assistants/keys-fold';

const KEYS = [
  ['next', 'J', 'K'],
  ['carryOut', 'A'],
  ['leave', 'R', 'D'],
  ['toChange', 'E'],
  ['toOpen', 'O'],
  ['toUndo', 'U'],
] as const;

/** The keys of the Agent Inbox, folded away under its list. */
export function KeysHelp() {
  const t = useTranslations('agentInbox.keys');
  return (
    <KeysFold
      title={t('heading')}
      keys={KEYS.map(([name, ...keys]) => ({ says: t(name), keys }))}
    />
  );
}
