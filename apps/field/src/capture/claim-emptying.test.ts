import type { Database } from '@nozbe/watermelondb';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { phoneStores } from '../auth/empty-phone';
import { createSyncEngine, type SyncEngine, type SyncTransport } from '../sync/engine';
import type { OutboxModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { StoreEmptiedError } from '../sync/store-emptied';
import { ENTITY, fakeOffice, officeId, PERSON } from '../test/fake-office';
import { memoryDatabase, memoryStoreInside, rawRows } from '../test/memory-database';

// A claim that is another at the office is set beside the person's, and its sending waits behind the
// choice: writes of the sync and of the choice. The phone may be emptied before any one of them
// (docs/03-roadmap-appendix/phase4.md §6.4): it then writes nothing, and until then all of them count.

logger.silence();
jest.mock('@sentry/react-native', () => ({ captureMessage: jest.fn() }));
let n = 0;

type Line = Record<string, unknown>;
const spend = (description: string): Line => ({
  id: officeId(),
  category: 'fuel',
  spentOn: '2026-11-27',
  amount: '640.00',
  description,
  receiptFileId: null,
  projectId: null,
});

/** A phone whose office has a claim of one spend, a draft, with a change of the website's to come. */
async function phone() {
  n += 1;
  const office = fakeOffice();
  const database = memoryDatabase(`emptying-${String(n)}`);
  const id = officeId();
  const lines = [spend('Diesel')];
  const claim = {
    entityId: ENTITY,
    state: 'draft',
    total: '640.00',
    submittedAt: null,
    rejectionReason: null,
    createdAt: '2026-11-27T05:00:00.000Z',
  };
  const atOffice = (spends: readonly Line[]) => {
    office.put('expense_claims', id, {
      ...claim,
      lines: spends.map((l) => ({ ...l, overLimit: false })),
    });
  };
  atOffice(lines);
  const transport = office.transport();
  /** What happens at the office between a round's pull and its push. */
  let between: () => void = () => undefined;
  const late: SyncTransport = {
    ...transport,
    push: (...args) => {
      between();
      return transport.push(...args);
    },
  };
  const engine = createSyncEngine(database, late, { owner: PERSON, now: office.now });
  expect(await engine.syncOnce()).toMatchObject({ kind: 'done', changes: 1 });
  const onWebsite = () => {
    atOffice([...lines, spend('Toll')]);
    between = () => undefined;
  };
  const mine = [...lines, spend('Tea')];
  const change = () =>
    engine.enqueue({
      recordId: id,
      collection: 'expense_claims',
      name: 'finance.expense.claim.update',
      input: { id, entityId: ENTITY, lines: mine },
      from: { lines },
    });
  const send = (seen = mine) =>
    engine.enqueue({
      recordId: id,
      collection: 'expense_claims',
      name: 'finance.expense.claim.submit',
      input: { id, entityId: ENTITY, seen: { lines: seen } },
    });
  const beforePush = (what: () => void) => {
    between = what;
  };
  return { database, engine, id, lines, change, send, onWebsite, beforePush };
}
type Phone = Awaited<ReturnType<typeof phone>>;

const outbox = async (database: Database) =>
  (await database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch())
    .sort((a, b) => a.seq - b.seq)
    .map((r) => `${r.name.split('.').at(-1) ?? ''} ${r.status}`);
const choose = async (engine: SyncEngine, choice: 'theirs' | { mine: string[] }) => {
  const [item] = await engine.toCheck();
  if (item === undefined) throw new Error('nothing to choose');
  await engine.resolve(item.id, choice);
};
const twoVersions = async (p: Phone) => {
  await p.change();
  await p.send();
  p.onWebsite();
  await p.engine.syncOnce();
};

/** What is on the phone before, what it then does, and what waits on it once all of it is written. */
const MOMENTS: Readonly<
  Record<
    string,
    { before: (p: Phone) => Promise<void>; act: (p: Phone) => Promise<unknown>; then: string[] }
  >
> = {
  'a claim the pull finds changed': {
    before: async (p) => {
      await p.change();
      await p.change();
      await p.send();
      p.onWebsite();
    },
    act: (p) => p.engine.syncOnce(),
    then: ['update conflict', 'submit pending'],
  },
  'a change the office answers with another version': {
    before: async (p) => {
      await p.change();
      await p.change();
      await p.send();
      p.beforePush(p.onWebsite);
    },
    act: (p) => p.engine.syncOnce(),
    then: ['update conflict', 'submit pending'],
  },
  'a sending the office answers with another version': {
    before: async (p) => {
      await p.send(p.lines);
      p.beforePush(p.onWebsite);
    },
    act: (p) => p.engine.syncOnce(),
    then: ['update conflict', 'submit pending'],
  },
  'the office’s version chosen, to be sent': {
    before: twoVersions,
    act: (p) => choose(p.engine, 'theirs'),
    then: ['submit pending'],
  },
  'the person’s version chosen, to be sent': {
    before: twoVersions,
    act: (p) => choose(p.engine, { mine: ['lines'] }),
    then: ['update pending', 'submit pending'],
  },
  'a change and its sending': {
    before: () => Promise.resolve(),
    act: async (p) => {
      await p.change();
      await p.send();
    },
    then: ['update pending', 'submit pending'],
  },
};

const storesOf = (database: Database) =>
  phoneStores({
    database: () => database,
    inside: memoryStoreInside,
    files: { empty: () => Promise.resolve(true) },
  });

/** Holds back the write numbered `at` of those the phone makes from now on, until `go()`. */
function holdWrite(database: Database, at: number) {
  const write = database.write.bind(database);
  let made = 0;
  let go: () => void = () => undefined;
  const until = new Promise<void>((resolve) => {
    go = resolve;
  });
  let reach: () => void = () => undefined;
  const reached = new Promise<void>((resolve) => {
    reach = resolve;
  });
  database.write = async (work, description) => {
    made += 1;
    if (made === at) {
      reach();
      await until;
    }
    return write(work, description);
  };
  return {
    reached,
    go: () => {
      go();
    },
    made: () => made,
  };
}

describe.each(Object.entries(MOMENTS))('%s', (_, { before, act, then }) => {
  /** How many writes it is, on a phone nobody empties. */
  async function whole() {
    const p = await phone();
    await before(p);
    const { made } = holdWrite(p.database, 0);
    await act(p);
    return { p, writes: made() };
  }

  it('is counted, each command of it, before the phone is emptied', async () => {
    const { p } = await whole();
    expect(await outbox(p.database)).toEqual(then);
    expect(await storesOf(p.database).unsent()).toEqual({ changes: then.length, photos: 0 });
  });

  it('writes nothing once the phone is emptied, whichever of its writes was to come', async () => {
    const { writes } = await whole();
    expect(writes).toBeGreaterThan(0);
    for (let at = 1; at <= writes; at += 1) {
      const p = await phone();
      await before(p);
      const { reached, go } = holdWrite(p.database, at);
      const ended = act(p).catch((error: unknown) => error);
      await reached;
      const waiting = await outbox(p.database);
      const stores = storesOf(p.database);
      // Every command there by then is counted, whichever way the claim stood.
      expect(await stores.unsent()).toEqual({
        changes: waiting.filter((r) => !r.endsWith(' sent')).length,
        photos: 0,
      });
      expect(await stores.empty()).toBe(true);
      // Not one write reaches the store any more, one that would find nothing to change included.
      const rows = jest.spyOn(p.database.adapter, 'batch');
      const keys = jest.spyOn(p.database.adapter, 'setLocal');
      go();
      const outcome = await ended;
      if (!(outcome instanceof StoreEmptiedError)) {
        expect(outcome).toEqual({ kind: 'refused', reason: 'sign_in_gone' });
      }
      await new Promise((resolve) => setTimeout(resolve, 5));
      const left = [...(await rawRows(p.database))].filter(([, rows]) => rows.length > 0);
      const written = [...rows.mock.calls, ...keys.mock.calls];
      expect({ at, left, written }).toEqual({ at, left: [], written: [] });
    }
  });
});
