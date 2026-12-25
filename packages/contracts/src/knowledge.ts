import { z } from 'zod';
import { EntityIdSchema, IdSchema } from './ids';

// The Knowledge Vault (docs/03-roadmap-appendix/phase1.md §8.4, BLUEPRINT §9.1, PRD AI-01): a vault file, the
// chunks its text is cut into with their embeddings, and the staff search over them. Every vault
// file is tagged with who may retrieve it; the read policies filter by it (SECURITY §11 item 6).

/** Who may retrieve a vault file and its chunks (`knowledge.vault.read.staff`, `.management`, `.exec`). */
export const KNOWLEDGE_SENSITIVITIES = ['staff_ai_ok', 'management', 'exec_only'] as const;
export const KnowledgeSensitivitySchema = z.enum(KNOWLEDGE_SENSITIVITIES);
export type KnowledgeSensitivity = z.infer<typeof KnowledgeSensitivitySchema>;

/** The permission that reads each sensitivity, at scope `all` (SECURITY §3.2). */
export const KNOWLEDGE_READ_PERMISSION = {
  staff_ai_ok: 'knowledge.vault.read.staff',
  management: 'knowledge.vault.read.management',
  exec_only: 'knowledge.vault.read.exec',
} as const satisfies Record<KnowledgeSensitivity, string>;

/**
 * What a vault file is, which decides how its text is read (BLUEPRINT §9.1): a recording (`audio`,
 * K3) is transcribed, and its transcript is the text.
 */
export const KNOWLEDGE_SOURCE_TYPES = ['pdf', 'photo', 'word', 'excel', 'audio'] as const;
export const KnowledgeSourceTypeSchema = z.enum(KNOWLEDGE_SOURCE_TYPES);
export type KnowledgeSourceType = z.infer<typeof KnowledgeSourceTypeSchema>;

/**
 * `knowledge_files.state`, the `knowledge_file` machine: waiting to be read, indexed, failed,
 * unavailable while the reading or search service has no key, or archived (out of search).
 */
export const KNOWLEDGE_FILE_STATES = [
  'waiting',
  'indexed',
  'failed',
  'unavailable',
  'archived',
] as const;
export const KnowledgeFileStateSchema = z.enum(KNOWLEDGE_FILE_STATES);
export type KnowledgeFileState = z.infer<typeof KnowledgeFileStateSchema>;

/**
 * Why a vault file is `failed` or `unavailable` (`knowledge_files.error_reason`); each is a reason
 * of the message catalogue, said in plain words on the vault screen.
 */
export const KNOWLEDGE_ERROR_REASONS = [
  // The file did not pass its checks (a threat, a scan that failed, a photo that could not be masked).
  'knowledge_file_rejected',
  // A page of the file took too long to check, so it was not kept.
  'knowledge_pdf_page_too_dense',
  // The step that covers numbers on photos and scanned pages is not set up yet.
  'knowledge_masking_unavailable',
  // The text could not be read from the file.
  'knowledge_unreadable',
  // The file holds no text to search.
  'knowledge_empty',
  // The file is longer than one vault file may be.
  'knowledge_too_long',
  // The day's spending limit for reading vault files was reached.
  'knowledge_spend_cap_reached',
  // No key for the reading or search service is set yet (`unavailable`).
  'knowledge_service_missing',
  // The reading did not finish within the time one reading is given.
  'knowledge_timed_out',
] as const;
export const KnowledgeErrorReasonSchema = z.enum(KNOWLEDGE_ERROR_REASONS);
export type KnowledgeErrorReason = z.infer<typeof KnowledgeErrorReasonSchema>;

/** A vault file's title, as people search and list it. */
export const KnowledgeTitleSchema = z.string().trim().min(1).max(200);

/** The embedding model's size (ADR 0011, `knowledge_chunks.embedding vector(1024)`). */
export const KNOWLEDGE_EMBEDDING_DIMENSIONS = 1024;

/**
 * `knowledge.file.add` (people only, `knowledge.vault.write`): a vault upload that has landed
 * (`files.upload.complete`) becomes a vault file with its title and sensitivity, for its company
 * or, with `wholeGroup`, for every company. `entityId` is the company the upload was stored in,
 * which the request acts for; a file for the whole group needs a request for every company.
 */
export const AddKnowledgeFileInput = z
  .object({
    entityId: EntityIdSchema,
    fileId: IdSchema,
    title: KnowledgeTitleSchema,
    sensitivity: KnowledgeSensitivitySchema,
    wholeGroup: z.boolean().default(false),
  })
  .strict();
export type AddKnowledgeFileInput = z.input<typeof AddKnowledgeFileInput>;

/** `knowledge.file.reindex` and `knowledge.file.archive`: one vault file the caller reads. */
export const KnowledgeFileRefInput = z
  .object({ entityId: EntityIdSchema, knowledgeFileId: IdSchema })
  .strict();
export type KnowledgeFileRefInput = z.input<typeof KnowledgeFileRefInput>;

/** `knowledge.file.view`: a person opens or downloads one vault file they may read. */
export const ViewKnowledgeFileInput = z.object({ knowledgeFileId: IdSchema }).strict();
export type ViewKnowledgeFileInput = z.infer<typeof ViewKnowledgeFileInput>;

/** The vault file whose opening was recorded; the server then signs its upload's address. */
export const KnowledgeFileViewDto = z.object({ knowledgeFileId: IdSchema }).strict();
export type KnowledgeFileViewDto = z.infer<typeof KnowledgeFileViewDto>;

/** One chunk the index job read and embedded, in the order it stands in the file. */
export const KnowledgeChunkInput = z
  .object({
    text: z.string().min(1).max(4000),
    embedding: z.array(z.number()).length(KNOWLEDGE_EMBEDDING_DIMENSIONS),
  })
  .strict();
export type KnowledgeChunkInput = z.infer<typeof KnowledgeChunkInput>;

/** The most chunks one vault file may have; a longer file is `knowledge_too_long`. */
export const KNOWLEDGE_MAX_CHUNKS = 400;

/**
 * The longest transcript of a vault recording, in characters: half an hour of speech is about
 * 30,000, so a correction has room to add what the speech service missed
 * (`knowledge_files_transcript_check`).
 */
export const KNOWLEDGE_TRANSCRIPT_MAX_CHARS = 100_000;

/**
 * A recording's transcript as it is stored: Roman script only (ADR 0014), with its personal numbers
 * masked by the command that stores it.
 */
export const KnowledgeTranscriptSchema = z
  .string()
  .trim()
  .min(1)
  .max(KNOWLEDGE_TRANSCRIPT_MAX_CHARS);

/**
 * Which text of the recording the page showed: the one of the last correction, or null for the
 * speech service's own. The text is too long to send back, so the time can only be named.
 */
export const TranscriptAsRead = z.object({
  transcriptCorrectedAt: z.iso.datetime().nullable(),
});
export type TranscriptAsRead = z.infer<typeof TranscriptAsRead>;

/**
 * `knowledge.transcript.correct` (people only, `knowledge.vault.write`): a person's corrected
 * transcript of a vault recording replaces the stored one, and the file is read again from it.
 * A transcript in another script is refused by the command with its own reason.
 */
export const CorrectKnowledgeTranscriptInput = z
  .object({
    entityId: EntityIdSchema,
    knowledgeFileId: IdSchema,
    transcript: KnowledgeTranscriptSchema,
    seen: TranscriptAsRead.strict().optional(),
  })
  .strict();
export type CorrectKnowledgeTranscriptInput = z.input<typeof CorrectKnowledgeTranscriptInput>;

/**
 * `knowledge.file.record_transcript` (the index job, `knowledge.index`): the transcript of a waiting
 * vault recording, kept as its text before it is cut into passages, so a delivery tried again reads
 * it instead of paying for the recording twice.
 */
export const RecordKnowledgeTranscriptInput = z
  .object({
    entityId: EntityIdSchema,
    knowledgeFileId: IdSchema,
    transcript: KnowledgeTranscriptSchema,
  })
  .strict();
export type RecordKnowledgeTranscriptInput = z.input<typeof RecordKnowledgeTranscriptInput>;

/** What the index job's recording of a transcript came to: `stored` false when one was kept already. */
export const KnowledgeTranscriptRecordDto = z
  .object({ knowledgeFileId: IdSchema, stored: z.boolean() })
  .strict();
export type KnowledgeTranscriptRecordDto = z.infer<typeof KnowledgeTranscriptRecordDto>;

/** The most pages a vault PDF may have: each page is masked and read as a picture. */
export const KNOWLEDGE_PDF_MAX_PAGES = 12;

/**
 * How long a vault file may stay `waiting` before a person may send it to be read again: longer
 * than the index route runs (300 seconds) and the queue's claim on the job (360 seconds).
 */
export const KNOWLEDGE_WAITING_STALE_SECONDS = 6 * 60;

/**
 * `knowledge.file.record_index` (the index job, `knowledge.index`): what reading the file came to.
 * `indexed` with its chunks, which replace the file's earlier ones; `failed` or `unavailable` with
 * the reason. `entityId` is the company the file is stored in, where the job acts.
 */
export const RecordKnowledgeIndexInput = z.discriminatedUnion('outcome', [
  z
    .object({
      entityId: EntityIdSchema,
      knowledgeFileId: IdSchema,
      outcome: z.literal('indexed'),
      chunks: z.array(KnowledgeChunkInput).min(1).max(KNOWLEDGE_MAX_CHUNKS),
    })
    .strict(),
  z
    .object({
      entityId: EntityIdSchema,
      knowledgeFileId: IdSchema,
      outcome: z.enum(['failed', 'unavailable']),
      reason: KnowledgeErrorReasonSchema,
    })
    .strict(),
]);
export type RecordKnowledgeIndexInput = z.input<typeof RecordKnowledgeIndexInput>;

/**
 * What the index job recorded: `skipped` when the file was no longer waiting (archived or indexed
 * meanwhile, or a repeated delivery), with nothing changed.
 */
export const KnowledgeIndexRecordDto = z
  .object({
    knowledgeFileId: IdSchema,
    state: KnowledgeFileStateSchema,
    chunks: z.number().int().min(0),
    replaced: z.number().int().min(0),
    skipped: z.boolean(),
  })
  .strict();
export type KnowledgeIndexRecordDto = z.infer<typeof KnowledgeIndexRecordDto>;

/** A vault file as the vault screen lists it. */
export const KnowledgeFileDto = z
  .object({
    id: IdSchema,
    /** Null for a file of the whole group. */
    entityId: EntityIdSchema.nullable(),
    fileId: IdSchema,
    title: KnowledgeTitleSchema,
    sensitivity: KnowledgeSensitivitySchema,
    sourceType: KnowledgeSourceTypeSchema,
    state: KnowledgeFileStateSchema,
    chunks: z.number().int().min(0),
    indexedAt: z.iso.datetime().nullable(),
    errorReason: KnowledgeErrorReasonSchema.nullable(),
    createdAt: z.iso.datetime(),
    /** When the file last changed state; a file waiting since long before is read again. */
    updatedAt: z.iso.datetime(),
  })
  .strict();
export type KnowledgeFileDto = z.infer<typeof KnowledgeFileDto>;

/**
 * One vault file as its page shows it: the list's fields, and a recording's transcript (K3) with
 * when a person last corrected it; both null for any other file, and the transcript null while a
 * recording has none yet. Read under the file's own row security, so a reader sees the transcript
 * of a recording only of a sensitivity they hold.
 */
export const KnowledgeFileDetailDto = KnowledgeFileDto.extend({
  transcript: z.string().nullable(),
  transcriptCorrectedAt: z.iso.datetime().nullable(),
}).strict();
export type KnowledgeFileDetailDto = z.infer<typeof KnowledgeFileDetailDto>;

/** A vault file's page with who added it, named only to who may change the vault; else null. */
export const KnowledgeFileFactsDto = KnowledgeFileDetailDto.extend({
  addedByName: z.string().nullable(),
}).strict();
export type KnowledgeFileFactsDto = z.infer<typeof KnowledgeFileFactsDto>;

/** The parts of a file's text one read answers. */
export const KNOWLEDGE_TEXT_PARTS = 20;

/** `readKnowledgeFileText`: a file's text from the part at `from`, the first being 0. */
export const ReadKnowledgeFileTextInput = z
  .object({
    knowledgeFileId: IdSchema,
    from: z.number().int().min(0).max(KNOWLEDGE_MAX_CHUNKS).default(0),
  })
  .strict();
export type ReadKnowledgeFileTextInput = z.input<typeof ReadKnowledgeFileTextInput>;

/**
 * A vault file's text as the assistants read it: its passages in order, identity numbers masked as
 * they are stored, each without the end of the one before that search keeps at its start.
 * `position` is a search hit's position; a file with nothing read, or archived, has no part.
 */
export const KnowledgeFileTextDto = z
  .object({
    knowledgeFileId: IdSchema,
    /** How many parts the file has in all. */
    total: z.number().int().min(0),
    parts: z.array(z.object({ position: z.number().int().min(0), text: z.string() }).strict()),
    /** The place the next read starts from; null at the end. */
    next: z.number().int().min(0).nullable(),
  })
  .strict();
export type KnowledgeFileTextDto = z.infer<typeof KnowledgeFileTextDto>;

/** A page of the vault's files, newest first; `nextCursor` reads the next page. */
export const KnowledgeFilePageDto = z
  .object({ files: z.array(KnowledgeFileDto), nextCursor: z.string().nullable() })
  .strict();
export type KnowledgeFilePageDto = z.infer<typeof KnowledgeFilePageDto>;

/**
 * The vault list's page, from the start or after the cursor of the page before: every file, or
 * those whose name has the words, of one kind, of one company or (`group`) of the whole group.
 */
export const ListKnowledgeFilesInput = z
  .object({
    query: z.string().trim().max(100).default(''),
    sourceType: KnowledgeSourceTypeSchema.nullable().default(null),
    company: z
      .union([z.literal('group'), EntityIdSchema])
      .nullable()
      .default(null),
    cursor: z.string().max(200).nullable().default(null),
  })
  .strict();
export type ListKnowledgeFilesInput = z.input<typeof ListKnowledgeFilesInput>;

/** The staff search: a question in the reader's own words. */
export const SearchKnowledgeInput = z.object({ query: z.string().trim().min(2).max(500) }).strict();
export type SearchKnowledgeInput = z.infer<typeof SearchKnowledgeInput>;

/** The most passages one search answers. */
export const KNOWLEDGE_SEARCH_LIMIT = 8;

/** One passage the search found, with the file it comes from; `distance` is cosine, 0 the closest. */
export const KnowledgeHitDto = z
  .object({
    knowledgeFileId: IdSchema,
    title: KnowledgeTitleSchema,
    position: z.number().int().min(0),
    text: z.string(),
    distance: z.number().min(0).max(2),
  })
  .strict();
export type KnowledgeHitDto = z.infer<typeof KnowledgeHitDto>;

/** The search's answer; `available` is false while the search service has no key. */
export const KnowledgeSearchDto = z
  .object({ available: z.boolean(), hits: z.array(KnowledgeHitDto) })
  .strict();
export type KnowledgeSearchDto = z.infer<typeof KnowledgeSearchDto>;
