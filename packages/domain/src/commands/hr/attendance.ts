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
 * with no position at all (the phone's location was off), or at a job whose site is not entered yet,
 * it is marked for review (HR2's, Phase 5). The selfie is never compared with anything. People only.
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

/** What a site check-in names: its project, and the project's site when the phone knows of one. */
interface Visit {
  projectId: string;
  siteId: string | null;
}

/** The site a site check-in is recorded with, and the place it is measured from. */
interface VisitSite {
  /** Null while the project has none. */
  siteId: string | null;
  places: GeoPlace[];
  /** Recorded otherwise than the phone could tell, so somebody looks at it. */
  forReview: boolean;
}

/** A site with its map point; one with none is no place to measure from. */
interface VisitPoint {
  id: string | null;
  lat: number | null;
  lng: number | null;
}
const placesOf = ({ id, lat, lng }: VisitPoint): GeoPlace[] =>
  id === null || lat === null || lng === null
    ? []
    : [{ id, lat, lng, radiusM: WORKSHOP_DEFAULTS.attendance.geofenceMetres }];

/**
 * The site of a visit to a project the caller is assigned to; undefined when they are not on it, or
 * the check-in names a site that is not the project's. Whether the project has a site is looked up
 * here and never taken from the phone: one the office entered since the phone last heard is the
 * check-in's own, for review. A project whose site is not entered has nothing to measure from.
 */
async function assignedSite(
  ctx: CommandContext,
  entityId: number,
  { projectId, siteId }: Visit,
): Promise<VisitSite | undefined> {
  const [a, p] = [schema.projectAssignments, schema.projects];
  const [assigned] = await ctx.tx
    .select({ siteId: p.siteId })
    .from(a)
    .innerJoin(p, and(eq(p.id, a.projectId), eq(p.entityId, a.entityId)))
    .where(
      and(eq(a.projectId, projectId), eq(a.entityId, entityId), eq(a.personId, ctx.principal.id)),
    )
    .limit(1);
  if (assigned === undefined) return undefined;
  if (assigned.siteId === null) {
    return siteId === null ? { siteId: null, places: [], forReview: true } : undefined;
  }
  if (siteId !== null && siteId !== assigned.siteId) return undefined;
  const [site] = (await ctx.tx.execute(sql`
    select s.id, s.lat::float8 as lat, s.lng::float8 as lng
      from app.sync_project_sites(array[${projectId}]::uuid[]) s
     where s.id = ${assigned.siteId}`)) as unknown as VisitPoint[];
  return site === undefined
    ? undefined
    : { siteId: site.id, places: placesOf(site), forReview: siteId === null };
}

/**
 * The caller's own check-in at the project that a check-out at `at` ends, while they are in there
 * (`app.attendance_open_visit()`), with the site it names. It is theirs whatever became of the
 * project or their place on it.
 */
async function openVisit(
  ctx: CommandContext,
  entityId: number,
  projectId: string,
  at: string,
): Promise<{ site: VisitPoint; madeAt: Date } | undefined> {
  const [row] = (await ctx.tx.execute(sql`
    select v.site_id as id, v.made_at, v.lat::float8 as lat, v.lng::float8 as lng
      from app.attendance_open_visit(${entityId}::smallint, ${projectId}::uuid,
                                     ${at}::timestamptz) v`)) as unknown as (VisitPoint & {
    made_at: string | Date;
  })[];
  return row === undefined ? undefined : { site: row, madeAt: new Date(row.made_at) };
}

/** A check-out this long after its check-in says little of the day it falls on. */
export const CHECK_OUT_LATE_MS = 24 * 60 * 60 * 1000;

/**
 * The site of a site check-in or check-out, or its refusal. A check-in needs the person on the
 * project. A check-out is also taken as the end of their own check-in there, out of the site that
 * one names (a phone that heard of no site leaves by the one it was recorded with). It is for
 * review when it is dated before its check-in, by a clock put back, or more than a day after it.
 */
async function visitSite(
  ctx: CommandContext,
  entityId: number,
  visit: Visit,
  { type, at }: Pick<CheckInInput, 'type' | 'at'>,
): Promise<VisitSite> {
  const { projectId, siteId } = visit;
  if (type === 'site_in') {
    const found = await assignedSite(ctx, entityId, visit);
    if (found !== undefined) return found;
    throw new DomainError('not_found', `project ${projectId} is no visit of the caller's`, {
      reason: 'attendance_visit_missing',
    });
  }
  const open = await openVisit(ctx, entityId, projectId, at);
  const after = open === undefined ? 0 : new Date(at).getTime() - open.madeAt.getTime();
  const oddTime = after < 0 || after > CHECK_OUT_LATE_MS;
  const named = siteId !== null && siteId === open?.site.id;
  if (open !== undefined && (siteId === null || named)) {
    return {
      siteId: open.site.id,
      places: placesOf(open.site),
      forReview: oddTime || siteId !== open.site.id,
    };
  }
  const found = await assignedSite(ctx, entityId, visit);
  if (found !== undefined) return { ...found, forReview: found.forReview || oddTime };
  throw new DomainError('not_found', `the caller is not in at project ${projectId}`, {
    reason: 'attendance_not_checked_in',
  });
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
    // A person's check-ins go one at a time: the same one sent twice at once is answered twice, and
    // of two check-outs of one visit from two phones the second finds the first.
    await ctx.tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`check-in:${ctx.principal.id}`}, 0))`,
    );
    const ev = schema.attendanceEvents;
    const [already] = await ctx.tx.select().from(ev).where(eq(ev.id, input.id)).limit(1);
    if (already) {
      const same =
        already.createdBy === ctx.principal.id &&
        already.entityId === input.entityId &&
        already.type === input.type &&
        already.occurredAt.getTime() === new Date(input.at).getTime() &&
        already.projectId === (input.projectId ?? null);
      if (same) return toAttendanceEventDto(already);
      throw new DomainError('conflict', `check-in ${input.id} is another one`, {
        reason: 'record_id_taken',
      });
    }
    await assertOwnUpload(
      ctx,
      input.selfieFileId,
      input.entityId,
      'attendance_selfie',
      'attendance_selfie_missing',
    );
    // The contract names a site check-in's project, and an office one's never.
    const { projectId = null } = input;
    const visit =
      projectId === null
        ? { siteId: null, places: await officePlaces(ctx, input.entityId), forReview: false }
        : await visitSite(ctx, input.entityId, { projectId, siteId: input.siteId ?? null }, input);
    const outcome = measureCheckIn(input.geo, visit.places);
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
        attendanceSiteId: projectId === null ? outcome.placeId : null,
        projectId,
        customerSiteId: visit.siteId,
        distanceM: outcome.distanceM,
        withinGeofence: outcome.withinGeofence,
        needsReview: outcome.needsReview || ahead || visit.forReview,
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
    if (row.type === 'site_in' && row.projectId !== null && row.customerSiteId === null) {
      ctx.emit({
        type: 'projects.project.site_missing',
        entityId: row.entityId,
        aggregateType: 'project',
        aggregateId: row.projectId,
        payload: { checkInId: row.id },
      });
    }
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
