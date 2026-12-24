import { z } from 'zod';
import type { FilePurpose } from '../../api/files';
import { EntityIdSchema, IdSchema } from '../../ids';
import type { FeatureFlagKey } from '../admin/feature-flags';
import { RetiredFileDueDto } from '../print/print';
import { FileKeySchema } from './uploads';

// What the hourly files sweep deletes because no record names it (docs/05-database.md §7): the
// photos and signatures people took for a record that never came, and the bytes of printed papers
// whose file was never recorded.

/**
 * A legal hold on a company's files: on for the company or, with no company, for the whole group,
 * the two deletions here stop until it is off again (`app.files_held()`). Unlike every other flag,
 * a company's own row that is off never lifts the group's. Switched with `admin.flag.set`.
 */
export const FILES_LEGAL_HOLD_FLAG: FeatureFlagKey = 'files.legal_hold';

/** The files a person takes for a record that is sent after them, from the phone or the website. */
export const TAKEN_FOR_A_RECORD_PURPOSES = [
  'survey_photo',
  'qc_photo',
  'arrival_photo',
  'signature',
  'attendance_selfie',
  'expense_receipt',
] as const satisfies readonly FilePurpose[];

/** The most files one step of the pass looks at in a company. */
export const UNUSED_FILES_EXAMINED = 1000;

/**
 * `files.unused.retire` (the files sweep, `files.process`): one step of the pass over a company's
 * checked photos and signatures that came before `before`, and at least 60 days ago by the
 * database's clock; those no record names are refused (`file_unused`).
 */
export const RetireUnusedFilesInput = z
  .object({ entityId: EntityIdSchema, before: z.iso.datetime() })
  .strict();
export type RetireUnusedFilesInput = z.infer<typeof RetireUnusedFilesInput>;

/** How many the step refused, and whether files are left to look at. */
export const RetireUnusedFilesDto = z
  .object({ retired: z.number().int().min(0).max(UNUSED_FILES_EXAMINED), more: z.boolean() })
  .strict();
export type RetireUnusedFilesDto = z.infer<typeof RetireUnusedFilesDto>;

/** The most refused files the sweep deletes in one company at a time. */
export const UNUSED_FILES_SWEEP_LIMIT = 100;

/** A refused file whose bytes are due, with the upload's own key where the checks kept a copy. */
export const UnusedFileDueDto = RetiredFileDueDto.extend({
  originalKey: FileKeySchema.nullable(),
}).strict();
export type UnusedFileDueDto = z.infer<typeof UnusedFileDueDto>;

/**
 * `files.unused.record_deleted` (the files sweep, `files.process`): the refused files of one
 * company whose bytes the worker deleted from the store; `before` is the sweep's cut-off, checked
 * again.
 */
export const RecordUnusedFilesDeletedInput = z
  .object({
    entityId: EntityIdSchema,
    fileIds: z.array(IdSchema).min(1).max(UNUSED_FILES_SWEEP_LIMIT),
    before: z.iso.datetime(),
  })
  .strict();
export type RecordUnusedFilesDeletedInput = z.infer<typeof RecordUnusedFilesDeletedInput>;

export const UnusedFilesDeletedDto = z
  .object({ deleted: z.number().int().min(0).max(UNUSED_FILES_SWEEP_LIMIT) })
  .strict();
export type UnusedFilesDeletedDto = z.infer<typeof UnusedFilesDeletedDto>;

/** The most keys of printed papers looked up at once. */
export const PRINTED_KEYS_MAX = 1000;

/**
 * `files.printed_keys.record` (the files sweep, `files.process`): one company's run over the keys of
 * its printed papers: when it began, the keys no file named that it removed, those the store
 * refused, and the last key it looked at when it stopped before the end (null at the end).
 */
export const RecordPrintedKeysInput = z
  .object({
    entityId: EntityIdSchema,
    startedAt: z.iso.datetime(),
    removed: z.number().int().min(0),
    failed: z.number().int().min(0),
    resumeKey: FileKeySchema.nullable(),
  })
  .strict();
export type RecordPrintedKeysInput = z.infer<typeof RecordPrintedKeysInput>;

export const RecordPrintedKeysDto = z
  .object({ removed: z.number().int().min(0), failed: z.number().int().min(0) })
  .strict();
export type RecordPrintedKeysDto = z.infer<typeof RecordPrintedKeysDto>;
