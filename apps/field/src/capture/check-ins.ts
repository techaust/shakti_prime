import type { SyncAttendanceEventRecord } from '@shakti/contracts';
import { dayKey } from '../dates';
import type { CheckInType } from './capture';
import type { CheckInDraft } from './draft-kinds';

/** One of the person's own check-ins or check-outs, as the screen lists it. */
export interface CheckIn {
  id: string;
  entityId: number;
  type: CheckInType;
  at: string;
  /** The job of the visit it was made at, or null at an office. */
  projectId: string | null;
  /** The site of that job, if it had one, which a check-out there names, whatever became of it. */
  siteId: string | null;
  /** The office or hub the office measured it against, once it has. */
  placeId: string | null;
  /** The office has it; until then it waits on this phone. */
  sent: boolean;
}

export const cameIn = ({ type }: Pick<CheckIn, 'type'>): boolean =>
  type === 'office_in' || type === 'site_in';

/**
 * The person's check-ins in the order they were made: those the office has, those that wait to be
 * sent, and the one whose place the phone is still finding, each once.
 */
export function checkInsOf({
  office,
  waiting,
  drafts,
}: {
  office: readonly (SyncAttendanceEventRecord & { id: string })[];
  waiting: readonly Record<string, unknown>[];
  drafts: readonly CheckInDraft[];
}): CheckIn[] {
  const all = new Map<string, CheckIn>();
  for (const { id, entityId, type, at, visit } of drafts) {
    const projectId = visit?.projectId ?? null;
    const siteId = visit?.siteId ?? null;
    all.set(id, { id, entityId, type, at, projectId, siteId, placeId: null, sent: false });
  }
  for (const input of waiting) {
    const id = String(input.id);
    all.set(id, {
      id,
      entityId: Number(input.entityId),
      type: input.type as CheckInType,
      at: String(input.at),
      projectId: typeof input.projectId === 'string' ? input.projectId : null,
      siteId: typeof input.siteId === 'string' ? input.siteId : null,
      placeId: null,
      sent: false,
    });
  }
  for (const { id, entityId, type, occurredAt, projectId, siteId, attendanceSiteId } of office) {
    all.set(id, {
      id,
      entityId,
      type,
      at: occurredAt,
      projectId,
      siteId,
      placeId: attendanceSiteId,
      sent: true,
    });
  }
  return [...all.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** The check-ins of a day in India, counted from today: 0, or 1 for yesterday. */
export const ofDay = (checkIns: readonly CheckIn[], now: Date, daysAgo: 0 | 1): CheckIn[] => {
  const day = dayKey(now.getTime() - daysAgo * 24 * 60 * 60_000);
  return checkIns.filter(({ at }) => dayKey(at) === day);
};
