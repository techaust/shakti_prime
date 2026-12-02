import {
  DispatchStateSchema,
  SyncMaterialIssueRecord,
  type DispatchState,
  type SyncMaterialIssueRecord as MaterialIssue,
} from '@shakti/contracts';
import type { RequestTx } from '@shakti/db';
import { sql } from 'drizzle-orm';

/**
 * The deliveries of the caller's own jobs that have left the hub (`app.job_dispatches()`, F3,
 * docs/03-roadmap-appendix/phase4.md §8.4 and §14): what was issued on each, with its challan,
 * vehicle and driver's name, never a value, a rate, a cost or a hub's stock. D2's policies are
 * unchanged, so this is how a Field Engineer sees the material of their own job.
 */

export interface JobDispatchRow {
  dispatch_id: string;
  project_id: string;
  project_created_at: Date | string;
  entity_id: number;
  dispatch_no: number;
  challan_no: string | null;
  state: string;
  departed_at: Date | string | null;
  delivered_at: Date | string | null;
  vehicle_no: string | null;
  driver_name: string | null;
  arrival_recorded: boolean;
  updated_at: Date | string;
  lines: unknown;
}

/** The SQL of the rows of the projects named, read as the caller. */
export function jobDispatchesSql(projectIds: readonly string[]) {
  return sql`select * from app.job_dispatches(${`{${projectIds.join(',')}}`}::uuid[])`;
}

const iso = (v: Date | string | null): string | null =>
  v === null ? null : (v instanceof Date ? v : new Date(v)).toISOString();

/** A row as the field app's `material_issues` record. */
export function materialIssueOf(row: JobDispatchRow): MaterialIssue {
  return SyncMaterialIssueRecord.parse({
    entityId: Number(row.entity_id),
    projectId: row.project_id,
    dispatchNo: Number(row.dispatch_no),
    challanNo: row.challan_no,
    state: row.state,
    departedAt: iso(row.departed_at),
    deliveredAt: iso(row.delivered_at),
    vehicleNo: row.vehicle_no,
    driverName: row.driver_name,
    arrivalRecorded: row.arrival_recorded,
    lines: Array.isArray(row.lines) ? row.lines : [],
  });
}

/** A delivery of one of the caller's jobs, as the arrival command reads it. */
export interface JobDispatchFacts {
  id: string;
  projectId: string;
  entityId: number;
  dispatchNo: number;
  challanNo: string | null;
  state: DispatchState;
  arrivalRecorded: boolean;
}

/** The deliveries of the caller's jobs named, by dispatch. */
export async function readJobDispatches(
  tx: RequestTx,
  projectIds: readonly string[],
): Promise<JobDispatchFacts[]> {
  if (projectIds.length === 0) return [];
  const rows = (await tx.execute(jobDispatchesSql(projectIds))) as unknown as JobDispatchRow[];
  return rows.map((r) => ({
    id: r.dispatch_id,
    projectId: r.project_id,
    entityId: Number(r.entity_id),
    dispatchNo: Number(r.dispatch_no),
    challanNo: r.challan_no,
    state: DispatchStateSchema.parse(r.state),
    arrivalRecorded: r.arrival_recorded,
  }));
}
