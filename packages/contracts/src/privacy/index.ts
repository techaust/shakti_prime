import { z } from 'zod';
import { FileNameSchema } from '../api/files';
import { EmailSchema } from '../auth/enums';
import { PhoneInputSchema } from '../crm/phone';
import { EntityIdSchema, IdSchema } from '../ids';
import { CalendarDateSchema } from '../tax/engine';
import { PrivacySeenSchema } from './items';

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
  'qualifications',
  'sizings',
  'timeline',
  'calls',
  'tasks',
  'quotes',
  'orders',
  'payments',
  'loans',
  'messages',
  'media',
  'warranty_claims',
  'serials',
  'projects',
  // DP1b: the records of the person's projects and orders that later modules hold
  // (docs/runs/phase7/dp1b-privacy-coverage.md, point 7).
  'surveys',
  'site_photos',
  'signatures',
  'documents',
  'visits',
  'subsidy',
  'dispatches',
  // DP1b at J11's merge: the handover of the person's project and its maintenance contract terms.
  'handover',
  'employee',
  'leave',
  // DP1b: a staff member's own attendance, expense claims and incentives.
  'attendance',
  'expenses',
  'incentives',
  // DP1b at HP1's merge: their own words about a help page.
  'feedback',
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
    /**
     * fu-phone-empty: the lost phone the incident is about, while an order to empty it stands. The
     * incident then says by itself when the phone was emptied.
     */
    phoneId: IdSchema.optional(),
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

/** The contact as its form was opened on it; each null while the company has none. */
export const PrivacyContactAsRead = z.object({
  name: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
});
export type PrivacyContactAsRead = z.infer<typeof PrivacyContactAsRead>;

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
    seen: PrivacyContactAsRead.strict(),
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
  // DP1b: the records later modules hold, one per thing the person would recognise
  // (docs/runs/phase7/dp1b-privacy-coverage.md, point 4).
  'surveys',
  'site_photos',
  'signatures',
  // DP1b at J11's merge: a project's handover and its maintenance contract terms.
  'handover',
  'documents',
  'visits',
  'subsidy',
  'inspections',
  'job_costs',
  'dispatches',
  'payment_reminders',
  'reconciliation',
  'accounts',
  'credit',
  'commissions',
  'privacy_requests',
  'attendance',
  'expenses',
  'incentives',
  // The customer the person leaves to its other people, with its sites, leads, papers and notes.
  'shared_customer',
  // fu-erase-own: what may be another person's of a shared customer, kept by whoever handled the
  // request (`PRIVACY_ITEM_KINDS`), told by kind.
  'leads',
  'notes',
  'tasks',
  'uploads',
  'chats',
  'calls',
  'enquiry_notes',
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
  // DP1b (docs/runs/phase7/dp1b-privacy-coverage.md, point 4).
  'government_records',
  'pay_records',
  'job_costs',
  'reconciliation',
  'handover_proof',
  // A customer that has other people is theirs too, so it stays when one of them is erased.
  'other_people',
  // Nothing shows whose it is, and the person handling the request chose to keep it.
  'may_be_others',
] as const;
export const PrivacyKeptReasonSchema = z.enum(PRIVACY_KEPT_REASONS);
export type PrivacyKeptReason = z.infer<typeof PrivacyKeptReasonSchema>;

/** What an erasure removed, by kind of record (`erasure_json.erased`). */
export const PRIVACY_ERASED_RECORDS = [
  'notes',
  'phones',
  'messages',
  'files',
  'people',
  'sites',
  'customers',
  // The person's name and GSTIN on a customer that stays for its other people.
  'customer_names',
  'leads',
  // fu-erase-own: what an erasure asks about by kind is counted by kind.
  'tasks',
  'chats',
  'calls',
  'enquiry_notes',
  'qualifications',
  'sizings',
  // DP1b: the papers of a customer erased whole, the papers sent that were never filed, the
  // visit times offered and not chosen, and the notices about what was erased.
  'documents',
  'intakes',
  'visit_offers',
  'notices',
  // fu-erase-assistants: what the assistants suggested about them, in words.
  'assistant_drafts',
] as const;
export const PrivacyErasedRecordSchema = z.enum(PRIVACY_ERASED_RECORDS);
export type PrivacyErasedRecord = z.infer<typeof PrivacyErasedRecordSchema>;

/**
 * `privacy.request.erase`: the person's records erased, once the Executive confirmed on screen
 * that it cannot be undone (`confirm`), with what the question showed (`seen`): null only for
 * someone on the staff, whose records are all kept. Asked again once an order closed that some of
 * it waited for, it erases what waited and what was written about the person since.
 */
export const ErasePrivacyRequestInput = z
  .object({
    entityId: EntityIdSchema,
    requestId: IdSchema,
    confirm: z.literal(true),
    seen: PrivacySeenSchema.nullable(),
  })
  .strict();
export type ErasePrivacyRequestInput = z.input<typeof ErasePrivacyRequestInput>;

/**
 * What an order under way still stands on, of what an erasure asked for: the customer's name and
 * GSTIN, the site, the printed and signed quote, and the customer's papers. No day is recorded an
 * order will close by, so the request names the order: when it is cancelled they are erased, and
 * once it is dispatched, invoiced or paid the tax records keep them.
 */
export const PRIVACY_WAITING_RECORDS = [
  'customer',
  'sites',
  'quotes',
  'documents',
] as const satisfies readonly PrivacyKeptRecord[];
export const PrivacyWaitingRecordSchema = z.enum(PRIVACY_WAITING_RECORDS);
export type PrivacyWaitingRecord = z.infer<typeof PrivacyWaitingRecordSchema>;

/**
 * What an erasure did: the rows erased by kind, what was kept with why, and what waits for an
 * order under way to close, by the order. While anything waits the request stays in hand.
 */
export const PrivacyErasureSchema = z
  .object({
    erased: z.partialRecord(PrivacyErasedRecordSchema, Count),
    waiting: z
      .array(
        z
          .object({
            record: PrivacyWaitingRecordSchema,
            count: Count,
            orderId: IdSchema,
            orderNo: z.string(),
          })
          .strict(),
      )
      .default([]),
    kept: z.array(
      z
        .object({ record: PrivacyKeptRecordSchema, count: Count, reason: PrivacyKeptReasonSchema })
        .strict(),
    ),
  })
  .strict();
export type PrivacyErasure = z.infer<typeof PrivacyErasureSchema>;

/**
 * Before an erasure: how many customers joined into the person's are erased with them, and how many
 * joins the erasure reaches at all, none of which can be undone after it.
 */
export const PrivacyJoinedCustomersSchema = z.object({ erased: Count, reached: Count }).strict();
export type PrivacyJoinedCustomers = z.infer<typeof PrivacyJoinedCustomersSchema>;

/** What `privacy.request.erase` answers. */
export const PrivacyErasedDto = z
  .object({ id: IdSchema, entityId: EntityIdSchema, erasure: PrivacyErasureSchema })
  .strict();
export type PrivacyErasedDto = z.infer<typeof PrivacyErasedDto>;

// The screens' reads (Admin › Privacy).

/** The register's two views: the cases still open, by the day due, or every case, newest first. */
export const PRIVACY_REQUEST_VIEWS = ['open', 'all'] as const;
export const PrivacyRequestViewSchema = z.enum(PRIVACY_REQUEST_VIEWS);
export type PrivacyRequestView = z.infer<typeof PrivacyRequestViewSchema>;

const Cursor = z.string().max(512);
const Limit = z.number().int().min(1).max(100).default(50);
const Day = CalendarDateSchema;

/** `/admin/privacy`: one company's cases. */
export const ListPrivacyRequestsInput = z
  .object({
    entityId: EntityIdSchema,
    view: PrivacyRequestViewSchema.default('open'),
    cursor: Cursor.optional(),
    limit: Limit,
  })
  .strict();
export type ListPrivacyRequestsInput = z.input<typeof ListPrivacyRequestsInput>;

/**
 * Who a case is about, as the viewer's row security shows them: the person's or customer's name
 * (null when hidden from the viewer, empty once erased) and the customer to open for a lead or a
 * customer's person.
 */
export const PrivacySubjectDto = z
  .object({
    kind: PrivacySubjectKindSchema,
    id: IdSchema,
    name: z.string().nullable(),
    accountId: IdSchema.nullable(),
  })
  .strict();
export type PrivacySubjectDto = z.infer<typeof PrivacySubjectDto>;

/**
 * What an erasure that is not finished stands at: some of it still waits for an open order, or the
 * order has closed and what is left can be erased.
 */
export const PRIVACY_WAITS = ['order', 'ready'] as const;
export const PrivacyWaitsSchema = z.enum(PRIVACY_WAITS);
export type PrivacyWaits = z.infer<typeof PrivacyWaitsSchema>;

/**
 * A case in the register. `overdue`: still open after the day it was due, in India. One that waits
 * for an order is never overdue: nobody can finish it, and its day is counted anew once they can.
 */
export const PrivacyRequestRowDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    kind: PrivacyRequestKindSchema,
    subject: PrivacySubjectDto,
    receivedOn: Day,
    dueOn: Day,
    state: PrivacyRequestStateSchema,
    overdue: z.boolean(),
    waits: PrivacyWaitsSchema.nullable(),
  })
  .strict();
export type PrivacyRequestRowDto = z.infer<typeof PrivacyRequestRowDto>;

export const PrivacyRequestPageDto = z
  .object({
    items: z.array(PrivacyRequestRowDto),
    nextCursor: z.string().nullable(),
    counts: z.object({ open: Count, all: Count }).strict(),
  })
  .strict();
export type PrivacyRequestPageDto = z.infer<typeof PrivacyRequestPageDto>;

export const GetPrivacyRequestInput = PrivacyRequestRefInput;
export type GetPrivacyRequestInput = z.input<typeof GetPrivacyRequestInput>;

/** An access case's export as the case's page shows it. */
export const PrivacyExportStateDto = z
  .object({
    requestedAt: Instant,
    /** The file to open, once built and while it can be opened. */
    fileId: IdSchema.nullable(),
    expiresAt: Instant.nullable(),
    expired: z.boolean(),
    counts: PrivacyExportCountsSchema.nullable(),
  })
  .strict();
export type PrivacyExportStateDto = z.infer<typeof PrivacyExportStateDto>;

/** One case's page. */
export const PrivacyRequestDto = PrivacyRequestRowDto.extend({
  details: z.string(),
  stateChangedAt: Instant,
  createdAt: Instant,
  handledBy: z.string().nullable(),
  answer: z.string().nullable(),
  refusedReason: z.string().nullable(),
  closedAt: Instant.nullable(),
  export: PrivacyExportStateDto.nullable(),
  erasedAt: Instant.nullable(),
  erasure: PrivacyErasureSchema.nullable(),
  /** An erasure case still to run, for whoever may run it; null otherwise. */
  joinedCustomers: PrivacyJoinedCustomersSchema.nullable(),
  /** Such a case about a lead whose customer has several people: it must name the person instead. */
  leadOfSeveral: z.boolean(),
  /** Of the orders the erasure waits for, those the viewer may open in the case's company. */
  waitingOrders: z.array(IdSchema),
  /** What tells the person from another of the same name, as the finder of a new case does. */
  subjectCustomer: z.string().nullable(),
  subjectPhoneLast4: z.string().length(4).nullable(),
}).strict();
export type PrivacyRequestDto = z.infer<typeof PrivacyRequestDto>;

/** The people a case can be about, found by name or the last digits of a phone. */
export const FindPrivacySubjectsInput = z
  .object({
    entityId: EntityIdSchema,
    kind: PrivacySubjectKindSchema,
    q: z.string().trim().min(2).max(80),
  })
  .strict();
export type FindPrivacySubjectsInput = z.input<typeof FindPrivacySubjectsInput>;

/** A person found: their name and what tells them apart (the customer, a phone's last digits). */
export const PrivacySubjectMatchDto = z
  .object({
    kind: PrivacySubjectKindSchema,
    id: IdSchema,
    name: z.string(),
    customer: z.string().nullable(),
    phoneLast4: z.string().length(4).nullable(),
  })
  .strict();
export type PrivacySubjectMatchDto = z.infer<typeof PrivacySubjectMatchDto>;

export const PrivacySubjectMatchesDto = z
  .object({ items: z.array(PrivacySubjectMatchDto) })
  .strict();
export type PrivacySubjectMatchesDto = z.infer<typeof PrivacySubjectMatchesDto>;

/** `/admin/privacy/incidents`: one company's incidents, newest first. */
export const ListPrivacyIncidentsInput = z
  .object({ entityId: EntityIdSchema, cursor: Cursor.optional(), limit: Limit })
  .strict();
export type ListPrivacyIncidentsInput = z.input<typeof ListPrivacyIncidentsInput>;

export const PrivacyIncidentStepDto = z
  .object({ at: Instant, by: z.string().nullable(), note: z.string() })
  .strict();

export const PrivacyIncidentDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    detectedAt: Instant,
    nature: z.string(),
    recordsAffected: Count,
    boardDueAt: Instant,
    peopleDueAt: Instant,
    boardNotifiedAt: Instant.nullable(),
    peopleNotifiedAt: Instant.nullable(),
    /** Still open, not yet told, and past the time to tell them. */
    boardLate: z.boolean(),
    peopleLate: z.boolean(),
    steps: z.array(PrivacyIncidentStepDto),
    closedAt: Instant.nullable(),
    /**
     * The lost phone the incident is about; null without one. When it said it was empty, and
     * whether the office took the order back, as far as the reader may see that phone.
     */
    phone: z
      .object({
        emptiedAt: Instant.nullable(),
        takenBack: z.boolean(),
        /** Whose phone it is, or null to a reader who does not see the phone. */
        personId: IdSchema.nullable(),
      })
      .strict()
      .nullable(),
  })
  .strict();
export type PrivacyIncidentDto = z.infer<typeof PrivacyIncidentDto>;

export const PrivacyIncidentPageDto = z
  .object({ items: z.array(PrivacyIncidentDto), nextCursor: z.string().nullable() })
  .strict();
export type PrivacyIncidentPageDto = z.infer<typeof PrivacyIncidentPageDto>;

export const GetPrivacyIncidentInput = z
  .object({ entityId: EntityIdSchema, incidentId: IdSchema })
  .strict();
export type GetPrivacyIncidentInput = z.input<typeof GetPrivacyIncidentInput>;

/** The lost phone an incident is about to be recorded for: `?phone=` on the register. */
export const GetIncidentPhoneInput = z.object({ phoneId: IdSchema }).strict();
export type GetIncidentPhoneInput = z.input<typeof GetIncidentPhoneInput>;

/** What the office knows of that phone, for the Executive to put in the register. */
export const IncidentPhoneDto = z
  .object({
    id: IdSchema,
    personId: IdSchema,
    person: z.string(),
    /** The phone's model as the app reported it, when it did. */
    name: z.string().nullable(),
    lastSeenAt: Instant.nullable(),
    /** What waited on it at its last report, or null when it never said. */
    waiting: z.object({ changes: Count, photos: Count, reportedAt: Instant }).strict().nullable(),
    emptyAskedAt: Instant,
    emptiedAt: Instant.nullable(),
    /**
     * The companies of the request its person works in, each with the incident already recorded for
     * this order, or null.
     */
    companies: z.array(
      z.object({ entityId: EntityIdSchema, incidentId: IdSchema.nullable() }).strict(),
    ),
  })
  .strict();
export type IncidentPhoneDto = z.infer<typeof IncidentPhoneDto>;

/** `/admin/privacy`: the company's grievance contact, or null while the client has not given it. */
export const GetPrivacyContactInput = z.object({ entityId: EntityIdSchema }).strict();
export type GetPrivacyContactInput = z.input<typeof GetPrivacyContactInput>;

/** A company's grievance contact as the public notice shows it, with the company's name. */
export const PublicGrievanceContactDto = z
  .object({
    entityId: EntityIdSchema,
    company: z.string(),
    name: z.string(),
    email: z.string(),
    phone: z.string(),
  })
  .strict();
export type PublicGrievanceContactDto = z.infer<typeof PublicGrievanceContactDto>;

/**
 * `privacy.export.expire`: the hourly sweep marks deleted the exports of one company whose bytes
 * the store has deleted (the others stay due, for the next run).
 */
export const ExpirePrivacyExportsInput = z
  .object({ fileIds: z.array(IdSchema).min(1).max(500) })
  .strict();
export type ExpirePrivacyExportsInput = z.input<typeof ExpirePrivacyExportsInput>;

/** How many the sweep marked deleted. */
export const PrivacyExportsExpiredDto = z.object({ expired: Count }).strict();
export type PrivacyExportsExpiredDto = z.infer<typeof PrivacyExportsExpiredDto>;

/**
 * `privacy.files.purge`: the files of one company an erasure deleted whose bytes the store has now
 * deleted (the others stay due, for the next run).
 */
export const PurgeErasedFilesInput = z
  .object({ fileIds: z.array(IdSchema).min(1).max(500) })
  .strict();
export type PurgeErasedFilesInput = z.input<typeof PurgeErasedFilesInput>;

/** How many files the store's deletion was recorded for. */
export const ErasedFilesPurgedDto = z.object({ purged: Count }).strict();
export type ErasedFilesPurgedDto = z.infer<typeof ErasedFilesPurgedDto>;

/** A file an erasure deleted whose bytes are still due, with every key the worker deletes. */
export const PendingErasedFileDto = z
  .object({
    fileId: IdSchema,
    bucket: z.string(),
    key: z.string(),
    originalKey: z.string().nullable(),
    contentType: z.string(),
  })
  .strict();
export type PendingErasedFileDto = z.infer<typeof PendingErasedFileDto>;
