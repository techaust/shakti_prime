import { Q } from '@nozbe/watermelondb';
import { useEffect, useState } from 'react';
import type { SyncEngine } from '../sync/engine';
import { SYNC_TABLES } from '../sync/schema';
import { useSyncStatus } from '../sync/sync-context';
import type { Place } from './capture';

/** What the capture screens read of the phone's store, read again after each sync. */
export interface CaptureRecords {
  /** The person's companies, by number and name. */
  companies: { entityId: number; name: string }[];
  /** The offices and hubs in use, by company. */
  places: (Place & { entityId: number })[];
  /** The person's live jobs with a site that has a position, for a check-in at a visit. */
  visits: {
    projectId: string;
    siteId: string;
    entityId: number;
    label: string;
    /** The job's number, which tells two jobs of one customer apart. */
    projectNo: string;
    place: Place | null;
  }[];
  /** The person's claims as the office last sent them, newest first. */
  claims: (Record<string, unknown> & { id: string })[];
}

/**
 * The geofence the office measures a visit's site by (`WORKSHOP_DEFAULTS.attendance.geofenceMetres`
 * on the server): the phone's reading is a guide; the office's is the one recorded.
 */
const VISIT_RADIUS_M = 200;

const EMPTY: CaptureRecords = { companies: [], places: [], visits: [], claims: [] };

async function readAll(engine: SyncEngine) {
  const db = engine.database;
  const rows = async (table: string, ...clauses: Q.Clause[]) =>
    (
      await db
        .get(table)
        .query(...clauses)
        .fetch()
    ).map((r) => ({
      id: r.id,
      record: JSON.parse(String(r._getRaw('record'))) as Record<string, unknown>,
    }));
  const companies = (await rows(SYNC_TABLES.reference, Q.where('kind', 'company')))
    .map(({ record }) => ({
      entityId: Number(record.entityId),
      name: String(record.brandName),
    }))
    .sort((a, b) => a.entityId - b.entityId);
  const places = (await rows(SYNC_TABLES.attendanceSites))
    .filter(({ record }) => record.archived !== true)
    .map(({ id, record }) => ({
      id,
      entityId: Number(record.entityId),
      name: String(record.name),
      lat: Number(record.lat),
      lng: Number(record.lng),
      radiusM: Number(record.radiusM),
    }));
  const sites = new Map((await rows(SYNC_TABLES.customerSites)).map((s) => [s.id, s.record]));
  const visits = (await rows(SYNC_TABLES.projects))
    .filter(({ record }) => record.state === 'active' && typeof record.siteId === 'string')
    .map(({ id, record }) => {
      const siteId = String(record.siteId);
      const site = sites.get(siteId);
      const lat = site?.lat;
      const lng = site?.lng;
      return {
        projectId: id,
        siteId,
        entityId: Number(record.entityId),
        label: [record.customerName, record.village]
          .filter((v) => typeof v === 'string')
          .join(', '),
        projectNo: String(record.projectNo),
        place:
          typeof lat === 'number' && typeof lng === 'number'
            ? { id: siteId, name: String(record.projectNo), lat, lng, radiusM: VISIT_RADIUS_M }
            : null,
      };
    });
  const claims = (await rows(SYNC_TABLES.expenseClaims))
    .map(({ id, record }): Record<string, unknown> & { id: string } => ({ ...record, id }))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return { companies, places, visits, claims };
}

/** The records, read on the screen's first show and again after each sync or local change. */
export function useCaptureRecords(engine: SyncEngine, version = 0): CaptureRecords {
  const status = useSyncStatus(engine);
  const [records, setRecords] = useState<CaptureRecords>(EMPTY);
  useEffect(() => {
    let live = true;
    void readAll(engine).then((read) => {
      if (live) setRecords(read);
    });
    return () => {
      live = false;
    };
  }, [engine, status.lastSyncedAt, status.waiting, version]);
  return records;
}
