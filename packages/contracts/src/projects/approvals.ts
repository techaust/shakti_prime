import { z } from 'zod';
import { DocumentReviewReasonSchema } from '../documents/collection';
import { DocumentKindSchema, DocumentRequirementKeySchema } from '../documents/index';
import { EntityIdSchema, IdSchema } from '../ids';
import { StepKeySchema } from './projects';
import { SubsidyGateKeySchema } from './subsidy';

/*
 * Papers and approvals (`/projects/approvals`, docs/runs/phase7/vs-visits.md, points 11 to 13): the
 * one queue, across the companies chosen, of what a person of the company does about papers,
 * approvals and checks, and of what waits for somebody else.
 */

/** *For you to do* and *Waiting for others*. */
export const ApprovalsSideSchema = z.enum(['todo', 'waiting']);
export type ApprovalsSide = z.infer<typeof ApprovalsSideSchema>;

/** The queue's filter of kinds: approvals, papers, or checks of a step. */
export const ApprovalsGroupSchema = z.enum(['approval', 'paper', 'check']);
export type ApprovalsGroup = z.infer<typeof ApprovalsGroupSchema>;

/** The most rows of one page of the queue. */
export const APPROVALS_PAGE = 50;

const QueueFilters = {
  group: ApprovalsGroupSchema.optional(),
  /** One of the companies chosen; every one of them when it is not given. */
  entityId: EntityIdSchema.optional(),
  /** A customer, a number or a village. */
  q: z.string().trim().min(2).max(100).optional(),
};

export const ApprovalsQueueInput = z
  .object({
    side: ApprovalsSideSchema.default('todo'),
    ...QueueFilters,
    cursor: z.string().max(200).optional(),
    limit: z.number().int().min(1).max(APPROVALS_PAGE).default(APPROVALS_PAGE),
  })
  .strict();
export type ApprovalsQueueInput = z.input<typeof ApprovalsQueueInput>;

const RowBase = {
  /** The approval, the paper taken in, the check, or the ask. */
  id: IdSchema,
  entityId: EntityIdSchema,
  projectId: IdSchema,
  projectNo: z.string(),
  /** Read through `app.project_customers()`; null only for a customer since anonymised. */
  customerName: z.string().nullable(),
  village: z.string().nullable(),
  /** Since when it has waited: the queue's order. */
  since: z.iso.datetime(),
};

/**
 * A row of the queue. `action` is what the reader does about it, named as a project's band names it
 * (`ProjectWaitingActionSchema`), and null when somebody else must; `own` says that the reader sent
 * the approval or filled in the check, which is why.
 */
export const ApprovalsRowDto = z.discriminatedUnion('kind', [
  z
    .object({
      ...RowBase,
      kind: z.literal('approval_returned'),
      action: z.literal('put_right'),
      gate: SubsidyGateKeySchema,
      /** Why it was sent back, in the person's words. */
      reason: z.string().nullable(),
    })
    .strict(),
  z
    .object({
      ...RowBase,
      kind: z.literal('approval_to_send'),
      action: z.literal('send'),
      gate: SubsidyGateKeySchema,
    })
    .strict(),
  z
    .object({
      ...RowBase,
      kind: z.literal('with_authority'),
      action: z.literal('record_answer').nullable(),
      gate: SubsidyGateKeySchema,
      own: z.boolean(),
      by: z.string().nullable(),
      /** The day the papers were handed in, when it was given. */
      handedInOn: z.iso.date().nullable(),
    })
    .strict(),
  z
    .object({
      ...RowBase,
      kind: z.literal('paper_to_check'),
      /** Null for an identity or bank paper the reader may not open, and for another's customer. */
      action: z.literal('file_papers').nullable(),
      suggestedKind: DocumentKindSchema.nullable(),
      reviewReason: DocumentReviewReasonSchema.nullable(),
      senderIsCustomer: z.boolean(),
      sensitive: z.boolean(),
    })
    .strict(),
  z
    .object({
      ...RowBase,
      kind: z.literal('check_to_sign'),
      action: z.literal('sign_off').nullable(),
      stepKey: StepKeySchema,
      stepTitle: z.string().nullable(),
      own: z.boolean(),
      by: z.string().nullable(),
    })
    .strict(),
  z
    .object({
      ...RowBase,
      kind: z.literal('customer_asked'),
      /** Ask again, from the day after the last ask in India. */
      action: z.literal('ask').nullable(),
      stepKey: StepKeySchema,
      stepTitle: z.string().nullable(),
      /** The step's papers not filed yet that the customer gives (`PAPER_GIVERS`). */
      papers: z.array(DocumentRequirementKeySchema).min(1),
      /** Those not filed yet that somebody else gives, which an ask leaves out. */
      leftOut: z.array(DocumentRequirementKeySchema),
    })
    .strict(),
]);
export type ApprovalsRowDto = z.infer<typeof ApprovalsRowDto>;
export type ApprovalsKind = ApprovalsRowDto['kind'];

export const ApprovalsQueueDto = z
  .object({
    rows: z.array(ApprovalsRowDto),
    nextCursor: z.string().nullable(),
    /** The two tabs' counts, under the same filters as the rows. */
    counts: z.object({ todo: z.number().int().min(0), waiting: z.number().int().min(0) }).strict(),
  })
  .strict();
export type ApprovalsQueueDto = z.infer<typeof ApprovalsQueueDto>;

/** One paper to check, with the queue's filters it was opened under, which its next one keeps. */
export const PaperToCheckInput = z
  .object({
    entityId: EntityIdSchema,
    intakeId: IdSchema,
    /** The queue was narrowed to this paper's company. */
    companyOnly: z.boolean().default(false),
    q: QueueFilters.q,
  })
  .strict();
export type PaperToCheckInput = z.input<typeof PaperToCheckInput>;

/** A paper beside its form. The copy itself is opened by `documents.intake.view`, which records it. */
export const PaperToCheckDto = z
  .object({
    intakeId: IdSchema,
    entityId: EntityIdSchema,
    projectId: IdSchema,
    projectNo: z.string(),
    customerName: z.string().nullable(),
    village: z.string().nullable(),
    receivedAt: z.iso.datetime(),
    suggestedKind: DocumentKindSchema.nullable(),
    confidence: z.number().min(0).max(1).nullable(),
    reviewReason: DocumentReviewReasonSchema.nullable(),
    senderIsCustomer: z.boolean(),
    sensitive: z.boolean(),
    /** The step the customer was asked for, and the papers that ask named. */
    stepKey: StepKeySchema,
    askedFor: z.array(DocumentRequirementKeySchema),
    /** The papers the project's current step still needs: their kinds are offered first. */
    needed: z.array(DocumentRequirementKeySchema),
    /** What each of those takes in this company, so a kind of paper goes where it is accepted. */
    accepts: z.array(
      z
        .object({
          requirementKey: DocumentRequirementKeySchema,
          kinds: z.array(DocumentKindSchema),
        })
        .strict(),
    ),
    /**
     * False for an identity or bank paper the reader may not open, file or reject. A kind of that
     * sort is filed only with the same right (`mayFileSensitive`).
     */
    mayFile: z.boolean(),
    mayFileSensitive: z.boolean(),
    /** The paper to open once this one is filed or rejected; null after the last. */
    next: z.object({ intakeId: IdSchema, entityId: EntityIdSchema }).strict().nullable(),
    /** The papers left for the reader to check, this one among them. */
    left: z.number().int().min(0),
  })
  .strict();
export type PaperToCheckDto = z.infer<typeof PaperToCheckDto>;
