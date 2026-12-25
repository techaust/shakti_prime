'use client';

import type { LeadPageDto } from '@shakti/contracts';
import { toast, type ReturnFocusTo } from '@shakti/ui';
import { useState } from 'react';
import { useNearTime } from '../calling/near-time';
import { useAnswerWords } from './answer-words';
import { LeadQuestionDialog, type LeadQuestion } from './lead-questions';
import { StopCallsDialog } from './stop-calls';

/** What a person can choose under More about a lead, each asked first. */
export type LeadAsk = LeadQuestion | 'stopCalls';

/**
 * A question of a lead's page, with the sentence that says what its answer did. The page fetches it
 * as one is chosen. A customer who asked for no more calls leads to closing the lead as lost.
 */
export function AnsweredQuestion({
  question,
  lead,
  returnFocusTo,
  onAnswered,
  onCancel,
}: {
  question: LeadAsk;
  lead: LeadPageDto;
  returnFocusTo: ReturnFocusTo;
  /** The server has taken an answer; `over` when nothing more is asked after it. */
  onAnswered: (question: LeadAsk, over: boolean) => void;
  onCancel: () => void;
}) {
  const [asks, setAsks] = useState(question);
  const words = useAnswerWords();
  const near = useNearTime();
  if (asks === 'stopCalls') {
    return (
      <StopCallsDialog
        lead={lead}
        returnFocusTo={returnFocusTo}
        onClose={onCancel}
        onStopped={() => {
          // Nobody may call them, so a lead left as it is would only stand in the list as due.
          const goesOn = lead.state === 'open' || lead.state === 'nurture';
          if (goesOn) setAsks('lose');
          onAnswered('stopCalls', !goesOn);
        }}
        onLose={() => {
          setAsks('lose');
        }}
      />
    );
  }
  return (
    <LeadQuestionDialog
      question={asks}
      lead={lead}
      stages={lead.stages}
      returnFocusTo={returnFocusTo}
      onCancel={onCancel}
      onAnswered={(answer) => {
        const stage =
          'lead' in answer
            ? (lead.stages.find((s) => s.id === answer.lead.stageId)?.name ?? '')
            : '';
        toast.success(words(answer, lead, stage, near));
        onAnswered(answer.question, true);
      }}
    />
  );
}
