'use client';

import type { InboxItemDto } from '@shakti/contracts';
import { toast } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { approveSuggestion, editSuggestion } from '../../actions/agents';
import type { CallsOfOne, InboxPress } from '../../screens/inbox';
import { momentValues } from '../date-time';
import { useOpenedFor } from '../screens/opened-for';
import { heldWith, type HeldAction } from '../screens/use-held';
import { settle } from '../screens/settle';
import { leaveIfSignedOut, type CommandFailure } from '../screens/use-command';
import { useInboxWords } from './inbox-words';

/** The calls that were refused, by item, each with its press, so it can be tried again. */
export type TurnedDown = Record<string, { press: HeldAction<InboxPress>; failure: CommandFailure }>;

/**
 * Several calls for one person added in one go (point 14 of the run file): the question lists them,
 * then each goes by the same command as alone, one after the other and with a key of its own, so a
 * second press adds none twice. The question took the place of the ten seconds, so there is no
 * Undo. Only calls to plan have this: what reaches a customer is always decided one by one.
 */
export function AddTogether({
  calls,
  pressOf,
  readAgain,
  onAnswered,
  onClose,
}: {
  calls: CallsOfOne;
  /** The press for one of them, with what the person changed in it. */
  pressOf: (item: InboxItemDto) => InboxPress;
  /** Reads a refused one as it is now; undefined when no answer came. */
  readAgain: (press: InboxPress) => Promise<'waits' | 'gone' | undefined>;
  onAnswered: (added: string[], turnedDown: TurnedDown) => void;
  onClose: () => void;
}) {
  const t = useTranslations('agentInbox.together');
  const words = useInboxWords();
  const openedFor = useOpenedFor();
  const [pending, setPending] = useState(false);
  // As they were when the question opened, whatever the list does meanwhile.
  const [presses] = useState<HeldAction<InboxPress>[]>(() =>
    calls.items.map((item) => ({
      input: pressOf(item),
      key: crypto.randomUUID(),
      openedFor,
      pressedAt: new Date(),
    })),
  );
  const count = presses.length;

  async function addAll() {
    if (pending) return;
    setPending(true);
    const added: string[] = [];
    const turnedDown: TurnedDown = {};
    for (const [at, press] of presses.entries()) {
      const { entityId, itemId, changes } = press.input;
      const ref = { entityId, itemId };
      const result = await settle(() =>
        changes === undefined
          ? approveSuggestion(ref, heldWith(press))
          : editSuggestion({ ...ref, changes }, heldWith(press)),
      );
      if (result.ok) added.push(itemId);
      else {
        leaveIfSignedOut(result.error);
        const { error, reference, field } = result;
        turnedDown[itemId] = { press, failure: { error, reference, field, attempt: at + 1 } };
      }
    }
    onAnswered(added, turnedDown);
    // A colleague may have answered one meanwhile, so each refused one is read again before
    // anything is said of it.
    const refused = Object.values(turnedDown);
    const stand = await Promise.all(refused.map((r) => readAgain(r.press.input)));
    const said = [t('added', { count: added.length })];
    for (const name of ['waits', 'gone', 'unsure'] as const) {
      const how = stand.filter((s) => (s ?? 'unsure') === name).length;
      if (how > 0) said.push(t(name, { count: how }));
    }
    if (refused.length === 0) toast.success(said.join(' '));
    else toast.error(said.join(' '));
  }

  return (
    <Question
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={t('title', { count })}
      detail={
        <span className="flex flex-col gap-3">
          <span>{t('detail')}</span>
          {calls.items.map((item, at) => {
            const changes = presses[at]?.input.changes;
            const value = (name: string) =>
              changes?.[name] ?? item.fields.find((f) => f.name === name)?.value;
            const title = value('title');
            const due = value('dueAt');
            const task =
              title === null || title === undefined || title === ''
                ? t('noNote', { customer: words.whom(item) })
                : `${words.whom(item)}: ${title}`;
            return (
              <span key={item.id} className="text-text block">
                {due === null || due === undefined || Number.isNaN(Date.parse(due))
                  ? task
                  : t.rich('at', { task, ...momentValues(due) })}
              </span>
            );
          })}
        </span>
      }
      confirmLabel={t('confirm', { count })}
      keepLabel={t('keep')}
      pending={pending}
      onConfirm={() => void addAll()}
      failed={t('failed')}
    />
  );
}
