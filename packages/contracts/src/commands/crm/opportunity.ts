import { z } from 'zod';
import {
  ContactRoleSchema,
  OpportunityLostReasonSchema,
  OpportunityNurtureReasonSchema,
} from '../../crm/enums';
import { PhoneInputSchema } from '../../crm/phone';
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

/** `crm.opportunity.stage.move`: to another open stage of the lead's pipeline. */
export const MoveOpportunityStageInput = z.object({ ...Lead, stageId: IdSchema }).strict();
export type MoveOpportunityStageInput = z.infer<typeof MoveOpportunityStageInput>;

/** `crm.opportunity.assign`: to a person who works on leads in the lead's company. */
export const AssignOpportunityInput = z.object({ ...Lead, ownerId: IdSchema }).strict();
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

/** Who a new person is to the customer; the customer's Owner is changed on the customer's page. */
export const LeadPersonRoleSchema = ContactRoleSchema.exclude(['owner']);
export type LeadPersonRole = z.infer<typeof LeadPersonRoleSchema>;

/** The longest reason kept for who asked. */
export const LEAD_PERSON_REASON_MAX = 500;

/** What "Who asked?" showed when it opened: whom the lead named, null for nobody. */
export const LeadPersonSeenSchema = z.object({
  askedBy: z.object({ id: IdSchema, name: z.string() }).nullable(),
});
export type LeadPersonSeen = z.infer<typeof LeadPersonSeenSchema>;

/**
 * `crm.lead.person.set`: who asked on the lead, said by the person who works it. One of the
 * customer's people, with their number when they have none, or a new person of the customer; and
 * why, kept on the lead's history.
 */
export const SetLeadPersonInput = z
  .object({
    ...Lead,
    person: z.discriminatedUnion('kind', [
      z
        .object({
          kind: z.literal('known'),
          contactId: IdSchema,
          /** Their first number, for a person who has none. */
          phone: PhoneInputSchema.optional(),
        })
        .strict(),
      z
        .object({
          kind: z.literal('new'),
          name: z.string().trim().min(2).max(120),
          role: LeadPersonRoleSchema,
          phone: PhoneInputSchema.optional(),
        })
        .strict(),
    ]),
    reason: z.string().trim().min(3).max(LEAD_PERSON_REASON_MAX),
    seen: LeadPersonSeenSchema,
  })
  .strict();
export type SetLeadPersonInput = z.infer<typeof SetLeadPersonInput>;

/** The person the lead names now, and how many WhatsApp messages on their way were not sent. */
export const LeadPersonSetDto = z
  .object({
    ...Lead,
    contactId: IdSchema,
    notSent: z.number().int().nonnegative(),
  })
  .strict();
export type LeadPersonSetDto = z.infer<typeof LeadPersonSetDto>;

/** `crm.lead.person.choices`: the people "Who asked?" offers for a lead. */
export const LeadPeopleInput = z.object(Lead).strict();
export type LeadPeopleInput = z.infer<typeof LeadPeopleInput>;

export const LeadPeopleDto = z
  .object({
    /** Whom the lead names now; null when nobody. */
    contactId: IdSchema.nullable(),
    people: z.array(
      z
        .object({
          id: IdSchema,
          name: z.string(),
          role: ContactRoleSchema,
          /** The last four digits of the main number; null for a person who has none. */
          phoneLast4: z.string().nullable(),
        })
        .strict(),
    ),
  })
  .strict();
export type LeadPeopleDto = z.infer<typeof LeadPeopleDto>;
