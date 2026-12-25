import logger from '@nozbe/watermelondb/utils/common/logger';
import { createSyncEngine, type SyncTransport } from '../sync/engine';
import { SYNC_TABLES } from '../sync/schema';
import { ENTITY, fakeOffice, officeId, PERSON } from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { withUploads } from '../test/with-uploads';
import { keepReceipt, type ClaimWork } from './capture';
import {
  changeClaim,
  chooseVersion,
  claimRows,
  claimWork,
  giveUpRefused,
  handOverClaim,
  openRefusedClaim,
  refusalOf,
  refusedChanges,
  sendClaim,
  waitingClaims,
  type OfficeClaim,
} from './claims';
import { closeDrafts, keptDrafts } from './drafts';

// One claim through steps in an order nobody wrote down: spends typed here and added on the website,
// between a pull and its push too, answers and pulls lost, any of its changes or its sending refused, given up, the app closed, a
// choice made either way. However it goes, a spend is at the office in the end, unless the person
// chose a version without it or gave it up, and a claim is sent for approval only with spends they
// have seen, and never once it was given up.

logger.silence();
/** Played each time; more by hand: `CLAIM_RUNS=5000`. */
const RUNS = Number(process.env.CLAIM_RUNS ?? 200);
const STEPS = 16;

/** Numbers that come again in the same order for the same `seed` (mulberry32). */
function dice(seed: number) {
  let a = seed;
  return (sides: number) => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return Math.floor((((x ^ (x >>> 14)) >>> 0) / 4294967296) * sides);
  };
}

const words = (record: { lines?: unknown }) =>
  ((record.lines ?? []) as { description: string }[]).map((l) => l.description);

async function run(seed: number): Promise<void> {
  const roll = dice(seed);
  const office = fakeOffice();
  const real = office.transport();
  const database = memoryDatabase(`random-claim-${String(seed)}`);
  let refuse = false;
  let losePull = false;
  /** What the website does between a round's pull and its push. */
  let meanwhile: (() => void) | undefined;
  const transport: SyncTransport = {
    ...real,
    pull: (...args) => {
      if (!losePull) return real.pull(...args);
      losePull = false;
      return Promise.resolve({ ok: false, reason: 'offline' });
    },
    push: (key, commands) => {
      meanwhile?.();
      meanwhile = undefined;
      const [first] = commands;
      // A first sending whose answer was lost is the office's already: it is not refused.
      const again = first?.name === 'finance.expense.claim.create' && office.records.has(first.id);
      if (!refuse || first === undefined || again) {
        return real.push(key, commands);
      }
      refuse = false;
      const results = commands.map((c) =>
        c === first
          ? {
              id: c.id,
              idempotencyKey: c.idempotencyKey,
              status: 'rejected' as const,
              error: { code: 'not_found' as const, reason: 'expense_project_missing' },
            }
          : {
              id: c.id,
              idempotencyKey: c.idempotencyKey,
              status: 'held' as const,
              blockedBy: first.idempotencyKey,
            },
      );
      return Promise.resolve({
        ok: true,
        data: { serverTime: new Date(office.now()).toISOString(), results },
      });
    },
  };
  const open = () =>
    withUploads(
      createSyncEngine(database, transport, { owner: PERSON, now: office.now }),
      real.photos,
      {
        now: office.now,
      },
    );
  let engine = open();
  const id = engine.newRecordId();
  const steps: string[] = [];
  /** Every spend entered, here or there, and those of a version the person gave up. */
  const entered = new Set<string>();
  const givenUp = new Set<string>();
  /** What the person has seen of the office's claim, on this phone. */
  const seen = new Set<string>();
  const sources = async () => ({
    waiting: await waitingClaims(engine),
    refused: await refusedChanges(engine),
    office: (await database.get(SYNC_TABLES.expenseClaims).query().fetch()).map(
      (r) => ({ ...(JSON.parse(String(r._getRaw('record'))) as object), id: r.id }) as OfficeClaim,
    ),
    drafts: (await keptDrafts(engine)).map((d) => d.value as ClaimWork),
  });
  const atOffice = () =>
    office.records.get(id)?.record as
      { state: string; lines: Record<string, unknown>[] } | undefined;
  const onWebsite = () => {
    const record = atOffice();
    if (record?.state !== 'draft') return;
    const word = `website ${String(entered.size)}`;
    entered.add(word);
    const [some] = record.lines;
    office.put('expense_claims', id, {
      ...record,
      lines: [...record.lines, { ...some, id: officeId(), description: word }],
    });
  };
  const look = async () => {
    const now = await sources();
    for (const claim of now.office) for (const word of words(claim)) seen.add(word);
    return { now, row: claimRows(now)[0] };
  };
  /** The claim's page, where My claims opens it. */
  const page = async (): Promise<ClaimWork | undefined> => {
    const { now, row } = await look();
    if (row === undefined && entered.size > 0) return undefined;
    if (refusalOf(id, now) !== undefined) await openRefusedClaim(engine, id);
    const standing = row?.standing ?? 'draft';
    if (!['onPhone', 'draft', 'refused'].includes(standing)) return undefined;
    return (
      claimWork(id, await sources()) ?? {
        claim: { id, entityId: ENTITY, known: false, lines: [] },
        saved: null,
        localPhotos: [],
      }
    );
  };
  const acts: Record<string, () => Promise<void>> = {
    async add() {
      const work = await page();
      if (work === undefined) return;
      const word = `mine ${String(entered.size)}`;
      const receipt = await keepReceipt(engine, {
        entityId: ENTITY,
        photo: {
          uri: `file:///${word}`,
          contentType: 'image/jpeg',
          size: 9,
          sha256: 'f'.repeat(64),
        },
        at: new Date(office.now()).toISOString(),
      });
      const line = {
        id: engine.newRecordId(),
        category: 'fuel' as const,
        spentOn: '27-11-2026',
        amount: '10',
        description: word,
        receiptFileId: receipt,
        projectId: null,
      };
      entered.add(word);
      seen.add(word);
      changeClaim(engine, work, (now) => ({
        ...now,
        claim: now.claim === null ? null : { ...now.claim, lines: [...now.claim.lines, line] },
        localPhotos: [...now.localPhotos, receipt],
      }));
    },
    leave: () => handOverClaim(engine, id, { left: true }),
    async send() {
      const work = await page();
      if (work?.claim == null || work.claim.lines.length === 0) return;
      await sendClaim(engine, work);
    },
    async website() {
      onWebsite();
      await Promise.resolve();
    },
    async websiteMeanwhile() {
      meanwhile = onWebsite;
      await engine.syncOnce();
      meanwhile = undefined;
    },
    async sync() {
      await engine.syncOnce();
    },
    async loseAnswer() {
      office.loseNextAnswer();
      await engine.syncOnce();
    },
    async losePull() {
      losePull = true;
      await engine.syncOnce();
    },
    async refuse() {
      refuse = true;
      await engine.syncOnce();
    },
    async giveUp() {
      if (roll(3) > 0 || (await look()).row?.standing !== 'refused') return;
      const there = atOffice();
      await giveUpRefused(engine, id);
      const had = words(there ?? {});
      for (const word of entered) if (!had.includes(word)) givenUp.add(word);
      await engine.syncOnce();
      if (JSON.stringify(atOffice()) !== JSON.stringify(there)) {
        throw new Error(`sent though given up: ${steps.join(' ')}`);
      }
    },
    async close() {
      await engine.syncOnce();
      closeDrafts(database);
      engine = open();
    },
    async choose() {
      const item = (await engine.toCheck()).find((c) => c.reason === 'field_newer_on_server');
      if (item === undefined) return;
      const [mine, theirs] = [words(item.input), words(item.server ?? {})];
      for (const word of theirs) seen.add(word);
      const side = roll(2) === 0 ? 'mine' : 'theirs';
      const [kept, left] = side === 'mine' ? [mine, theirs] : [theirs, mine];
      for (const word of left) if (!kept.includes(word)) givenUp.add(word);
      await chooseVersion(engine, item, side);
    },
  };
  // What brings two versions about comes more often than the rest.
  const names = [...Object.keys(acts), 'send', 'website', 'website', 'sync', 'choose', 'choose'];
  const act = async (name: string) => {
    const before = atOffice()?.state;
    steps.push(name);
    await acts[name]?.();
    const record = atOffice();
    if (before !== 'submitted' && record?.state === 'submitted') {
      const unseen = words(record).filter((word) => !seen.has(word));
      if (unseen.length > 0) throw new Error(`sent unseen ${unseen.join()}: ${steps.join(' ')}`);
    }
  };
  for (let i = 0; i < STEPS; i += 1) await act(names[roll(names.length)] ?? 'sync');
  // In the end the person puts right what was refused, chooses what waits, and leaves the claim.
  for (let i = 0; i < 8; i += 1) {
    await act('choose');
    const work = await page();
    if (work?.refused !== undefined) await act('add');
    await act('leave');
    await act('sync');
  }
  const there = new Set(words(atOffice() ?? {}));
  const lost = [...entered].filter((word) => !there.has(word) && !givenUp.has(word));
  if (lost.length > 0) throw new Error(`lost ${lost.join()}: ${steps.join(' ')}`);
}

it('keeps every spend, whatever the order of what happens to its claim', async () => {
  const failed: string[] = [];
  for (let seed = 1; seed <= RUNS; seed += 1) {
    await run(seed).catch((error: unknown) => {
      failed.push(`${String(seed)}: ${error instanceof Error ? error.message : String(error)}`);
    });
  }
  expect(failed).toEqual([]);
}, 600_000);
