import { randomUUID } from 'node:crypto';
import { SNAPSHOT_MAX_PARTS, type TallyLedgerBalance } from '@shakti/contracts';

/**
 * G5: a snapshot cut into the bodies it is sent in (docs/runs/phase5/g5-phase5-exit.md point 7,
 * docs/06-api.md §3.5). A snapshot whose whole body fits `maxBytes` goes in one call, as before.
 * A larger one is cut into parts under one `snapshotId`, part `part` of `parts`, each body within
 * `maxBytes`, each with the same company, `asOf` and `fromDate`. The party ledgers' balances go
 * first, so part 1 carries them (and the next parts only when they pass the bound alone): the BOS
 * writes the balances of each part as it arrives and compares the GUIDs once the last part is in.
 * A snapshot that would need more than `SNAPSHOT_MAX_PARTS` parts is not cut at all.
 */

/** What every body of one snapshot carries. */
export interface SnapshotHead {
  company: string;
  entityCode: string;
  asOf: string;
  fromDate: string;
}

export type SnapshotBodies =
  | { kind: 'whole'; body: string }
  | { kind: 'parts'; snapshotId: string; bodies: string[] }
  /**
   * More parts than the BOS takes: `needs` counts them as far as `SNAPSHOT_MAX_PARTS + 1`, or is
   * null when one GUID or balance alone passes the bound.
   */
  | { kind: 'too_large'; needs: number | null };

const bytes = (text: string): number => Buffer.byteLength(text, 'utf8');

interface Slice {
  guids: string[];
  balances: TallyLedgerBalance[];
}

export function snapshotBodies(
  head: SnapshotHead,
  guids: readonly string[],
  ledgerBalances: readonly TallyLedgerBalance[],
  maxBytes: number,
  newId: () => string = randomUUID,
): SnapshotBodies {
  const whole = JSON.stringify({ ...head, voucherGuids: guids, ledgerBalances });
  if (bytes(whole) <= maxBytes) return { kind: 'whole', body: whole };

  const snapshotId = newId();
  // A part's body with nothing in it, at the widest numbers a part can carry: each GUID or balance
  // then adds its own JSON and at most one comma.
  const empty = bytes(
    JSON.stringify({
      ...head,
      voucherGuids: [],
      ledgerBalances: [],
      part: { snapshotId, part: SNAPSHOT_MAX_PARTS, parts: SNAPSHOT_MAX_PARTS },
    }),
  );
  const room = maxBytes - empty;
  const slices: Slice[] = [];
  let slice: Slice = { guids: [], balances: [] };
  let used = 0;
  const add = (cost: number, put: (s: Slice) => void): boolean => {
    if (cost > room) return false;
    if (used + cost > room) {
      slices.push(slice);
      slice = { guids: [], balances: [] };
      used = 0;
    }
    put(slice);
    used += cost;
    return true;
  };
  for (const balance of ledgerBalances) {
    const fits = add(bytes(JSON.stringify(balance)) + 1, (s) => s.balances.push(balance));
    if (!fits) return { kind: 'too_large', needs: null };
  }
  for (const guid of guids) {
    const fits = add(bytes(JSON.stringify(guid)) + 1, (s) => s.guids.push(guid));
    if (!fits) return { kind: 'too_large', needs: null };
    // Stop counting once past the most parts: the snapshot is not sent either way.
    if (slices.length >= SNAPSHOT_MAX_PARTS) return { kind: 'too_large', needs: slices.length + 1 };
  }
  slices.push(slice);
  if (slices.length > SNAPSHOT_MAX_PARTS) return { kind: 'too_large', needs: slices.length };

  const parts = slices.length;
  return {
    kind: 'parts',
    snapshotId,
    bodies: slices.map((s, i) =>
      JSON.stringify({
        ...head,
        voucherGuids: s.guids,
        ...(s.balances.length === 0 ? {} : { ledgerBalances: s.balances }),
        part: { snapshotId, part: i + 1, parts },
      }),
    ),
  };
}
