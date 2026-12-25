import {
  AttendanceEventDto,
  AttendanceSiteDto,
  CheckInInput,
  DomainError,
  ExpireAttendanceSelfieDto,
  ExpireAttendanceSelfieInput,
  newId,
  SetAttendanceSiteInput,
  type AttendanceEventType,
  type AttendanceSiteKind,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { assertOwnUpload } from '../../files/own-upload';
import { measureCheckIn, type GeoPlace } from '../../hr/geofence';
import { ownEmployee } from '../../hr/own-employee';
import { assertSettingAsRead } from '../../hr/setting-as-read';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { assertConfigScope } from '../crm/config-scope';

/**
 * Attendance (docs/03-roadmap-appendix/phase4.md §8.5, PRD HR-01, HR-1): HR keeps the offices and
 * hubs, and each person records their own check-ins from the field app (offline, pushed later) or
 * the web. A check-in is measured against the nearest office or hub, or a site check-in against
 * the visit's site, and is always recorded: outside the geofence, with a fix less precise than it,
 * or with no position at all (the phone's location was off), it is marked for review (HR2's,
 * Phase 5). The selfie is never compared with anything. People only.
 */

type SiteRow = typeof schema.attendanceSites.$inferSelect;
type EventRow = typeof schema.attendanceEvents.$inferSelect;

function toSiteDto(row: SiteRow): AttendanceSiteDto {
  return {
    id: row.id,
    entityId: row.entityId,
    name: row.name,
    kind: row.kind as AttendanceSiteKind,
    lat: Number(row.lat),
    lng: Number(row.lng),
    radiusM: row.radiusM,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toAttendanceEventDto(row: EventRow): AttendanceEventDto {
  return {
    id: row.id,
    entityId: row.entityId,
    employeeId: row.employeeId,
    type: row.type as AttendanceEventType,
    occurredAt: row.occurredAt.toISOString(),
    recordedAt: row.createdAt.toISOString(),
    accuracyM: row.accuracyM,
    attendanceSiteId: row.attendanceSiteId,
    projectId: row.projectId,
    distanceM: row.distanceM,
    withinGeofence: row.withinGeofence,
    needsReview: row.needsReview,
    selfieFileId: row.selfieFileId,
  };
}

const SITE_AUDIT_FIELDS = ['name', 'siteKind', 'radiusMetres', 'siteInUse'] as const;

function auditedSite(row: SiteRow) {
  return {
    name: row.name,
    siteKind: row.kind,
    radiusMetres: row.radiusM,
    siteInUse: row.archivedAt === null,
  };
}

/** `hr.attendance.site.set`: a new office or hub, or the whole of one as it was read, archived or in use. */
export const setAttendanceSite = defineCommand({
  name: 'hr.attendance.site.set',
  permission: 'hr.employee.write',
  minScope: 'all',
  peopleOnly: true,
  input: SetAttendanceSiteInput,
  output: AttendanceSiteDto,
  auditFields: SITE_AUDIT_FIELDS,
  constraintReasons: { attendance_sites_entity_name_unique: 'attendance_site_name_taken' },
  async handler(ctx, input) {
    await assertConfigScope(ctx, input.entityId);
    const values = {
      name: input.name,
      kind: input.kind,
      lat: input.lat.toFixed(6),
      lng: input.lng.toFixed(6),
      radiusM: input.radiusM ?? WORKSHOP_DEFAULTS.attendance.geofenceMetres,
    };
    const s = schema.attendanceSites;
    let before: SiteRow | null = null;
    let row: SiteRow | undefined;
    if (input.id === undefined) {
      [row] = await ctx.tx
        .insert(s)
        .values({
          id: newId(),
          entityId: input.entityId,
          ...values,
          archivedAt: input.archived ? ctx.now : null,
          createdBy: ctx.principal.id,
        })
        .returning();
    } else {
      [before = null] = await ctx.tx
        .select()
        .from(s)
        .where(eq(s.id, input.id))
        .limit(1)
        .for('update');
      if (before === null) {
        throw new DomainError('not_found', `attendance site ${input.id} is not readable`, {
          reason: 'attendance_site_missing',
        });
      }
      if (before.entityId !== input.entityId) {
        throw new DomainError('validation_failed', 'a site keeps its company', {
          reason: 'hr_setting_company_fixed',
        });
      }
      assertSettingAsRead(before, input.expectedUpdatedAt);
      [row] = await ctx.tx
        .update(s)
        .set({
          ...values,
          // An archived site keeps the time it was archived.
          archivedAt: input.archived ? (before.archivedAt ?? ctx.now) : null,
          updatedBy: ctx.principal.id,
        })
        .where(eq(s.id, input.id))
        .returning();
    }
    if (!row) throw new DomainError('internal', 'attendance site write returned no row');
    ctx.audit({
      aggregateType: 'attendance_site',
      aggregateId: row.id,
      entityId: row.entityId,
      before: before === null ? null : auditedSite(before),
      after: auditedSite(row),
    });
    return toSiteDto(row);
  },
});

/** The company's offices and hubs in use, as places to measure a check-in from. */
async function officePlaces(ctx: CommandContext, entityId: number): Promise<GeoPlace[]> {
  const s = schema.attendanceSites;
  const rows = await ctx.tx
    .select({ id: s.id, lat: s.lat, lng: s.lng, radiusM: s.radiusM })
    .from(s)
    .where(and(eq(s.entityId, entityId), isNull(s.archivedAt)));
  return rows.map((r) => ({
    id: r.id,
    lat: Number(r.lat),
    lng: Number(r.lng),
    radiusM: r.radiusM,
  }));
}

/**
 * The visit's site of a project the caller is assigned to, as a place: refused unless the person
 * is on the project and the site is the project's. A site with no coordinates is no place, so the
 * check-in is marked for review.
 */
async function visitPlace(
  ctx: CommandContext,
  entityId: number,
  projectId: string,
  siteId: string,
): Promise<GeoPlace[]> {
  const a = schema.projectAssignments;
  const [assigned] = await ctx.tx
    .select({ id: a.id })
    .from(a)
    .where(
      and(eq(a.projectId, projectId), eq(a.entityId, entityId), eq(a.personId, ctx.principal.id)),
    )
    .limit(1);
  const sites = assigned
    ? ((await ctx.tx.execute(sql`
        select s.id, s.lat::float8 as lat, s.lng::float8 as lng
          from app.sync_project_sites(array[${projectId}]::uuid[]) s
         where s.id = ${siteId}`)) as unknown as {
        id: string;
        lat: number | null;
        lng: number | null;
      }[])
    : [];
  const site = sites[0];
  if (site === undefined) {
    throw new DomainError('not_found', `site ${siteId} is not a visit of the caller's`, {
      reason: 'attendance_visit_missing',
    });
  }
  return site.lat === null || site.lng === null
    ? []
    : [
        {
          id: site.id,
          lat: site.lat,
          lng: site.lng,
          radiusM: WORKSHOP_DEFAULTS.attendance.geofenceMetres,
        },
      ];
}

/**
 * How far a check-in's time may run ahead of the office's clock before it is marked for review: a
 * phone's clock a little fast is no matter, one set hours ahead is. An earlier time stays as it is,
 * since a check-in made offline arrives late.
 */
export const CHECK_IN_CLOCK_AHEAD_MS = 5 * 60 * 1000;

const CHECK_IN_AUDIT_FIELDS = [
  'attendanceType',
  'withinGeofence',
  'needsReview',
  'distanceMetres',
] as const;

/**
 * `hr.attendance.check_in`: one check-in or check-out of the caller's own, at the time and place
 * the device recorded, the place left out when it had none. A phone gives the office's time as it
 * last measured it, and its own clock's beside it, which only the audit row keeps. The client's `id` makes it once: sent
 * again, it answers the check-in already recorded. The audit row records no position.
 */
export const checkIn = defineCommand({
  name: 'hr.attendance.check_in',
  permission: 'hr.attendance.record',
  minScope: 'own',
  peopleOnly: true,
  input: CheckInInput,
  output: AttendanceEventDto,
  auditFields: CHECK_IN_AUDIT_FIELDS,
  // A selfie is one check-in's: sent again under a new id, the push is refused, never doubled. An
  // id already used by a check-in the caller cannot read (someone else's) is taken.
  constraintReasons: {
    attendance_events_selfie_unique: 'attendance_selfie_used',
    attendance_events_pkey: 'record_id_taken',
  },
  auditInput: (input) => ({
    id: input.id,
    entityId: input.entityId,
    type: input.type,
    at: input.at,
    ...(input.deviceAt === undefined ? {} : { deviceAt: input.deviceAt }),
    selfieFileId: input.selfieFileId,
    siteId: input.siteId ?? null,
    projectId: input.projectId ?? null,
  }),
  async handler(ctx, input) {
    const employee = await ownEmployee(ctx, input.entityId);
    const ev = schema.attendanceEvents;
    const [already] = await ctx.tx.select().from(ev).where(eq(ev.id, input.id)).limit(1);
    if (already) {
      if (already.createdBy !== ctx.principal.id || already.entityId !== input.entityId) {
        throw new DomainError('conflict', `check-in ${input.id} is someone else's`, {
          reason: 'record_id_taken',
        });
      }
      return toAttendanceEventDto(already);
    }
    await assertOwnUpload(
      ctx,
      input.selfieFileId,
      input.entityId,
      'attendance_selfie',
      'attendance_selfie_missing',
    );
    // The contract names both of a site check-in's visit, or neither for an office one.
    const visit =
      input.projectId !== undefined && input.siteId !== undefined
        ? { projectId: input.projectId, siteId: input.siteId }
        : null;
    const places =
      visit === null
        ? await officePlaces(ctx, input.entityId)
        : await visitPlace(ctx, input.entityId, visit.projectId, visit.siteId);
    const outcome = measureCheckIn(input.geo, places);
    // A time later than the office's own clock allows (a phone's clock set wrong) is for review.
    const ahead = new Date(input.at).getTime() > ctx.now.getTime() + CHECK_IN_CLOCK_AHEAD_MS;
    const [row] = await ctx.tx
      .insert(ev)
      .values({
        id: input.id,
        entityId: input.entityId,
        employeeId: employee.id,
        type: input.type,
        occurredAt: new Date(input.at),
        lat: input.geo?.lat.toFixed(6) ?? null,
        lng: input.geo?.lng.toFixed(6) ?? null,
        accuracyM: input.geo === undefined ? null : Math.round(input.geo.accuracyM),
        attendanceSiteId: visit === null ? outcome.placeId : null,
        projectId: visit?.projectId ?? null,
        customerSiteId: visit?.siteId ?? null,
        distanceM: outcome.distanceM,
        withinGeofence: outcome.withinGeofence,
        needsReview: outcome.needsReview || ahead,
        selfieFileId: input.selfieFileId,
        createdBy: ctx.principal.id,
      })
      .returning();
    if (!row) throw new DomainError('internal', 'check-in insert returned no row');
    ctx.audit({
      aggregateType: 'attendance_event',
      aggregateId: row.id,
      entityId: row.entityId,
      before: null,
      after: {
        attendanceType: row.type,
        withinGeofence: row.withinGeofence,
        needsReview: row.needsReview,
        distanceMetres: row.distanceM,
      },
    });
    return toAttendanceEventDto(row);
  },
});

/**
 * `files.selfie.expire`: a check-in's selfie past `WORKSHOP_DEFAULTS.attendance.selfieDays`, whose
 * bytes the hourly files sweep (`apps/web/src/workers/files/expire-selfies.ts`) removed from the
 * store, recorded deleted through `app.drop_attendance_selfie()`; the file's row and the check-in
 * stay. The worker's alone (`files.process`, platform-only): no person removes a selfie early or
 * keeps one longer. Audited only when it changed something.
 */
export const expireAttendanceSelfie = defineCommand({
  name: 'files.selfie.expire',
  permission: 'files.process',
  minScope: 'entity',
  input: ExpireAttendanceSelfieInput,
  output: ExpireAttendanceSelfieDto,
  auditFields: ['deletedAt'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    if (!ctx.entityIds.includes(input.entityId)) {
      throw new DomainError('forbidden', 'company outside the request scope', {
        reason: 'config_company_scope',
      });
    }
    const [row] = (await ctx.tx.execute(sql`
      select app.drop_attendance_selfie(${input.entityId}::smallint, ${input.fileId}::uuid,
                                        ${input.before}::timestamptz) as deleted`)) as unknown as {
      deleted: boolean;
    }[];
    const deleted = row?.deleted === true;
    if (deleted) {
      ctx.audit({
        aggregateType: 'file',
        aggregateId: input.fileId,
        entityId: input.entityId,
        after: { deletedAt: ctx.now.toISOString() },
      });
    }
    return { fileId: input.fileId, deleted };
  },
});
