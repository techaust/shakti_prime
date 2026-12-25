import {
  DomainError,
  newId,
  NotePrivacyIncidentInput,
  NotifyPrivacyIncidentInput,
  PrivacyIncidentChangedDto,
  RecordPrivacyIncidentInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { assertEntityInScope } from '../imports/shared';

/**
 * The privacy incident register (DP1, BLUEPRINT §7.5, SECURITY §5): a breach of personal data as it
 * was found, by when the Data Protection Board and the people affected are to be told (named
 * defaults pending legal advice, `WORKSHOP_DEFAULTS.privacy`), when they were, each step of the
 * response and its close. Written with privacy.write, the Executive's alone; no agent runs any.
 */

const INCIDENT_AUDIT_FIELDS = [
  'detectedAt',
  'recordsAffected',
  'boardDueAt',
  'peopleDueAt',
  'boardNotifiedAt',
  'peopleNotifiedAt',
  'incidentClosed',
  'stepsRecorded',
  // fu-phone-empty: the lost phone, by its row's id (a key with "phone" or "mobile" is masked).
  'lostDeviceId',
] as const;

const HOUR_MS = 60 * 60 * 1000;

/**
 * What the audit trail records of a step's input (review finding 2): the incident and how long the
 * note is, never its words, which stay on the incident alone.
 */
function stepAudit(input: { entityId: number; incidentId: string; note: string }) {
  return { entityId: input.entityId, incidentId: input.incidentId, noteLength: input.note.length };
}

/** One step of the response, as `steps_json` keeps it. */
interface IncidentStep {
  at: string;
  by: string;
  note: string;
}

interface IncidentRow {
  id: string;
  entityId: number;
  detectedAt: Date;
  boardNotifiedAt: Date | null;
  peopleNotifiedAt: Date | null;
  steps: IncidentStep[];
  closedAt: Date | null;
}

async function lockIncident(
  ctx: CommandContext,
  entityId: number,
  incidentId: string,
): Promise<IncidentRow> {
  assertEntityInScope(ctx.entityIds, entityId);
  const i = schema.privacyIncidents;
  const [row] = await ctx.tx
    .select({
      id: i.id,
      entityId: i.entityId,
      detectedAt: i.detectedAt,
      boardNotifiedAt: i.boardNotifiedAt,
      peopleNotifiedAt: i.peopleNotifiedAt,
      steps: i.stepsJson,
      closedAt: i.closedAt,
    })
    .from(i)
    .where(and(eq(i.id, incidentId), eq(i.entityId, entityId)))
    .for('update')
    .limit(1);
  if (!row) {
    throw new DomainError('not_found', 'privacy incident not found', {
      reason: 'privacy_incident_missing',
    });
  }
  if (row.closedAt !== null) {
    throw new DomainError('conflict', 'the incident is closed', {
      reason: 'privacy_incident_closed',
    });
  }
  return { ...row, steps: Array.isArray(row.steps) ? (row.steps as IncidentStep[]) : [] };
}

async function writeIncident(
  ctx: CommandContext,
  row: IncidentRow,
  changes: Partial<typeof schema.privacyIncidents.$inferInsert>,
): Promise<void> {
  const i = schema.privacyIncidents;
  const updated = await ctx.tx
    .update(i)
    .set({ ...changes, updatedBy: ctx.principal.id })
    .where(eq(i.id, row.id))
    .returning({ id: i.id });
  if (updated.length !== 1) {
    throw new DomainError('forbidden', 'privacy incident not writable', {
      reason: 'privacy_incident_missing',
    });
  }
}

/** A time on the incident: not before it was found, and never still to come. */
function assertWithin(ctx: CommandContext, at: Date, from: Date | null): void {
  if (at.getTime() > ctx.now.getTime()) {
    throw new DomainError('validation_failed', 'a time still to come', {
      reason: 'privacy_time_in_future',
    });
  }
  if (from !== null && at.getTime() < from.getTime()) {
    throw new DomainError('validation_failed', 'before the incident was found', {
      reason: 'privacy_time_before_detected',
    });
  }
}

/**
 * The lost phone an incident is about (fu-phone-empty): one the caller sees, with an order to empty
 * it standing. That its person works in the incident's company, and that it has no other open
 * incident there, is held by the row's trigger and index.
 */
async function assertPhoneOrdered(ctx: CommandContext, phoneId: string): Promise<void> {
  const d = schema.mobileDevices;
  const [phone] = await ctx.tx
    .select({ emptyAskedAt: d.emptyAskedAt })
    .from(d)
    .where(eq(d.id, phoneId))
    .limit(1);
  if (!phone) {
    throw new DomainError('not_found', 'no phone with that id', {
      reason: 'field_phone_missing',
    });
  }
  if (phone.emptyAskedAt === null) {
    throw new DomainError('not_found', 'no order stands on the phone', {
      reason: 'phone_empty_not_asked',
    });
  }
}

/** `privacy.incident.record`: a breach of personal data, as it was found. */
export const recordPrivacyIncident = defineCommand({
  name: 'privacy.incident.record',
  permission: 'privacy.write',
  minScope: 'entity',
  peopleOnly: true,
  input: RecordPrivacyIncidentInput,
  output: PrivacyIncidentChangedDto,
  auditFields: INCIDENT_AUDIT_FIELDS,
  auditInput: (input) => ({
    entityId: input.entityId,
    detectedAt: input.detectedAt,
    recordsAffected: input.recordsAffected,
    natureLength: input.nature.length,
    ...(input.phoneId === undefined ? {} : { lostDeviceId: input.phoneId }),
  }),
  constraintReasons: {
    privacy_incidents_phone_outside: 'device_outside_scope',
    privacy_incidents_open_phone_idx: 'privacy_incident_phone_recorded',
  },
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const detectedAt = new Date(input.detectedAt);
    assertWithin(ctx, detectedAt, null);
    if (input.phoneId !== undefined) await assertPhoneOrdered(ctx, input.phoneId);
    const { incidentBoardHours, incidentPeopleHours } = WORKSHOP_DEFAULTS.privacy;
    const boardDueAt = new Date(detectedAt.getTime() + incidentBoardHours * HOUR_MS);
    const peopleDueAt = new Date(detectedAt.getTime() + incidentPeopleHours * HOUR_MS);
    const id = newId();
    await ctx.tx.insert(schema.privacyIncidents).values({
      id,
      entityId: input.entityId,
      detectedAt,
      nature: input.nature,
      recordsAffected: input.recordsAffected,
      boardDueAt,
      peopleDueAt,
      mobileDeviceId: input.phoneId ?? null,
      createdBy: ctx.principal.id,
    });
    ctx.audit({
      aggregateType: 'privacy_incident',
      aggregateId: id,
      entityId: input.entityId,
      after: {
        detectedAt: detectedAt.toISOString(),
        recordsAffected: input.recordsAffected,
        boardDueAt: boardDueAt.toISOString(),
        peopleDueAt: peopleDueAt.toISOString(),
        ...(input.phoneId === undefined ? {} : { lostDeviceId: input.phoneId }),
      },
    });
    return { id, entityId: input.entityId, closed: false };
  },
});

/** `privacy.incident.notify`: when the Board, or the people affected, were told; once each. */
export const notifyPrivacyIncident = defineCommand({
  name: 'privacy.incident.notify',
  permission: 'privacy.write',
  minScope: 'entity',
  peopleOnly: true,
  input: NotifyPrivacyIncidentInput,
  output: PrivacyIncidentChangedDto,
  auditFields: INCIDENT_AUDIT_FIELDS,
  auditInput: (input) => input,
  async handler(ctx, input) {
    const row = await lockIncident(ctx, input.entityId, input.incidentId);
    const notifiedAt = new Date(input.notifiedAt);
    assertWithin(ctx, notifiedAt, row.detectedAt);
    const already = input.party === 'board' ? row.boardNotifiedAt : row.peopleNotifiedAt;
    if (already !== null) {
      throw new DomainError('conflict', 'already recorded as told', {
        reason: 'privacy_incident_already_told',
      });
    }
    const field = input.party === 'board' ? 'boardNotifiedAt' : 'peopleNotifiedAt';
    await writeIncident(ctx, row, { [field]: notifiedAt });
    ctx.audit({
      aggregateType: 'privacy_incident',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { [field]: null },
      after: { [field]: notifiedAt.toISOString() },
    });
    return { id: row.id, entityId: row.entityId, closed: false };
  },
});

function withStep(ctx: CommandContext, row: IncidentRow, note: string): IncidentStep[] {
  return [...row.steps, { at: ctx.now.toISOString(), by: ctx.principal.id, note }];
}

/** `privacy.incident.note`: a step of the response, added to the incident's record. */
export const notePrivacyIncident = defineCommand({
  name: 'privacy.incident.note',
  permission: 'privacy.write',
  minScope: 'entity',
  peopleOnly: true,
  input: NotePrivacyIncidentInput,
  output: PrivacyIncidentChangedDto,
  auditFields: INCIDENT_AUDIT_FIELDS,
  auditInput: stepAudit,
  async handler(ctx, input) {
    const row = await lockIncident(ctx, input.entityId, input.incidentId);
    await writeIncident(ctx, row, { stepsJson: withStep(ctx, row, input.note) });
    ctx.audit({
      aggregateType: 'privacy_incident',
      aggregateId: row.id,
      entityId: row.entityId,
      after: { stepsRecorded: row.steps.length + 1 },
    });
    return { id: row.id, entityId: row.entityId, closed: false };
  },
});

/** `privacy.incident.close`: the response is over, with its last step; a closed incident is final. */
export const closePrivacyIncident = defineCommand({
  name: 'privacy.incident.close',
  permission: 'privacy.write',
  minScope: 'entity',
  peopleOnly: true,
  input: NotePrivacyIncidentInput,
  output: PrivacyIncidentChangedDto,
  auditFields: INCIDENT_AUDIT_FIELDS,
  auditInput: stepAudit,
  async handler(ctx, input) {
    const row = await lockIncident(ctx, input.entityId, input.incidentId);
    await writeIncident(ctx, row, {
      stepsJson: withStep(ctx, row, input.note),
      closedAt: ctx.now,
    });
    ctx.audit({
      aggregateType: 'privacy_incident',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { incidentClosed: false },
      after: { stepsRecorded: row.steps.length + 1, incidentClosed: true },
    });
    return { id: row.id, entityId: row.entityId, closed: true };
  },
});
