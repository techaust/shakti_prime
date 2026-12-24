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
import type { Place } from './capture';
import type { OfficeClaim, WaitingClaim } from './claims';

/** What the capture screens read of the phone's store, read again after each sync. */
export interface CaptureRecords {
  /** False until the phone has read what it holds. */
  read: boolean;
  /** The person's companies, by number and name. */
  companies: { entityId: number; name: string }[];
  /** The offices and hubs in use, by company. */
  places: (Place & { entityId: number })[];
  /** The person's claims as the office last sent them, and their claim commands not sent yet. */
  claims: OfficeClaim[];
  waitingClaims: WaitingClaim[];
  /** The person's check-ins of today and yesterday at the office, and those not sent yet. */
  events: (SyncAttendanceEventRecord & { id: string })[];
  waitingCheckIns: Record<string, unknown>[];
}

const EMPTY: CaptureRecords = {
  read: false,
  companies: [],
  places: [],
  claims: [],
  waitingClaims: [],
  events: [],
  waitingCheckIns: [],
};

async function readAll(engine: SyncEngine): Promise<CaptureRecords> {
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
  const waiting = await engine.waitingCommands();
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
    waitingClaims: waiting
      .filter((c) => c.name.startsWith('finance.expense.claim.'))
      .map(({ name, input, photos }) => ({ name, input, photos })),
    events: await rows<SyncAttendanceEventRecord>(SYNC_TABLES.attendanceEvents),
    waitingCheckIns: waiting.filter((c) => c.name === 'hr.attendance.check_in').map((c) => c.input),
  };
}

/** The records, read on the screen's first show and again after each sync or change of the outbox. */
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
  useEffect(() => {
    let live = true;
    // In the store's own turn: never a row halfway through being written.
    void engine.database
      .read(() => readAll(engine))
      .then((read) => {
        if (live) setRecords(read);
      });
    return () => {
      live = false;
    };
  }, [engine, lastSyncedAt, changes]);
  return records;
}
