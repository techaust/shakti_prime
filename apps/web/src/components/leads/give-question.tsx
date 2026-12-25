'use client';

import type { LeadRowDto } from '@shakti/contracts';
import { toast, type ReturnFocusTo } from '@shakti/ui';
import { useNearTime } from '../calling/near-time';
import { useAnswerWords } from './answer-words';
import { LeadQuestionDialog } from './lead-questions';

/**
 * Gives a lead of the list to someone, with the sentence that says to whom. The list fetches it as
 * its button is pressed.
 */
export function GiveQuestion({
  lead,
  returnFocusTo,
  onGiven,
  onCancel,
}: {
  lead: LeadRowDto;
  returnFocusTo: ReturnFocusTo;
  onGiven: () => void;
  onCancel: () => void;
}) {
  const words = useAnswerWords();
  const near = useNearTime();
  return (
    <LeadQuestionDialog
      question="give"
      lead={{ ...lead, opportunityId: lead.id, stageId: '' }}
      stages={[]}
      returnFocusTo={returnFocusTo}
      onCancel={onCancel}
      onAnswered={(answer) => {
        toast.success(words(answer, lead, '', near));
        onGiven();
      }}
    />
  );
}
