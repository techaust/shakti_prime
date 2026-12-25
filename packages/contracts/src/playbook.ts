import { z } from 'zod';
import { EntityIdSchema, IdSchema } from './ids';
import { KNOWLEDGE_EMBEDDING_DIMENSIONS } from './knowledge';

// The Business Playbook (docs/03-roadmap-appendix/phase2.md §5.4, BLUEPRINT §9.1, PRD AI-01): typed
// directives an Executive approves before they steer any agent, each linked to its source, and the
// conflict check that flags a draft close to an approved directive of the same type.

/** What kind of rule a directive is (BLUEPRINT §9.1). */
export const PLAYBOOK_DIRECTIVE_TYPES = [
  'policy',
  'priority',
  'target',
  'sop',
  'faq',
  'tone',
] as const;
export const PlaybookDirectiveTypeSchema = z.enum(PLAYBOOK_DIRECTIVE_TYPES);
export type PlaybookDirectiveType = z.infer<typeof PlaybookDirectiveTypeSchema>;

/**
 * Who a directive is for: `customer` (an agent may state it to a customer) and `staff`, read with
 * `knowledge.vault.read.staff`; `management`, read with `knowledge.vault.read.management`.
 */
export const PLAYBOOK_AUDIENCES = ['customer', 'staff', 'management'] as const;
export const PlaybookAudienceSchema = z.enum(PLAYBOOK_AUDIENCES);
export type PlaybookAudience = z.infer<typeof PlaybookAudienceSchema>;

/** The permission that reads each audience, at scope `all` (SECURITY §3.2). */
export const PLAYBOOK_AUDIENCE_READ_PERMISSION = {
  customer: 'knowledge.vault.read.staff',
  staff: 'knowledge.vault.read.staff',
  management: 'knowledge.vault.read.management',
} as const satisfies Record<PlaybookAudience, string>;

/** `playbook_directives.state`, the `playbook_directive` machine. */
export const PLAYBOOK_DIRECTIVE_STATES = ['draft', 'approved', 'retired'] as const;
export const PlaybookDirectiveStateSchema = z.enum(PLAYBOOK_DIRECTIVE_STATES);
export type PlaybookDirectiveState = z.infer<typeof PlaybookDirectiveStateSchema>;

/** The label the conflict check gives a pair; `none` blocks nothing. */
export const PLAYBOOK_CONFLICT_LABELS = ['conflict', 'overlap', 'none'] as const;
export const PlaybookConflictLabelSchema = z.enum(PLAYBOOK_CONFLICT_LABELS);
export type PlaybookConflictLabel = z.infer<typeof PlaybookConflictLabelSchema>;

/** How an Executive resolved a conflict or an overlap. */
export const PLAYBOOK_RESOLUTIONS = ['not_a_conflict', 'other_retired'] as const;
export const PlaybookResolutionSchema = z.enum(PLAYBOOK_RESOLUTIONS);
export type PlaybookResolution = z.infer<typeof PlaybookResolutionSchema>;

export const PlaybookTitleSchema = z.string().trim().min(1).max(120);
export const PlaybookTextSchema = z.string().trim().min(1).max(2000);
/** A reason to retire a directive or a note on a resolution. */
export const PlaybookNoteSchema = z.string().trim().min(1).max(300);

/**
 * `knowledge.playbook.draft` (people only, `knowledge.playbook.draft`): a new draft for the
 * company the request acts for, or with `wholeGroup` for every company (a request for every
 * company). `sourceFileId` names the vault file it was taken from, and `sourcePosition` the passage.
 */
export const DraftPlaybookDirectiveInput = z
  .object({
    entityId: EntityIdSchema,
    wholeGroup: z.boolean().default(false),
    type: PlaybookDirectiveTypeSchema,
    audience: PlaybookAudienceSchema,
    title: PlaybookTitleSchema,
    text: PlaybookTextSchema,
    sourceFileId: IdSchema.nullable().default(null),
    sourcePosition: z.number().int().min(0).nullable().default(null),
  })
  .strict()
  .refine((v) => v.sourcePosition === null || v.sourceFileId !== null, {
    path: ['sourcePosition'],
    error: 'a passage needs its file',
  });
export type DraftPlaybookDirectiveInput = z.input<typeof DraftPlaybookDirectiveInput>;

/** A directive's words as the page showed them. */
export const PlaybookWordsAsRead = z.object({
  type: PlaybookDirectiveTypeSchema,
  audience: PlaybookAudienceSchema,
  title: z.string(),
  text: z.string(),
});
export type PlaybookWordsAsRead = z.infer<typeof PlaybookWordsAsRead>;

/** With whether it was in force: to retire a draft is another thing than to retire a rule. */
export const PlaybookDirectiveAsRead = PlaybookWordsAsRead.extend({
  state: PlaybookDirectiveStateSchema,
});
export type PlaybookDirectiveAsRead = z.infer<typeof PlaybookDirectiveAsRead>;

/** `knowledge.playbook.edit`: a draft's new wording, type and audience. */
export const EditPlaybookDirectiveInput = z
  .object({
    entityId: EntityIdSchema,
    directiveId: IdSchema,
    type: PlaybookDirectiveTypeSchema,
    audience: PlaybookAudienceSchema,
    title: PlaybookTitleSchema,
    text: PlaybookTextSchema,
    seen: PlaybookWordsAsRead.strict(),
  })
  .strict();
export type EditPlaybookDirectiveInput = z.input<typeof EditPlaybookDirectiveInput>;

/** `knowledge.playbook.approve`: one draft, in the words that were read. */
export const PlaybookDirectiveRefInput = z
  .object({
    entityId: EntityIdSchema,
    directiveId: IdSchema,
    seen: PlaybookWordsAsRead.strict(),
  })
  .strict();
export type PlaybookDirectiveRefInput = z.input<typeof PlaybookDirectiveRefInput>;

/** `knowledge.playbook.retire`: a draft or an approved directive, with the reason. */
export const RetirePlaybookDirectiveInput = z
  .object({
    entityId: EntityIdSchema,
    directiveId: IdSchema,
    reason: PlaybookNoteSchema,
    seen: PlaybookDirectiveAsRead.strict(),
  })
  .strict();
export type RetirePlaybookDirectiveInput = z.input<typeof RetirePlaybookDirectiveInput>;

/** The two directives of a pair as its page showed them side by side: the draft, and the other. */
export const PlaybookPairAsRead = PlaybookWordsAsRead.extend({
  otherType: PlaybookDirectiveTypeSchema,
  otherAudience: PlaybookAudienceSchema,
  otherTitle: z.string(),
  otherText: z.string(),
  otherState: PlaybookDirectiveStateSchema,
});
export type PlaybookPairAsRead = z.infer<typeof PlaybookPairAsRead>;

/**
 * `knowledge.playbook.resolve_conflict`: an open conflict or overlap is not a conflict (with a
 * note saying why), or is settled by retiring the other directive (the note is its reason).
 */
export const ResolvePlaybookConflictInput = z
  .object({
    entityId: EntityIdSchema,
    checkId: IdSchema,
    resolution: PlaybookResolutionSchema,
    note: PlaybookNoteSchema,
    seen: PlaybookPairAsRead.strict(),
  })
  .strict();
export type ResolvePlaybookConflictInput = z.input<typeof ResolvePlaybookConflictInput>;

/** A directive as the Playbook screen and the commands answer it; never its embedding. */
export const PlaybookDirectiveDto = z
  .object({
    id: IdSchema,
    /** Null for a directive of the whole group. */
    entityId: EntityIdSchema.nullable(),
    type: PlaybookDirectiveTypeSchema,
    audience: PlaybookAudienceSchema,
    title: z.string(),
    text: z.string(),
    sourceFileId: IdSchema.nullable(),
    sourcePosition: z.number().int().min(0).nullable(),
    state: PlaybookDirectiveStateSchema,
    approvedBy: IdSchema.nullable(),
    approvedAt: z.iso.datetime().nullable(),
    retiredReason: z.string().nullable(),
    retiredAt: z.iso.datetime().nullable(),
    /** Approved directives in conflict or overlap that nobody has resolved yet. */
    conflictsWith: z.array(IdSchema),
    /** When the conflict check last ran on this wording; null while it is still to run. */
    checkedAt: z.iso.datetime().nullable(),
    createdBy: IdSchema,
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict();
export type PlaybookDirectiveDto = z.infer<typeof PlaybookDirectiveDto>;

/** One pair the conflict check compared, with its label and how it was resolved. */
export const PlaybookConflictCheckDto = z
  .object({
    id: IdSchema,
    directiveId: IdSchema,
    otherId: IdSchema,
    distance: z.number().min(0).max(2),
    label: PlaybookConflictLabelSchema.nullable(),
    reason: z.string().nullable(),
    resolution: PlaybookResolutionSchema.nullable(),
    resolutionNote: z.string().nullable(),
    resolvedBy: IdSchema.nullable(),
    resolvedAt: z.iso.datetime().nullable(),
  })
  .strict();
export type PlaybookConflictCheckDto = z.infer<typeof PlaybookConflictCheckDto>;

/** One pair the conflict check labelled; `label` null when the model could not label it. */
export const PlaybookCheckPairInput = z
  .object({
    otherId: IdSchema,
    distance: z.number().min(0).max(2),
    label: PlaybookConflictLabelSchema.nullable(),
    reason: z.string().trim().min(1).max(300).nullable(),
  })
  .strict()
  .refine((p) => (p.label === null) === (p.reason === null), {
    path: ['reason'],
    error: 'a label comes with its reason',
  });

/** The most candidates one check may record (`AGENT_DEFAULTS.playbook.candidatesPerCheck` or fewer). */
export const PLAYBOOK_MAX_CANDIDATES = 20;

/** A database time as Postgres writes it in text, with its microseconds and offset. */
export const PgTimeTextSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/);

/**
 * `knowledge.playbook.record_check` (the conflict check, `knowledge.playbook.check`): a draft's
 * embedding and the labelled pairs, for the wording (type, audience, title and text) whose SHA-256
 * is `wordingSha256`, as of `checkedAsOf`, the database time the candidates were read. `entityId`
 * is the company the worker acts in.
 */
export const RecordPlaybookCheckInput = z
  .object({
    entityId: EntityIdSchema,
    directiveId: IdSchema,
    wordingSha256: z.string().regex(/^[0-9a-f]{64}$/),
    checkedAsOf: PgTimeTextSchema,
    embedding: z.array(z.number()).length(KNOWLEDGE_EMBEDDING_DIMENSIONS),
    pairs: z.array(PlaybookCheckPairInput).max(PLAYBOOK_MAX_CANDIDATES),
  })
  .strict();
export type RecordPlaybookCheckInput = z.input<typeof RecordPlaybookCheckInput>;

/** What the record came to: `skipped` when the draft changed or was decided meanwhile. */
export const PlaybookCheckRecordDto = z
  .object({
    directiveId: IdSchema,
    skipped: z.boolean(),
    pairs: z.number().int().min(0),
    open: z.number().int().min(0),
  })
  .strict();
export type PlaybookCheckRecordDto = z.infer<typeof PlaybookCheckRecordDto>;

/** The most drafts one vault file yields (`AGENT_DEFAULTS.playbook.draftsPerFile`). */
export const PLAYBOOK_MAX_DRAFTS_PER_FILE = 10;

/** One draft taken from a vault file, citing the passage (`position`) it comes from. */
export const PlaybookFileDraftInput = z
  .object({
    type: PlaybookDirectiveTypeSchema,
    audience: PlaybookAudienceSchema,
    title: PlaybookTitleSchema,
    text: PlaybookTextSchema,
    sourcePosition: z.number().int().min(0),
  })
  .strict();
export type PlaybookFileDraftInput = z.infer<typeof PlaybookFileDraftInput>;

/**
 * `knowledge.playbook.draft_from_file` (people only, `knowledge.playbook.draft`): the drafts the
 * model proposed from a vault file the caller reads, each citing its passage, for the file's
 * company or, from a file of the whole group, for the request's company or with `wholeGroup` for
 * every company.
 */
export const DraftFromVaultFileInput = z
  .object({
    entityId: EntityIdSchema,
    knowledgeFileId: IdSchema,
    wholeGroup: z.boolean().default(false),
    drafts: z.array(PlaybookFileDraftInput).min(1).max(PLAYBOOK_MAX_DRAFTS_PER_FILE),
  })
  .strict();
export type DraftFromVaultFileInput = z.input<typeof DraftFromVaultFileInput>;

/** The drafts written from a vault file. */
export const PlaybookDraftsDto = z.object({ drafts: z.array(PlaybookDirectiveDto) }).strict();
export type PlaybookDraftsDto = z.infer<typeof PlaybookDraftsDto>;

/** "Draft from a vault file" on the Playbook screen: the file and, for a group file, the scope. */
export const DraftFromFileRequest = z
  .object({
    entityId: EntityIdSchema,
    knowledgeFileId: IdSchema,
    wholeGroup: z.boolean().default(false),
  })
  .strict();
export type DraftFromFileRequest = z.input<typeof DraftFromFileRequest>;

/** The Playbook list's page size. */
export const PLAYBOOK_PAGE_SIZE = 50;

/**
 * The Playbook list: by state, type and company (a company id, or `group` for the whole group's),
 * newest first, from the start or after the cursor of the page before.
 */
export const ListPlaybookInput = z
  .object({
    state: PlaybookDirectiveStateSchema.nullable().default(null),
    type: PlaybookDirectiveTypeSchema.nullable().default(null),
    company: z
      .union([z.literal('group'), EntityIdSchema])
      .nullable()
      .default(null),
    cursor: z.string().max(200).nullable().default(null),
  })
  .strict();
export type ListPlaybookInput = z.input<typeof ListPlaybookInput>;

export const PlaybookPageDto = z
  .object({ directives: z.array(PlaybookDirectiveDto), nextCursor: z.string().nullable() })
  .strict();
export type PlaybookPageDto = z.infer<typeof PlaybookPageDto>;

/** `countPlaybook`: the rules the list would show in each state, of a type and a company. */
export const CountPlaybookInput = ListPlaybookInput.pick({ type: true, company: true });
export type CountPlaybookInput = z.input<typeof CountPlaybookInput>;

export const PlaybookCountsDto = z
  .object({
    draft: z.number().int().min(0),
    approved: z.number().int().min(0),
    retired: z.number().int().min(0),
  })
  .strict();
export type PlaybookCountsDto = z.infer<typeof PlaybookCountsDto>;

/** The most rules `listRulesFromFile` answers. */
export const PLAYBOOK_RULES_FROM_FILE = 100;

/** `listRulesFromFile`: the vault file the rules were made from. */
export const RulesFromFileInput = z.object({ knowledgeFileId: IdSchema }).strict();
export type RulesFromFileInput = z.input<typeof RulesFromFileInput>;

/** The rules made from a file, in the file's order; `more` when it has yielded more than these. */
export const RulesFromFileDto = z
  .object({
    rules: z.array(
      z
        .object({
          id: IdSchema,
          entityId: EntityIdSchema.nullable(),
          type: PlaybookDirectiveTypeSchema,
          title: z.string(),
          state: PlaybookDirectiveStateSchema,
          /** The passage the rule was taken from, as `KnowledgeFileTextDto` numbers them. */
          sourcePosition: z.number().int().min(0).nullable(),
        })
        .strict(),
    ),
    more: z.boolean(),
  })
  .strict();
export type RulesFromFileDto = z.infer<typeof RulesFromFileDto>;

/** `loadPlaybookPeople`: who wrote a rule, and who approved it once somebody has. */
export const PlaybookPeopleDto = z
  .object({ writtenByName: z.string().nullable(), approvedByName: z.string().nullable() })
  .strict();
export type PlaybookPeopleDto = z.infer<typeof PlaybookPeopleDto>;

/** One directive for the review sheet. */
export const PlaybookReviewInput = z.object({ directiveId: IdSchema }).strict();
export type PlaybookReviewInput = z.input<typeof PlaybookReviewInput>;

/** The other directive of a pair, as far as the reader may read it (null when they may not). */
export const PlaybookOtherDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema.nullable(),
    type: PlaybookDirectiveTypeSchema,
    audience: PlaybookAudienceSchema,
    title: z.string(),
    text: z.string(),
    state: PlaybookDirectiveStateSchema,
  })
  .strict();
export type PlaybookOtherDto = z.infer<typeof PlaybookOtherDto>;

/**
 * The review sheet: the directive, the vault passage it was drawn from (null when it names none;
 * `text` null when the passage is no longer there), and each pair the conflict check compared it
 * with, beside the other directive.
 */
export const PlaybookReviewDto = z
  .object({
    directive: PlaybookDirectiveDto,
    source: z
      .object({
        knowledgeFileId: IdSchema,
        title: z.string(),
        position: z.number().int().min(0).nullable(),
        text: z.string().nullable(),
      })
      .strict()
      .nullable(),
    pairs: z.array(
      z.object({ check: PlaybookConflictCheckDto, other: PlaybookOtherDto.nullable() }).strict(),
    ),
  })
  .strict();
export type PlaybookReviewDto = z.infer<typeof PlaybookReviewDto>;

/**
 * The approved Playbook, the one read surface for the agents and Ask the Business (B1, A3):
 * approved directives only, whoever reads, of the audiences asked for that the reader may read
 * (row security keeps to the companies of the request and the group's).
 */
export const ApprovedPlaybookInput = z
  .object({
    audiences: z
      .array(PlaybookAudienceSchema)
      .min(1)
      .default([...PLAYBOOK_AUDIENCES]),
    /** At most this many a page; the next page from `cursor`, until `nextCursor` is null. */
    limit: z.number().int().min(1).max(500).default(500),
    cursor: z.string().max(400).nullable().default(null),
  })
  .strict();
export type ApprovedPlaybookInput = z.input<typeof ApprovedPlaybookInput>;

/** The most approved directives one page answers. */
export const APPROVED_PLAYBOOK_LIMIT = 500;

/** An approved directive as an agent or Ask reads it. */
export const ApprovedDirectiveDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema.nullable(),
    type: PlaybookDirectiveTypeSchema,
    audience: PlaybookAudienceSchema,
    title: z.string(),
    text: z.string(),
    approvedAt: z.iso.datetime(),
  })
  .strict();
export type ApprovedDirectiveDto = z.infer<typeof ApprovedDirectiveDto>;

/**
 * A page of the approved Playbook. A reader that needs the whole set reads on while `nextCursor`
 * is set; nothing is ever cut silently.
 */
export const ApprovedPlaybookPageDto = z
  .object({ directives: z.array(ApprovedDirectiveDto), nextCursor: z.string().nullable() })
  .strict();
export type ApprovedPlaybookPageDto = z.infer<typeof ApprovedPlaybookPageDto>;

/** The vault files a person may draft rules from: read for search, not Executive-only, by title. */
export const ListPlaybookSourcesInput = z
  .object({
    query: z.string().trim().max(200).default(''),
    cursor: z.string().max(200).nullable().default(null),
  })
  .strict();
export type ListPlaybookSourcesInput = z.input<typeof ListPlaybookSourcesInput>;

export const PlaybookSourceFileDto = z
  .object({ id: IdSchema, entityId: EntityIdSchema.nullable(), title: z.string() })
  .strict();
export type PlaybookSourceFileDto = z.infer<typeof PlaybookSourceFileDto>;

export const PlaybookSourcePageDto = z
  .object({ files: z.array(PlaybookSourceFileDto), nextCursor: z.string().nullable() })
  .strict();
export type PlaybookSourcePageDto = z.infer<typeof PlaybookSourcePageDto>;

/** Why a rule's conflict check is waiting: not set up yet, the day's limit, or still running. */
export const PLAYBOOK_CHECK_WAITS = ['not_set_up', 'limit_reached', 'running'] as const;
export const PlaybookCheckWaitSchema = z.enum(PLAYBOOK_CHECK_WAITS);
export type PlaybookCheckWait = z.infer<typeof PlaybookCheckWaitSchema>;
