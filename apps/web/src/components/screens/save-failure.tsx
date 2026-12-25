'use client';

// Apart from `failure.tsx`, which every page of a form carries.
import { useTranslations } from 'next-intl';
import { useErrorWords } from '../../i18n/use-error-words';
import { FailureMessage } from './failure';
import { answerLost } from './settle';
import type { CommandFailure } from './use-command';

/**
 * A save whose answer never arrived (`answerLost()`): nobody knows whether it was saved, and every
 * try of a form carries its key, so the sentence also says that trying again never saves twice.
 */
function savedOrLost(failure: CommandFailure): CommandFailure {
  return answerLost(failure) ? { ...failure, error: 'answer_lost' } : failure;
}

/** `FailureMessage` for a save, which tells a lost connection apart. */
export function SaveFailure({ failure }: { failure: CommandFailure | undefined }) {
  return <FailureMessage failure={failure === undefined ? undefined : savedOrLost(failure)} />;
}

/**
 * The same sentence for a place that announces its own failure, such as a question (`Question`'s
 * `error`): an alert inside an alert is read out twice.
 */
export function FailureWords({ failure: answer }: { failure: CommandFailure }) {
  const failure = savedOrLost(answer);
  const words = useErrorWords(failure.sentence === undefined ? failure.error : undefined);
  const app = useTranslations('app');
  return (
    <span key={failure.attempt}>
      {failure.sentence ?? words(failure.error, { reference: failure.reference })}
      {failure.reference === undefined ? null : (
        <span className="block">{app('reference', { reference: failure.reference })}</span>
      )}
    </span>
  );
}
