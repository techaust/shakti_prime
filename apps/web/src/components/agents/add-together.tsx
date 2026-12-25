'use client';

import type { InboxItemDto } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { approveSuggestion, editSuggestion } from '../../actions/agents';
import { callsToAddTogether, type CallsOfOne, type InboxPress } from '../../screens/inbox';
import { momentValues } from '../date-time';
import type { HeldAction } from '../screens/held-action';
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
  const [pending, setPending] = useState(false);
  // As they were when the question opened, whatever the list does meanwhile.
  const [presses] = useState<HeldAction<InboxPress>[]>(() =>
    calls.items.map((item) => ({
      input: pressOf(item),
      key: crypto.randomUUID(),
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
          ? approveSuggestion(ref, press.key)
          : editSuggestion({ ...ref, changes }, press.key),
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

/** A button for each person several of these calls are for, which opens the question above. */
export function TogetherButtons({
  items,
  onTogether,
}: {
  items: readonly InboxItemDto[];
  onTogether: (calls: CallsOfOne) => void;
}) {
  const t = useTranslations('agentInbox.together');
  const together = callsToAddTogether(items).map((calls) => ({
    calls,
    all: calls.items.length === items.length,
  }));
  const label = ({ calls, all }: { calls: CallsOfOne; all: boolean }) => {
    const size = calls.items.length;
    const { name } = calls;
    if (all || name === null) return size === 2 ? t('both') : t('all', { count: size });
    return size === 2 ? t('bothFor', { name }) : t('allFor', { count: size, name });
  };
  return (
    <>
      {together.map((one) => (
        <Button
          key={`${String(one.calls.items[0]?.entityId)}:${one.calls.personId}`}
          size="sm"
          variant="ghost"
          // A long name goes on to the next line rather than push the page sideways.
          className="-mx-2.5 h-auto min-h-8 min-w-0 shrink py-1 text-left whitespace-normal max-md:h-auto max-md:min-h-control-phone"
          onClick={() => {
            onTogether(one.calls);
          }}
        >
          {label(one)}
        </Button>
      ))}
    </>
  );
}
