import { z } from 'zod';
import { AttendanceEventTypeSchema, CheckInRequest } from '../api/attendance';
import { EntityIdSchema, IdSchema } from '../ids';

/**
 * F4 attendance (docs/03-roadmap-appendix/phase4.md §8.5, PRD HR-01): the offices and hubs people
 * check in at, and each check-in or check-out. A check-in outside the geofence is recorded with
 * its distance and marked for review, never refused; the review itself is HR2's (Phase 5).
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
  })
  .strict();
export type AttendanceSiteDto = z.infer<typeof AttendanceSiteDto>;

/** `hr.attendance.site.create`: an office or hub; the radius is the named default when left out. */
export const CreateAttendanceSiteInput = z
  .object({
    entityId: EntityIdSchema,
    name: SiteNameSchema,
    kind: AttendanceSiteKindSchema,
    lat: LatSchema,
    lng: LngSchema,
    radiusM: RadiusSchema.optional(),
  })
  .strict();
export type CreateAttendanceSiteInput = z.infer<typeof CreateAttendanceSiteInput>;

/** `hr.attendance.site.update`: the fields named change; `archived` takes the site off the list. */
export const UpdateAttendanceSiteInput = z
  .object({
    id: IdSchema,
    name: SiteNameSchema.optional(),
    kind: AttendanceSiteKindSchema.optional(),
    lat: LatSchema.optional(),
    lng: LngSchema.optional(),
    radiusM: RadiusSchema.optional(),
    archived: z.boolean().optional(),
  })
  .strict();
export type UpdateAttendanceSiteInput = z.infer<typeof UpdateAttendanceSiteInput>;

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
    accuracyM: z.number().int().min(0),
    attendanceSiteId: IdSchema.nullable(),
    projectId: IdSchema.nullable(),
    distanceM: z.number().int().min(0).nullable(),
    withinGeofence: z.boolean(),
    needsReview: z.boolean(),
    selfieFileId: IdSchema,
  })
  .strict();
export type AttendanceEventDto = z.infer<typeof AttendanceEventDto>;
