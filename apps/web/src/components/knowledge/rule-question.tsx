'use client';

import type {
  PlaybookDirectiveAsRead,
  PlaybookDirectiveDto,
  PlaybookPairAsRead,
  PlaybookWordsAsRead,
} from '@shakti/contracts';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import type { ComponentProps, ReactNode } from 'react';
import { apart } from '../assistants/apart';
import { FailureMessage } from '../screens/failure';
import { useAsRead } from '../screens/use-as-read';
import type { CommandFailure } from '../screens/use-command';
import type { RuleAct } from './rule-pane';
import { pairRead, stateRead, usePairWords, useRuleWords, wordsRead } from './rule-words';

/** The most letters a reason holds (`PlaybookNoteSchema`). */
const NOTE_MAX = 300;

/** What is being asked, about the rule it was asked for. */
export type AskedOfRule = Exclude<RuleAct, { kind: 'edit' }> & { rule: PlaybookDirectiveDto };
type Settling = Extract<AskedOfRule, { kind: 'settle' }>;
type OfTheRule = Exclude<AskedOfRule, { kind: 'settle' }>;

/** The answer, with the reason and what the person had read when they gave it. */
export type RuleAnswer =
  | { kind: 'approve'; seen: PlaybookWordsAsRead }
  | { kind: 'retire'; reason: string; seen: PlaybookDirectiveAsRead }
  | (Pick<Settling, 'kind' | 'checkId' | 'resolution'> & {
      note: string;
      seen: PlaybookPairAsRead;
    });

interface AskProps<Asked extends AskedOfRule> {
  asked: Asked;
  pending: boolean;
  /** Why the last try was refused. */
  failure: CommandFailure | undefined;
  onAnswer: (answer: RuleAnswer) => void;
  onClose: () => void;
}

/**
 * The question before a rule is approved or retired, or a clash settled; the last two say why. The
 * words it was opened on go with the answer, of both rules where two were judged: somebody may word
 * a rule anew meanwhile, and nobody puts words in force, or out of it, that they did not read.
 */
export function RuleQuestion({ asked, ...rest }: AskProps<AskedOfRule>) {
  return asked.kind === 'settle' ? (
    <SettleClash asked={asked} {...rest} />
  ) : (
    <DecideRule asked={asked} {...rest} />
  );
}

function DecideRule({ asked, failure, onAnswer, ...rest }: AskProps<OfTheRule>) {
  const t = useTranslations('playbook');
  const words = useRuleWords();
  const { seen, changed, otherFailure } = useAsRead(
    { ...wordsRead(asked.rule), ...stateRead(asked.rule) },
    failure,
    words,
  );
  const { title } = seen;
  const shown = { rule: asked.rule, changed, failure: otherFailure, ...rest };
  if (asked.kind === 'approve') {
    return (
      <Asked
        {...shown}
        title={t('approve.title')}
        detail={t.rich('approve.detail', { title, ...apart })}
        confirmLabel={t('approve.approveButton')}
        keepLabel={t('approve.notYet')}
        onConfirm={() => {
          onAnswer({ kind: 'approve', seen: wordsRead(seen) });
        }}
      />
    );
  }
  const draft = seen.state === 'draft';
  return (
    <Asked
      {...shown}
      title={t('retire.title')}
      detail={t.rich(draft ? 'retire.draftDetail' : 'retire.detail', { title, ...apart })}
      confirmLabel={t('retire.openButton')}
      keepLabel={t('retire.keepIt')}
      serious
      why={[t(draft ? 'retire.whyDraft' : 'retire.why'), t('retire.whyMissing')]}
      onConfirm={(reason) => {
        onAnswer({ kind: 'retire', reason, seen });
      }}
    />
  );
}

function SettleClash({ asked, failure, onAnswer, ...rest }: AskProps<Settling>) {
  const t = useTranslations('playbook');
  const words = usePairWords();
  const { checkId, resolution } = asked;
  const { seen, changed, otherFailure } = useAsRead(
    pairRead(asked.rule, asked.other),
    failure,
    words,
  );
  const both = resolution === 'not_a_conflict';
  return (
    <Asked
      rule={asked.rule}
      changed={changed}
      failure={otherFailure}
      {...rest}
      title={t(both ? 'bothHold.title' : 'retireOther.title')}
      detail={t.rich(both ? 'bothHold.detail' : 'retireOther.detail', {
        title: seen.otherTitle,
        ...apart,
      })}
      confirmLabel={t(both ? 'bothHold.confirm' : 'retireOther.confirm')}
      keepLabel={t(both ? 'bothHold.keepIt' : 'retireOther.keepIt')}
      serious={!both}
      why={[
        t(both ? 'bothHold.why' : 'retireOther.why'),
        t(both ? 'bothHold.whyMissing' : 'retire.whyMissing'),
      ]}
      onConfirm={(note) => {
        onAnswer({ kind: 'settle', checkId, resolution, note, seen });
      }}
    />
  );
}

/** One of the questions, as the kit draws it. */
function Asked({
  rule,
  failure,
  why,
  onClose,
  ...question
}: {
  rule: PlaybookDirectiveDto;
  failure: CommandFailure | undefined;
  /** The box for the reason: its name, and what is said when it is empty. */
  why?: readonly [label: string, missing: string];
  detail: ReactNode;
  onClose: () => void;
} & Pick<
  ComponentProps<typeof Question>,
  'title' | 'confirmLabel' | 'keepLabel' | 'serious' | 'pending' | 'changed' | 'onConfirm'
>) {
  const t = useTranslations('playbook');
  return (
    <Question
      {...question}
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      {...(why === undefined
        ? {}
        : { reason: { label: why[0], required: true, maxLength: NOTE_MAX, missingText: why[1] } })}
      failed={t('questionFailed')}
      // Opened from More, whose item has gone by then: the rule itself takes the focus.
      returnFocusTo={() => [
        [...document.querySelectorAll<HTMLElement>('section[aria-label]')].find(
          (section) => section.getAttribute('aria-label') === rule.title,
        ),
      ]}
      error={failure === undefined ? undefined : <FailureMessage failure={failure} />}
    />
  );
}
