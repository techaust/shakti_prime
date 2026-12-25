'use client';

import type { PlaybookDirectiveAsRead, PlaybookDirectiveDto } from '@shakti/contracts';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { apart } from '../assistants/apart';
import { FailureMessage } from '../screens/failure';
import { useAsRead } from '../screens/use-as-read';
import type { CommandFailure } from '../screens/use-command';
import { stateRead, useRuleWords, wordsRead } from './rule-words';
import type { RuleAct } from './rule-pane';

/** The most letters a reason holds (`PlaybookNoteSchema`). */
const NOTE_MAX = 300;

/** What is being asked, about the rule it was asked for. */
export type AskedOfRule = Exclude<RuleAct, { kind: 'edit' }> & { rule: PlaybookDirectiveDto };

/**
 * The question before a rule is approved or retired, or a clash settled; the last two say why. The
 * words it was opened on go with the answer: somebody may word the rule anew meanwhile, and nobody
 * puts words in force that they did not read.
 */
export function RuleQuestion({
  asked,
  pending,
  failure,
  onAnswer,
  onClose,
}: {
  asked: AskedOfRule;
  pending: boolean;
  /** Why the last try was refused. */
  failure: CommandFailure | undefined;
  onAnswer: (note: string, seen: PlaybookDirectiveAsRead) => void;
  onClose: () => void;
}) {
  const t = useTranslations('playbook');
  const words = useRuleWords();
  const { seen, changed, otherFailure } = useAsRead(
    { ...wordsRead(asked.rule), ...stateRead(asked.rule) },
    failure,
    words,
  );
  const { title } = seen;
  const why = (label: string, missingText: string) => ({
    label,
    required: true,
    maxLength: NOTE_MAX,
    missingText,
  });
  const said = () => {
    if (asked.kind === 'approve') {
      return {
        title: t('approve.title'),
        detail: t.rich('approve.detail', { title, ...apart }),
        confirmLabel: t('approve.approveButton'),
        keepLabel: t('approve.notYet'),
      };
    }
    if (asked.kind === 'retire') {
      const draft = seen.state === 'draft';
      return {
        title: t('retire.title'),
        detail: t.rich(draft ? 'retire.draftDetail' : 'retire.detail', { title, ...apart }),
        confirmLabel: t('retire.openButton'),
        keepLabel: t('retire.keepIt'),
        serious: true,
        reason: why(t(draft ? 'retire.whyDraft' : 'retire.why'), t('retire.whyMissing')),
      };
    }
    const both = asked.resolution === 'not_a_conflict';
    return {
      title: t(both ? 'bothHold.title' : 'retireOther.title'),
      detail: t.rich(both ? 'bothHold.detail' : 'retireOther.detail', {
        title: asked.otherTitle,
        ...apart,
      }),
      confirmLabel: t(both ? 'bothHold.confirm' : 'retireOther.confirm'),
      keepLabel: t(both ? 'bothHold.keepIt' : 'retireOther.keepIt'),
      serious: !both,
      reason: why(
        t(both ? 'bothHold.why' : 'retireOther.why'),
        t(both ? 'bothHold.whyMissing' : 'retire.whyMissing'),
      ),
    };
  };
  return (
    <Question
      {...said()}
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      failed={t('questionFailed')}
      // Opened from More, whose item has gone by then: the rule itself takes the focus.
      returnFocusTo={() => [
        [...document.querySelectorAll<HTMLElement>('section[aria-label]')].find(
          (section) => section.getAttribute('aria-label') === asked.rule.title,
        ),
      ]}
      pending={pending}
      changed={changed}
      error={otherFailure === undefined ? undefined : <FailureMessage failure={otherFailure} />}
      onConfirm={(note) => {
        onAnswer(note, seen);
      }}
    />
  );
}
