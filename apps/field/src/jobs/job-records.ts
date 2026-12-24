import { Q } from '@nozbe/watermelondb';
import type {
  SyncChecklistRecord,
  SyncMaterialIssueRecord,
  SyncMilestoneRecord,
  SyncProjectRecord,
  SyncQcInspectionRecord,
  SyncScheduleSlotRecord,
  SyncSiteRecord,
  SyncSurveyPhotoRecord,
  SyncSurveyRecord,
} from '@shakti/contracts';
import { useEffect, useState } from 'react';
import type { SyncEngine } from '../sync/engine';
import type { SignatureModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { useSyncStatus } from '../sync/sync-context';

/**
 * F3: the person's jobs as the job screens show them (docs/03-roadmap-appendix/phase4.md §8.4):
 * what the office last sent, with the person's own changes still waiting to be sent laid over it,
 * so a survey filled offline, a step marked done or an arrival recorded shows at once, days before
 * the phone has signal again. Nothing here decides for the office: a change the office refuses
 * goes to Changes to check.
 */

export type WithId<T> = T & { id: string };

/** A command still waiting in the outbox, as the screens read it. */
export interface Waiting {
  recordId: string;
  name: string;
  input: Record<string, unknown>;
  photos: readonly string[];
}

export interface JobRecords {
  /** False until the phone has read what it holds: nothing here yet is not nothing at all. */
  read: boolean;
  projects: WithId<SyncProjectRecord>[];
  milestones: WithId<SyncMilestoneRecord>[];
  sites: WithId<SyncSiteRecord>[];
  slots: WithId<SyncScheduleSlotRecord>[];
  checklists: WithId<SyncChecklistRecord>[];
  inspections: WithId<SyncQcInspectionRecord>[];
  surveys: WithId<SyncSurveyRecord>[];
  surveyPhotos: WithId<SyncSurveyPhotoRecord>[];
  material: WithId<SyncMaterialIssueRecord>[];
  /** The customers' signatures taken on this phone by the person; F5: with their photo's id. */
  signatures: { projectId: string; signerName: string; recordedAt: string; photoId: string }[];
  waiting: Waiting[];
}

export const NO_RECORDS: JobRecords = {
  read: false,
  projects: [],
  milestones: [],
  sites: [],
  slots: [],
  checklists: [],
  inspections: [],
  surveys: [],
  surveyPhotos: [],
  material: [],
  signatures: [],
  waiting: [],
};

/** The records as they are now; `useJobRecords` keeps a screen's up to date. */
export async function readJobRecords(engine: SyncEngine, owner?: string): Promise<JobRecords> {
  const db = engine.database;
  const rows = async <T>(table: string): Promise<WithId<T>[]> =>
    (await db.get(table).query().fetch()).map((r) => ({
      ...(JSON.parse(String(r._getRaw('record'))) as T),
      id: r.id,
    }));
  const signatures = await db
    .get<SignatureModel>(SYNC_TABLES.signatures)
    .query(...(owner === undefined ? [] : [Q.where('owner', owner)]))
    .fetch();
  const waiting = await engine.waitingCommands();
  return {
    read: true,
    projects: await rows<SyncProjectRecord>(SYNC_TABLES.projects),
    milestones: await rows<SyncMilestoneRecord>(SYNC_TABLES.projectMilestones),
    sites: await rows<SyncSiteRecord>(SYNC_TABLES.customerSites),
    slots: await rows<SyncScheduleSlotRecord>(SYNC_TABLES.scheduleSlots),
    checklists: await rows<SyncChecklistRecord>(SYNC_TABLES.checklists),
    inspections: await rows<SyncQcInspectionRecord>(SYNC_TABLES.qcInspections),
    surveys: await rows<SyncSurveyRecord>(SYNC_TABLES.surveys),
    surveyPhotos: await rows<SyncSurveyPhotoRecord>(SYNC_TABLES.surveyPhotos),
    material: await rows<SyncMaterialIssueRecord>(SYNC_TABLES.materialIssues),
    signatures: signatures
      .map((s) => ({
        projectId: s.projectId,
        signerName: s.signerName,
        recordedAt: s.recordedAt,
        photoId: s.photoId,
      }))
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)),
    waiting: waiting.map((w) => ({
      recordId: w.recordId,
      name: w.name,
      input: w.input,
      photos: w.photos,
    })),
  };
}

/** The records, read on the screen's first show and again after each sync or local change. */
export function useJobRecords(engine: SyncEngine, owner?: string, version = 0): JobRecords {
  const status = useSyncStatus(engine);
  const [records, setRecords] = useState<JobRecords>(NO_RECORDS);
  useEffect(() => {
    let live = true;
    void readJobRecords(engine, owner).then((read) => {
      if (live) setRecords(read);
    });
    return () => {
      live = false;
    };
  }, [engine, owner, status.lastSyncedAt, status.waiting, status.toCheck, version]);
  return records;
}

/** A day in India, `YYYY-MM-DD`, of an instant. */
export function istDay(at: Date | string): string {
  const date = typeof at === 'string' ? new Date(at) : at;
  return new Date(date.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** A time of day in India, `HH:MM`. */
export function istTime(at: string): string {
  return new Date(Date.parse(at) + 5.5 * 60 * 60 * 1000).toISOString().slice(11, 16);
}

/** Commands of a name waiting for a record, or for a project. */
export function waitingFor(
  records: JobRecords,
  name: string,
  match: (w: Waiting) => boolean,
): Waiting[] {
  return records.waiting.filter((w) => w.name === name && match(w));
}

/** Today's visits in time order (the person's own), each marked done when it is, or waits so. */
export function todaysVisits(records: JobRecords, now: Date) {
  const today = istDay(now);
  return records.slots
    .filter((s) => istDay(s.startsAt) === today)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map((slot) => ({
      slot,
      project: records.projects.find((p) => p.id === slot.projectId),
      step: records.milestones.find((m) => m.id === slot.milestoneId),
      done:
        slot.state === 'done' ||
        waitingFor(records, 'projects.slot.done', (w) => w.recordId === slot.id).length > 0,
    }));
}

/** The survey of a project as the person sees it now: the office's, with their changes laid on. */
export interface LocalSurvey {
  /** The survey's id: the office's, the one the phone gave it, or a new one for a first save. */
  id: string | null;
  kind: 'pump' | 'rooftop';
  answers: Record<string, unknown>;
  state: 'open' | 'submitted';
  /** The person submitted it and the office has not answered yet. */
  submitWaiting: boolean;
  photos: {
    /** The record id of the survey photo. */
    id: string;
    sitePhoto: boolean;
    waiting: boolean;
    /** F5: the photo's local id while it waits on the phone; null once the office has it. */
    photoId: string | null;
  }[];
}

export function localSurvey(records: JobRecords, projectId: string): LocalSurvey {
  const project = records.projects.find((p) => p.id === projectId);
  const server = records.surveys.find((s) => s.projectId === projectId);
  const kind = server?.kind ?? (project?.segment === 'farmer_pumps' ? 'pump' : 'rooftop');
  const saves = waitingFor(records, 'projects.survey.save', (w) => w.input.projectId === projectId);
  const answers: Record<string, unknown> = { ...(server?.answers ?? {}) };
  for (const save of saves) {
    const named = save.input.editedAt as Record<string, unknown> | undefined;
    const sent = save.input.answers as Record<string, unknown>;
    for (const field of Object.keys(named ?? {})) answers[field] = sent[field];
  }
  const submitWaiting =
    waitingFor(records, 'projects.survey.submit', (w) => w.input.projectId === projectId).length >
    0;
  const removed = new Set(
    waitingFor(records, 'projects.survey.photo.remove', (w) => w.input.projectId === projectId).map(
      (w) => String(w.input.photoId),
    ),
  );
  const fromOffice = records.surveyPhotos
    .filter((p) => p.projectId === projectId && p.removedAt === null && !removed.has(p.id))
    .map((p) => ({
      id: p.id,
      sitePhoto: p.requirementCode === 'site_photos',
      waiting: false,
      photoId: null,
    }));
  const added = waitingFor(
    records,
    'projects.survey.photo.add',
    (w) => w.input.projectId === projectId,
  )
    .filter((w) => !removed.has(String(w.input.photoId)))
    .map((w) => ({
      id: String(w.input.photoId),
      sitePhoto: w.input.requirementCode === 'site_photos',
      waiting: true,
      photoId: w.photos[0] ?? null,
    }));
  const firstSave = saves[0];
  return {
    id: server?.id ?? (firstSave === undefined ? null : String(firstSave.input.surveyId)),
    kind,
    answers,
    state: server?.state ?? 'open',
    submitWaiting,
    photos: [...fromOffice, ...added.filter((a) => !fromOffice.some((o) => o.id === a.id))],
  };
}

/** The steps of a project in order, each done, or marked done and waiting to be sent. */
export function stepsOf(records: JobRecords, projectId: string) {
  return records.milestones
    .filter((m) => m.projectId === projectId)
    .sort((a, b) => a.position - b.position)
    .map((m) => ({
      ...m,
      waiting:
        waitingFor(
          records,
          'projects.milestone.complete',
          (w) => w.input.projectId === projectId && w.input.milestoneKey === m.key,
        ).length > 0,
    }));
}

/** A step's quality checks, newest first, and whether its checklist can be filled now. */
export function stepState(
  records: JobRecords,
  project: Pick<WithId<SyncProjectRecord>, 'id' | 'state'>,
  step: Pick<WithId<SyncMilestoneRecord>, 'id' | 'state'>,
) {
  const inspections = records.inspections
    .filter((i) => i.projectId === project.id && i.milestoneId === step.id)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  const waiting =
    waitingFor(records, 'projects.qc.submit', (w) => w.recordId === step.id).length > 0;
  const live = inspections.some((i) => i.state !== 'rejected');
  const canFill = project.state === 'active' && step.state === 'open' && !live && !waiting;
  return { inspections, waiting, canFill };
}

/** A delivery's arrival waiting to be sent, if any, and whether one can be recorded now. */
export function arrivalState(
  records: JobRecords,
  project: Pick<SyncProjectRecord, 'state'> | undefined,
  delivery: Pick<WithId<SyncMaterialIssueRecord>, 'id' | 'state'>,
) {
  const [arrival] = waitingFor(
    records,
    'inventory.dispatch.arrive',
    (w) => w.recordId === delivery.id,
  );
  const canRecord =
    delivery.state === 'in_transit' && arrival === undefined && project?.state === 'active';
  return { arrival, canRecord };
}

/** The newest checklist of a project's step, when the step has one with items. */
export function checklistOf(records: JobRecords, projectId: string, stepKey: string) {
  const project = records.projects.find((p) => p.id === projectId);
  if (project === undefined) return undefined;
  return records.checklists.find(
    (c) =>
      c.entityId === project.entityId &&
      c.segment === project.segment &&
      c.stepKey === stepKey &&
      c.items.length > 0,
  );
}
