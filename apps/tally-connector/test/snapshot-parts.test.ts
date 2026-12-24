import { SNAPSHOT_MAX_PARTS, type ConnectorSnapshotRequest } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { snapshotBodies } from '../src/snapshot-parts';
import { COMPANIES, harness, type Harness } from './harness';

// These cases run a Tally and a BOS server, slow on a busy Windows machine.
vi.setConfig({ testTimeout: 30_000 });

// G5 point 7 (docs/runs/phase5/g5-phase5-exit.md): a snapshot too large for one call goes in parts
// under one snapshotId, each under the bound and its own outbox row and key, sent in order; the BOS
// compares it once the last part is in. A newer snapshot replaces an older one's unsent parts, and
// one needing more parts than the BOS takes is not sent and is reported in the heartbeat.

const [SS] = COMPANIES as [(typeof COMPANIES)[number]];
const DEFAULT_BOUND = 4_000_000;
let h: Harness;

const parsed = (body: string) => JSON.parse(body) as ConnectorSnapshotRequest;
/** The snapshot bodies the stub received, in order (a resend counts again). */
const snapshotBodiesSent = () =>
  h.bos.bodies.filter((b) => b.includes('"voucherGuids"')).map((b) => ({ b, s: parsed(b) }));
const logged = () => h.log.lines.map((l) => JSON.parse(l) as Record<string, unknown>);
const problemOf = (company: string) =>
  h.bos.heartbeats.at(-1)?.companies.find((c) => c.name === company)?.problem;

/** 02:31 and 02:40 in India on two days: each after the day's snapshot hour. */
const DAY_1 = new Date('2026-11-26T21:01:00Z');
const DAY_2 = new Date('2026-11-27T21:10:00Z');
/** 01:30 in India: before the snapshot hour, so a cycle reads batches only. */
const BEFORE_HOUR = new Date('2026-11-26T20:00:00Z');

/** A connector whose snapshot of `vouchers` vouchers goes in parts of at most `bound` bytes. */
async function inParts(vouchers: number, bound: number): Promise<void> {
  h = await harness({
    companies: [SS],
    now: BEFORE_HOUR,
    settings: { snapshotPartMaxBytes: bound, pageSize: 500, pageSizeMax: 500 },
  });
  for (let i = 0; i < vouchers; i += 1) h.tally.addVoucher(SS.name, { type: 'Sales' });
  h.tally.addLedger(SS.name, { name: 'Kisan Agro Traders' });
  await expect(h.syncer.cycle()).resolves.toBe('caught_up');
  expect(h.bos.snapshots).toHaveLength(0);
}

describe('snapshotBodies', () => {
  const head = {
    company: SS.name,
    entityCode: 'SS',
    asOf: DAY_1.toISOString(),
    fromDate: '2026-04-01',
  };
  const guids = Array.from({ length: 300 }, (_, i) => `guid-${String(i).padStart(6, '0')}`);
  const balances = [
    { guid: 'ledger-1', name: 'Kisan Agro Traders', closingBalance: '-100.00', asOf: '2026-11-27' },
    { guid: 'ledger-2', name: 'Patel Pumps', closingBalance: '250.00', asOf: '2026-11-27' },
  ];

  it('sends a snapshot that fits in one body whole, as before', () => {
    const cut = snapshotBodies(head, guids, balances, DEFAULT_BOUND);
    expect(cut.kind).toBe('whole');
    if (cut.kind !== 'whole') return;
    expect(parsed(cut.body)).toEqual({ ...head, voucherGuids: guids, ledgerBalances: balances });
  });

  it('cuts a larger one into numbered parts under the bound, the balances first, nothing lost', () => {
    const cut = snapshotBodies(
      head,
      guids,
      balances,
      1_500,
      () => 'b0a4e5c2-6d7f-4a8b-9c0d-1e2f3a4b5c6d',
    );
    expect(cut.kind).toBe('parts');
    if (cut.kind !== 'parts') return;
    const parts = cut.bodies.map(parsed);
    expect(parts.length).toBeGreaterThan(1);
    for (const [i, body] of cut.bodies.entries()) {
      expect(Buffer.byteLength(body)).toBeLessThanOrEqual(1_500);
      expect(parsed(body)).toMatchObject({
        ...head,
        part: { snapshotId: cut.snapshotId, part: i + 1, parts: parts.length },
      });
    }
    expect(parts[0]?.ledgerBalances).toEqual(balances);
    expect(parts.slice(1).every((p) => p.ledgerBalances === undefined)).toBe(true);
    expect(parts.flatMap((p) => p.voucherGuids)).toEqual(guids);
  });

  it('cuts none that would need more parts than the BOS takes', () => {
    const many = Array.from({ length: 2_000 }, (_, i) => `guid-${String(i).padStart(6, '0')}`);
    const cut = snapshotBodies(head, many, [], 1_000);
    expect(cut).toEqual({ kind: 'too_large', needs: SNAPSHOT_MAX_PARTS + 1 });
    // A bound no single GUID fits under says so too, without a count.
    expect(snapshotBodies(head, guids, [], 100)).toEqual({ kind: 'too_large', needs: null });
  });
});

describe('a snapshot in parts', () => {
  afterEach(async () => {
    await h.close();
  });

  it('sends 200,000 GUIDs in parts, each under the bound, and the BOS compares once', async () => {
    h = await harness({
      companies: [SS],
      now: DAY_1,
      settings: { snapshotPageSize: 50_000, tallyTimeoutMs: 60_000 },
    });
    for (let i = 0; i < 200_000; i += 1) h.tally.addVoucher(SS.name, { type: 'Sales' });
    const dealer = h.tally.addLedger(SS.name, { name: 'Kisan Agro Traders' });

    await expect(h.syncer.snapshotCompany(SS)).resolves.toBe('caught_up');
    const sent = snapshotBodiesSent();
    expect(sent.length).toBeGreaterThanOrEqual(3);
    const [first] = sent;
    for (const [i, { b, s }] of sent.entries()) {
      expect(Buffer.byteLength(b)).toBeLessThanOrEqual(DEFAULT_BOUND);
      expect(s).toMatchObject({
        company: SS.name,
        asOf: first?.s.asOf,
        fromDate: first?.s.fromDate,
        part: { snapshotId: first?.s.part?.snapshotId, part: i + 1, parts: sent.length },
      });
    }
    expect(first?.s.ledgerBalances?.map((l) => l.guid)).toEqual([dealer.guid]);
    expect(h.bos.compared).toEqual([
      { company: SS.name, snapshotId: first?.s.part?.snapshotId, guids: 200_000, ledgers: 1 },
    ]);
    expect(h.outbox.depth()).toBe(0);
    expect(logged().find((l) => l.event === 'snapshot_read')).toMatchObject({
      guids: 200_000,
      parts: sent.length,
    });
  }, 120_000);

  it('resends after a kill between parts only the parts not answered', async () => {
    await inParts(120, 2_000);
    h.clock.now = DAY_1;
    h.bos.knobs.snapshotsBeforeDown = 1;
    await expect(h.syncer.cycle()).resolves.toBe('bos_unavailable');
    const parts = h.outbox.pending();
    expect(parts.length).toBeGreaterThanOrEqual(2);
    expect(h.bos.snapshots.map((s) => s.part?.part)).toEqual([1]);

    // Killed and started again; the BOS answers again.
    h.restart();
    h.bos.knobs.down = false;
    h.bos.knobs.snapshotsBeforeDown = undefined;
    await expect(h.syncer.cycle()).resolves.toBe('caught_up');
    const total = parts.length + 1;
    expect(h.bos.snapshots.map((s) => s.part?.part)).toEqual(
      Array.from({ length: total }, (_, i) => i + 1),
    );
    // Part 1 went once; each of the others once to the BOS that was down and once after.
    const firstBody = snapshotBodiesSent()[0]?.b;
    expect(h.bos.bodies.filter((b) => b === firstBody)).toHaveLength(1);
    expect(h.bos.compared).toHaveLength(1);
    expect(h.bos.compared[0]?.guids).toBe(120);
    expect(h.outbox.depth()).toBe(0);
  });

  it('applies a part whose answer was lost once, from the same key', async () => {
    await inParts(120, 2_000);
    h.clock.now = DAY_1;
    h.bos.knobs.loseAnswers = 1;
    await expect(h.syncer.cycle()).resolves.toBe('caught_up');
    const sent = snapshotBodiesSent();
    const parts = sent[0]?.s.part?.parts ?? 0;
    expect(parts).toBeGreaterThanOrEqual(2);
    // Part 1 twice (its answer lost, then replayed), each part applied once, compared once.
    expect(sent).toHaveLength(parts + 1);
    expect(sent[1]?.b).toBe(sent[0]?.b);
    expect(h.bos.snapshots.map((s) => s.part?.part)).toEqual(
      Array.from({ length: parts }, (_, i) => i + 1),
    );
    expect(h.bos.compared).toHaveLength(1);
    expect(h.outbox.depth()).toBe(0);
  });

  it('replaces the unsent parts of an older snapshot with the newer one', async () => {
    await inParts(120, 2_000);
    h.clock.now = DAY_1;
    h.bos.knobs.snapshotsBeforeDown = 1;
    await h.syncer.cycle();
    const older = h.bos.snapshots[0]?.part?.snapshotId;
    const unsent = h.outbox.pending().length;
    expect(unsent).toBeGreaterThanOrEqual(1);

    h.bos.knobs.down = false;
    h.bos.knobs.snapshotsBeforeDown = undefined;
    h.clock.now = DAY_2;
    await expect(h.syncer.cycle()).resolves.toBe('caught_up');
    // The older snapshot's other parts never went: only the newer one was compared.
    expect(h.bos.parts.get(older ?? '')?.size).toBe(1);
    expect(h.bos.compared).toHaveLength(1);
    expect(h.bos.compared[0]?.snapshotId).not.toBe(older);
    expect(h.outbox.depth()).toBe(0);
    expect(
      logged()
        .filter((l) => l.event === 'snapshot_read')
        .at(-1),
    ).toMatchObject({
      replaced: unsent,
    });
  });

  it('holds back a snapshot needing more parts than the BOS takes, and says so until one goes', async () => {
    await inParts(400, 1_000);
    h.clock.now = DAY_1;
    await expect(h.syncer.cycle()).resolves.toBe('caught_up');
    expect(h.bos.calls.filter((c) => c.endsWith('/snapshot'))).toEqual([]);
    expect(h.outbox.depth()).toBe(0);
    expect(logged().find((l) => l.event === 'snapshot_too_large')).toMatchObject({
      level: 'error',
      guids: 400,
      ledgers: 1,
      parts: SNAPSHOT_MAX_PARTS + 1,
    });
    await h.syncer.heartbeat();
    expect(problemOf(SS.name)).toBe('snapshot_too_large');
    // Not read again the same day, and still reported after a restart.
    await h.syncer.cycle();
    expect(logged().filter((l) => l.event === 'snapshot_too_large')).toHaveLength(1);
    h.restart();
    await h.syncer.heartbeat();
    expect(problemOf(SS.name)).toBe('snapshot_too_large');

    // The next day's fits (the company's vouchers were moved out): it goes, and the problem clears.
    for (const v of h.tally.vouchersOf(SS.name).slice(100)) h.tally.deleteVoucher(SS.name, v.guid);
    h.clock.now = DAY_2;
    await expect(h.syncer.cycle()).resolves.toBe('caught_up');
    expect(h.bos.compared).toHaveLength(1);
    expect(h.bos.compared[0]?.guids).toBe(100);
    await h.syncer.heartbeat();
    expect(problemOf(SS.name)).toBeUndefined();
  });
});
