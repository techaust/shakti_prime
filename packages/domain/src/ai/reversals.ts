import type { Requirement } from '../command/define-command';

// The action types an agent may run on its own, and how a person undoes each (AU1,
// docs/03-roadmap-appendix/phase6.md §5, question 5 (a)). An action type runs under Automatic only
// when it is named here: what its command made (`resultKey`, a key of the command's answer) is
// kept on the executed action, and the person's command that undoes it (`reversedBy`) records the
// undo, which demotes the action type in that company at once (`agents.reversal.note`). Plain data,
// with no command imported, so the commands that undo can name it without a cycle;
// `action-types.test.ts` holds each entry to its commands.

export interface Reversal {
  /** The key of the command's answer that names what it made or changed. */
  resultKey: 'id' | 'opportunityId';
  /** The person's command that undoes it. */
  reversedBy: string;
  /** What `reversedBy` itself needs at its narrowest, which the reversal note asks for too. */
  requirement: Requirement;
}

export const REVERSALS: Readonly<Record<string, Reversal>> = {
  // A follow-up or callback: the person cancels the task.
  'crm.task.create': {
    resultKey: 'id',
    reversedBy: 'crm.task.cancel',
    requirement: { permission: 'crm.lead.write', minScope: 'own' },
  },
  // The facts of a lead: the person corrects a fact the agent set.
  'crm.lead.qualification.set': {
    resultKey: 'opportunityId',
    reversedBy: 'crm.lead.qualification.set',
    requirement: { permission: 'crm.lead.write', minScope: 'own' },
  },
  // Who takes a new lead: the person gives the lead to someone else.
  'crm.opportunity.assign': {
    resultKey: 'id',
    reversedBy: 'crm.opportunity.assign',
    requirement: { permission: 'crm.lead.assign', minScope: 'own' },
  },
  // Two leads put forward as one enquiry: the person dismisses the card.
  'crm.duplicate.suggest': {
    resultKey: 'id',
    reversedBy: 'crm.duplicate.dismiss',
    requirement: { permission: 'crm.lead.merge', minScope: 'team' },
  },
  // --- AG2 the Project Orchestrator --------------------------------------------------------------
  // A visit it proposed: a person cancels it while it is still proposed (once a person confirms
  // it, the visit is theirs, and `app.agent_note_reversal()` counts no later cancel).
  'projects.slot.propose': {
    resultKey: 'id',
    reversedBy: 'projects.slot.cancel',
    requirement: { permission: 'projects.schedule.write', minScope: 'entity' },
  },
  // The alert of a late step: the person told says that it was not late (`not_late` alone).
  'projects.sla.alert': {
    resultKey: 'id',
    reversedBy: 'projects.sla.dismiss',
    requirement: { permission: 'projects.write', minScope: 'own' },
  },
  // --- End of AG2 --------------------------------------------------------------------------------
  // AG1: a draft quote the Sizing & Quote agent made: the person withdraws it.
  'sales.quote.create': {
    resultKey: 'id',
    reversedBy: 'sales.quote.withdraw',
    requirement: { permission: 'sales.quote.send', minScope: 'own' },
  },
};

/** How a person undoes an action type, when it may run on its own. */
export function reversalOf(actionType: string): Reversal | undefined {
  return Object.hasOwn(REVERSALS, actionType) ? REVERSALS[actionType] : undefined;
}
