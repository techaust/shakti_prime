import { z } from 'zod';
import {
  FileNameSchema,
  FilePurposeSchema,
  FileSha256Schema,
  StoredContentTypeSchema,
} from '../../api/files';
import { EntityIdSchema, IdSchema } from '../../ids';
import { FileKeySchema } from './uploads';

/*
 * No file without its row, and no row without its file (docs/04-architecture.md §9): what the
 * platform stores of its own has its row before its bytes, and the bytes a row does not hold are
 * deleted, by commands of the worker principal (`files.process`).
 */

/**
 * The purposes the platform stores itself through `files.file.reserve`: a call's recording, a
 * person's export and a file a customer sent on WhatsApp. A printed paper, a transcript, a
 * salary sheet and the copy of a customer's paper have a reservation of their own, beside what
 * they need of their record.
 */
export const RESERVED_FILE_PURPOSES = [
  'call_recording',
  'privacy_export',
  'whatsapp_media',
] as const;
export const ReservedFilePurposeSchema = z.enum(RESERVED_FILE_PURPOSES);
export type ReservedFilePurpose = z.infer<typeof ReservedFilePurposeSchema>;

const BucketSchema = z.string().regex(/^[a-z0-9][a-z0-9.-]{1,62}$/);

/** The content type of a person's export, which no upload has. */
export const EXPORT_CONTENT_TYPE = 'application/zip';

/** `files.file.reserve`: the row of a file whose bytes the worker is about to store. */
export const ReserveFileInput = z
  .object({
    entityId: EntityIdSchema,
    fileId: IdSchema,
    purpose: ReservedFilePurposeSchema,
    bucket: BucketSchema,
    key: FileKeySchema,
    name: FileNameSchema,
    contentType: z.union([StoredContentTypeSchema, z.literal(EXPORT_CONTENT_TYPE)]),
    size: z.number().int().min(1),
    sha256: FileSha256Schema,
  })
  .strict();
export type ReserveFileInput = z.infer<typeof ReserveFileInput>;

/**
 * What stands once a file is reserved: `reserved`, its row waits for the bytes; `recorded`, an
 * earlier try stored and recorded it already; `refused`, the file was deleted or refused
 * meanwhile (an erasure, a newer file), so its bytes are never stored.
 */
export const FILE_RESERVATIONS = ['reserved', 'recorded', 'refused'] as const;
export const FileReservationSchema = z.enum(FILE_RESERVATIONS);
export type FileReservation = z.infer<typeof FileReservationSchema>;

export const ReserveFileDto = z
  .object({ fileId: IdSchema, reservation: FileReservationSchema })
  .strict();
export type ReserveFileDto = z.infer<typeof ReserveFileDto>;

/**
 * `files.file.drop_bytes`: the bytes stored for a file whose row does not hold them (still
 * `pending`, refused, or deleted) are deleted while the row is held, so no other run can record
 * them in between. `forGood` also refuses a pending file, whose id no later try uses again.
 * `checkedCopy` deletes the checked copy an earlier delivery stored beside an upload still in its
 * checks, and nothing else.
 */
export const DropFileBytesInput = z
  .object({
    entityId: EntityIdSchema,
    fileId: IdSchema,
    forGood: z.boolean().default(false),
    checkedCopy: z.boolean().default(false),
  })
  .strict()
  .refine((input) => !(input.forGood && input.checkedCopy), { path: ['checkedCopy'] });
export type DropFileBytesInput = z.infer<typeof DropFileBytesInput>;

/** `dropped` is false when the row holds its bytes (or is not there), and nothing was deleted. */
export const DropFileBytesDto = z.object({ fileId: IdSchema, dropped: z.boolean() }).strict();
export type DropFileBytesDto = z.infer<typeof DropFileBytesDto>;

/** The most files one call of `files.file.record_refused` names. */
export const REFUSED_FILES_LIMIT = 500;

/**
 * `files.file.record_refused`: files whose bytes were due and the store refused to delete, each
 * marked with when that began; a mark that stands is left as it is.
 */
export const RecordRefusedFilesInput = z
  .object({
    entityId: EntityIdSchema,
    fileIds: z.array(IdSchema).min(1).max(REFUSED_FILES_LIMIT),
  })
  .strict();
export type RecordRefusedFilesInput = z.infer<typeof RecordRefusedFilesInput>;

export const RefusedFilesRecordedDto = z
  .object({ marked: z.number().int().min(0).max(REFUSED_FILES_LIMIT) })
  .strict();
export type RefusedFilesRecordedDto = z.infer<typeof RefusedFilesRecordedDto>;

/** How long the store may go on refusing a file before whoever looks after the system is told. */
export const REFUSED_TELL_DAYS = 2;

/** The kind of a file the store will not delete: its purpose, or `erased` for an erasure's. */
export const RefusedFileKindSchema = z.union([FilePurposeSchema, z.literal('erased')]);
export type RefusedFileKind = z.infer<typeof RefusedFileKindSchema>;

/** How many files of a company and kind the store has refused for `REFUSED_TELL_DAYS`. */
export const RefusedFilesDto = z
  .object({
    company: z.string().min(1),
    kind: RefusedFileKindSchema,
    files: z.number().int().min(1),
  })
  .strict();
export type RefusedFilesDto = z.infer<typeof RefusedFilesDto>;

/*
 * The round of stored files: the store's keys held against the rows, a few pages an hour, so bytes
 * no row holds are found and, two days old, deleted.
 */

/** How old bytes no row holds must be before the round deletes them. */
export const UNHELD_AFTER_DAYS = 2;

/** The most keys one question about their rows may name: a page of the store's listing. */
export const STANDING_KEYS_MAX = 1000;

export const STORED_KEY_STANDINGS = ['recorded', 'unrecorded', 'unknown'] as const;
/**
 * How a key of the store stands: `recorded`, a row holds it or has a sweep of its own to delete it;
 * `unrecorded`, none does; `unknown`, not a key the app makes, which is left alone.
 */
export const StoredKeyStandingSchema = z.enum(STORED_KEY_STANDINGS);
export type StoredKeyStanding = z.infer<typeof StoredKeyStandingSchema>;

/** By kind of file; a kind with none is left out. */
const CountByKind = z.partialRecord(FilePurposeSchema, z.number().int().min(0));

/** What a round has counted so far; the last step of a round holds the whole round's. */
export const StoredRoundCountsSchema = z
  .object({
    listed: z.number().int().min(0),
    recorded: z.number().int().min(0),
    /** No row, and younger than `UNHELD_AFTER_DAYS`: left for a later round. */
    young: z.number().int().min(0),
    unknown: z.number().int().min(0),
    /** No row and old enough, by kind; `deleted` are those of them that went. */
    unrecorded: CountByKind,
    deleted: CountByKind,
    /** Those the store would not delete, by `<company id>:<kind>`. */
    refused: z.record(z.string().regex(/^[0-9]{1,5}:[a-z_]{1,40}$/), z.number().int().min(0)),
  })
  .strict();
export type StoredRoundCounts = z.infer<typeof StoredRoundCountsSchema>;

/** `files.round.record`: one step of the round, and where the next goes on (null at its end). */
export const RecordStoredRoundInput = z
  .object({
    bucket: BucketSchema,
    startedAt: z.iso.datetime(),
    resumeKey: z.string().min(1).max(300).nullable(),
    counts: StoredRoundCountsSchema,
    /** What this step alone deleted and was refused. */
    deleted: z.number().int().min(0),
    refused: z.number().int().min(0),
  })
  .strict();
export type RecordStoredRoundInput = z.infer<typeof RecordStoredRoundInput>;

export const StoredRoundRecordedDto = z.object({ finished: z.boolean() }).strict();
export type StoredRoundRecordedDto = z.infer<typeof StoredRoundRecordedDto>;

/**
 * `files.unheld.delete`: the bytes under one key of a company that the round found with no row,
 * deleted after its rows were asked for once more, under a lock no new row passes.
 */
export const DeleteUnheldFileInput = z
  .object({
    entityId: EntityIdSchema,
    bucket: BucketSchema,
    key: FileKeySchema,
    /** When the store says its newest version was stored. */
    storedAt: z.iso.datetime(),
  })
  .strict();
export type DeleteUnheldFileInput = z.infer<typeof DeleteUnheldFileInput>;

/** `deleted` is false when a row holds the key after all, and nothing was deleted. */
export const UnheldFileDeletedDto = z.object({ deleted: z.boolean() }).strict();
export type UnheldFileDeletedDto = z.infer<typeof UnheldFileDeletedDto>;
