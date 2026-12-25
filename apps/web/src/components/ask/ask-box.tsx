'use client';

import { Button, Field, Textarea } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import type { Ref } from 'react';
import { FailureMessage } from '../screens/failure';
import type { CommandFailure } from '../screens/use-command';
import { QUESTION_MAX } from './ask-question';

/** The box a question is typed in. While one is being answered, the next can be typed there. */
export function AskBox({
  ref,
  label,
  question,
  onQuestion,
  asking,
  failure,
  onAsk,
}: {
  ref: Ref<HTMLTextAreaElement>;
  label: string;
  question: string;
  onQuestion: (question: string) => void;
  asking: boolean;
  failure: CommandFailure | undefined;
  onAsk: () => void;
}) {
  const t = useTranslations('ask.composer');
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onAsk();
      }}
      className="max-w-form flex flex-col gap-3"
    >
      <FailureMessage failure={failure} />
      <Field
        id="ask-question"
        label={label}
        {...(asking ? { helper: t('next') } : {})}
        actions={
          <Button type="submit" disabled={asking || question.trim() === ''}>
            {t('askButton')}
          </Button>
        }
      >
        <Textarea
          ref={ref}
          rows={2}
          className="block"
          maxLength={QUESTION_MAX}
          value={question}
          onChange={(event) => {
            onQuestion(event.target.value);
          }}
          onKeyDown={(event) => {
            // Enter asks, as in a chat; Shift and Enter begin a new line.
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            onAsk();
          }}
        />
      </Field>
    </form>
  );
}
