import { Q } from '@nozbe/watermelondb';
import type {
  SyncAttendanceEventRecord,
  SyncAttendanceSiteRecord,
  SyncExpenseClaimRecord,
} from '@shakti/contracts';
import { useEffect, useState } from 'react';
import type { SyncEngine } from '../sync/engine';
import { SYNC_TABLES } from '../sync/schema';
import { useSyncStatus } from '../sync/sync-context';
import type { ClaimWork, Place } from './capture';
import type { OutboxModel } from '../sync/models';
import { refusedChanges, waitingClaims, type OfficeClaim, type WaitingClaim } from './claims';
import type { CheckInDraft } from './draft-kinds';
import { keptDrafts, useDraftsOf } from './drafts';

/** What the capture screens read of the phone's store, read again after each sync. */
export interface CaptureRecords {
  /** False until the phone has read what it holds. */
  read: boolean;
  /** The person's companies, by number and name. */
  companies: { entityId: number; name: string }[];
  /** The offices and hubs in use, by company. */
  places: (Place & { entityId: number })[];
  /**
   * The person's claims as the office last sent them; their claim commands that the office does not
   * have, or whose record the phone does not yet; and what is typed of them, as this was read.
   */
  claims: OfficeClaim[];
  waitingClaims: WaitingClaim[];
  refusedClaims: OutboxModel[];
  claimDrafts: ClaimWork[];
  /** The person's check-ins of today and yesterday, held in the same three places. */
  events: (SyncAttendanceEventRecord & { id: string })[];
  waitingCheckIns: Record<string, unknown>[];
  checkInDrafts: CheckInDraft[];
}

const EMPTY: CaptureRecords = {
  read: false,
  companies: [],
  places: [],
  claims: [],
  waitingClaims: [],
  refusedClaims: [],
  claimDrafts: [],
  events: [],
  waitingCheckIns: [],
  checkInDrafts: [],
};

async function readAll(
  engine: SyncEngine,
): Promise<Omit<CaptureRecords, 'claimDrafts' | 'checkInDrafts'>> {
  const db = engine.database;
  const rows = async <T>(table: string, ...clauses: Q.Clause[]): Promise<(T & { id: string })[]> =>
    (
      await db
        .get(table)
        .query(...clauses)
        .fetch()
    ).map((r) => ({ ...(JSON.parse(String(r._getRaw('record'))) as T), id: r.id }));
  const companies = await rows<{ entityId: number; brandName: string }>(
    SYNC_TABLES.reference,
    Q.where('kind', 'company'),
  );
  const places = await rows<SyncAttendanceSiteRecord>(SYNC_TABLES.attendanceSites);
  // Before the office's records: a command leaves only once its record is there.
  const waiting = await engine.unseenCommands();
  const claims = await waitingClaims(engine);
  const refused = await refusedChanges(engine);
  return {
    read: true,
    companies: companies
      .map(({ entityId, brandName }) => ({ entityId, name: brandName }))
      .sort((a, b) => a.entityId - b.entityId),
    places: places
      .filter(({ archived }) => !archived)
      .map(({ id, entityId, name, lat, lng, radiusM }) => ({
        id,
        entityId,
        name,
        lat,
        lng,
        radiusM,
      })),
    claims: await rows<SyncExpenseClaimRecord>(SYNC_TABLES.expenseClaims),
    waitingClaims: claims,
    refusedClaims: refused,
    events: await rows<SyncAttendanceEventRecord>(SYNC_TABLES.attendanceEvents),
    waitingCheckIns: waiting.filter((c) => c.name === 'hr.attendance.check_in').map((c) => c.input),
  };
}

/**
 * The person's work goes from a draft to the outbox to the office's record, and leaves each place
 * only once it is in the next. Read in that order, nothing is missed on its way from one to another.
 */
async function readInOrder(engine: SyncEngine): Promise<CaptureRecords> {
  const drafts = await keptDrafts(engine);
  const of = (form: string) =>
    drafts.filter((d) => d.kind.startsWith(`${form}:`)).map((d) => d.value);
  // In the store's own turn: never a row halfway through being written.
  const records = await engine.database.read(() => readAll(engine));
  return {
    ...records,
    claimDrafts: of('claim') as ClaimWork[],
    checkInDrafts: of('check-in') as CheckInDraft[],
  };
}

/**
 * The records, read on the screen's first show and again after each sync, change of the outbox, or
 * draft that comes or goes; until the new reading is there, the last one stands whole.
 */
export function useCaptureRecords(engine: SyncEngine): CaptureRecords {
  const { lastSyncedAt } = useSyncStatus(engine);
  const [records, setRecords] = useState<CaptureRecords>(EMPTY);
  const [changes, setChanges] = useState(0);
  // The outbox itself, not the engine's count of it: a check-in whose place was still looked for
  // when the app was locked is written by the engine of before the lock, which this one never hears.
  useEffect(() => {
    const watched = engine.database.withChangesForTables([SYNC_TABLES.outbox]).subscribe(() => {
      setChanges((n) => n + 1);
    });
    return () => {
      watched.unsubscribe();
    };
  }, [engine]);
  const claims = useDraftsOf(engine, 'claim').values as ClaimWork[];
  const checkIns = useDraftsOf(engine, 'check-in').values as CheckInDraft[];
  // Which there are, not what is in them: a letter typed reads nothing again.
  const drafts = [...claims.map((c) => c.claim?.id), ...checkIns.map((c) => c.id)].join();
  useEffect(() => {
    let live = true;
    void readInOrder(engine).then((read) => {
      if (live) setRecords(read);
    });
    return () => {
      live = false;
    };
  }, [engine, lastSyncedAt, changes, drafts]);
  return records;
}
