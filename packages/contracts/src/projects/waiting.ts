import { z } from 'zod';
import { SubsidySchemeSchema } from '../crm/sizing';
import {
  DocumentKindSchema,
  DocumentRequirementKeySchema,
  IdentityDocumentKindSchema,
} from '../documents/index';
import { DocumentRequestSendOutcomeSchema } from '../documents/collection';
import { EntityIdSchema, IdSchema } from '../ids';
import { ProjectFlowSchema, ProjectSegmentSchema, ProjectStateSchema } from './enums';
import { CmcRegisterLineDto, CmcStateSchema } from './handover';
import { ProjectPeopleAsRead, StepKeySchema } from './projects';
import { ProjectPersonDto } from './reads';
import { SubsidyGateKeySchema } from './subsidy';

/*
 * What a project waits for, and the project screens' reads across the companies chosen in the top
 * bar (docs/runs/phase7/vs-projects.md, points 1 to 6, 8, 15 and 16).
 */

/**
 * What a project waits for, in the order it is asked, first match wins
 * (`packages/domain/src/projects/waiting.ts`): a hold, then what is ours to do, then what others
 * owe us.
 */
export const PROJECT_WAITING_KINDS = [
  'on_hold',
  // Ours.
  'flow_to_start',
  'approval_returned',
  'check_returned',
  'check_to_sign',
  'papers_to_file',
  'papers_missing',
  'load_missing',
  'approval_to_send',
  'visit_to_confirm',
  'visit_to_book',
  'check_to_fill',
  'step_ready',
  'project_ready',
  // Others'.
  'with_authority',
  'customer_asked',
  'visit_booked',
  'goods',
  'subsidy',
] as const;
export const ProjectWaitingKindSchema = z.enum(PROJECT_WAITING_KINDS);
export type ProjectWaitingKind = z.infer<typeof ProjectWaitingKindSchema>;

/** Whose turn it is: ours, another's (the customer, the electricity company, the road), or nobody's. */
export const ProjectTurnSchema = z.enum(['ours', 'others', 'held']);
export type ProjectTurn = z.infer<typeof ProjectTurnSchema>;

/** The one action that answers what a project waits for; null when the reader may not do it. */
export const ProjectWaitingActionSchema = z.enum([
  'resume',
  'start_flow',
  'put_right',
  'open',
  'sign_off',
  'file_papers',
  'ask',
  'file_missing',
  'enter_load',
  'send',
  'confirm_visit',
  'book_visit',
  'complete',
  'record_answer',
  'record_subsidy',
]);
export type ProjectWaitingAction = z.infer<typeof ProjectWaitingActionSchema>;

/** Whether a project's goods have left the hub (`app.projects_goods()`). */
export const ProjectGoodsSchema = z.enum(['waiting', 'on_the_way', 'arrived']);
export type ProjectGoods = z.infer<typeof ProjectGoodsSchema>;

/** A visit as a line of the lists names it: who comes and when. */
export const WaitingVisitDto = z
  .object({
    id: IdSchema,
    who: z.string().nullable(),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    state: z.enum(['proposed', 'confirmed']),
  })
  .strict();
export type WaitingVisitDto = z.infer<typeof WaitingVisitDto>;

/** What a project waits for, with what its sentence names. Strict. */
export const ProjectWaitingDto = z
  .object({
    kind: ProjectWaitingKindSchema,
    turn: ProjectTurnSchema,
    action: ProjectWaitingActionSchema.nullable(),
    /** The reader sent this approval or filled in this check, so somebody else decides it. */
    own: z.boolean(),
    /** Since when, where the product holds it; null for a visit, which has its own day. */
    since: z.iso.datetime().nullable(),
    /** A hold's or a return's reason, in the person's words. */
    reason: z.string().nullable(),
    /** Who filled in the check, or sent the approval. */
    by: z.string().nullable(),
    /** The approval's gate, for the kinds that speak of one. */
    gate: SubsidyGateKeySchema.nullable(),
    /** The day the approval's papers were handed in, when it was given. */
    handedInOn: z.iso.date().nullable(),
    /** The papers of the step not filed yet, for `papers_missing` and `customer_asked`. */
    papers: z.array(DocumentRequirementKeySchema),
    /** Those of them the customer gives (`PAPER_GIVERS`): the only ones an ask names. */
    fromCustomer: z.array(DocumentRequirementKeySchema),
    /** What came of today's ask, when it did not go out. */
    askOutcome: DocumentRequestSendOutcomeSchema.nullable(),
    /** How many papers wait to be filed, for `papers_to_file`. */
    toFile: z.number().int().min(0),
    /** The visit to confirm or already booked. */
    visit: WaitingVisitDto.nullable(),
    goods: ProjectGoodsSchema.nullable(),
  })
  .strict();
export type ProjectWaitingDto = z.infer<typeof ProjectWaitingDto>;

/** Where a project stands: "Step 2 of 5: Dispatch". `key` is null once every step is done. */
export const ProjectStepPlaceDto = z
  .object({
    key: StepKeySchema.nullable(),
    title: z.string().nullable(),
    number: z.number().int().min(0),
    total: z.number().int().min(0),
  })
  .strict();
export type ProjectStepPlaceDto = z.infer<typeof ProjectStepPlaceDto>;

/** A line of Needs attention, of Going on or of the section on hold; and the band's facts. */
export const ProjectBoardRowDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    projectNo: z.string(),
    /** Read through `app.project_customers()`; null only for a customer since anonymised. */
    customerName: z.string().nullable(),
    village: z.string().nullable(),
    segment: ProjectSegmentSchema,
    scheme: SubsidySchemeSchema,
    flow: ProjectFlowSchema,
    state: ProjectStateSchema,
    ownerName: z.string().nullable(),
    step: ProjectStepPlaceDto,
    waiting: ProjectWaitingDto,
    /** The project's next visit, whatever step it is for. */
    nextVisit: WaitingVisitDto.nullable(),
    /** Whole days in India the step has waited. */
    daysWaited: z.number().int().min(0),
    /** Past the step's limit. Never for a rooftop's stage, which has none (PROJ-6). */
    late: z.boolean(),
    daysLate: z.number().int().min(0),
  })
  .strict();
export type ProjectBoardRowDto = z.infer<typeof ProjectBoardRowDto>;

/** The text of the list's search: a customer, a number or a village. */
const SearchTextSchema = z.string().trim().min(2).max(100);

/** What every view of `/projects` is narrowed by. */
const BoardFilters = {
  /** One of the companies chosen; every one of them when it is not given. */
  entityId: EntityIdSchema.optional(),
  q: SearchTextSchema.optional(),
  segment: ProjectSegmentSchema.optional(),
  /** Projects this person runs or is on. */
  personId: IdSchema.optional(),
};

/**
 * `/projects` going on: `attention` (our turn, or late), `going` (every active project, with the
 * first of those on hold beside it), `held` (more of those on hold) and `steps` (the lanes alone).
 */
export const ProjectBoardInput = z
  .object({
    view: z.enum(['attention', 'going', 'held', 'steps']),
    ...BoardFilters,
    /** Projects whose current step has this key; a rooftop's stage is its step. */
    step: StepKeySchema.optional(),
    flow: ProjectFlowSchema.optional(),
    /** The lane without a step: every step done, or a rooftop's subsidy steps not started. */
    noStep: z.literal(true).optional(),
    cursor: z.string().max(200).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export type ProjectBoardInput = z.input<typeof ProjectBoardInput>;

/** The most lines the section on hold shows beside Going on. */
export const PROJECT_HELD_FIRST = 20;

/** The projects each lane of By step names, the latest first; its count tells of the rest. */
export const PROJECT_LANE_FIRST = 3;

/**
 * A lane of By step: how many projects stand at a step, and how many of them are late. A rooftop's
 * ten stages are all there; the steps of the others come from the projects going on. `key` null is
 * the lane of the projects with no step left (standard), or whose subsidy steps have not started.
 */
export const ProjectLaneDto = z
  .object({
    flow: ProjectFlowSchema,
    key: StepKeySchema.nullable(),
    title: z.string().nullable(),
    count: z.number().int().min(0),
    late: z.number().int().min(0),
  })
  .strict();
export type ProjectLaneDto = z.infer<typeof ProjectLaneDto>;

/** The counts on the five tabs, under the same filters as the list. */
export const ProjectBoardCountsDto = z
  .object({
    attention: z.number().int().min(0),
    /** Active and on hold together, as the tab lists both. */
    going: z.number().int().min(0),
    held: z.number().int().min(0),
    finished: z.number().int().min(0),
    /** Contracts due or ended; null for a reader of their own projects only, who has no such tab. */
    contracts: z.number().int().min(0).nullable(),
  })
  .strict();
export type ProjectBoardCountsDto = z.infer<typeof ProjectBoardCountsDto>;

export const ProjectBoardDto = z
  .object({
    /** The page of the view; for By step the first of each lane (`PROJECT_LANE_FIRST`). */
    rows: z.array(ProjectBoardRowDto),
    nextCursor: z.string().nullable(),
    /** The first of those on hold, on the first page of Going on. */
    held: z.array(ProjectBoardRowDto),
    heldCursor: z.string().nullable(),
    counts: ProjectBoardCountsDto,
    /** Whatever step is asked for; empty for a reader of their own projects only. */
    lanes: z.array(ProjectLaneDto),
  })
  .strict();
export type ProjectBoardDto = z.infer<typeof ProjectBoardDto>;

/** The people the list can be narrowed to: who runs or is on a project not finished. */
export const ProjectBoardPeopleDto = z.object({ people: z.array(ProjectPersonDto) }).strict();
export type ProjectBoardPeopleDto = z.infer<typeof ProjectBoardPeopleDto>;

/** Finished: completed and cancelled projects, the newest first. */
export const FinishedProjectsInput = z
  .object({
    ...BoardFilters,
    cursor: z.string().max(200).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export type FinishedProjectsInput = z.input<typeof FinishedProjectsInput>;

export const FinishedProjectDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    projectNo: z.string(),
    customerName: z.string().nullable(),
    village: z.string().nullable(),
    segment: ProjectSegmentSchema,
    scheme: SubsidySchemeSchema,
    flow: ProjectFlowSchema,
    state: z.enum(['completed', 'cancelled']),
    ownerName: z.string().nullable(),
    endedAt: z.iso.datetime(),
    /** In the person's words, or `order_cancelled` when its order was cancelled. */
    cancelReason: z.string().nullable(),
  })
  .strict();
export type FinishedProjectDto = z.infer<typeof FinishedProjectDto>;

export const FinishedProjectsDto = z
  .object({ items: z.array(FinishedProjectDto), nextCursor: z.string().nullable() })
  .strict();
export type FinishedProjectsDto = z.infer<typeof FinishedProjectsDto>;

/** Maintenance contracts across the companies chosen, the soonest end first. */
export const ListContractsInput = z
  .object({
    entityId: EntityIdSchema.optional(),
    /** Due or ended together when it is not given: what the view opens on. */
    state: CmcStateSchema.optional(),
    cursor: z.string().max(200).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export type ListContractsInput = z.input<typeof ListContractsInput>;

export const ContractsPageDto = z
  .object({ items: z.array(CmcRegisterLineDto), nextCursor: z.string().nullable() })
  .strict();
export type ContractsPageDto = z.infer<typeof ContractsPageDto>;

/** One project of a company, for its band, its papers and its people. */
export const ProjectOfCompanyInput = z
  .object({ entityId: EntityIdSchema, projectId: IdSchema })
  .strict();
export type ProjectOfCompanyInput = z.input<typeof ProjectOfCompanyInput>;

/** A paper asked for and not filed, with the step that needs it. */
const NeededPaperDto = z
  .object({ requirementKey: DocumentRequirementKeySchema, stepKey: StepKeySchema })
  .strict();

/** A paper filed for a project, or for its customer and no single project. */
export const FiledPaperDto = z
  .object({
    documentId: IdSchema,
    fileId: IdSchema,
    kind: DocumentKindSchema,
    requirementKey: DocumentRequirementKeySchema.nullable(),
    sensitive: z.boolean(),
    filedAt: z.iso.datetime(),
    /** Who filed it; null when the platform filed what the customer sent. */
    filedBy: z.string().nullable(),
    /** False for a paper of the customer that belongs to no single project. */
    ofProject: z.boolean(),
    /** An identity paper's kinds and last four digits, for a reader who may open it. */
    lastFour: z.array(
      z.object({ kind: IdentityDocumentKindSchema, lastFour: z.string() }).strict(),
    ),
  })
  .strict();
export type FiledPaperDto = z.infer<typeof FiledPaperDto>;

/** The last ask for the papers of one step. Strict. */
export const PaperAskDto = z
  .object({
    askedAt: z.iso.datetime(),
    /** Asked today already, so not again before tomorrow. */
    askedToday: z.boolean(),
    /** What came of it; null while it is being sent. */
    outcome: DocumentRequestSendOutcomeSchema.nullable(),
  })
  .strict();
export type PaperAskDto = z.infer<typeof PaperAskDto>;

/** The Papers tab. Strict. */
export const ProjectPapersDto = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    accountId: IdSchema,
    /** The current step, whose papers are needed now; null once nothing is left to do. */
    stepKey: StepKeySchema.nullable(),
    neededNow: z.array(NeededPaperDto),
    neededLater: z.array(NeededPaperDto),
    /**
     * Of the current step and each later one, every paper it still lacks: also one that stands
     * above under an earlier step, since an ask for the step's papers names them all.
     */
    missingOf: z.record(StepKeySchema, z.array(DocumentRequirementKeySchema)),
    /** The papers the reader may open, the newest first. */
    filed: z.array(FiledPaperDto),
    /** Asked for and filed, but not this reader's to open: that it is filed, and no more. */
    filedUnseen: z.array(DocumentRequirementKeySchema),
    /** The last ask for the papers of the current step and of each later one that was asked for. */
    asks: z.record(StepKeySchema, PaperAskDto),
    /** Papers the customer sent that wait to be filed. */
    toFile: z.number().int().min(0),
    /**
     * The reader files this customer's papers, and takes one off: `documents.write` for the
     * company, or for their own customers when this is one. Being on the project is not enough.
     */
    mayFile: z.boolean(),
    /**
     * Papers asked for that only identity or bank papers answer, for a reader without
     * `documents.sensitive.read`: somebody else files these, even where `mayFile` is true.
     */
    fileElsewhere: z.array(DocumentRequirementKeySchema),
    /** Site photos may still come with the project's survey, which is not sent in yet. */
    surveyOpen: z.boolean(),
  })
  .strict();
export type ProjectPapersDto = z.infer<typeof ProjectPapersDto>;

/** People on the project: the company's people, engineers first. */
export const ProjectStaffInput = z
  .object({
    entityId: EntityIdSchema,
    /** The project they would work on: its next visit says who is away that day. */
    projectId: IdSchema,
    q: z.string().trim().min(1).max(100).optional(),
  })
  .strict();
export type ProjectStaffInput = z.input<typeof ProjectStaffInput>;

/** The most people the page lists; the search narrows them. */
export const PROJECT_STAFF_LIMIT = 100;

export const ProjectStaffDto = z
  .object({
    people: z.array(
      z
        .object({
          id: IdSchema,
          name: z.string(),
          roleKey: z.string(),
          /** The company's other active projects they run or are on. */
          projects: z.number().int().min(0),
          /** Away on the day of the next visit; null when the reader may not read the schedule. */
          away: z.boolean().nullable(),
        })
        .strict(),
    ),
    /** More people match than the page lists. */
    more: z.boolean(),
    /** The day in India of the project's next visit, which `away` speaks of. */
    visitDay: z.iso.date().nullable(),
    /** Who runs the project and who is on it, as the save sends them back. */
    now: ProjectPeopleAsRead,
  })
  .strict();
export type ProjectStaffDto = z.infer<typeof ProjectStaffDto>;
