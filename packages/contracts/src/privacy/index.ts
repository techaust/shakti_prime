import { z } from 'zod';
import { FileNameSchema } from '../api/files';
import { EmailSchema } from '../auth/enums';
import { PhoneInputSchema } from '../crm/phone';
import { EntityIdSchema, IdSchema } from '../ids';
import { CalendarDateSchema } from '../tax/engine';

/**
 * DP1: a person's rights requests under the DPDP Act and the privacy incident register
 * (docs/runs/phase7/dp1-privacy-rights.md, BLUEPRINT §7.5, SECURITY §5). Every date a request is
 * due by and every deadline of an incident comes from a named default pending legal advice
 * (`WORKSHOP_DEFAULTS.privacy`), never from a number this code calls the law's.
 */

/** What a person asks for; equal to `privacy_requests_kind_check`. */
export const PRIVACY_REQUEST_KINDS = [
  'access',
  'correction',
  'erasure',
  'grievance',
  'consent_withdrawal',
] as const;
export const PrivacyRequestKindSchema = z.enum(PRIVACY_REQUEST_KINDS);
export type PrivacyRequestKind = z.infer<typeof PrivacyRequestKindSchema>;

/**
 * Who the request is about, by reference: a lead of the company (its customer is the person), a
 * person of a customer the company deals with, or someone on the company's staff. Equal to
 * `privacy_requests_subject_kind_check`.
 */
export const PRIVACY_SUBJECT_KINDS = ['lead', 'contact', 'employee'] as const;
export const PrivacySubjectKindSchema = z.enum(PRIVACY_SUBJECT_KINDS);
export type PrivacySubjectKind = z.infer<typeof PrivacySubjectKindSchema>;

/** The `privacy_request` machine's states; equal to `privacy_requests_state_check`. */
export const PRIVACY_REQUEST_STATES = ['received', 'in_progress', 'answered', 'refused'] as const;
export const PrivacyRequestStateSchema = z.enum(PRIVACY_REQUEST_STATES);
export type PrivacyRequestState = z.infer<typeof PrivacyRequestStateSchema>;

/** The states a request is still open in. */
export const OPEN_PRIVACY_REQUEST_STATES = [
  'received',
  'in_progress',
] as const satisfies readonly PrivacyRequestState[];

/**
 * The parts of an access request's export, one CSV file each. A part holds only the columns the
 * export lists for it (`packages/domain/src/privacy/export.ts`), masked as the screens mask them,
 * and never a cost, a margin or a supplier's rate.
 */
export const PRIVACY_EXPORT_SECTIONS = [
  'people',
  'phones',
  'customers',
  'sites',
  'consents',
  'leads',
  'timeline',
  'calls',
  'tasks',
  'quotes',
  'orders',
  'messages',
  'warranty_claims',
  'projects',
  'employee',
  'leave',
] as const;
export const PrivacyExportSectionSchema = z.enum(PRIVACY_EXPORT_SECTIONS);
export type PrivacyExportSection = z.infer<typeof PrivacyExportSectionSchema>;

/** Who is told of an incident; equal to the notification columns of `privacy_incidents`. */
export const PRIVACY_INCIDENT_PARTIES = ['board', 'people'] as const;
export const PrivacyIncidentPartySchema = z.enum(PRIVACY_INCIDENT_PARTIES);
export type PrivacyIncidentParty = z.infer<typeof PrivacyIncidentPartySchema>;

const Details = z.string().trim().min(3).max(2000);
const Answer = z.string().trim().min(3).max(2000);
const Reason = z.string().trim().min(3).max(500);
const Note = z.string().trim().min(3).max(1000);
const Instant = z.iso.datetime({ offset: true });

/** The person a request is about, by the id of their record. */
export const PrivacySubjectSchema = z
  .object({ kind: PrivacySubjectKindSchema, id: IdSchema })
  .strict();
export type PrivacySubject = z.infer<typeof PrivacySubjectSchema>;

/**
 * `privacy.request.log`: a request as it reached the company (by letter, email, phone or in
 * person), on the day it arrived, which may be before today; what the person asked, in the
 * Executive's words.
 */
export const LogPrivacyRequestInput = z
  .object({
    entityId: EntityIdSchema,
    kind: PrivacyRequestKindSchema,
    subject: PrivacySubjectSchema,
    receivedOn: CalendarDateSchema,
    details: Details,
  })
  .strict();
export type LogPrivacyRequestInput = z.input<typeof LogPrivacyRequestInput>;

/** `privacy.request.start`, and the export: one request of the company. */
export const PrivacyRequestRefInput = z
  .object({ entityId: EntityIdSchema, requestId: IdSchema })
  .strict();
export type PrivacyRequestRefInput = z.input<typeof PrivacyRequestRefInput>;

/** `privacy.request.answer`: what the person was told, and what was done. */
export const AnswerPrivacyRequestInput = z
  .object({ entityId: EntityIdSchema, requestId: IdSchema, answer: Answer })
  .strict();
export type AnswerPrivacyRequestInput = z.input<typeof AnswerPrivacyRequestInput>;

/** `privacy.request.refuse`: why the request is refused, as the person is told. */
export const RefusePrivacyRequestInput = z
  .object({ entityId: EntityIdSchema, requestId: IdSchema, refusedReason: Reason })
  .strict();
export type RefusePrivacyRequestInput = z.input<typeof RefusePrivacyRequestInput>;

/** What a request command answers. */
export const PrivacyRequestChangedDto = z
  .object({ id: IdSchema, entityId: EntityIdSchema, state: PrivacyRequestStateSchema })
  .strict();
export type PrivacyRequestChangedDto = z.infer<typeof PrivacyRequestChangedDto>;

/** What `privacy.request.export` answers: the file the worker will store the export as. */
export const PrivacyExportRequestedDto = z
  .object({ id: IdSchema, entityId: EntityIdSchema, fileId: IdSchema })
  .strict();
export type PrivacyExportRequestedDto = z.infer<typeof PrivacyExportRequestedDto>;

const Count = z.number().int().min(0).max(1_000_000);

/** The rows of each part of an export; a part with no rows is left out. */
export const PrivacyExportCountsSchema = z.partialRecord(PrivacyExportSectionSchema, Count);
export type PrivacyExportCounts = z.infer<typeof PrivacyExportCountsSchema>;

/**
 * `privacy.export.record`: the worker stored a request's export under its key
 * (`<company>/privacy_export/<file id>.zip`) and records it with the rows of each part.
 */
export const RecordPrivacyExportInput = z
  .object({
    entityId: EntityIdSchema,
    requestId: IdSchema,
    fileId: IdSchema,
    bucket: z.string().min(1).max(200),
    key: z.string().min(1).max(300),
    name: FileNameSchema,
    size: z.number().int().min(1),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    counts: PrivacyExportCountsSchema,
  })
  .strict();
export type RecordPrivacyExportInput = z.input<typeof RecordPrivacyExportInput>;

/** What `privacy.export.record` answers. */
export const PrivacyExportRecordedDto = z
  .object({
    requestId: IdSchema,
    fileId: IdSchema,
    rows: Count,
    expiresAt: Instant,
    /** False when the request no longer wanted the export (answered, refused or asked again). */
    attached: z.boolean(),
  })
  .strict();
export type PrivacyExportRecordedDto = z.infer<typeof PrivacyExportRecordedDto>;

/** `privacy.incident.record`: a breach of personal data, as it was found. */
export const RecordPrivacyIncidentInput = z
  .object({
    entityId: EntityIdSchema,
    detectedAt: Instant,
    nature: Details,
    recordsAffected: Count,
  })
  .strict();
export type RecordPrivacyIncidentInput = z.input<typeof RecordPrivacyIncidentInput>;

/** `privacy.incident.notify`: when the Board, or the people affected, were told. */
export const NotifyPrivacyIncidentInput = z
  .object({
    entityId: EntityIdSchema,
    incidentId: IdSchema,
    party: PrivacyIncidentPartySchema,
    notifiedAt: Instant,
  })
  .strict();
export type NotifyPrivacyIncidentInput = z.input<typeof NotifyPrivacyIncidentInput>;

/** `privacy.incident.note` and `privacy.incident.close`: a step of the response, in words. */
export const NotePrivacyIncidentInput = z
  .object({ entityId: EntityIdSchema, incidentId: IdSchema, note: Note })
  .strict();
export type NotePrivacyIncidentInput = z.input<typeof NotePrivacyIncidentInput>;

/** What an incident command answers. */
export const PrivacyIncidentChangedDto = z
  .object({ id: IdSchema, entityId: EntityIdSchema, closed: z.boolean() })
  .strict();
export type PrivacyIncidentChangedDto = z.infer<typeof PrivacyIncidentChangedDto>;

/**
 * `privacy.contact.set`: the company's grievance officer, as the client names them; shown on the
 * privacy notice and the landing page once set, and never before.
 */
export const SetPrivacyContactInput = z
  .object({
    entityId: EntityIdSchema,
    name: z.string().trim().min(2).max(120),
    email: EmailSchema,
    phone: PhoneInputSchema,
  })
  .strict();
export type SetPrivacyContactInput = z.input<typeof SetPrivacyContactInput>;

/** A company's grievance contact, as Admin › Privacy and the public notice show it. */
export const PrivacyContactDto = z
  .object({
    entityId: EntityIdSchema,
    name: z.string(),
    email: z.string(),
    phone: z.string(),
  })
  .strict();
export type PrivacyContactDto = z.infer<typeof PrivacyContactDto>;

/** What an erasure keeps because a law requires it (`erasure_json.kept[].record`). */
export const PRIVACY_KEPT_RECORDS = [
  'customer',
  'sites',
  'quotes',
  'orders',
  'proformas',
  'payments',
  'loans',
  'projects',
  'warranty_claims',
  'serials',
  'consents',
  'audit_trail',
  'staff_record',
  'leave',
] as const;
export const PrivacyKeptRecordSchema = z.enum(PRIVACY_KEPT_RECORDS);
export type PrivacyKeptRecord = z.infer<typeof PrivacyKeptRecordSchema>;

/** Why a record is kept, as the answer tells the person (`erasure_json.kept[].reason`). */
export const PRIVACY_KEPT_REASONS = [
  'tax_records',
  'payments',
  'warranty',
  'stock_ledger',
  'consent_proof',
  'audit_trail',
  'staff_records',
] as const;
export const PrivacyKeptReasonSchema = z.enum(PRIVACY_KEPT_REASONS);
export type PrivacyKeptReason = z.infer<typeof PrivacyKeptReasonSchema>;

/** What an erasure removed, by kind of record (`erasure_json.erased`). */
export const PRIVACY_ERASED_RECORDS = [
  'notes',
  'phones',
  'messages',
  'people',
  'sites',
  'customers',
  'leads',
] as const;
export const PrivacyErasedRecordSchema = z.enum(PRIVACY_ERASED_RECORDS);

/**
 * `privacy.request.erase`: the person's records erased, once the Executive confirmed on screen
 * that it cannot be undone (`confirm`).
 */
export const ErasePrivacyRequestInput = z
  .object({ entityId: EntityIdSchema, requestId: IdSchema, confirm: z.literal(true) })
  .strict();
export type ErasePrivacyRequestInput = z.input<typeof ErasePrivacyRequestInput>;

/** What an erasure did: the rows erased by kind, and what was kept with why. */
export const PrivacyErasureSchema = z
  .object({
    erased: z.partialRecord(PrivacyErasedRecordSchema, Count),
    kept: z.array(
      z
        .object({ record: PrivacyKeptRecordSchema, count: Count, reason: PrivacyKeptReasonSchema })
        .strict(),
    ),
  })
  .strict();
export type PrivacyErasure = z.infer<typeof PrivacyErasureSchema>;

/** What `privacy.request.erase` answers. */
export const PrivacyErasedDto = z
  .object({ id: IdSchema, entityId: EntityIdSchema, erasure: PrivacyErasureSchema })
  .strict();
export type PrivacyErasedDto = z.infer<typeof PrivacyErasedDto>;
