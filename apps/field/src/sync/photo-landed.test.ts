import logger from '@nozbe/watermelondb/utils/common/logger';
import { keepReceipt, saveClaim, type DraftLine } from '../capture/capture';
import { ENTITY, fakeOffice, PERSON } from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { createUploader } from '../uploads/uploader';
import { createSyncEngine, type SyncOutcome, type SyncTransport } from './engine';
import { startSyncLoop, SYNC_EVERY_MS } from './loop';

// A photo that lands while a sync runs: its command goes with that same sync, once more round, and
// not with the loop's next one five minutes on. However often it is asked, the sync ends.

logger.silence();
let n = 0;

/** A phone whose sync does something at each of its calls to the office. */
function phone(during: {
  pull?: (count: number) => Promise<void>;
  push?: () => Promise<void>;
  /** The office says "not now" to every command. */
  notNow?: boolean;
}) {
  n += 1;
  const office = fakeOffice();
  const calls = { pull: 0, push: 0 };
  const real = office.transport();
  const transport: SyncTransport = {
    async pull(...args) {
      calls.pull += 1;
      const answer = await real.pull(...args);
      await during.pull?.(calls.pull);
      return answer;
    },
    async push(...args) {
      calls.push += 1;
      const [, commands] = args;
      const answer: Awaited<ReturnType<SyncTransport['push']>> =
        during.notNow === true
          ? {
              ok: true,
              data: {
                serverTime: new Date(office.now()).toISOString(),
                results: commands.map(({ id, idempotencyKey }) => ({
                  id,
                  idempotencyKey,
                  status: 'rejected' as const,
                  error: { code: 'conflict' as const, reason: 'concurrent_change' },
                })),
              },
            }
          : await real.push(...args);
      await during.push?.();
      return answer;
    },
  };
  const database = memoryDatabase(`landed-${String(n)}`);
  const engine = createSyncEngine(database, transport, { owner: PERSON, now: office.now });
  const asked: Promise<SyncOutcome>[] = [];
  const uploader = createUploader(database, real.photos, {
    owner: PERSON,
    now: office.now,
    // As the app wires it: a photo that landed asks for a sync.
    onLanded: () => {
      asked.push(engine.syncOnce());
    },
  });
  const claim = async (receipts: number) => {
    const lines: DraftLine[] = [];
    for (let i = 0; i < receipts; i += 1) {
      lines.push({
        id: engine.newRecordId(),
        category: 'fuel',
        spentOn: '27-11-2026',
        amount: '410',
        description: 'Diesel',
        receiptFileId: await keepReceipt(engine, {
          entityId: ENTITY,
          photo: {
            uri: 'file:///bill.jpg',
            contentType: 'image/jpeg',
            size: 9,
            sha256: 'f'.repeat(64),
          },
          at: new Date(office.now()).toISOString(),
        }),
        projectId: null,
      });
    }
    await saveClaim(
      engine,
      { id: engine.newRecordId(), entityId: ENTITY, known: false, lines },
      { submit: false, localPhotos: new Set(lines.map((l) => l.receiptFileId ?? '')) },
    );
  };
  return { office, engine, uploader, claim, calls, asked };
}

describe('a photo that lands while a sync runs', () => {
  it('sends its command in that sync, wherever it lands', async () => {
    for (const at of ['pull', 'push', 'pullAfter'] as const) {
      const p: ReturnType<typeof phone> = phone({
        pull: async (count) => {
          if ((at === 'pull' && count === 1) || (at === 'pullAfter' && count === 2)) {
            await p.uploader.runOnce(true);
          }
        },
        push: async () => {
          if (at === 'push') await p.uploader.runOnce(true);
        },
      });
      await p.claim(1);
      // Something with no photo, so that there is a push for the photo to land in.
      await p.claim(0);
      const outcome = await p.engine.syncOnce();
      expect(await Promise.all(p.asked)).toEqual([{ kind: 'busy' }]);
      expect(outcome).toMatchObject({ kind: 'done', sent: 2 });
      expect(p.engine.getStatus()).toMatchObject({ waiting: 0, running: false });
      expect(p.office.effects).toHaveLength(2);
      // Once more round where it came too late for the first, and no further.
      expect(p.calls.push).toBe(at === 'pull' ? 1 : 2);
    }
  });

  it('goes round once more for each that lands meanwhile, and then ends', async () => {
    const p: ReturnType<typeof phone> = phone({
      push: async () => {
        await p.uploader.runOnce(true);
        // A new photo and its claim at every push, up to four.
        if (p.calls.push < 4) await p.claim(1);
      },
    });
    await p.claim(1);
    await p.claim(0);
    expect(await p.engine.syncOnce()).toMatchObject({ kind: 'done' });
    expect(p.calls.push).toBe(5);
    expect(p.engine.getStatus().waiting).toBe(0);
  });

  it('cannot spin: a command refused for now, or held behind another, asks for no more rounds', async () => {
    const p: ReturnType<typeof phone> = phone({
      notNow: true,
      // Asked again at every turn, as an alert and Send now may.
      pull: () => {
        p.asked.push(p.engine.syncOnce());
        return Promise.resolve();
      },
      push: () => {
        p.asked.push(p.engine.syncOnce());
        return Promise.resolve();
      },
    });
    await p.claim(1);
    await p.uploader.runOnce(true);
    // The sync its landing asked for is refused too, and is over.
    await Promise.all(p.asked);
    p.asked.length = 0;
    Object.assign(p.calls, { pull: 0, push: 0 });
    expect(await p.engine.syncOnce()).toMatchObject({ kind: 'done', sent: 0 });
    expect(p.calls).toEqual({ pull: 1, push: 1 });
    expect(p.engine.getStatus().waiting).toBe(1);
    expect(new Set((await Promise.all(p.asked)).map((o) => o.kind))).toEqual(new Set(['busy']));
  });

  it('leaves one whose earlier change still waits for its own photo to the next sync', async () => {
    const p = phone({});
    await p.claim(1);
    const [create] = await p.engine.waitingCommands();
    // A later change of the same claim, whose photo the office has, behind the first.
    await p.uploader.runOnce(true);
    await Promise.all(p.asked);
    Object.assign(p.calls, { pull: 0, push: 0 });
    const [first] = create?.photos ?? [];
    const second = await keepReceipt(p.engine, {
      entityId: ENTITY,
      photo: { uri: 'file:///b.jpg', contentType: 'image/jpeg', size: 9, sha256: 'e'.repeat(64) },
      at: new Date(p.office.now()).toISOString(),
    });
    await p.engine.enqueue({
      recordId: String(create?.recordId),
      collection: 'expense_claims',
      name: 'finance.expense.claim.update',
      input: { ...create?.input, lines: [] },
      photos: [second],
    });
    await p.engine.enqueue({
      recordId: String(create?.recordId),
      collection: 'expense_claims',
      name: 'finance.expense.claim.update',
      input: { ...create?.input, lines: [] },
      photos: [first ?? ''],
    });
    expect(await p.engine.syncOnce()).toMatchObject({ kind: 'done', sent: 0 });
    expect(p.engine.getStatus().waiting).toBe(2);
    expect(p.calls).toEqual({ pull: 1, push: 0 });
  });
});

describe('the loop, when another sync is running', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('comes back by itself after one begun elsewhere, and never faster than every 30 seconds', async () => {
    let busy = true;
    const syncOnce = jest.fn(() =>
      Promise.resolve(
        busy
          ? ({ kind: 'busy' } as const)
          : ({ kind: 'done', changes: 0, sent: 0, toCheck: 0 } as const),
      ),
    );
    const stop = startSyncLoop(
      { syncOnce },
      { onForeground: () => () => undefined, endsSession: () => false },
    );
    await jest.advanceTimersByTimeAsync(0);
    expect(syncOnce).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(90_000);
    expect(syncOnce).toHaveBeenCalledTimes(4);
    busy = false;
    await jest.advanceTimersByTimeAsync(30_000);
    await jest.advanceTimersByTimeAsync(SYNC_EVERY_MS);
    expect(syncOnce).toHaveBeenCalledTimes(6);
    stop();
  });
});
