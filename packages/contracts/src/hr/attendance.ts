import { z } from 'zod';
import { AttendanceEventTypeSchema, CheckInRequest } from '../api/attendance';
import { ExpectedUpdatedAtSchema } from '../as-read';
import { EntityIdSchema, IdSchema } from '../ids';
import { saysWhatItRead, WHAT_IT_READ } from './people';

/**
 * F4 attendance (docs/03-roadmap-appendix/phase4.md §8.5, PRD HR-01): the offices and hubs people
 * check in at, and each check-in or check-out. A check-in outside the geofence is recorded with
 * its distance and marked for review, never refused, and so is one sent with no place; the review
 * itself is HR2's (Phase 5).
 */

export const ATTENDANCE_SITE_KINDS = ['office', 'hub'] as const;
export const AttendanceSiteKindSchema = z.enum(ATTENDANCE_SITE_KINDS);
export type AttendanceSiteKind = z.infer<typeof AttendanceSiteKindSchema>;

/** The narrowest and widest geofence a site may have, in metres (`attendance_sites_radius_check`). */
export const ATTENDANCE_RADIUS_MIN_M = 10;
export const ATTENDANCE_RADIUS_MAX_M = 5000;

const LatSchema = z.number().min(-90).max(90);
const LngSchema = z.number().min(-180).max(180);
const RadiusSchema = z.number().int().min(ATTENDANCE_RADIUS_MIN_M).max(ATTENDANCE_RADIUS_MAX_M);
const SiteNameSchema = z.string().trim().min(1).max(120);

export const AttendanceSiteDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    name: z.string(),
    kind: AttendanceSiteKindSchema,
    lat: z.number(),
    lng: z.number(),
    radiusM: z.number().int(),
    archivedAt: z.iso.datetime().nullable(),
    updatedAt: z.iso.datetime(),
  })
  .strict();
export type AttendanceSiteDto = z.infer<typeof AttendanceSiteDto>;

/**
 * `hr.attendance.site.set`: a new office or hub, or the whole of one (with its `id`), archived or
 * back in use. The radius is the named default when left out.
 */
export const SetAttendanceSiteInput = z
  .object({
    id: IdSchema.optional(),
    expectedUpdatedAt: ExpectedUpdatedAtSchema.optional(),
    entityId: EntityIdSchema,
    name: SiteNameSchema,
    kind: AttendanceSiteKindSchema,
    lat: LatSchema,
    lng: LngSchema,
    radiusM: RadiusSchema.optional(),
    archived: z.boolean().default(false),
  })
  .strict()
  .refine(saysWhatItRead, WHAT_IT_READ);
export type SetAttendanceSiteInput = z.infer<typeof SetAttendanceSiteInput>;

/**
 * `hr.attendance.check_in`: the API's `CheckInRequest`, recorded offline by the app with the
 * device's time and place and pushed later, or sent at once from the web. `id` is the client's:
 * the same check-in sent again is the one already recorded.
 */
export const CheckInInput = CheckInRequest;
export type CheckInInput = z.infer<typeof CheckInInput>;

/** A recorded check-in as its person and HR read it: never the selfie's bytes, only its id. */
export const AttendanceEventDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    employeeId: IdSchema,
    type: AttendanceEventTypeSchema,
    occurredAt: z.iso.datetime(),
    recordedAt: z.iso.datetime(),
    /** Null when no place was sent (the phone's location was off). */
    accuracyM: z.number().int().min(0).nullable(),
    attendanceSiteId: IdSchema.nullable(),
    projectId: IdSchema.nullable(),
    distanceM: z.number().int().min(0).nullable(),
    withinGeofence: z.boolean(),
    needsReview: z.boolean(),
    selfieFileId: IdSchema,
  })
  .strict();
export type AttendanceEventDto = z.infer<typeof AttendanceEventDto>;

/** The selfies' sweep: a stored selfie past its days, as the worker reads it. */
export const DueAttendanceSelfieDto = z
  .object({
    fileId: IdSchema,
    entityId: EntityIdSchema,
    bucket: z.string().min(1),
    key: z.string().min(1),
  })
  .strict();
export type DueAttendanceSelfieDto = z.infer<typeof DueAttendanceSelfieDto>;

/**
 * `files.selfie.expire` (the worker's, `files.process`): a selfie whose bytes the sweep removed
 * from the store, recorded deleted; `before` is the sweep's cut-off, checked again.
 */
export const ExpireAttendanceSelfieInput = z
  .object({
    entityId: EntityIdSchema,
    fileId: IdSchema,
    before: z.iso.datetime(),
  })
  .strict();
export type ExpireAttendanceSelfieInput = z.infer<typeof ExpireAttendanceSelfieInput>;

export const ExpireAttendanceSelfieDto = z
  .object({ fileId: IdSchema, deleted: z.boolean() })
  .strict();
export type ExpireAttendanceSelfieDto = z.infer<typeof ExpireAttendanceSelfieDto>;
