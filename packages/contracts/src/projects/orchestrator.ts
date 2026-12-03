import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import { ProposeSlotInput } from './schedule';

/*
 * AG2 Project Orchestrator (docs/03-roadmap-appendix/phase6.md §2 question 3, §5; BLUEPRINT §9.3
 * agent 5; PRD PRJ-04): on a project's events and a daily scan the agent proposes a visit for a
 * step waiting for one, asks for a step's missing documents, and raises a step that has run past
 * its days. Each is an action type named by the command it runs; a suggestion changes nothing
 * until a person confirms it.
 */

/** The Orchestrator's three action types, each the name of the command it runs. */
export const ORCHESTRATOR_ACTION_TYPES = {
  /** J5's visit, proposed only: a person confirms it on the board. */
  visit: 'projects.slot.propose',
  /** J7's request for a step's missing documents: people only, so it runs on a person's approval. */
  documents: 'documents.request.create',
  /** A step past its days, told to the project's owner. */
  sla: 'projects.sla.alert',
} as const;
export const ORCHESTRATOR_PROPOSAL_KINDS = ['visit', 'documents', 'sla'] as const;
export type OrchestratorProposalKind = (typeof ORCHESTRATOR_PROPOSAL_KINDS)[number];

/**
 * The Orchestrator's visit proposal: J5's `projects.slot.propose` without `overrideReason`, so an
 * agent's proposal can never save over a conflict (the command refuses an agent's override as
 * well). Its times come only from the slot finder; the command checks the conflicts again.
 */
export const OrchestratorVisitProposalInput = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    milestoneId: IdSchema,
    engineerId: IdSchema.nullable().default(null),
    crewId: IdSchema.nullable().default(null),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
  })
  .strict()
  .superRefine((visit, ctx) => {
    // The visit's own rules (one engineer or one crew, a start before its end), as J5 holds them.
    const checked = ProposeSlotInput.safeParse(visit);
    if (!checked.success) {
      for (const issue of checked.error.issues) {
        ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message });
      }
    }
  });
export type OrchestratorVisitProposalInput = z.input<typeof OrchestratorVisitProposalInput>;

/**
 * `projects.sla.alert`: the project's owner is told that the step has run past its days. Nothing
 * else is given: the command works out the lateness again from the records.
 */
export const SlaAlertInput = z
  .object({ entityId: EntityIdSchema, projectId: IdSchema, milestoneId: IdSchema })
  .strict();
export type SlaAlertInput = z.infer<typeof SlaAlertInput>;

/** Why a person marks a late step's alert Not needed: the step is not late, or it is in hand. */
export const SLA_DISMISS_REASONS = ['not_late', 'in_hand'] as const;
export const SlaDismissReasonSchema = z.enum(SLA_DISMISS_REASONS);
export type SlaDismissReason = z.infer<typeof SlaDismissReasonSchema>;

/** `projects.sla.dismiss`: the alert, by the person it was raised to or a writer of the company. */
export const SlaDismissInput = z
  .object({ entityId: EntityIdSchema, alertId: IdSchema, reason: SlaDismissReasonSchema })
  .strict();
export type SlaDismissInput = z.infer<typeof SlaDismissInput>;

/** One alert of a late step, as its commands answer it. Strict; no amount. */
export const SlaAlertDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    projectId: IdSchema,
    milestoneId: IdSchema,
    /** The project's owner when it was raised; null when it had none (its General Managers). */
    recipientId: IdSchema.nullable(),
    daysLate: z.number().int().min(1),
    createdAt: z.iso.datetime(),
    dismissedAt: z.iso.datetime().nullable(),
    dismissedBy: IdSchema.nullable(),
    dismissReason: SlaDismissReasonSchema.nullable(),
  })
  .strict();
export type SlaAlertDto = z.infer<typeof SlaAlertDto>;

