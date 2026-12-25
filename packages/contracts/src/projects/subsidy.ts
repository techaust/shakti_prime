import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import { DocumentRequirementKeySchema } from '../documents/index';
import { SeenVisitsSchema } from './projects';

/*
 * J4 PM Surya Ghar and subsidy gates (docs/03-roadmap-appendix/phase4.md §7.1, PRD PRJ-02): a
 * PM Surya Ghar project's application, its stages (the `project_surya_ghar` machine) and its gates
 * (the `subsidy_gate` machine), with the commands' inputs and the strict DTOs they answer. The
 * portal's and the DISCOM's numbers, statuses and dates are typed by hand (question 3 (a)).
 */

/** `subsidy_applications.state`: the stages of BLUEPRINT §8.5, in order, and the two ends. */
export const SUBSIDY_STAGES = [
  'survey',
  'load_enhancement',
  'portal_registration',
  'feasibility',
  'agreement',
  'material',
  'installation',
  'qc',
  'net_metering',
  'dbt_tracking',
  'completed',
  'cancelled',
] as const;
export const SubsidyStageSchema = z.enum(SUBSIDY_STAGES);
export type SubsidyStage = z.infer<typeof SubsidyStageSchema>;

/**
 * `schedule_slots.subsidy_stage`: the stages with work at the site, each open to a visit: the
 * survey, the installation, the quality check and the net meter with its joint inspection. The
 * others are papers and approvals.
 */
export const SUBSIDY_VISIT_STAGES = [
  'survey',
  'installation',
  'qc',
  'net_metering',
] as const satisfies readonly SubsidyStage[];
export const SubsidyVisitStageSchema = z.enum(SUBSIDY_VISIT_STAGES);
export type SubsidyVisitStage = z.infer<typeof SubsidyVisitStageSchema>;

/**
 * The stages that wait for the portal's or the DISCOM's approval, each with one gate
 * (`subsidy_gates.gate`), in order. A gate's documents are its stage's requirements (J3).
 */
export const SUBSIDY_GATE_KEYS = ['portal_registration', 'feasibility', 'net_metering'] as const;
export const SubsidyGateKeySchema = z.enum(SUBSIDY_GATE_KEYS);
export type SubsidyGateKey = z.infer<typeof SubsidyGateKeySchema>;

/** `subsidy_gates.state`. */
export const SubsidyGateStateSchema = z.enum(['pending', 'submitted', 'approved', 'rejected']);
export type SubsidyGateState = z.infer<typeof SubsidyGateStateSchema>;

/** `subsidy_gate_events.event`: the moves a gate's history keeps. */
export const SubsidyGateEventKindSchema = z.enum(['submit', 'resubmit', 'approve', 'reject']);
export type SubsidyGateEventKind = z.infer<typeof SubsidyGateEventKindSchema>;

/** A sanctioned load in kW, up to two decimals, above zero (`numeric(8, 2)`). */
export const SanctionedLoadKwSchema = z
  .string()
  .trim()
  .regex(/^\d{1,6}(\.\d{1,2})?$/)
  .refine((v) => Number(v) > 0, { error: 'above zero' });
export type SanctionedLoadKw = z.infer<typeof SanctionedLoadKwSchema>;

/** A reference typed from the portal or the bill: letters, digits and `-`, `/`, no spaces. */
const ReferenceSchema = (max: number) =>
  z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9][A-Za-z0-9/-]*$/)
    .max(max);

/** Why, in the person's words. */
export const SubsidyReasonSchema = z.string().trim().min(3).max(300);

/** A PM Surya Ghar project of a company: open its flow, or move it by one stage. */
export const SubsidyProjectInput = z
  .object({ entityId: EntityIdSchema, projectId: IdSchema })
  .strict();
export type SubsidyProjectInput = z.input<typeof SubsidyProjectInput>;

/** `projects.subsidy.cancel`: the flow and its project end, with the reason. */
export const CancelSubsidyInput = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    reason: SubsidyReasonSchema,
    seenVisits: SeenVisitsSchema,
  })
  .strict();
export type CancelSubsidyInput = z.input<typeof CancelSubsidyInput>;

/** `projects.subsidy.credit`: the DBT subsidy reached the customer on this day. */
export const CreditSubsidyInput = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    creditedOn: z.iso.date(),
    seenVisits: SeenVisitsSchema,
  })
  .strict();
export type CreditSubsidyInput = z.input<typeof CreditSubsidyInput>;

/**
 * What the portal and bill details said when their form was opened: the save is refused when any of
 * them is another by now (`subsidy_details_changed`).
 */
export const SubsidyDetailsShown = z
  .object({
    portalApplicationNo: ReferenceSchema(40).nullable(),
    consumerNo: ReferenceSchema(30).nullable(),
    discom: z.string().nullable(),
    sanctionedLoadKw: z.string().nullable(),
    loadEnhancementRequired: z.boolean(),
    registeredOn: z.iso.date().nullable(),
    feasibilityApprovedOn: z.iso.date().nullable(),
    netMeterInstalledOn: z.iso.date().nullable(),
    inspectedOn: z.iso.date().nullable(),
  })
  .strict();
export type SubsidyDetailsShown = z.infer<typeof SubsidyDetailsShown>;

/**
 * `projects.subsidy.application.update`: what the portal, the bill and the DISCOM say, as typed
 * by hand; every field is written as given (null clears it). The load increase is decided at the
 * survey; the sanctioned load cannot change once feasibility is approved. `shown` is what the form
 * was opened on, so what another person saved meanwhile is never put back.
 */
export const UpdateSubsidyApplicationInput = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    portalApplicationNo: ReferenceSchema(40).nullable(),
    consumerNo: ReferenceSchema(30).nullable(),
    discom: z.string().trim().min(1).max(80).nullable(),
    sanctionedLoadKw: SanctionedLoadKwSchema.nullable(),
    loadEnhancementRequired: z.boolean(),
    registeredOn: z.iso.date().nullable(),
    feasibilityApprovedOn: z.iso.date().nullable(),
    netMeterInstalledOn: z.iso.date().nullable(),
    inspectedOn: z.iso.date().nullable(),
    shown: SubsidyDetailsShown,
  })
  .strict();
export type UpdateSubsidyApplicationInput = z.input<typeof UpdateSubsidyApplicationInput>;

/**
 * `projects.subsidy.gate.submit`, `.resubmit`: a gate of a company goes to the portal or the
 * DISCOM, with the day its papers were handed in when it is given (not after today in India).
 */
export const SubsidyGateInput = z
  .object({ entityId: EntityIdSchema, gateId: IdSchema, handedInOn: z.iso.date().optional() })
  .strict();
export type SubsidyGateInput = z.input<typeof SubsidyGateInput>;

/** Which sending of a gate's papers the page showed: they can be returned, changed and sent again. */
export const SubsidyGateAsRead = z.object({ submittedAt: z.iso.datetime().nullable() });
export type SubsidyGateAsRead = z.infer<typeof SubsidyGateAsRead>;

/**
 * `projects.subsidy.gate.approve`: the portal's or the DISCOM's approval, with the day it was given
 * and, for feasibility, the load it allows, both kept on the application in the same change. The
 * load must be the one the gate was sent with: it is frozen while the answer is awaited. `seen` is
 * the sending whose papers were read.
 */
export const ApproveSubsidyGateInput = z
  .object({
    entityId: EntityIdSchema,
    gateId: IdSchema,
    answeredOn: z.iso.date().optional(),
    sanctionedLoadKw: SanctionedLoadKwSchema.optional(),
    seen: SubsidyGateAsRead.strict().optional(),
  })
  .strict();
export type ApproveSubsidyGateInput = z.input<typeof ApproveSubsidyGateInput>;

/** `projects.subsidy_gate.reject`: the portal or the DISCOM returned the gate, with its reason. */
export const RejectSubsidyGateInput = z
  .object({ entityId: EntityIdSchema, gateId: IdSchema, reason: SubsidyReasonSchema })
  .strict();
export type RejectSubsidyGateInput = z.input<typeof RejectSubsidyGateInput>;

/** One move in a gate's history. Strict. */
export const SubsidyGateEventDto = z
  .object({
    id: IdSchema,
    gateId: IdSchema,
    event: SubsidyGateEventKindSchema,
    fromState: SubsidyGateStateSchema,
    toState: SubsidyGateStateSchema,
    /** A rejection's reason; null for every other move. */
    reason: z.string().nullable(),
    actorId: IdSchema,
    at: z.iso.datetime(),
  })
  .strict();
export type SubsidyGateEventDto = z.infer<typeof SubsidyGateEventDto>;

/** A gate with its documents still missing and its history, oldest first. Strict. */
export const SubsidyGateDto = z
  .object({
    id: IdSchema,
    gate: SubsidyGateKeySchema,
    position: z.number().int().min(1),
    state: SubsidyGateStateSchema,
    stateChangedAt: z.iso.datetime(),
    submittedAt: z.iso.datetime().nullable(),
    submittedBy: IdSchema.nullable(),
    /** The day the last submission's papers were handed in, when it was given. */
    handedInOn: z.iso.date().nullable(),
    decidedAt: z.iso.datetime().nullable(),
    decidedBy: IdSchema.nullable(),
    rejectionReason: z.string().nullable(),
    /** The stage's mandatory requirements with no filed document (`app.project_missing_documents()`). */
    missingDocuments: z.array(DocumentRequirementKeySchema),
    history: z.array(SubsidyGateEventDto),
  })
  .strict();
export type SubsidyGateDto = z.infer<typeof SubsidyGateDto>;

/** A project's subsidy flow: its application, its gates, and what its current stage still needs. */
export const SubsidyFlowDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    projectId: IdSchema,
    stage: SubsidyStageSchema,
    stageChangedAt: z.iso.datetime(),
    loadEnhancementRequired: z.boolean(),
    portalApplicationNo: z.string().nullable(),
    consumerNo: z.string().nullable(),
    discom: z.string().nullable(),
    /** kW with two decimals, `5.00`. */
    sanctionedLoadKw: z.string().nullable(),
    sanctionedLoadLockedAt: z.iso.datetime().nullable(),
    registeredOn: z.iso.date().nullable(),
    feasibilityApprovedOn: z.iso.date().nullable(),
    netMeterInstalledOn: z.iso.date().nullable(),
    inspectedOn: z.iso.date().nullable(),
    subsidyCreditedOn: z.iso.date().nullable(),
    cancelReason: z.string().nullable(),
    /** The current stage's mandatory requirements with no filed document. */
    stageMissingDocuments: z.array(DocumentRequirementKeySchema),
    gates: z.array(SubsidyGateDto),
  })
  .strict();
export type SubsidyFlowDto = z.infer<typeof SubsidyFlowDto>;

/** The Subsidy tab's read: a PM Surya Ghar project of a company. */
export const GetSubsidyFlowInput = z
  .object({ entityId: EntityIdSchema, projectId: IdSchema })
  .strict();
export type GetSubsidyFlowInput = z.input<typeof GetSubsidyFlowInput>;

/**
 * The Subsidy tab: the project's flow (null until it is opened), the mandatory requirements of each
 * stage in the company (`document_requirements`, flow `surya_ghar`), and the names of the people
 * the gates and their history name. Strict.
 */
export const SubsidyViewDto = z
  .object({
    flow: SubsidyFlowDto.nullable(),
    requirements: z.array(
      z
        .object({ stepKey: SubsidyStageSchema, requirementKey: DocumentRequirementKeySchema })
        .strict(),
    ),
    people: z.array(z.object({ id: IdSchema, name: z.string() }).strict()),
  })
  .strict();
export type SubsidyViewDto = z.infer<typeof SubsidyViewDto>;

/** `/projects/subsidy`: one company's gates waiting. */
export const SubsidyQueueInput = z.object({ entityId: EntityIdSchema }).strict();
export type SubsidyQueueInput = z.input<typeof SubsidyQueueInput>;

/** The most gates `/projects/subsidy` lists, the longest waiting first. */
export const SUBSIDY_QUEUE_LIMIT = 200;

/** A gate waiting at its project's stage: to be sent, for a decision, or to be sent again. */
export const SubsidyQueueRowDto = z
  .object({
    gateId: IdSchema,
    gate: SubsidyGateKeySchema,
    state: SubsidyGateStateSchema,
    stateChangedAt: z.iso.datetime(),
    projectId: IdSchema,
    projectNo: z.string(),
    customerName: z.string().nullable(),
    village: z.string().nullable(),
  })
  .strict();
export type SubsidyQueueRowDto = z.infer<typeof SubsidyQueueRowDto>;

/** The running flows per stage, and the gates waiting, the longest waiting first. Strict. */
export const SubsidyQueueDto = z
  .object({
    entityId: EntityIdSchema,
    stages: z.array(z.object({ stage: SubsidyStageSchema, count: z.number().int() }).strict()),
    gates: z.array(SubsidyQueueRowDto).max(SUBSIDY_QUEUE_LIMIT),
    /** More gates wait than the list shows. */
    more: z.boolean(),
  })
  .strict();
export type SubsidyQueueDto = z.infer<typeof SubsidyQueueDto>;
