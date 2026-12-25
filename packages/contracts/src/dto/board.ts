import { z } from 'zod';
import { CallerPresenceSchema } from '../commands/crm/handover';
import { SizingKindSchema } from '../crm/sizing';
import { OpportunityStateSchema, SegmentSchema } from '../crm/enums';
import { EntityIdSchema, IdSchema } from '../ids';
import { CallBlockSchema } from './lead-list';
import { LeadWaitDto } from './lead-page';
import { SearchTextSchema } from './search-text';

/** How the SLA dot on a lead card reads (docs/08-design-system.md §2.4): on time, due soon, or late. */
export const SlaStatusSchema = z.enum(['ok', 'warn', 'breach']);
export type SlaStatus = z.infer<typeof SlaStatusSchema>;

/** How many cards a stage shows at first, and how many each "Load more" adds (docs/08-design-system.md §6). */
export const BOARD_PAGE_SIZE = 100;

/** Which company, which pipeline and which statuses a board shows. */
const boardFilter = {
  entityId: EntityIdSchema.optional(),
  pipelineKey: z.string().min(1).max(64),
  states: z
    .array(OpportunityStateSchema)
    .min(1)
    .max(4)
    .refine((s) => new Set(s).size === s.length, 'each status once')
    .default(['open']),
  /** The person who looks after the lead. */
  ownerId: IdSchema.optional(),
  /** A name, a village or the end of a number, as the search of leads takes it. */
  q: SearchTextSchema.optional(),
  /** Cards per stage; the screens leave it at `BOARD_PAGE_SIZE`. */
  limit: z.number().int().min(1).max(BOARD_PAGE_SIZE).default(BOARD_PAGE_SIZE),
};

/**
 * The leads board of one pipeline (docs/08-design-system.md §6, Kanban board): which company, which pipeline
 * and which statuses. Open leads only unless the caller asks for others.
 */
export const ListBoardLeadsInput = z.object(boardFilter).strict();
export type ListBoardLeadsInput = z.input<typeof ListBoardLeadsInput>;

/**
 * One card on the board: only what the card shows and what its menu needs. Never a phone
 * number, a price or a cost (AGENTS.md §5).
 */
export const BoardLeadDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    stageId: IdSchema,
    state: OpportunityStateSchema,
    /** The lead's customer, whose Account 360 the card opens. */
    accountId: IdSchema,
    customerName: z.string(),
    village: z.string().nullable(),
    ownerId: IdSchema.nullable(),
    ownerName: z.string().nullable(),
    /** When the lead last changed status (opened, parked, reopened, won or lost). */
    stateChangedAt: z.iso.datetime(),
    /** Null while no SLA rule covers the lead; the card then shows no dot. */
    sla: SlaStatusSchema.nullable(),
    /** When the lead entered its stage: its last stage move, else when it was made. */
    stageSince: z.iso.datetime(),
    /**
     * The size of the lead's newest sizing from today's engine: a pump's standard HP, or a rooftop
     * system's kWp; null when the lead has none.
     */
    size: z
      .object({ kind: SizingKindSchema, hp: z.number().nullable(), kwp: z.number().nullable() })
      .strict()
      .nullable(),
    /** A quote of the lead is accepted or an order of it confirmed, so it can be marked as won. */
    sold: z.boolean(),
    /** The one thing the lead waits for, as its own page says it; null when nothing is due or set. */
    waitsFor: LeadWaitDto.nullable(),
    /** The reader's right to call covers the lead, and it is not closed. */
    mayCall: z.boolean(),
    /** Why the customer cannot be called, as the list has it; the card then offers no Call. */
    callBlock: CallBlockSchema.nullable(),
    updatedAt: z.iso.datetime(),
  })
  .strict();
export type BoardLeadDto = z.infer<typeof BoardLeadDto>;

/** Where the next page of one stage starts, for a stage that holds more cards than it shows. */
export const BoardStageCursorDto = z.object({ stageId: IdSchema, cursor: z.string() }).strict();
export type BoardStageCursorDto = z.infer<typeof BoardStageCursorDto>;

/**
 * The board: the pipeline, how many leads each stage holds under the filter, and the cards,
 * newest change first, at most `perStage` of them in any one stage; `more` names each stage
 * with cards past those and where its next page starts.
 */
export const LeadBoardDto = z
  .object({
    pipelineId: IdSchema,
    counts: z.array(z.object({ stageId: IdSchema, count: z.number().int().min(0) }).strict()),
    perStage: z.number().int().min(1),
    items: z.array(BoardLeadDto),
    more: z.array(BoardStageCursorDto),
    /** The search took its most matches (200), so an older one may be left out. */
    searchCapped: z.boolean(),
  })
  .strict();
export type LeadBoardDto = z.infer<typeof LeadBoardDto>;

/** The kinds of work of the board, under its own filter. */
export const CountBoardKindsInput = z
  .object({
    entityId: boardFilter.entityId,
    states: boardFilter.states,
    ownerId: boardFilter.ownerId,
    q: boardFilter.q,
  })
  .strict();
export type CountBoardKindsInput = z.input<typeof CountBoardKindsInput>;

/** A pipeline the board can show and the leads its board counts, by name. */
export const BoardKindsDto = z.array(
  z
    .object({
      key: z.string(),
      name: z.string(),
      segment: SegmentSchema,
      count: z.number().int().min(0),
    })
    .strict(),
);
export type BoardKindsDto = z.infer<typeof BoardKindsDto>;

/**
 * The next page of one stage of a board ("Load more" at the foot of a column): the same filter as
 * the board, the stage, and the cursor the board or the previous page gave for it.
 */
export const ListBoardStageLeadsInput = z
  .object({ ...boardFilter, stageId: IdSchema, cursor: z.string().min(1).max(512) })
  .strict();
export type ListBoardStageLeadsInput = z.input<typeof ListBoardStageLeadsInput>;

/** One more page of a stage's cards, older than those already shown, and where the next starts. */
export const BoardStagePageDto = z
  .object({ stageId: IdSchema, items: z.array(BoardLeadDto), nextCursor: z.string().nullable() })
  .strict();
export type BoardStagePageDto = z.infer<typeof BoardStagePageDto>;

/** Who a lead can be handed to, in one company. */
export const ListLeadAssigneesInput = z.object({ entityId: EntityIdSchema }).strict();
export type ListLeadAssigneesInput = z.infer<typeof ListLeadAssigneesInput>;

/** A person who works on leads in the company, as the Assign dialog lists them. */
export const LeadAssigneeDto = z
  .object({ id: IdSchema, name: z.string(), teamId: IdSchema.nullable() })
  .strict();
export type LeadAssigneeDto = z.infer<typeof LeadAssigneeDto>;

/**
 * The same person as Give to someone else shows them, to choose by who is there and what each
 * already has. It does not say that a person is full: the handover alone judges that, over every
 * lead of the person in the company, where a team lead sees the leads of the team.
 */
export const LeadPersonDto = LeadAssigneeDto.extend({
  presence: CallerPresenceSchema,
  /** The open leads they look after, of those the reader can see. */
  openLeads: z.number().int().min(0),
  /** The most open leads they take from the handover; null where no limit is set. */
  maxOpen: z.number().int().min(1).nullable(),
}).strict();
export type LeadPersonDto = z.infer<typeof LeadPersonDto>;
