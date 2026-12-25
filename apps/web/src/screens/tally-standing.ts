import type { ConnectorHealth } from '@shakti/contracts';
import { LIMITS } from './connection-limits';

// What the Tally page and the connections' details may say of a computer and of a company it reads
// (docs/runs/phase7/vs-settings-systems.md, the fix round): green only for what the computer's own
// last sign shows, so one that answers while Tally is closed on it, holds records it set aside, or
// brings nothing though Tally has changes, is never "Working" or "Up to date". Pure, so the screens
// and their tests share it.

/** How one company's records come in: what is wrong first. */
export type Reading =
  'problem' | 'behind' | 'closed' | 'setAside' | 'notKnown' | 'notComing' | 'coming' | 'upToDate';

type Row = Pick<
  ConnectorHealth,
  'problem' | 'health' | 'reachable' | 'lag' | 'heldRows' | 'lastBatchAt'
>;

/**
 * Whether Tally has changes to send and none of its records came in for longer than they take, or
 * ever. Nobody can tell then whether they are on their way.
 */
export function noRecordComes(row: Pick<Row, 'lag' | 'lastBatchAt'>, now: number): boolean {
  if (row.lag === null || row.lag === 0) return false;
  return row.lastBatchAt === null || now - Date.parse(row.lastBatchAt) >= LIMITS.noRecordFor;
}

export function readingOf(row: Row, now: number): Reading {
  if (row.problem !== null) return 'problem';
  if (row.health === 'silent') return 'behind';
  if (row.reachable === false) return 'closed';
  // The computer says how many it set aside, not of which company they are.
  if (row.heldRows > 0) return 'setAside';
  // A late computer's last sign, or one that never said, does not tell how it is now.
  if (row.health !== 'ok' || row.reachable === null || row.lag === null) return 'notKnown';
  if (noRecordComes(row, now)) return 'notComing';
  return row.lag === 0 ? 'upToDate' : 'coming';
}

/** Whether a company's records are shown to come in as they should: the only green there is. */
export const comesIn = (reading: Reading): boolean =>
  reading === 'upToDate' || reading === 'coming';

/**
 * How a computer stands: its own state, except that one that answers on time holds records it
 * `setAside`, is `closed` when Tally is closed for every company it reads, and only `answers` while
 * one of its companies is not shown to come in.
 */
export type ComputerStanding = ConnectorHealth['health'] | 'closed' | 'setAside' | 'answers';

export function computerStanding(
  health: ConnectorHealth['health'],
  rows: readonly Row[],
  now: number,
): ComputerStanding {
  if (health !== 'ok') return health;
  if (rows.some((r) => r.heldRows > 0)) return 'setAside';
  if (rows.length === 0) return 'answers';
  if (rows.every((r) => r.reachable === false)) return 'closed';
  return rows.every((r) => comesIn(readingOf(r, now))) ? 'ok' : 'answers';
}
