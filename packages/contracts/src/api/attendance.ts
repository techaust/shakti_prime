import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import { GeoPointSchema } from './common';

/**
 * `POST /attendance/check-in` (docs/06-api.md §3.2, docs/01-blueprint.md §8.9): office attendance by
 * geofence and selfie, or a field check-in at the job site. Recorded offline with the device's
 * time and position, and sent when the app is back online. With location off the phone has no
 * position: `geo` is left out, and the check-in is recorded for review, never refused.
 */
export const ATTENDANCE_EVENT_TYPES = ['office_in', 'office_out', 'site_in', 'site_out'] as const;
export const AttendanceEventTypeSchema = z.enum(ATTENDANCE_EVENT_TYPES);
export type AttendanceEventType = z.infer<typeof AttendanceEventTypeSchema>;

export const CheckInRequest = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    type: AttendanceEventTypeSchema,
    /** When it was made; the field app gives the office's time, as it last measured it. */
    at: z.iso.datetime(),
    /** The same moment by the phone's own clock, kept beside it in the audit trail; optional. */
    deviceAt: z.iso.datetime().optional(),
    geo: GeoPointSchema.optional(),
    /** An `attendance_selfie` file already completed through `/files/:id/complete`. */
    selfieFileId: IdSchema,
    /**
     * A site check-in: its project, and the customer site of the visit, left out where the phone
     * knows of none. The server looks up for itself whether the project has one by now.
     */
    siteId: IdSchema.optional(),
    projectId: IdSchema.optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.type.startsWith('site_')
        ? v.projectId !== undefined
        : v.siteId === undefined && v.projectId === undefined,
    {
      error: 'a site check-in names the project of the visit; an office one no project and no site',
      path: ['projectId'],
    },
  );
export type CheckInRequest = z.infer<typeof CheckInRequest>;

/**
 * The event is always recorded; `withinGeofence` false sends it to the manager as a regularisation
 * item instead of refusing it, because a field engineer may be offline at a remote site.
 */
export const CheckInResponse = z
  .object({
    id: IdSchema,
    recordedAt: z.iso.datetime(),
    withinGeofence: z.boolean(),
    distanceM: z.number().int().min(0).nullable(),
    needsReview: z.boolean(),
  })
  .strict();
export type CheckInResponse = z.infer<typeof CheckInResponse>;
