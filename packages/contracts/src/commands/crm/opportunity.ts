import { z } from 'zod';
import { OpportunityLostReasonSchema, OpportunityNurtureReasonSchema } from '../../crm/enums';
import { EntityIdSchema, IdSchema } from '../../ids';

/**
 * The opportunity commands (docs/03-roadmap-appendix/backend-weeks-3-5.md §7.2). Each names the lead and the
 * company it belongs to, so the request is narrowed to that company and the caller acts with
 * their team there.
 */
const Lead = {
  entityId: EntityIdSchema,
  opportunityId: IdSchema,
};

/** The stage a lead stood at on the page it was moved from. */
export const LeadStageAsRead = z.object({ stageId: IdSchema });
export type LeadStageAsRead = z.infer<typeof LeadStageAsRead>;

/** `crm.opportunity.stage.move`: to another open stage of the lead's pipeline. */
export const MoveOpportunityStageInput = z
  .object({ ...Lead, stageId: IdSchema, seen: LeadStageAsRead.strict().optional() })
  .strict();
export type MoveOpportunityStageInput = z.infer<typeof MoveOpportunityStageInput>;

/** Whose lead it was on the page it was given away from; null for nobody's. */
export const LeadOwnerAsRead = z.object({ ownerId: IdSchema.nullable() });
export type LeadOwnerAsRead = z.infer<typeof LeadOwnerAsRead>;

/**
 * `crm.opportunity.assign`: to a person who works on leads in the lead's company. An assistant's
 * draft and a voice command have no page, so they leave `seen` out.
 */
export const AssignOpportunityInput = z
  .object({ ...Lead, ownerId: IdSchema, seen: LeadOwnerAsRead.strict().optional() })
  .strict();
export type AssignOpportunityInput = z.infer<typeof AssignOpportunityInput>;

/** `crm.opportunity.nurture`: parked on the nurture cadence, with the reason. */
export const NurtureOpportunityInput = z
  .object({ ...Lead, reasonCode: OpportunityNurtureReasonSchema })
  .strict();
export type NurtureOpportunityInput = z.infer<typeof NurtureOpportunityInput>;

/** `crm.opportunity.reopen`: a nurtured lead, or a lost one within the reopen window. */
export const ReopenOpportunityInput = z.object(Lead).strict();
export type ReopenOpportunityInput = z.infer<typeof ReopenOpportunityInput>;

/** `crm.opportunity.win`: needs an accepted quote or a confirmed order (Phase 1). */
export const WinOpportunityInput = z.object(Lead).strict();
export type WinOpportunityInput = z.infer<typeof WinOpportunityInput>;

/** `crm.opportunity.lose`: closed without a sale, with the reason. */
export const LoseOpportunityInput = z
  .object({ ...Lead, reasonCode: OpportunityLostReasonSchema })
  .strict();
export type LoseOpportunityInput = z.infer<typeof LoseOpportunityInput>;
