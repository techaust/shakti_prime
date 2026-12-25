import type { Database } from '@nozbe/watermelondb';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { createSyncEngine, type SyncEngine } from '../sync/engine';
import type { OutboxModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { ENTITY, fakeOffice, officeId, PERSON } from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { withUploads } from '../test/with-uploads';
import { keepReceipt, saveClaim, type ClaimWork, type DraftLine } from './capture';
import {
  changeClaim,
  chooseVersion,
  claimRows,
  claimWork,
  handOverClaim,
  openRefusedClaim,
  sendClaim,
  waitingClaims,
} from './claims';
import { closeDrafts, keptDrafts } from './drafts';

// Two versions of one claim, the phone's and the website's: whatever the signal does to the answers,
// the person's own change is never taken for another's, nothing of the website's is written over
// unseen, and what is sent is what they chose, with what they added to it since.

logger.silence();
let n = 0;

function phone() {
  n += 1;
  const office = fakeOffice();
  const database: Database = memoryDatabase(`versions-${String(n)}`);
  const open = () =>
    withUploads(
      createSyncEngine(database, office.transport(), { owner: PERSON, now: office.now }),
      office.transport().photos,
      { now: office.now },
    );
  return { office, database, open, engine: open() };
}
type Phone = ReturnType<typeof phone>;

async function line(engine: SyncEngine, amount: string, what: string): Promise<DraftLine> {
  return {
    id: engine.newRecordId(),
    category: 'fuel',
    spentOn: '27-11-2026',
    amount,
    description: what,
    receiptFileId: await keepReceipt(engine, {
      entityId: ENTITY,
      photo: {
        uri: `file:///${what}.jpg`,
        contentType: 'image/jpeg',
        size: 9,
        sha256: 'f'.repeat(64),
      },
      at: new Date(engine.now()).toISOString(),
    }),
    projectId: null,
  };
}
const sourcesOf = async ({ engine, database }: Phone) => ({
  waiting: await waitingClaims(engine),
  office: (await database.get(SYNC_TABLES.expenseClaims).query().fetch()).map((r) => ({
    ...(JSON.parse(String(r._getRaw('record'))) as object),
    id: r.id,
  })) as never[],
  drafts: (await keptDrafts(engine)).map((d) => d.value as ClaimWork),
});
/** Types one more spend into the claim, as the claim's page does, and leaves it. */
async function add(p: Phone, id: string, amount: string, what: string): Promise<void> {
  const more = await line(p.engine, amount, what);
  const work = claimWork(id, await sourcesOf(p)) ?? {
    claim: { id, entityId: ENTITY, known: false, lines: [] },
    saved: null,
    localPhotos: [],
  };
  changeClaim(p.engine, work, (now) => ({
    ...now,
    claim: now.claim === null ? null : { ...now.claim, lines: [...now.claim.lines, more] },
    localPhotos: [...now.localPhotos, more.receiptFileId ?? ''],
  }));
  await handOverClaim(p.engine, id, { left: true });
}
async function send(p: Phone, id: string): Promise<void> {
  const work = claimWork(id, await sourcesOf(p));
  if (work === undefined) throw new Error('no claim');
  await sendClaim(p.engine, work);
}
const recordAt = ({ office }: Phone, id: string) => {
  const found = [...office.records.values()].find((r) => r.id === id);
  if (found === undefined) throw new Error('the office has no claim');
  return found.record as { state: string; lines: { description: string; amount: string }[] };
};
const spendsAt = (p: Phone, id: string) => recordAt(p, id).lines.map((l) => l.description);
/** Someone adds a spend on the website. */
function onWebsite(p: Phone, id: string, what: string): void {
  const record = recordAt(p, id);
  const [some] = record.lines;
  p.office.put('expense_claims', id, {
    ...record,
    lines: [
      ...record.lines,
      {
        ...some,
        id: officeId(),
        description: what,
        amount: '500.00',
        receiptFileId: p.office.websiteReceipt(),
      },
    ],
  });
}
const outbox = async ({ database }: Phone) =>
  (await database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch())
    .sort((a, b) => a.seq - b.seq)
    .map((r) => `${r.name.split('.').at(-1) ?? ''} ${r.status}`);
const toCheck = async ({ engine }: Phone) => {
  const [item, ...more] = await engine.toCheck();
  if (item === undefined || more.length > 0) throw new Error('not one to check');
  return item;
};
const linesOf = (value: Record<string, unknown> | null) =>
  ((value?.lines ?? []) as { description: string }[]).map((l) => l.description);

describe('a claim whose first sending the office answered to nobody', () => {
  it('is set beside what the website added since, before a later change goes', async () => {
    const p = phone();
    const id = p.engine.newRecordId();
    await add(p, id, '640', 'Diesel');
    p.office.loseNextAnswer();
    await p.engine.syncOnce();
    onWebsite(p, id, 'Toll');
    await add(p, id, '90', 'Tea');
    expect(await outbox(p)).toEqual(['create pending', 'update pending']);
    await p.engine.syncOnce();
    expect(spendsAt(p, id)).toEqual(['Diesel', 'Toll']);
    const item = await toCheck(p);
    expect(linesOf(item.input)).toEqual(['Diesel', 'Tea']);
    expect(linesOf(item.server)).toEqual(['Diesel', 'Toll']);
    // The person's own, chosen, changes the claim the office has.
    await p.engine.resolve(item.id, { mine: ['lines'] });
    await p.engine.syncOnce();
    expect(spendsAt(p, id)).toEqual(['Diesel', 'Tea']);
    expect(await outbox(p)).toEqual([]);
  });

  it('is not sent for approval with a spend the person never saw', async () => {
    const p = phone();
    const id = p.engine.newRecordId();
    await add(p, id, '640', 'Diesel');
    p.office.loseNextAnswer();
    await p.engine.syncOnce();
    onWebsite(p, id, 'Toll');
    // Sent with nothing changed: only the sending waits behind the first.
    await p.engine.enqueue({
      recordId: id,
      collection: 'expense_claims',
      name: 'finance.expense.claim.submit',
      input: { id, entityId: ENTITY },
    });
    await p.engine.syncOnce();
    expect(recordAt(p, id).state).toBe('draft');
    await p.engine.resolve((await toCheck(p)).id, 'theirs');
    await p.engine.syncOnce();
    expect(recordAt(p, id).state).toBe('submitted');
    expect(spendsAt(p, id)).toEqual(['Diesel', 'Toll']);
  });

  it('asks nothing where the office has it as it was sent, or where nothing goes behind it', async () => {
    const p = phone();
    const id = p.engine.newRecordId();
    await add(p, id, '640', 'Diesel');
    p.office.loseNextAnswer();
    await p.engine.syncOnce();
    onWebsite(p, id, 'Toll');
    await p.engine.syncOnce();
    expect(await p.engine.toCheck()).toEqual([]);
    expect(spendsAt(p, id)).toEqual(['Diesel', 'Toll']);

    const other = p.engine.newRecordId();
    await add(p, other, '640', 'Diesel');
    p.office.loseNextAnswer();
    await p.engine.syncOnce();
    await add(p, other, '90', 'Tea');
    await p.engine.syncOnce();
    expect(await p.engine.toCheck()).toEqual([]);
    expect(spendsAt(p, other)).toEqual(['Diesel', 'Tea']);
  });
});

describe('a change of a claim whose answer was lost', () => {
  /** Diesel at the office, Tea there too by a change whose answer was lost, then Parking. */
  const threeSpends = async () => {
    const p = phone();
    const id = p.engine.newRecordId();
    await add(p, id, '640', 'Diesel');
    await p.engine.syncOnce();
    await add(p, id, '90', 'Tea');
    p.office.loseNextAnswer();
    await p.engine.syncOnce();
    return { p, id };
  };

  it('is the person’s own, and their next one goes with its sending', async () => {
    const { p, id } = await threeSpends();
    await add(p, id, '30', 'Parking');
    await send(p, id);
    await p.engine.syncOnce();
    expect(await p.engine.toCheck()).toEqual([]);
    expect(recordAt(p, id).state).toBe('submitted');
    expect(spendsAt(p, id)).toEqual(['Diesel', 'Tea', 'Parking']);
  });

  it('is still set beside the website’s when both changed it', async () => {
    const { p, id } = await threeSpends();
    onWebsite(p, id, 'Toll');
    await add(p, id, '30', 'Parking');
    await p.engine.syncOnce();
    expect(spendsAt(p, id)).toEqual(['Diesel', 'Tea', 'Toll']);
    expect(linesOf((await toCheck(p)).input)).toEqual(['Diesel', 'Tea', 'Parking']);
  });
});

describe('a claim that waits for a choice', () => {
  /** Tea added here and Toll on the website, one to be chosen. */
  const crossed = async () => {
    const p = phone();
    const id = p.engine.newRecordId();
    await add(p, id, '640', 'Diesel');
    await p.engine.syncOnce();
    await add(p, id, '90', 'Tea');
    onWebsite(p, id, 'Toll');
    await p.engine.syncOnce();
    return { p, id, item: await toCheck(p) };
  };
  const standingOf = async (p: Phone) => claimRows(await sourcesOf(p)).map((r) => r.standing);

  it('is neither changed nor sent before it, and what is typed meanwhile stays typed', async () => {
    const { p, id } = await crossed();
    await add(p, id, '30', 'Parking');
    expect(await standingOf(p)).toEqual(['toChoose']);
    const work = claimWork(id, await sourcesOf(p));
    if (work === undefined) throw new Error('no claim');
    expect(await sendClaim(p.engine, work)).toBe(false);
    expect(await outbox(p)).toEqual(['update conflict']);
    expect(work.claim?.lines.map((l) => l.description)).toEqual(['Diesel', 'Tea', 'Parking']);
  });

  it.each([['mine'], ['theirs']] as ['mine' | 'theirs'][])(
    'goes on from %s, with what was typed while it waited, also in an app closed meanwhile',
    async (side) => {
      const { p, id } = await crossed();
      await add(p, id, '30', 'Parking');
      closeDrafts(p.database);
      p.engine = p.open();
      const item = await toCheck(p);
      await chooseVersion(p.engine, item, side);
      await send(p, id);
      await p.engine.syncOnce();
      expect(await p.engine.toCheck()).toEqual([]);
      expect(recordAt(p, id).state).toBe('submitted');
      expect(spendsAt(p, id)).toEqual(['Diesel', side === 'mine' ? 'Tea' : 'Toll', 'Parking']);
    },
  );

  it('is asked again after theirs where a spend given up was changed since', async () => {
    const { p, id, item } = await crossed();
    const work = claimWork(id, await sourcesOf(p));
    if (work === undefined) throw new Error('no claim');
    changeClaim(p.engine, work, (now) => ({
      ...now,
      claim:
        now.claim === null
          ? null
          : { ...now.claim, lines: now.claim.lines.map((l) => ({ ...l, amount: '700' })) },
    }));
    await chooseVersion(p.engine, item, 'theirs');
    await p.engine.syncOnce();
    expect(spendsAt(p, id)).toEqual(['Diesel', 'Toll']);
    expect(linesOf((await toCheck(p)).input)).toEqual(['Diesel', 'Tea']);
  });

  it.each([['mine'], ['theirs']] as ['mine' | 'theirs'][])(
    'chosen %s with another change in the outbox already, never sends that one over it unasked',
    async (side) => {
      const { p, id, item } = await crossed();
      // Kept in the instant the choice came up: it stands on the phone's version.
      const parking = await line(p.engine, '30', 'Parking');
      const held = claimWork(id, await sourcesOf(p));
      const mine = held?.claim?.lines ?? [];
      await saveClaim(
        p.engine,
        { id, entityId: ENTITY, known: true, lines: [...mine, parking] },
        {
          submit: false,
          localPhotos: new Set([...(held?.localPhotos ?? []), parking.receiptFileId ?? '']),
          from: mine,
        },
      );
      await p.engine.resolve(item.id, side === 'mine' ? { mine: ['lines'] } : 'theirs');
      await p.engine.syncOnce();
      if (side === 'mine') {
        expect(spendsAt(p, id)).toEqual(['Diesel', 'Tea', 'Parking']);
        expect(await p.engine.toCheck()).toEqual([]);
        return;
      }
      expect(spendsAt(p, id)).toEqual(['Diesel', 'Toll']);
      expect(linesOf((await toCheck(p)).input)).toEqual(['Diesel', 'Tea', 'Parking']);
    },
  );

  it('has what was typed while it waited handed over with the choice', async () => {
    const { p, id, item } = await crossed();
    await add(p, id, '30', 'Parking');
    await chooseVersion(p.engine, item, 'mine');
    expect(await standingOf(p)).toEqual(['draft']);
    await p.engine.syncOnce();
    expect(spendsAt(p, id)).toEqual(['Diesel', 'Tea', 'Parking']);
  });

  it('sent for approval as the office has it goes as the person saw it, or is shown again', async () => {
    for (const again of [false, true]) {
      const p = phone();
      const id = p.engine.newRecordId();
      await add(p, id, '640', 'Diesel');
      await p.engine.syncOnce();
      await add(p, id, '90', 'Tea');
      onWebsite(p, id, 'Toll');
      await send(p, id);
      await p.engine.syncOnce();
      p.office.setOnline(false);
      await chooseVersion(p.engine, await toCheck(p), 'theirs');
      if (again) onWebsite(p, id, 'Rope');
      p.office.setOnline(true);
      await p.engine.syncOnce();
      if (again) {
        expect(recordAt(p, id).state).toBe('draft');
        const item = await toCheck(p);
        expect(linesOf(item.input)).toEqual(['Diesel', 'Toll']);
        expect(linesOf(item.server)).toEqual(['Diesel', 'Toll', 'Rope']);
        await chooseVersion(p.engine, item, 'theirs');
        await p.engine.syncOnce();
      }
      expect(recordAt(p, id).state).toBe('submitted');
      expect(spendsAt(p, id)).toEqual(['Diesel', 'Toll', ...(again ? ['Rope'] : [])]);
      expect(await outbox(p)).toEqual([]);
    }
  });

  it('is asked once more when the website changes it between the choice and its sending', async () => {
    const { p, id, item } = await crossed();
    p.office.setOnline(false);
    await p.engine.resolve(item.id, { mine: ['lines'] });
    await add(p, id, '30', 'Parking');
    onWebsite(p, id, 'Rope');
    p.office.setOnline(true);
    await p.engine.syncOnce();
    expect(spendsAt(p, id)).toEqual(['Diesel', 'Toll', 'Rope']);
    const again = await toCheck(p);
    expect(linesOf(again.input)).toEqual(['Diesel', 'Tea', 'Parking']);
    await p.engine.resolve(again.id, { mine: ['lines'] });
    await p.engine.syncOnce();
    expect(spendsAt(p, id)).toEqual(['Diesel', 'Tea', 'Parking']);
  });
});

describe('a claim as it is handed over', () => {
  it('is what was just handed over, whatever an older reading of the outbox says', async () => {
    const p = phone();
    const id = p.engine.newRecordId();
    await add(p, id, '640', 'Diesel');
    const older = await sourcesOf(p);
    const diesel = claimWork(id, older);
    if (diesel === undefined) throw new Error('no claim');
    const tea = await line(p.engine, '90', 'Tea');
    changeClaim(p.engine, diesel, (now) => ({
      ...now,
      claim: now.claim === null ? null : { ...now.claim, lines: [...now.claim.lines, tea] },
      localPhotos: [...now.localPhotos, tea.receiptFileId ?? ''],
    }));
    const { drafts: before } = await sourcesOf(p);
    // Put away with its page open: handed over, and the page has not read again yet.
    await handOverClaim(p.engine, id, { left: false });
    const { drafts } = await sourcesOf(p);
    const shown = claimWork(id, { ...older, drafts, before });
    expect(shown?.claim?.lines.map((l) => l.description)).toEqual(['Diesel', 'Tea']);
  });

  it('goes on from the last change on its way, though its draft never noted that one', async () => {
    const p = phone();
    const id = p.engine.newRecordId();
    await add(p, id, '640', 'Diesel');
    await p.engine.syncOnce();
    const work = claimWork(id, await sourcesOf(p));
    if (work?.claim === null || work?.claim === undefined) throw new Error('no claim');
    const [tea, parking] = [
      await line(p.engine, '90', 'Tea'),
      await line(p.engine, '30', 'Parking'),
    ];
    const lines = [...work.claim.lines, tea];
    const from = work.claim.lines;
    // The app was closed between the change and the note of it in the draft.
    await saveClaim(
      p.engine,
      { ...work.claim, entityId: ENTITY, lines },
      { submit: false, localPhotos: new Set([tea.receiptFileId ?? '']), from },
    );
    changeClaim(p.engine, work, (now) => ({
      ...now,
      claim: now.claim === null ? null : { ...now.claim, lines: [...lines, parking] },
      localPhotos: [tea.receiptFileId ?? '', parking.receiptFileId ?? ''],
    }));
    await handOverClaim(p.engine, id, { left: true });
    const rows = await p.engine.waitingCommands();
    expect(rows.map((r) => linesOf(r.server))).toEqual([['Diesel'], ['Diesel', 'Tea']]);
  });
});

describe('an engine of before a lock', () => {
  it('whose answer comes after the next one settled it leaves the outbox as it is', async () => {
    const p = phone();
    const transport = p.office.transport();
    let answer: () => void = () => undefined;
    const late = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const before = createSyncEngine(
      p.database,
      {
        ...transport,
        push: async (...args) => {
          const result = await transport.push(...args);
          await late;
          return result;
        },
      },
      { owner: PERSON, now: p.office.now },
    );
    const id = p.engine.newRecordId();
    await add(p, id, '640', 'Diesel');
    await p.engine.uploader.runOnce(true);
    const old = before.syncOnce();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await p.engine.syncOnce();
    await p.engine.syncOnce();
    expect(await outbox(p)).toEqual([]);
    answer();
    expect(await old).toMatchObject({ kind: 'done' });
    expect(await outbox(p)).toEqual([]);
    expect(spendsAt(p, id)).toEqual(['Diesel']);
  });
});

describe('a claim whose first sending was refused', () => {
  it.each([['before'], ['after']])(
    'is put right and sent as a new one, changed %s it is opened again',
    async (when) => {
      const p = phone();
      const id = p.engine.newRecordId();
      const spend = {
        ...(await line(p.engine, '640', 'Diesel')),
        // One the office does not have.
        receiptFileId: officeId(),
      };
      changeClaim(
        p.engine,
        {
          claim: { id, entityId: ENTITY, known: false, lines: [spend] },
          saved: null,
          localPhotos: [],
        },
        (now) => now,
      );
      // Handed over with the page still open, so the draft notes that the office is to know it.
      await handOverClaim(p.engine, id, { left: false });
      await p.engine.syncOnce();
      const item = await toCheck(p);
      expect(item.reason).toBe('expense_receipt_missing');
      const right = async () => {
        const { receiptFileId } = await line(p.engine, '640', 'Bill');
        const [work] = (await sourcesOf(p)).drafts;
        if (work === undefined) throw new Error('no draft');
        changeClaim(p.engine, work, (now) => ({
          ...now,
          claim: now.claim === null ? null : { ...now.claim, lines: [{ ...spend, receiptFileId }] },
          localPhotos: [receiptFileId ?? ''],
        }));
        await handOverClaim(p.engine, id, { left: true });
      };
      if (when === 'before') await right();
      await openRefusedClaim(p.engine, id);
      if (when === 'after') await right();
      await p.engine.syncOnce();
      expect(await p.engine.toCheck()).toEqual([]);
      expect(spendsAt(p, id)).toEqual(['Diesel']);
    },
  );
});
