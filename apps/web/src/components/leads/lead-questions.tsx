import type { LeadStageDto, OpportunityDto, OpportunityState } from '@shakti/contracts';
import type { ReturnFocusTo } from '@shakti/ui';

// The questions a person is asked about a lead, on the lead's page, in Converting and on the leads
// board (docs/runs/phase7/vs-leads.md, point 8). What each takes and answers stands here, so that
// both parts build on one list.

/**
 * What is asked: another stage, another person, a time to call back, Follow up later, closing the
 * lead as lost or as won, and opening a lost one again.
 */
export type LeadQuestion = 'move' | 'give' | 'callBack' | 'later' | 'lose' | 'win' | 'reopen';

/** The lead a question is about: what a lead's page holds, and what a card of the board can give. */
export interface AskedLead {
  entityId: number;
  opportunityId: string;
  customerName: string;
  state: OpportunityState;
  stageId: string;
  /** Who looks after it now, whom Give to someone else leaves out; null for nobody. */
  owner: { id: string } | null;
}

/** What was answered, once the server has taken it, for the sentence that says so. */
export type LeadAnswer =
  | { question: 'give'; lead: OpportunityDto; ownerName: string }
  | { question: 'callBack'; dueAt: string }
  | { question: Exclude<LeadQuestion, 'give' | 'callBack'>; lead: OpportunityDto };

/** One question, shown while it is mounted; closing it in any way without an answer cancels it. */
export interface LeadQuestionDialogProps {
  question: LeadQuestion;
  lead: AskedLead;
  /** The stages of the lead's pipeline: Move to another stage offers the open ones. */
  stages: readonly Pick<LeadStageDto, 'id' | 'name' | 'kind'>[];
  /** It opens from a menu entry that is gone when it closes, so the page says where focus goes. */
  returnFocusTo: ReturnFocusTo;
  onAnswered: (answer: LeadAnswer) => void;
  onCancel: () => void;
}
