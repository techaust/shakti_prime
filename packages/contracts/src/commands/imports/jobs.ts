import { z } from 'zod';
import { AccountTypeSchema, CustomerLanguageSchema, SiteTypeSchema } from '../../crm/enums';
import { ImportJobSortSchema } from '../../dto/list-sort';
import { EntityIdSchema, IdSchema } from '../../ids';
import {
  AccountImportFieldSchema,
  IMPLEMENTED_IMPORT_KINDS,
  IMPORT_LIMITS,
  ImportFieldSchema,
  ImportFormatSchema,
  ImportKindSchema,
  ImportRowStateSchema,
  ItemImportFieldSchema,
  LeadImportFieldSchema,
  PinCodeImportFieldSchema,
  VendorImportFieldSchema,
  OpeningStockImportFieldSchema,
  InstalledBaseImportFieldSchema,
  type ImplementedImportKind,
  type LeadImportField,
} from '../../imports/enums';

/** A column name as the header row gives it, made unique by the parser. */
export const ImportColumnSchema = z.string().min(1).max(IMPORT_LIMITS.maxHeaderLength);

/**
 * The name a column has whose cells stand past the last heading of the file ("No heading 1"). A row
 * with anything there may have been cut at a comma, so that each part after it stands under the
 * wrong heading: it is a row to correct, never one to add. The rows to correct are downloaded under
 * the same name, so a file brought back unchanged is refused again.
 */
export const IMPORT_PAST_HEADINGS = /^No heading \d+/;

/** Whether a column of an import holds what stands past the file's headings. */
export function isPastHeadings(column: string): boolean {
  return IMPORT_PAST_HEADINGS.test(column);
}

const Code = z.string().trim().min(1).max(40);

/** A column fills one field at most. */
function columnsUnique(m: { columns: Partial<Record<string, string>> }): boolean {
  const used = Object.values(m.columns);
  return new Set(used).size === used.length;
}

/**
 * How the columns of a leads file fill a lead (docs/03-roadmap-appendix/backend-weeks-3-5.md §8). `columns`
 * names the file column for each field; `defaults` fill a field no column gives, or a blank cell.
 * The contact's name and phone must come from the file, and every row needs a pipeline.
 */
export const LeadImportMappingSchema = z
  .object({
    columns: z.partialRecord(LeadImportFieldSchema, ImportColumnSchema),
    defaults: z
      .object({
        pipelineKey: Code.optional(),
        accountType: AccountTypeSchema.optional(),
        preferredLanguage: CustomerLanguageSchema.optional(),
        siteType: SiteTypeSchema.optional(),
        sourceCode: Code.optional(),
      })
      .strict()
      .default({}),
  })
  .strict()
  .refine((m) => m.columns.contactName !== undefined && m.columns.phone !== undefined, {
    error: 'the name and phone columns are required',
    path: ['columns'],
  })
  .refine((m) => m.columns.pipelineKey !== undefined || m.defaults.pipelineKey !== undefined, {
    error: 'a pipeline column or default is required',
    path: ['defaults', 'pipelineKey'],
  })
  .refine(columnsUnique, { error: 'a column fills one field only', path: ['columns'] });
export type LeadImportMapping = z.infer<typeof LeadImportMappingSchema>;
export type { LeadImportField };

/**
 * How the columns of a customers file fill a customer (docs/03-roadmap-appendix/phase1.md §6.3): the contact's
 * name and phone come from the file; a `company` column names each row's company, else the job's.
 */
export const AccountImportMappingSchema = z
  .object({
    columns: z.partialRecord(AccountImportFieldSchema, ImportColumnSchema),
    defaults: z
      .object({
        accountType: AccountTypeSchema.optional(),
        preferredLanguage: CustomerLanguageSchema.optional(),
        siteType: SiteTypeSchema.optional(),
      })
      .strict()
      .default({}),
  })
  .strict()
  .refine((m) => m.columns.contactName !== undefined && m.columns.phone !== undefined, {
    error: 'the name and phone columns are required',
    path: ['columns'],
  })
  .refine(columnsUnique, { error: 'a column fills one field only', path: ['columns'] });
export type AccountImportMapping = z.infer<typeof AccountImportMappingSchema>;

/**
 * How the columns of the India Post directory fill the PIN code master: the PIN, the office's
 * name and its district are required; the taluk and the state are kept when the file has them.
 */
export const PinCodeImportMappingSchema = z
  .object({
    columns: z.partialRecord(PinCodeImportFieldSchema, ImportColumnSchema),
    defaults: z.object({}).strict().default({}),
  })
  .strict()
  .refine(
    (m) =>
      m.columns.pin !== undefined &&
      m.columns.officeName !== undefined &&
      m.columns.district !== undefined,
    { error: 'the PIN, office and district columns are required', path: ['columns'] },
  )
  .refine(columnsUnique, { error: 'a column fills one field only', path: ['columns'] });
export type PinCodeImportMapping = z.infer<typeof PinCodeImportMappingSchema>;

/**
 * U1: how the columns of a vendor list fill the vendor master: the vendor's name is required; a
 * row's person is kept when it has a name.
 */
export const VendorImportMappingSchema = z
  .object({
    columns: z.partialRecord(VendorImportFieldSchema, ImportColumnSchema),
    defaults: z.object({}).strict().default({}),
  })
  .strict()
  .refine((m) => m.columns.vendorName !== undefined, {
    error: 'the vendor name column is required',
    path: ['columns'],
  })
  .refine(columnsUnique, { error: 'a column fills one field only', path: ['columns'] });
export type VendorImportMapping = z.infer<typeof VendorImportMappingSchema>;

/**
 * H1: how the columns of an opening stock file fill a movement: the hub, bin, stock code, quantity
 * and unit cost are required; the serial and the company when the file has them.
 */
export const OpeningStockImportMappingSchema = z
  .object({
    columns: z.partialRecord(OpeningStockImportFieldSchema, ImportColumnSchema),
    defaults: z.object({}).strict().default({}),
  })
  .strict()
  .refine(
    (m) =>
      m.columns.hub !== undefined &&
      m.columns.bin !== undefined &&
      m.columns.sku !== undefined &&
      m.columns.qty !== undefined &&
      m.columns.unitCost !== undefined,
    {
      error: 'the hub, bin, stock code, quantity and cost columns are required',
      path: ['columns'],
    },
  )
  .refine(columnsUnique, { error: 'a column fills one field only', path: ['columns'] });
export type OpeningStockImportMapping = z.infer<typeof OpeningStockImportMappingSchema>;

/**
 * R3: how the columns of an installed base file fill a serial: the stock code, serial number,
 * customer's mobile number and delivery date are required; the rest when the file has them.
 */
export const InstalledBaseImportMappingSchema = z
  .object({
    columns: z.partialRecord(InstalledBaseImportFieldSchema, ImportColumnSchema),
    defaults: z.object({}).strict().default({}),
  })
  .strict()
  .refine(
    (m) =>
      m.columns.sku !== undefined &&
      m.columns.serialNo !== undefined &&
      m.columns.phone !== undefined &&
      m.columns.deliveredOn !== undefined,
    {
      error: 'the stock code, serial, mobile number and delivery date columns are required',
      path: ['columns'],
    },
  )
  .refine(columnsUnique, { error: 'a column fills one field only', path: ['columns'] });
export type InstalledBaseImportMapping = z.infer<typeof InstalledBaseImportMappingSchema>;

/**
 * How the columns of an items file fill the catalogue (phase3 §6.1): the item code is required, to
 * find or make each item; every other column is taken when the file has it.
 */
export const ItemImportMappingSchema = z
  .object({
    columns: z.partialRecord(ItemImportFieldSchema, ImportColumnSchema),
    defaults: z.object({}).strict().default({}),
  })
  .strict()
  .refine((m) => m.columns.sku !== undefined, {
    error: 'the item code column is required',
    path: ['columns'],
  })
  .refine(columnsUnique, { error: 'a column fills one field only', path: ['columns'] });
export type ItemImportMapping = z.infer<typeof ItemImportMappingSchema>;

/**
 * A mapping of any kind, as a job or a template stores it and the screens read it. The command
 * checks it again against the job's own kind (`importMappingSchemaFor`).
 */
export const ImportMappingSchema = z
  .object({
    columns: z.partialRecord(ImportFieldSchema, ImportColumnSchema),
    defaults: z
      .object({
        pipelineKey: Code.optional(),
        accountType: AccountTypeSchema.optional(),
        preferredLanguage: CustomerLanguageSchema.optional(),
        siteType: SiteTypeSchema.optional(),
        sourceCode: Code.optional(),
      })
      .strict()
      .default({}),
  })
  .strict()
  .refine(columnsUnique, { error: 'a column fills one field only', path: ['columns'] });
export type ImportMapping = z.infer<typeof ImportMappingSchema>;

/** The mapping rules of one kind. */
export function importMappingSchemaFor(kind: ImplementedImportKind) {
  switch (kind) {
    case 'leads':
      return LeadImportMappingSchema;
    case 'accounts':
      return AccountImportMappingSchema;
    case 'pin_codes':
      return PinCodeImportMappingSchema;
    case 'vendors':
      return VendorImportMappingSchema;
    // H1 stock ledger
    case 'opening_stock':
      return OpeningStockImportMappingSchema;
    case 'items':
      return ItemImportMappingSchema;
    // R3 warranty claims
    case 'installed_base':
      return InstalledBaseImportMappingSchema;
  }
}

/** A kind a job may be created for today. */
export const ImplementedImportKindSchema = z.enum(IMPLEMENTED_IMPORT_KINDS);

/**
 * `imports.job.create`: an uploaded import file of the company, read and parsed by the server
 * (the streaming reader for a workbook), becomes a job in `uploaded` with one pending row per data
 * row (IMP-01). The file came through the pre-signed upload and passed its checks (`ready`); one
 * file starts one job, and the same content cannot start a second job in the company. The rows
 * never reach the audit trail (the command records a summary instead).
 */
export const CreateImportJobInput = z
  .object({
    entityId: EntityIdSchema,
    kind: ImplementedImportKindSchema,
    fileId: IdSchema,
    format: ImportFormatSchema,
    columns: z
      .array(ImportColumnSchema)
      .min(1)
      .max(IMPORT_LIMITS.maxColumns)
      .refine((c) => new Set(c).size === c.length, { error: 'column names must be unique' }),
    rows: z
      .array(z.array(z.string().max(IMPORT_LIMITS.maxCellLength)).max(IMPORT_LIMITS.maxColumns))
      .min(1)
      .max(IMPORT_LIMITS.maxRows),
    /**
     * The columns the reader left out because they hold Aadhaar numbers, by the names the file
     * gave them; the command checks the rows again and adds any it finds.
     */
    leftOutColumns: z.array(ImportColumnSchema).max(IMPORT_LIMITS.maxColumns).default([]),
    /** Cells the reader found an Aadhaar number in, among other text, and masked. */
    maskedValues: z
      .number()
      .int()
      .min(0)
      .max(IMPORT_LIMITS.maxRows * IMPORT_LIMITS.maxColumns)
      .default(0),
  })
  .strict()
  .refine((v) => v.rows.every((r) => r.length <= v.columns.length), {
    error: 'a row has more cells than the header',
    path: ['rows'],
  });
export type CreateImportJobInput = z.infer<typeof CreateImportJobInput>;

/**
 * The import screen's second call, once its file is uploaded and checked: the company, what the
 * file holds, and the uploaded file. The server reads the file and starts the job.
 */
export const StartImportInput = z
  .object({
    entityId: EntityIdSchema,
    kind: ImplementedImportKindSchema,
    fileId: IdSchema,
  })
  .strict();
export type StartImportInput = z.infer<typeof StartImportInput>;

const JobRef = { entityId: EntityIdSchema, jobId: IdSchema };

/** How a file's columns were matched as the form opened; null where they were not yet. */
export const ImportMappingAsRead = z.object({
  mapping: ImportMappingSchema.nullable(),
});
export type ImportMappingAsRead = z.infer<typeof ImportMappingAsRead>;

/**
 * `imports.job.map`: the job's columns are matched to lead fields, from a mapping given now or a
 * saved template of the same kind, and optionally saved as a new template.
 */
export const MapImportJobInput = z
  .object({
    ...JobRef,
    templateId: IdSchema.optional(),
    mapping: ImportMappingSchema.optional(),
    saveAsTemplate: z
      .object({ name: z.string().trim().min(2).max(80) })
      .strict()
      .optional(),
    seen: ImportMappingAsRead.strict().optional(),
  })
  .strict()
  .refine((v) => (v.templateId === undefined) !== (v.mapping === undefined), {
    error: 'give a mapping or a template, not both',
    path: ['mapping'],
  })
  .refine((v) => v.saveAsTemplate === undefined || v.mapping !== undefined, {
    error: 'only a new mapping can be saved as a template',
    path: ['saveAsTemplate'],
  });
export type MapImportJobInput = z.infer<typeof MapImportJobInput>;

/** `imports.job.preview`: every row validated and checked for duplicates. */
export const PreviewImportJobInput = z.object(JobRef).strict();
export type PreviewImportJobInput = z.infer<typeof PreviewImportJobInput>;

/**
 * `imports.job.fail` (the import worker): a committing job whose worker call still failed on its
 * last queue retry stops as `failed`, so it never waits for ever.
 */
export const FailImportJobInput = z.object(JobRef).strict();
export type FailImportJobInput = z.infer<typeof FailImportJobInput>;

/**
 * The check of a file as its page showed it: how many rows go in now, and how its columns were
 * matched.
 */
export const ImportCheckAsRead = z.object({
  readyRows: z.number().int().min(0),
  mapping: ImportMappingSchema.nullable(),
});
export type ImportCheckAsRead = z.infer<typeof ImportCheckAsRead>;

/** `imports.job.commit`: a previewed job with valid rows starts committing. */
export const CommitImportJobInput = z
  .object({ ...JobRef, seen: ImportCheckAsRead.strict().optional() })
  .strict();
export type CommitImportJobInput = z.infer<typeof CommitImportJobInput>;

/**
 * `imports.job.commit_batch`: the worker commits the next batch of valid rows in one transaction.
 * A smaller batch is allowed for tests and for a slow day; never a larger one.
 */
export const CommitImportBatchInput = z
  .object({
    ...JobRef,
    batchSize: z
      .number()
      .int()
      .min(1)
      .max(IMPORT_LIMITS.batchSize)
      .default(IMPORT_LIMITS.batchSize),
  })
  .strict();
export type CommitImportBatchInput = z.infer<typeof CommitImportBatchInput>;

/** `imports.job.rollback`: every record the job created is archived, newest row first. */
export const RollbackImportJobInput = z.object(JobRef).strict();
export type RollbackImportJobInput = z.infer<typeof RollbackImportJobInput>;

/**
 * `imports.job.discard` (vs-buying): an import nothing was added from yet is thrown away, and what
 * its rows said is cleared in the same transaction.
 */
export const DiscardImportJobInput = z.object(JobRef).strict();
export type DiscardImportJobInput = z.infer<typeof DiscardImportJobInput>;

/** The ready-made file of one kind (vs-buying): its headings only, for a kind the person may bring in. */
export const ImportReadyFileInput = z.object({ kind: z.enum(IMPLEMENTED_IMPORT_KINDS) }).strict();
export type ImportReadyFileInput = z.infer<typeof ImportReadyFileInput>;

/** Reads for the import screens. */
export const GetImportJobInput = z.object(JobRef).strict();
export type GetImportJobInput = z.infer<typeof GetImportJobInput>;

export const ListImportRowsInput = z
  .object({
    ...JobRef,
    state: ImportRowStateSchema.optional(),
    /** Only the rows ready to add that may already be on the list, whatever the kind. */
    suggested: z.literal(true).optional(),
    /** The last row number of the previous page. */
    after: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(200).default(50),
  })
  .strict();
export type ListImportRowsInput = z.infer<typeof ListImportRowsInput>;

/**
 * The two lists of the import screen: the files still to be added (or stopped part way), and those
 * that ended: added, taken back or thrown away.
 */
export const IMPORT_JOB_STAGES = ['to_finish', 'ended'] as const;
export const ImportJobStageSchema = z.enum(IMPORT_JOB_STAGES);
export type ImportJobStage = z.infer<typeof ImportJobStageSchema>;

/**
 * The import screen's list: the jobs of one company, or of every company of the request when
 * `entityId` is left out, newest first unless another order is asked for, keyset-paginated by the
 * opaque `cursor` of the last page.
 */
export const ListImportJobsInput = z
  .object({
    entityId: EntityIdSchema.optional(),
    cursor: z.string().min(1).max(512).optional(),
    limit: z.number().int().min(1).max(100).default(25),
    stage: ImportJobStageSchema.optional(),
    kind: z.enum(IMPLEMENTED_IMPORT_KINDS).optional(),
    /** Part of the file's name. */
    search: z.string().trim().min(1).max(80).optional(),
    sort: ImportJobSortSchema.optional(),
  })
  .strict();
export type ListImportJobsInput = z.infer<typeof ListImportJobsInput>;

export const ListImportTemplatesInput = z
  .object({ entityId: EntityIdSchema, kind: ImportKindSchema })
  .strict();
export type ListImportTemplatesInput = z.infer<typeof ListImportTemplatesInput>;
