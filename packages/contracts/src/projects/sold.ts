import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import { ProjectFlowSchema, ProjectStateSchema } from './enums';
import { ProjectStepPlaceDto } from './waiting';

/*
 * How the projects of the orders a person sold stand, for the call of their customer
 * (docs/runs/phase7/fu-seller-sees.md): four facts, and no more. Whoever reads the project itself
 * (`projects.read`) has its page.
 */

/**
 * What a project waits for, as its seller says it to the customer: the one rule of what a project
 * waits for (`projectWaiting()`), without the papers, the people and the reasons it names.
 */
export const SOLD_WAITING_KINDS = [
  'held',
  'subsidy_start',
  'our_papers',
  'customer_papers',
  'visit_to_arrange',
  'visit',
  'check',
  'goods',
  'electricity_company',
  'portal',
  'subsidy',
  'next_step',
] as const;
export const SoldWaitingSchema = z.enum(SOLD_WAITING_KINDS);
export type SoldWaiting = z.infer<typeof SoldWaitingSchema>;

/** The orders asked about: one order, or a customer's in one company. */
export const SoldOrdersInput = z.union([
  z.object({ entityId: EntityIdSchema, orderId: IdSchema }).strict(),
  z.object({ entityId: EntityIdSchema, accountId: IdSchema }).strict(),
]);
export type SoldOrdersInput = z.input<typeof SoldOrdersInput>;

export const SoldProjectDto = z
  .object({
    orderId: IdSchema,
    /** The order's number, which its seller reads; the project's own number is not told. */
    soNo: z.string(),
    /** The project's page, for a seller who is also named on it (`projects.read`); null otherwise. */
    projectId: IdSchema.nullable(),
    flow: ProjectFlowSchema,
    state: ProjectStateSchema,
    /** "Step 2 of 5: Installation"; null for a project that is finished or cancelled. */
    step: ProjectStepPlaceDto.nullable(),
    /** Null for a project that is finished or cancelled. */
    waitsFor: SoldWaitingSchema.nullable(),
    /** The day in India of the next visit that is confirmed. */
    nextVisitOn: z.iso.date().nullable(),
    /** The name of whoever runs the project; null while nobody is named. */
    manager: z.string().nullable(),
  })
  .strict();
export type SoldProjectDto = z.infer<typeof SoldProjectDto>;

export const SoldProjectsDto = z.object({ projects: z.array(SoldProjectDto) }).strict();
export type SoldProjectsDto = z.infer<typeof SoldProjectsDto>;
