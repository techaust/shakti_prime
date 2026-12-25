import { z } from 'zod';
import { ItemCategorySchema, ItemUnitSchema, MoneySchema } from '../catalogue/enums';
import { SegmentSchema, SiteTypeSchema } from '../crm/enums';
import { SubsidySchemeSchema } from '../crm/sizing';
import { ExpenseClaimStateSchema, ExpenseLineDto } from '../finance/expenses';
import { AttendanceSiteKindSchema } from '../hr/attendance';
import { DispatchStateSchema } from '../inventory/dispatch';
import { SerialNoSchema, StockQtySchema } from '../inventory/stock';
import { EntityIdSchema, IdSchema } from '../ids';
import {
  MilestoneStateSchema,
  ProjectFlowSchema,
  ProjectSegmentSchema,
  ProjectStateSchema,
} from '../projects/enums';
import { StepKeySchema } from '../projects/projects';
import { ChecklistItemsSchema, QcAnswerSchema, QcInspectionStateSchema } from '../projects/qc';
import { ScheduleSlotStateSchema } from '../projects/schedule';
import { SubsidyVisitStageSchema } from '../projects/subsidy';
import {
  SURVEY_PHOTO_REQUIREMENTS,
  SurveyAnswersSchema,
  SurveyKindSchema,
  SurveyStateSchema,
} from '../projects/surveys';
import { AttendanceEventTypeSchema } from './attendance';
import type { SyncCollection } from './sync';

/**
 * The records of the field app's collections (docs/03-roadmap-appendix/phase4.md §7.4): what a
 * pull's `upsert` carries as `record` and a conflict as `server`, each strict, so nothing beyond
 * what the phone keeps leaves the server. The record's id travels beside it in the envelope. F2
 * contracts `projects`, `project_milestones`, `customer_sites` and `reference`; each later slice
 * adds its own collection's record here with its collection (F4: `attendance_sites`,
 * `expense_claims`).
 */

const Instant = z.iso.datetime();

/** A project the person runs or is on, without its steps (`project_milestones` carries those). */
export const SyncProjectRecord = z
  .object({
    entityId: EntityIdSchema,
    projectNo: z.string().min(1),
    salesOrderId: IdSchema,
    accountId: IdSchema,
    /** The customer's name and village, as the project screens show them to an engineer. */
    customerName: z.string().nullable(),
    village: z.string().nullable(),
    siteId: IdSchema.nullable(),
    segment: ProjectSegmentSchema,
    scheme: SubsidySchemeSchema,
    flow: ProjectFlowSchema,
    state: ProjectStateSchema,
    stateChangedAt: Instant,
    ownerId: IdSchema.nullable(),
    holdReason: z.string().nullable(),
    cancelReason: z.string().nullable(),
    assigneeIds: z.array(IdSchema),
    /**
     * F3: the customer's main phone as its last four digits, as the web's lists show it, and the
     * Project Manager's name (`app.project_contacts()`); the full number never reaches the phone.
     */
    customerPhoneLast4: z
      .string()
      .regex(/^[0-9]{4}$/)
      .nullable(),
    managerName: z.string().nullable(),
  })
  .strict();
export type SyncProjectRecord = z.infer<typeof SyncProjectRecord>;

/** One step of a project's checklist. */
export const SyncMilestoneRecord = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    position: z.number().int().min(1),
    key: StepKeySchema,
    /** The Executive's words, or null for a step of the default list (named from the catalogue). */
    title: z.string().nullable(),
    state: MilestoneStateSchema,
    skipReason: z.string().nullable(),
    requires: z.array(StepKeySchema),
    doneAt: Instant.nullable(),
    doneBy: IdSchema.nullable(),
    /** The name of who marked it done, for the Changes to check screen. */
    doneByName: z.string().nullable(),
  })
  .strict();
export type SyncMilestoneRecord = z.infer<typeof SyncMilestoneRecord>;

/**
 * The site of a project: the place, never an address line or a phone number
 * (`app.sync_project_sites()`).
 */
export const SyncSiteRecord = z
  .object({
    accountId: IdSchema,
    type: SiteTypeSchema,
    village: z.string().nullable(),
    tehsil: z.string().nullable(),
    district: z.string().nullable(),
    pin: z.string().nullable(),
    stateCode: z.string().nullable(),
    lat: z.number().min(-90).max(90).nullable(),
    lng: z.number().min(-180).max(180).nullable(),
    archived: z.boolean(),
  })
  .strict();
export type SyncSiteRecord = z.infer<typeof SyncSiteRecord>;

/** A company the person works in, with the segments of its pipelines. */
const SyncCompanyRecord = z
  .object({
    kind: z.literal('company'),
    entityId: EntityIdSchema,
    code: z.string().regex(/^[A-Z0-9]{2,10}$/),
    brandName: z.string().min(1),
    segments: z.array(SegmentSchema),
  })
  .strict();

/** An item of the catalogue a field engineer may pick for a job: active and kept in stock. */
const SyncItemRecord = z
  .object({
    kind: z.literal('item'),
    sku: z.string().min(1),
    name: z.string().min(1),
    category: ItemCategorySchema,
    unit: ItemUnitSchema,
    isSerialTracked: z.boolean(),
    barcode: z.string().nullable(),
    serialPattern: z.string().nullable(),
  })
  .strict();

/** The reference data the app works with: the person's companies and the items they may pick. */
export const SyncReferenceRecord = z.discriminatedUnion('kind', [
  SyncCompanyRecord,
  SyncItemRecord,
]);
export type SyncReferenceRecord = z.infer<typeof SyncReferenceRecord>;

/**
 * F4: an office or hub of a company the person works in, with its geofence, so the app shows the
 * distance to it offline. An archived one stays, marked, so a place taken off the list leaves the
 * screens without a full pull.
 */
export const SyncAttendanceSiteRecord = z
  .object({
    entityId: EntityIdSchema,
    name: z.string().min(1),
    kind: AttendanceSiteKindSchema,
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    radiusM: z.number().int().min(1),
    archived: z.boolean(),
  })
  .strict();
export type SyncAttendanceSiteRecord = z.infer<typeof SyncAttendanceSiteRecord>;

/**
 * One of the person's own check-ins of today or yesterday: when, whether they came or left, and
 * where, as the office or hub it was measured against or the job of a visit (neither when no office
 * was found). Never the photo, the coordinates or the distance.
 */
export const SyncAttendanceEventRecord = z
  .object({
    entityId: EntityIdSchema,
    type: AttendanceEventTypeSchema,
    occurredAt: Instant,
    attendanceSiteId: IdSchema.nullable(),
    projectId: IdSchema.nullable(),
    /** The customer's site of that job, by its id alone: a check-out from there names it too. */
    siteId: IdSchema.nullable(),
  })
  .strict();
export type SyncAttendanceEventRecord = z.infer<typeof SyncAttendanceEventRecord>;

/** F4: one of the person's own expense claims, with its lines. */
export const SyncExpenseClaimRecord = z
  .object({
    entityId: EntityIdSchema,
    state: ExpenseClaimStateSchema,
    total: MoneySchema,
    submittedAt: Instant.nullable(),
    /** Why the claim was turned down, in the words of who did; null for any other claim. */
    rejectionReason: z.string().nullable(),
    createdAt: Instant,
    lines: z.array(ExpenseLineDto),
  })
  .strict();
export type SyncExpenseClaimRecord = z.infer<typeof SyncExpenseClaimRecord>;

/**
 * F3: one of the person's own visits, booked (`confirmed`) or done: its engineer or crew, its
 * project's step (or, for a PM Surya Ghar project, the stage of its subsidy flow), its time and
 * the travel before it. A proposed visit is not yet a booking.
 */
export const SyncScheduleSlotRecord = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    milestoneId: IdSchema.nullable(),
    subsidyStage: SubsidyVisitStageSchema.nullable(),
    engineerId: IdSchema.nullable(),
    crewId: IdSchema.nullable(),
    startsAt: Instant,
    endsAt: Instant,
    travelMin: z.number().int().min(0).nullable(),
    state: ScheduleSlotStateSchema.extract(['confirmed', 'done']),
    doneAt: Instant.nullable(),
  })
  .strict();
export type SyncScheduleSlotRecord = z.infer<typeof SyncScheduleSlotRecord>;

/**
 * F3: the newest checklist of a company, segment and step of the person's jobs (J6), under one
 * record id per company, segment and step, so a new version replaces the old one on the phone. No
 * items means the step has no checklist from then on.
 */
export const SyncChecklistRecord = z
  .object({
    /** The version's own id, which `projects.qc.submit` names; the record's id stays the step's. */
    checklistId: IdSchema,
    entityId: EntityIdSchema,
    segment: ProjectSegmentSchema,
    stepKey: StepKeySchema,
    version: z.number().int().min(1),
    items: ChecklistItemsSchema,
  })
  .strict();
export type SyncChecklistRecord = z.infer<typeof SyncChecklistRecord>;

/** F3: a quality check of one of the person's jobs (J6), with its answers and its decision. */
export const SyncQcInspectionRecord = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    milestoneId: IdSchema,
    checklistId: IdSchema,
    state: QcInspectionStateSchema,
    answers: z.array(QcAnswerSchema),
    submittedAt: Instant,
    submittedBy: IdSchema,
    decidedAt: Instant.nullable(),
    rejectReason: z.string().nullable(),
  })
  .strict();
export type SyncQcInspectionRecord = z.infer<typeof SyncQcInspectionRecord>;

/** F3: a job's site survey, with each answer's last change on the server. */
export const SyncSurveyRecord = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    kind: SurveyKindSchema,
    state: SurveyStateSchema,
    answers: SurveyAnswersSchema,
    /** When each answer last changed on the server, for the Changes to check screen. */
    answeredAt: z.record(z.string().regex(/^[a-zA-Z]+$/), Instant),
    /** The name of who last changed each answer; a field nobody is recorded for is left out. */
    answeredBy: z.record(z.string().regex(/^[a-zA-Z]+$/), z.string()),
    engineerId: IdSchema,
    submittedAt: Instant.nullable(),
    submittedBy: IdSchema.nullable(),
  })
  .strict();
export type SyncSurveyRecord = z.infer<typeof SyncSurveyRecord>;

/** F3: a photo of a job's survey, removed ones marked. The phone keeps its own photos' place. */
export const SyncSurveyPhotoRecord = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    surveyId: IdSchema,
    fileId: IdSchema,
    requirementCode: z.enum(SURVEY_PHOTO_REQUIREMENTS).nullable(),
    addedBy: IdSchema,
    addedAt: Instant,
    removedAt: Instant.nullable(),
  })
  .strict();
export type SyncSurveyPhotoRecord = z.infer<typeof SyncSurveyPhotoRecord>;

/** One item issued on a delivery to a job: never a value, a rate or a cost. */
const SyncIssuedLine = z
  .object({
    itemId: IdSchema,
    sku: z.string().min(1),
    name: z.string().min(1),
    unit: ItemUnitSchema,
    qty: StockQtySchema,
    serialNos: z.array(SerialNoSchema),
  })
  .strict();

/**
 * F3: a delivery to one of the person's jobs that has left the hub (`app.job_dispatches()`): its
 * challan, state, times, vehicle and driver's name (never the driver's phone), and what was issued
 * on it. Never a value, a rate, a cost or a hub's stock.
 */
export const SyncMaterialIssueRecord = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    dispatchNo: z.number().int().min(1),
    challanNo: z.string().nullable(),
    state: DispatchStateSchema.extract(['in_transit', 'delivered']),
    departedAt: Instant.nullable(),
    deliveredAt: Instant.nullable(),
    vehicleNo: z.string().nullable(),
    driverName: z.string().nullable(),
    arrivalRecorded: z.boolean(),
    lines: z.array(SyncIssuedLine),
  })
  .strict();
export type SyncMaterialIssueRecord = z.infer<typeof SyncMaterialIssueRecord>;

/** Each collection's record, for the collections built so far. */
export const SYNC_RECORD_SCHEMAS = {
  projects: SyncProjectRecord,
  project_milestones: SyncMilestoneRecord,
  customer_sites: SyncSiteRecord,
  reference: SyncReferenceRecord,
  // F4 attendance and expense capture.
  attendance_sites: SyncAttendanceSiteRecord,
  attendance_events: SyncAttendanceEventRecord,
  expense_claims: SyncExpenseClaimRecord,
  // F3 field jobs in the app.
  schedule_slots: SyncScheduleSlotRecord,
  checklists: SyncChecklistRecord,
  qc_inspections: SyncQcInspectionRecord,
  surveys: SyncSurveyRecord,
  survey_photos: SyncSurveyPhotoRecord,
  material_issues: SyncMaterialIssueRecord,
} as const satisfies Partial<Record<SyncCollection, z.core.$ZodType>>;
export type BuiltSyncCollection = keyof typeof SYNC_RECORD_SCHEMAS;

/**
 * The id of a reference record that has no UUID of its own: a company, by its number. Shaped as a
 * UUIDv7 with a zero time, which no generated id has, so it never meets a real record's.
 */
export function companyRecordId(entityId: number): string {
  return `00000000-0000-7000-8000-${entityId.toString(16).padStart(12, '0')}`;
}
