'use client';

import type { InboxItemDto } from '@shakti/contracts';
import type { ReturnFocusTo } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { dueFromLocal } from '../../screens/customers';
import { boxesOf, groupOf, kindOf, type InboxDecision, type InboxDraft } from '../../screens/inbox';
import { DateTime } from '../date-time';
import { DecisionDialog } from '../screens/decision-dialog';
import { ItemFacts } from './inbox-item';
import { useInboxWords } from './inbox-words';
import { WroteAgain } from './wrote-again';

/** What a deciding key asks: the act in its own words, what follows, and what it is about. */
export function InboxQuestion({
  item,
  decision,
  draft,
  returnFocusTo,
  onConfirm,
  onClose,
}: {
  item: InboxItemDto;
  decision: InboxDecision;
  draft: InboxDraft | undefined;
  returnFocusTo: ReturnFocusTo;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('agentInbox');
  const kind = kindOf(groupOf(item));
  const act =
    decision === 'dismiss'
      ? t('item.notNeeded')
      : t(`kinds.${kind}.${decision === 'approve' ? 'approve' : 'reject'}`);
  return (
    <DecisionDialog
      question={{
        title: t('ask.title', { act }),
        intro:
          decision === 'approve'
            ? t(`kinds.${kind}.happens`)
            : t(decision === 'complete' ? 'ask.done' : 'ask.leaves'),
        confirm: act,
      }}
      returnFocusTo={returnFocusTo}
      onConfirm={onConfirm}
      onClose={onClose}
    >
      <Asked item={item} draft={draft} />
    </DecisionDialog>
  );
}

/** What the question tells an item by: whom it is about, and the words that would go. */
function Asked({ item, draft }: { item: InboxItemDto; draft: InboxDraft | undefined }) {
  const words = useInboxWords();
  const body = item.fields.find((f) => f.name === 'body' || f.name === 'title');
  const typed = body === undefined ? null : (draft?.[body.name] ?? body.value);
  const times = boxesOf(item).flatMap(({ kind, name, value }) => {
    const local = draft?.[name];
    const at = local === undefined ? value : dueFromLocal(local);
    return kind === 'date_time' && at != null ? [{ name, at }] : [];
  });
  return (
    <>
      <p className="font-medium">{words.whom(item)}</p>
      {typed === null || typed === '' ? null : (
        <p className="break-words whitespace-pre-line">{typed}</p>
      )}
      {times.length === 0 ? null : (
        <p className="flex flex-wrap gap-x-4">
          {times.map(({ name, at }) => (
            <DateTime key={name} value={at} />
          ))}
        </p>
      )}
      <WroteAgain item={item} live newTab />
      <ItemFacts item={item} />
    </>
  );
}
