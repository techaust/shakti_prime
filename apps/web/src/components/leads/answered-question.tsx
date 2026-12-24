'use client';

import { toast } from '@shakti/ui';
import type { ComponentProps } from 'react';
import { useNearTime } from '../calling/near-time';
import { useAnswerWords } from './answer-words';
import { LeadQuestionDialog } from './lead-questions';

/** A question of a lead's page, with the sentence that says what its answer did. */
export function AnsweredQuestion(props: ComponentProps<typeof LeadQuestionDialog>) {
  const words = useAnswerWords();
  const near = useNearTime();
  const { lead, stages, onAnswered } = props;
  return (
    <LeadQuestionDialog
      {...props}
      onAnswered={(answer) => {
        const stage =
          'lead' in answer ? (stages.find((s) => s.id === answer.lead.stageId)?.name ?? '') : '';
        toast.success(words(answer, lead, stage, near));
        onAnswered(answer);
      }}
    />
  );
}
