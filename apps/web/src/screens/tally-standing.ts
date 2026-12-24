import type { ConnectorHealth } from '@shakti/contracts';

// What the Tally page and the connections' details may say of a computer and of a company it reads
// (docs/runs/phase7/vs-settings-systems.md, the fix round): green only for what the computer's own
// last sign shows, so one that answers while Tally is closed on it is never "Working" or
// "Up to date". Pure, so the screens and their tests share it.

/** How one company's records come in: what is wrong first. */
export type Reading = 'problem' | 'behind' | 'closed' | 'notKnown' | 'coming' | 'upToDate';

type Row = Pick<ConnectorHealth, 'problem' | 'health' | 'reachable' | 'lag'>;

export function readingOf(row: Row): Reading {
  if (row.problem !== null) return 'problem';
  if (row.health === 'silent') return 'behind';
  if (row.reachable === false) return 'closed';
  // A late computer's last sign, or one that never said, does not tell how it is now.
  if (row.health !== 'ok' || row.reachable === null || row.lag === null) return 'notKnown';
  return row.lag === 0 ? 'upToDate' : 'coming';
}

/**
 * How a computer stands: its own state, except that one that answers on time is `closed` when Tally
 * is closed for a company it reads, and only `answers` while nothing shows that it reads one.
 */
export type ComputerStanding = ConnectorHealth['health'] | 'closed' | 'answers';

export function computerStanding(
  health: ConnectorHealth['health'],
  rows: readonly Pick<ConnectorHealth, 'reachable'>[],
): ComputerStanding {
  if (health !== 'ok') return health;
  if (rows.some((r) => r.reachable === false)) return 'closed';
  return rows.length > 0 && rows.every((r) => r.reachable === true) ? 'ok' : 'answers';
}
