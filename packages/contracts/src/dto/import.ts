import { z } from 'zod';
import { ImportMappingSchema } from '../commands/imports/jobs';
import { EntityIdSchema, IdSchema } from '../ids';
import { VendorNamesakeDto } from '../procurement/vendors';
import {
  ImportCreatedTypeSchema,
  ImportDedupeMatchSchema,
  ImportFormatSchema,
  ImportJobStateSchema,
  ImportKindSchema,
  ImportRowErrorCodeSchema,
  ImportFieldSchema,
  ImportRowStateSchema,
} from '../imports/enums';

const Count = z.number().int().min(0);

/** An import job as the import screens see it (docs/03-roadmap-appendix/backend-weeks-3-5.md §8). Strict. */
export const ImportJobDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    kind: ImportKindSchema,
    state: ImportJobStateSchema,
    file: z
      .object({
        id: IdSchema,
        name: z.string(),
        size: Count,
        /** When the file's bytes were deleted from the store, once the job no longer needed them. */
        deletedAt: z.iso.datetime().nullable(),
      })
      .strict(),
    format: ImportFormatSchema,
    templateId: IdSchema.nullable(),
    columns: z.array(z.string()),
    mapping: ImportMappingSchema.nullable(),
    totalRows: Count,
    validRows: Count,
    invalidRows: Count,
    skippedRows: Count,
    committedRows: Count,
    /** The batch that failed, counted from 1, when the job stopped as `failed`. */
    failedBatch: z.number().int().min(1).nullable(),
    /**
     * The companies the checked rows name, the job's own included, and those through which the
     * importer saw a customer a row is linked to; null until the rows are checked. Adding the rows
     * and undoing them need a request that acts for all of them.
     */
    entityIds: z.array(EntityIdSchema).nullable(),
    /** The file's columns left out because they hold Aadhaar numbers, by their names. */
    leftOutColumns: z.array(z.string()),
    /** Cells in which an Aadhaar number written among other text was masked to its last four. */
    maskedValues: Count,
    /**
     * When what the file's rows said was cleared, the reconciliation period after the job ended
     * (or was left); each row's state, what it made and why it was refused stay.
     */
    purgedAt: z.iso.datetime().nullable(),
    createdBy: IdSchema,
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict();
export type ImportJobDto = z.infer<typeof ImportJobDto>;

/** A finding on one row: the field it concerns (or the whole row) and why. */
export const ImportRowErrorDto = z
  .object({
    field: ImportFieldSchema.or(z.literal('row')),
    code: ImportRowErrorCodeSchema,
  })
  .strict();
export type ImportRowErrorDto = z.infer<typeof ImportRowErrorDto>;

/**
 * Possible duplicates of a row: an earlier row of the same file with the same phone, and
 * customers the caller can already see with that phone or with the same name in the same
 * village, each with the reason it was suggested. Suggestions only, but for a customers file:
 * a row whose mobile number belongs to a customer the caller can see is linked to that customer
 * (`linkedTo`), and a row with a site that is folded or linked says what became of it (`site`).
 * A vendors row with a GSTIN already on the list says which vendor it changes (`updates`); one with
 * no GSTIN is suggested the vendors of its name (`vendors`) and another row of
 * the file with it (`sameNameRowNo`); it still adds a vendor of its own when the rows are added.
 */
export const ImportDedupeDto = z
  .object({
    inFileRowNo: z.number().int().min(1).nullable(),
    /** A customers row: the existing customer it is added to instead of making a new one. */
    linkedTo: IdSchema.optional(),
    /**
     * A customers row with a site, folded into an earlier one: its site is added to that
     * customer, is the same as one already there, or is past the most one customer takes. A row
     * linked to an existing customer, or folded into one that is, adds no site: `kept`, the
     * customer's sites stay as they are.
     */
    site: z.enum(['added', 'same', 'too_many', 'kept']).optional(),
    /** A vendors row whose GSTIN is a vendor's already: the vendor whose details it changes. */
    updates: IdSchema.optional(),
    /** That vendor was entered after the file was brought in, so the person is asked to look. */
    enteredSince: z.literal(true).optional(),
    /** A vendors row with no GSTIN: the vendors with its name, archived ones too. */
    vendors: z.array(IdSchema).min(1).max(5).optional(),
    /** A vendors row with no GSTIN: the first other row of the file that adds a vendor of its name. */
    sameNameRowNo: z.number().int().min(1).optional(),
    existing: z
      .array(
        z
          .object({
            accountId: IdSchema,
            contactId: IdSchema,
            /** Rows previewed before name and village matching were suggested by phone only. */
            matchedBy: ImportDedupeMatchSchema.default('phone'),
          })
          .strict(),
      )
      .max(5),
  })
  .strict();
export type ImportDedupeDto = z.infer<typeof ImportDedupeDto>;

/** How many rows of a file have more parts than its headings, so that none of them is added. */
export const ImportRowsPastHeadingsDto = z.object({ rows: Count }).strict();
export type ImportRowsPastHeadingsDto = z.infer<typeof ImportRowsPastHeadingsDto>;

export const ImportRowDto = z
  .object({
    rowNo: z.number().int().min(1),
    state: ImportRowStateSchema,
    raw: z.record(z.string(), z.string()),
    errors: z.array(ImportRowErrorDto),
    dedupe: ImportDedupeDto.nullable(),
    createdType: ImportCreatedTypeSchema.nullable(),
    createdId: IdSchema.nullable(),
    committedBatch: z.number().int().min(1).nullable(),
    /** The job was undone, and the undo left this row's record as it was, because it is in use. */
    kept: z.boolean(),
  })
  .strict();
export type ImportRowDto = z.infer<typeof ImportRowDto>;

export const ImportRowPage = z
  .object({
    rows: z.array(ImportRowDto),
    /** Pass as `after` for the next page; null on the last page. */
    nextAfter: z.number().int().min(1).nullable(),
    /**
     * The names of the customers this page's dedupe suggestions point at, by account id, as the
     * caller may read them; a customer they can no longer see is left out.
     */
    customers: z.record(z.string(), z.string()),
    /**
     * The vendors this page's suggestions point at, by id, as the caller may read them; a vendor
     * they can't see is left out.
     */
    vendors: z.record(z.string(), VendorNamesakeDto),
  })
  .strict();
export type ImportRowPage = z.infer<typeof ImportRowPage>;

/** One page of import jobs, newest first, with the names of the people who started them. */
export const ImportJobPage = z
  .object({
    items: z.array(ImportJobDto),
    /** Display names by principal id, for `createdBy`. */
    creators: z.record(z.string(), z.string()),
    /** Pass as `cursor` for the next page; null on the last page. */
    nextCursor: z.string().nullable(),
  })
  .strict();
export type ImportJobPage = z.infer<typeof ImportJobPage>;

/** How many imports each of the screen's two lists holds, in the companies of the request. */
export const ImportTabsDto = z.object({ toFinish: Count, ended: Count }).strict();
export type ImportTabsDto = z.infer<typeof ImportTabsDto>;

export const ImportTemplateDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    kind: ImportKindSchema,
    name: z.string(),
    mapping: ImportMappingSchema,
    updatedAt: z.iso.datetime(),
  })
  .strict();
export type ImportTemplateDto = z.infer<typeof ImportTemplateDto>;

/** The rows of a job refused for one reason: each refused row counts once, under its first finding. */
export const ImportRefusalCountDto = z
  .object({ reason: ImportRowErrorCodeSchema, rows: Count })
  .strict();
export type ImportRefusalCountDto = z.infer<typeof ImportRefusalCountDto>;

/**
 * The reconciliation of one import job (IMP-01, IMP-02): every row of the file counted once, by
 * what became of it, all read from what the import stored. `created` made a new record; `attached`
 * was added to a record already there (a customer the number belongs to, a vendor updated by its
 * GSTIN, an item changed, an office of the PIN code list corrected); `skipped` repeated an earlier
 * row of the file;
 * `refused` could not be imported; `waiting` is checked but not added yet; `undone` was added and
 * taken back by the job's rollback; `kept` was added and left there by it, because it is in use. The
 * seven add up to `rowsIn`, `rowsIn` is the count of rows the
 * job recorded when the file was read (`fileRows`), and `refusedByReason` adds up to `refused`.
 * `suggested` is how many of the rows ready to add may already be on the list, for the person to
 * look at before adding them (`ListImportRowsInput.suggested` lists them).
 */
export const ImportReconciliationDto = z
  .object({
    jobId: IdSchema,
    entityId: EntityIdSchema,
    kind: ImportKindSchema,
    state: ImportJobStateSchema,
    /** The rows the job recorded when it read the file (`import_jobs.total_rows`). */
    fileRows: Count,
    rowsIn: Count,
    created: Count,
    attached: Count,
    skipped: Count,
    refused: Count,
    waiting: Count,
    undone: Count,
    kept: Count,
    suggested: Count,
    refusedByReason: z.array(ImportRefusalCountDto),
  })
  .strict()
  .refine(
    (r) =>
      r.rowsIn === r.fileRows &&
      r.created + r.attached + r.skipped + r.refused + r.waiting + r.undone + r.kept === r.rowsIn &&
      r.refusedByReason.reduce((sum, x) => sum + x.rows, 0) === r.refused,
    { error: 'the counts do not add up to the rows of the file' },
  );
export type ImportReconciliationDto = z.infer<typeof ImportReconciliationDto>;
