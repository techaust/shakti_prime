import logger from '@nozbe/watermelondb/utils/common/logger';
import { SYNC_REFUSALS } from '@shakti/contracts';
import { createSyncEngine, type SyncTransport } from '../sync/engine';
import type { OutboxModel, PhotoModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { ENTITY, fakeOffice, PERSON } from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { withUploads } from '../test/with-uploads';
import { keepReceipt, type ClaimWork, type DraftLine } from './capture';
import {
  changeClaim,
  chooseVersion,
  claimRows,
  claimWork,
  dropReceipt,
  giveUpRefused,
  handOverClaim,
  openRefusedClaim,
  refusedChanges,
  refusalOf,
  refusedClaim,
  sendClaim,
  takeOffRefused,
  waitingClaims,
  type OfficeClaim,
} from './claims';
import { keptDrafts } from './drafts';

// A claim the office refused, opened again from Changes to check: its spends, amounts and receipts
// become the claim being filled, beside whatever else is; put right, it reaches the office once.
// And the receipts of a claim nobody goes on with leave the phone.

logger.silence();
let n = 0;

function phone() {
  n += 1;
  const office = fakeOffice();
  const real = office.transport();
  /** The office refuses the next save or sending of a claim, as the real one would. */
  const refuse = (name: 'create' | 'update' | 'submit', why: string) => {
    office.refuseNext(`finance.expense.claim.${name}`, why);
  };
  const push: SyncTransport['push'] = (...args) => {
    signal.pushed = true;
    return real.push(...args);
  };
  /** While set, the office is out of reach for a pull made after something was sent. */
  const signal = { pullsAfterPush: true, pushed: false };
  const pull: SyncTransport['pull'] = (...args) =>
    signal.pushed && !signal.pullsAfterPush
      ? Promise.resolve({ ok: false, reason: 'offline' })
      : real.pull(...args);
  const database = memoryDatabase(`claim-again-${String(n)}`);
  const engine = withUploads(
    createSyncEngine(database, { ...real, push, pull }, { owner: PERSON, now: office.now }),
    real.photos,
    { now: office.now },
  );
  const line = async (amount: string, what: string): Promise<DraftLine> => ({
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
      at: new Date(office.now()).toISOString(),
    }),
    projectId: null,
  });
  /** A claim typed and sent for approval. */
  const typed = async (...lines: DraftLine[]): Promise<ClaimWork> => {
    const work: ClaimWork = {
      claim: { id: engine.newRecordId(), entityId: ENTITY, known: false, lines },
      saved: null,
      localPhotos: lines.flatMap((l) => l.receiptFileId ?? []),
    };
    changeClaim(engine, work, (now) => now);
    return Promise.resolve(work);
  };
  const sources = async () => ({
    office: (await database.get(SYNC_TABLES.expenseClaims).query().fetch()).map(
      (r) => ({ ...(r as unknown as { record: object }).record, id: r.id }) as OfficeClaim,
    ),
    waiting: await waitingClaims(engine),
    refused: await refusedChanges(engine),
    drafts: (await keptDrafts(engine)).map((d) => d.value as ClaimWork),
  });
  const openAgain = async () => {
    const [item] = await engine.toCheck();
    if (item === undefined) throw new Error('nothing was refused');
    const id = String(item.input.id);
    return (await openRefusedClaim(engine, id)) ? id : undefined;
  };
  const workOf = async (id: string | undefined) =>
    (await sources()).drafts.find((d) => d.claim?.id === id);
  const photos = () => database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();
  const commands = () => database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch();
  return {
    office,
    engine,
    database,
    refuse,
    signal,
    line,
    typed,
    sources,
    openAgain,
    workOf,
    photos,
    commands,
  };
}
type Phone = ReturnType<typeof phone>;
const sentClaims = ({ office }: Phone) =>
  [...office.records.values()].filter((r) => r.collection === 'expense_claims');

/**
 * Every refusal of a first sending the office gives (`SYNC_REFUSALS`), and two by its code alone; not
 * the one that sets two versions of a claim side by side (`claim-versions.test.ts`).
 */
const REASONS = [
  ...Object.keys(SYNC_REFUSALS['finance.expense.claim.create'].reasons).filter(
    (reason) => reason !== 'expense_claim_lines_differ',
  ),
  'forbidden',
  'validation_failed',
];

describe('a refused claim opened again', () => {
  it.each(REASONS.map((reason) => [reason]))(
    'comes back whole after %s, is put right and is sent once',
    async (reason) => {
      const p = phone();
      const [diesel, toll] = [await p.line('640.50', 'Diesel'), await p.line('80', 'Toll')];
      const work = await p.typed(diesel, toll);
      await sendClaim(p.engine, work);
      p.refuse('create', reason);
      await p.engine.syncOnce();
      // Refused, the claim is in no list: only what was sent still holds it.
      expect(await p.workOf(work.claim?.id)).toBeUndefined();
      expect(p.engine.getStatus()).toMatchObject({ toCheck: 1, waiting: 1 });

      const id = await p.openAgain();
      expect(id).toBe(work.claim?.id);
      const again = await p.workOf(id);
      expect(again?.claim).toEqual({
        id,
        entityId: ENTITY,
        known: false,
        lines: [{ ...diesel, amount: '640.50' }, toll],
      });
      expect(again?.refused).toMatchObject({ name: 'finance.expense.claim.create', reason });
      expect(p.engine.getStatus()).toMatchObject({ toCheck: 0, waiting: 0 });
      expect(claimRows(await p.sources())).toMatchObject([
        { id, standing: 'refused', total: '720.50' },
      ]);

      // Left as it was refused, it is not sent to be refused again: it stays to be put right.
      await handOverClaim(p.engine, id ?? '', { left: true });
      expect(await p.commands()).toEqual([]);
      expect((await p.workOf(id))?.refused).toBeDefined();

      // Put right, and sent.
      changeClaim(p.engine, again ?? work, (now) => ({
        ...now,
        claim: now.claim === null ? null : { ...now.claim, lines: [diesel] },
      }));
      const put = await p.workOf(id);
      if (put === undefined) throw new Error('the claim is gone');
      await sendClaim(p.engine, put);
      await p.engine.syncOnce();
      const [claim, ...more] = sentClaims(p);
      expect(more).toEqual([]);
      expect(claim).toMatchObject({ id, record: { state: 'submitted', total: '640.50' } });
      expect(p.engine.getStatus()).toMatchObject({ toCheck: 0, waiting: 0 });
      expect(await keptDrafts(p.engine)).toEqual([]);
    },
  );

  it('stays in My claims when the office finds its receipt on another claim', async () => {
    const p = phone();
    const [diesel, toll] = [await p.line('640', 'Diesel'), await p.line('80', 'Toll')];
    await sendClaim(p.engine, await p.typed(diesel));
    await p.engine.syncOnce();
    expect(sentClaims(p)).toHaveLength(1);
    // The same photo, on a spend of another claim.
    const again = { ...toll, receiptFileId: diesel.receiptFileId };
    const work = await p.typed(again, { ...toll, id: p.engine.newRecordId() });
    const id = work.claim?.id ?? '';
    await sendClaim(p.engine, work);
    await p.engine.syncOnce();
    expect(claimRows(await p.sources()).find((r) => r.id === id)).toMatchObject({
      standing: 'refused',
      spends: 2,
      refused: { reason: 'expense_receipt_used' },
    });
    expect(await p.openAgain()).toBe(id);
    expect((await p.workOf(id))?.claim?.lines).toHaveLength(2);
  });

  it('opens a second time when it is refused again, with what was put right since', async () => {
    const p = phone();
    const [diesel, toll] = [await p.line('640', 'Diesel'), await p.line('80', 'Toll')];
    const work = await p.typed(diesel);
    await sendClaim(p.engine, work);
    p.refuse('create', 'expense_receipt_missing');
    p.refuse('create', 'expense_project_missing');
    await p.engine.syncOnce();
    const id = (await p.openAgain()) ?? '';
    const open = await p.workOf(id);
    changeClaim(p.engine, open ?? work, (now) => ({
      ...now,
      claim: now.claim === null ? null : { ...now.claim, lines: [...now.claim.lines, toll] },
      localPhotos: [...now.localPhotos, toll.receiptFileId ?? ''],
    }));
    // Changed, it is handed over as any claim is, and what was refused is past.
    await handOverClaim(p.engine, id, { left: true });
    await p.engine.syncOnce();
    expect(p.engine.getStatus()).toMatchObject({ toCheck: 1 });
    expect(await p.openAgain()).toBe(id);
    expect(await p.workOf(id)).toMatchObject({
      claim: { known: false, lines: [diesel, toll] },
      refused: { reason: 'expense_project_missing' },
    });
    const put = await p.workOf(id);
    await sendClaim(p.engine, put ?? work);
    await p.engine.syncOnce();
    expect(sentClaims(p)).toHaveLength(1);
  });

  it('stands beside the claim being filled, and takes nothing of it', async () => {
    const p = phone();
    const work = await p.typed(await p.line('640', 'Diesel'));
    await sendClaim(p.engine, work);
    p.refuse('create', 'expense_receipt_missing');
    await p.engine.syncOnce();
    const other = await p.typed({ ...(await p.line('9', 'Tea')), description: 'T' });
    const id = await p.openAgain();
    expect(await p.workOf(other.claim?.id)).toEqual(other);
    expect(
      claimRows(await p.sources())
        .map((r) => r.id)
        .sort(),
    ).toEqual([id, other.claim?.id].sort());
  });

  it('keeps what was typed of the same claim since, with the refused spends it does not have', async () => {
    const p = phone();
    const [diesel, toll] = [await p.line('640', 'Diesel'), await p.line('80', 'Toll')];
    const work = await p.typed(diesel);
    await handOverClaim(p.engine, work.claim?.id ?? '', { left: true });
    await p.engine.syncOnce();
    const id = work.claim?.id ?? '';
    expect(sentClaims(p)).toHaveLength(1);
    // A change of it is refused, and the person has gone on from what the office holds.
    const change = claimWork(id, await p.sources());
    if (change?.claim === null || change?.claim === undefined) throw new Error('no claim');
    changeClaim(p.engine, change, (now) => ({
      ...now,
      claim: now.claim === null ? null : { ...now.claim, lines: [...now.claim.lines, toll] },
      localPhotos: [toll.receiptFileId ?? ''],
    }));
    await handOverClaim(p.engine, id, { left: true });
    p.refuse('update', 'expense_receipt_missing');
    await p.engine.syncOnce();
    const base = claimWork(id, await p.sources());
    if (base?.claim === null || base?.claim === undefined) throw new Error('no claim');
    changeClaim(p.engine, base, (now) => ({
      ...now,
      claim:
        now.claim === null
          ? null
          : { ...now.claim, lines: now.claim.lines.map((l) => ({ ...l, amount: '650' })) },
    }));
    await p.openAgain();
    const both = (await p.workOf(id))?.claim;
    expect(both?.known).toBe(true);
    expect(both?.lines.map((l) => [l.description, l.amount])).toEqual([
      ['Diesel', '650'],
      ['Toll', '80'],
    ]);
  });

  it('is the office’s draft again when only its sending was refused', async () => {
    const p = phone();
    const work = await p.typed(await p.line('640', 'Diesel'));
    await sendClaim(p.engine, work);
    p.refuse('submit', 'expense_receipts_missing');
    await p.engine.syncOnce();
    expect(p.engine.getStatus()).toMatchObject({ toCheck: 1 });
    const id = await p.openAgain();
    expect(await p.workOf(id)).toMatchObject({
      claim: { known: true, lines: [{ amount: '640', description: 'Diesel' }] },
      refused: { name: 'finance.expense.claim.submit' },
    });
  });

  it('is put right and sent when the pull that would show the office’s draft was lost', async () => {
    const p = phone();
    const work = await p.typed(await p.line('640', 'Diesel'));
    await sendClaim(p.engine, work);
    p.refuse('submit', 'expense_receipts_missing');
    p.signal.pullsAfterPush = false;
    await p.engine.syncOnce();
    const id = await p.openAgain();
    const open = await p.workOf(id);
    if (open?.claim === null || open?.claim === undefined) throw new Error('no claim');
    // The office has the claim as it was sent: a change of it is a change, never another claim.
    expect(open).toMatchObject({ claim: { known: true }, saved: { lines: [{ amount: '640' }] } });
    changeClaim(p.engine, open, (now) => ({
      ...now,
      claim:
        now.claim === null
          ? null
          : { ...now.claim, lines: now.claim.lines.map((l) => ({ ...l, amount: '650' })) },
    }));
    const right = await p.workOf(id);
    if (right === undefined) throw new Error('no claim');
    await sendClaim(p.engine, right);
    p.signal.pullsAfterPush = true;
    await p.engine.syncOnce();
    expect(await p.engine.toCheck()).toEqual([]);
    expect(sentClaims(p)).toHaveLength(1);
    expect(sentClaims(p)[0]?.record).toMatchObject({
      state: 'submitted',
      lines: [{ amount: '650.00' }],
    });
  });

  it('is one with what is sent from its page, open since before it was refused', async () => {
    const p = phone();
    const [diesel, toll] = [await p.line('640', 'Diesel'), await p.line('80', 'Toll')];
    const work = await p.typed(diesel, toll);
    const id = work.claim?.id ?? '';
    await handOverClaim(p.engine, id, { left: false });
    // A spend is taken out on the page as the refusal comes.
    changeClaim(p.engine, (await p.workOf(id)) ?? work, (now) => ({
      ...now,
      claim: now.claim === null ? null : { ...now.claim, lines: [diesel] },
    }));
    p.refuse('create', 'expense_project_missing');
    await p.engine.syncOnce();
    expect(p.engine.getStatus()).toMatchObject({ toCheck: 1 });
    const page = await p.workOf(id);
    if (page === undefined) throw new Error('the page has no claim');
    expect(await sendClaim(p.engine, page)).toBe(true);
    // No refusal is left to press away, and nothing waits behind it.
    expect(p.engine.getStatus()).toMatchObject({ toCheck: 0, waiting: 2 });
    await p.engine.syncOnce();
    expect(sentClaims(p)).toMatchObject([{ id, record: { state: 'submitted', total: '640.00' } }]);
    expect(await p.commands()).toEqual([]);
  });

  it('keeps what is typed, and what is taken out, while it opens', async () => {
    const p = phone();
    const [diesel, toll] = [await p.line('124', 'Diesel'), await p.line('80', 'Toll')];
    const work = await p.typed(diesel, toll);
    const id = work.claim?.id ?? '';
    await sendClaim(p.engine, work);
    p.refuse('create', 'expense_project_missing');
    await p.engine.syncOnce();
    // The person goes on in it from My claims, and it opens again behind them.
    const change = (lines: (now: DraftLine[]) => DraftLine[]) => {
      changeClaim(p.engine, work, (now) => ({
        ...now,
        claim: now.claim === null ? null : { ...now.claim, lines: lines([...now.claim.lines]) },
      }));
    };
    const tea = { ...(await p.line('9', 'Tea')), description: 'Tea' };
    change((now) => [...now, tea]);
    const photos = p.database.get<PhotoModel>(SYNC_TABLES.photos);
    const query = photos.query.bind(photos);
    const looks = jest.spyOn(photos, 'query').mockImplementation((...args: never[]) => {
      // As the phone looks for its receipts: one more digit, and the tea is not for this claim.
      looks.mockRestore();
      change((now) =>
        now
          .filter((l) => l.id !== tea.id)
          .map((l) => (l.id === diesel.id ? { ...l, amount: '1240' } : l)),
      );
      return query(...args);
    });
    expect(await openRefusedClaim(p.engine, id)).toBe(true);
    expect((await p.workOf(id))?.claim?.lines.map((l) => [l.description, l.amount])).toEqual([
      ['Diesel', '1240'],
      ['Toll', '80'],
    ]);
  });

  it('asks for the photo again of a receipt the phone no longer has', async () => {
    const p = phone();
    const [diesel, toll] = [await p.line('640', 'Diesel'), await p.line('80', 'Toll')];
    const work = await p.typed(diesel, toll);
    await sendClaim(p.engine, work);
    await p.engine.removePhoto(toll.receiptFileId ?? '');
    await p.engine.syncOnce();
    const [item] = await p.engine.toCheck();
    expect(item?.reason).toBe('photo_missing');
    const id = await p.openAgain();
    const open = await p.workOf(id);
    expect(open?.claim?.lines.map((l) => l.receiptFileId)).toEqual([diesel.receiptFileId, null]);
    expect(open?.localPhotos).toEqual([diesel.receiptFileId]);
  });

  it('is not offered for a claim already sent, nor for another change', async () => {
    const p = phone();
    const item = (more: Partial<OutboxModel>) => ({
      name: 'finance.expense.claim.update',
      status: 'rejected' as const,
      reason: 'expense_receipt_missing',
      input: { id: 'claim', entityId: ENTITY, lines: [] },
      photos: [],
      server: null,
      ...more,
    });
    const none = { office: [], waiting: [], drafts: [] };
    expect(refusedClaim(item({}), none)).toBeDefined();
    expect(refusedClaim(item({ reason: 'expense_claim_not_draft' }), none)).toBeUndefined();
    expect(
      refusedClaim(item({ status: 'conflict', reason: 'state_changed' }), none),
    ).toBeUndefined();
    expect(refusedClaim(item({ name: 'projects.survey.save' }), none)).toBeUndefined();
    expect(refusedClaim(item({ name: 'finance.expense.claim.submit' }), none)).toBeUndefined();
    const sent = {
      id: 'claim',
      state: 'submitted',
      entityId: ENTITY,
      lines: [],
    } as unknown as OfficeClaim;
    expect(refusedClaim(item({}), { office: [sent], waiting: [], drafts: [] })).toBeUndefined();
    await p.engine.syncOnce();
  });

  it('leaves the refusal where it is when the phone cannot write the claim down', async () => {
    const p = phone();
    const work = await p.typed(await p.line('640', 'Diesel'));
    await sendClaim(p.engine, work);
    p.refuse('create', 'expense_receipt_missing');
    await p.engine.syncOnce();
    const store = p.database.localStorage;
    const set = store.set.bind(store);
    store.set = () => Promise.reject(new Error('the phone is full'));
    await expect(p.openAgain()).rejects.toThrow('not kept');
    expect(await p.engine.toCheck()).toHaveLength(1);
    store.set = set;
  });
});

describe('a refused claim in My claims', () => {
  const rows = async (p: Phone) =>
    claimRows(await p.sources()).map((r) => [r.standing, r.spends, r.total, r.refused?.reason]);

  it.each([['sent for approval'], ['left as a draft']])(
    'stays there with the reason when it was %s, until it is put right',
    async (how) => {
      const p = phone();
      const work = await p.typed(await p.line('640.50', 'Diesel'), await p.line('80', 'Toll'));
      const id = work.claim?.id ?? '';
      if (how === 'sent for approval') await sendClaim(p.engine, work);
      else await handOverClaim(p.engine, id, { left: true });
      p.refuse('create', 'expense_project_missing');
      await p.engine.syncOnce();
      expect(await rows(p)).toEqual([['refused', 2, '720.50', 'expense_project_missing']]);
      // Opened, and left as it is: it is still the one refused, and nothing is sent of it.
      expect(refusalOf(id, await p.sources())).toBeDefined();
      expect(await openRefusedClaim(p.engine, id)).toBe(true);
      await handOverClaim(p.engine, id, { left: true });
      expect(await p.commands()).toEqual([]);
      expect(await rows(p)).toEqual([['refused', 2, '720.50', 'expense_project_missing']]);
      // Put right, it is the person's again, and goes whole.
      const open = await p.workOf(id);
      if (open === undefined) throw new Error('no draft');
      changeClaim(p.engine, open, (now) => ({
        ...now,
        claim:
          now.claim === null
            ? null
            : { ...now.claim, lines: now.claim.lines.map((l) => ({ ...l, amount: '100' })) },
      }));
      expect(await rows(p)).toEqual([['onPhone', 2, '200.00', undefined]]);
      await handOverClaim(p.engine, id, { left: true });
      await p.engine.syncOnce();
      expect(await rows(p)).toEqual([['draft', 2, '200.00', undefined]]);
      expect(await p.engine.toCheck()).toEqual([]);
    },
  );

  it('given up brings no second refusal, for its sending for approval', async () => {
    const p = phone();
    await sendClaim(p.engine, await p.typed(await p.line('640', 'Diesel')));
    p.refuse('create', 'expense_project_missing');
    await p.engine.syncOnce();
    const [item] = await p.engine.toCheck();
    await giveUpRefused(p.engine, item?.recordId ?? '');
    await p.engine.syncOnce();
    expect(await p.engine.toCheck()).toEqual([]);
    expect(await rows(p)).toEqual([]);
    expect(await p.commands()).toEqual([]);
  });
});

describe('a refused claim, whatever else happened to it', () => {
  /** One spend at the office, and another added here, handed over as a change of it. */
  const changed = async (p: Phone) => {
    const [diesel, toll] = [await p.line('640', 'Diesel'), await p.line('80', 'Toll')];
    const id = (await p.typed(diesel)).claim?.id ?? '';
    await handOverClaim(p.engine, id, { left: true });
    return { id, diesel, toll };
  };
  const addTo = async (p: Phone, id: string, more: DraftLine) => {
    const base = claimWork(id, await p.sources());
    if (base === undefined) throw new Error('no claim');
    changeClaim(p.engine, base, (now) => ({
      ...now,
      claim: now.claim === null ? null : { ...now.claim, lines: [...now.claim.lines, more] },
      localPhotos: [...now.localPhotos, more.receiptFileId ?? ''],
    }));
  };
  const spends = (work: ClaimWork | undefined) => work?.claim?.lines.map((l) => l.description);

  it('keeps the spends of the refused change when the one before it was taken and not seen back', async () => {
    const p = phone();
    const { id, toll } = await changed(p);
    await addTo(p, id, toll);
    await handOverClaim(p.engine, id, { left: true });
    p.refuse('update', 'expense_receipt_used');
    p.signal.pullsAfterPush = false;
    await p.engine.syncOnce();
    expect((await p.commands()).map((c) => c.status).sort()).toEqual(['rejected', 'sent']);
    await p.openAgain();
    expect(spends(await p.workOf(id))).toEqual(['Diesel', 'Toll']);
    expect((await p.workOf(id))?.localPhotos).toContain(toll.receiptFileId);
    // What the office has taken still stands for its record.
    expect((await p.commands()).map((c) => c.status)).toEqual(['sent']);
  });

  it('is read anew as it is opened: a spend handed over since the page read is not lost', async () => {
    const p = phone();
    const work = await p.typed(await p.line('640', 'Diesel'));
    const id = work.claim?.id ?? '';
    await handOverClaim(p.engine, id, { left: false });
    p.refuse('create', 'expense_project_missing');
    await p.engine.syncOnce();
    // The page still shows it as sent: one more spend is typed, and the claim is left.
    await addTo(p, id, await p.line('80', 'Toll'));
    const [again] = await Promise.all([
      p.openAgain(),
      handOverClaim(p.engine, id, { left: true }),
      openRefusedClaim(p.engine, id),
    ]);
    expect(again).toBe(id);
    await p.engine.syncOnce();
    expect(sentClaims(p)).toHaveLength(1);
    expect(sentClaims(p)[0]?.record).toMatchObject({
      lines: [{ description: 'Diesel' }, { description: 'Toll' }],
    });
    expect(await p.engine.toCheck()).toEqual([]);
  });

  it('does not bring back a spend the person took out of it before the refusal came', async () => {
    const p = phone();
    const [diesel, toll] = [await p.line('640', 'Diesel'), await p.line('80', 'Toll')];
    const id = (await p.typed(diesel, toll)).claim?.id ?? '';
    await handOverClaim(p.engine, id, { left: false });
    const open = await p.workOf(id);
    if (open === undefined) throw new Error('no draft');
    changeClaim(p.engine, open, (now) => ({
      ...now,
      claim: now.claim === null ? null : { ...now.claim, lines: [diesel] },
    }));
    p.refuse('create', 'expense_receipt_used');
    await p.engine.syncOnce();
    await p.openAgain();
    expect(spends(await p.workOf(id))).toEqual(['Diesel']);
  });

  it('put right before it was opened goes in place of the refused one, with no second refusal', async () => {
    const p = phone();
    const [diesel, toll] = [await p.line('640', 'Diesel'), await p.line('80', 'Toll')];
    const work = await p.typed(diesel);
    const id = work.claim?.id ?? '';
    await sendClaim(p.engine, work);
    p.refuse('create', 'expense_project_missing');
    await p.engine.syncOnce();
    changeClaim(p.engine, work, (now) => ({
      ...now,
      claim: now.claim === null ? null : { ...now.claim, lines: [diesel, toll] },
      localPhotos: [...now.localPhotos, toll.receiptFileId ?? ''],
    }));
    await handOverClaim(p.engine, id, { left: true });
    await p.engine.syncOnce();
    expect(await p.engine.toCheck()).toEqual([]);
    // It goes for approval only when the person sends it again.
    expect(sentClaims(p)[0]?.record).toMatchObject({ state: 'draft', total: '720.00' });
  });

  it('given up, a change of the office’s claim leaves that one as it is, unsent', async () => {
    const p = phone();
    const { id, toll } = await changed(p);
    await p.engine.syncOnce();
    await addTo(p, id, toll);
    const work = await p.workOf(id);
    if (work === undefined) throw new Error('no draft');
    await sendClaim(p.engine, work);
    p.refuse('update', 'expense_receipt_used');
    await p.engine.syncOnce();
    expect(p.engine.getStatus()).toMatchObject({ toCheck: 1, waiting: 1 });
    await giveUpRefused(p.engine, id);
    await p.engine.syncOnce();
    expect(sentClaims(p)[0]?.record).toMatchObject({ state: 'draft', total: '640.00' });
    expect(claimRows(await p.sources())).toMatchObject([{ standing: 'draft', total: '640.00' }]);
    expect(await p.commands()).toEqual([]);
    expect(await p.engine.toCheck()).toEqual([]);
  });

  it('given up goes with what was typed of it since, and all its receipts', async () => {
    const p = phone();
    const [diesel, toll] = [await p.line('640', 'Diesel'), await p.line('80', 'Toll')];
    const id = (await p.typed(diesel)).claim?.id ?? '';
    await handOverClaim(p.engine, id, { left: false });
    p.refuse('create', 'expense_project_missing');
    await p.engine.syncOnce();
    await addTo(p, id, toll);
    // The question names both spends: both go.
    const [row] = claimRows(await p.sources());
    expect(row).toMatchObject({ standing: 'refused', spends: 2, total: '720.00' });
    // A slow phone: the draft is still being written away as the receipts are looked up.
    const store = p.database.localStorage;
    const set = store.set.bind(store);
    store.set = async (key, value) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      await set(key, value);
    };
    await giveUpRefused(p.engine, id);
    store.set = set;
    expect(claimRows(await p.sources())).toEqual([]);
    const gone = (await p.photos()).filter((x) => x.lastReason === 'photo_missing');
    expect(gone.map((x) => x.id).sort()).toEqual([diesel.receiptFileId, toll.receiptFileId].sort());
  });

  it('already sent from the website, is taken off with what waited behind it, and what is typed stays', async () => {
    const p = phone();
    const { id, toll } = await changed(p);
    await p.engine.syncOnce();
    await addTo(p, id, toll);
    const work = await p.workOf(id);
    if (work === undefined) throw new Error('no draft');
    await sendClaim(p.engine, work);
    p.refuse('update', 'expense_claim_not_draft');
    await p.engine.syncOnce();
    await takeOffRefused(p.engine, id);
    await p.engine.syncOnce();
    expect(await p.commands()).toEqual([]);
    expect(await p.engine.toCheck()).toEqual([]);
  });
});

describe('the receipts of a claim nobody goes on with', () => {
  const gone = async (p: Phone) =>
    (await p.photos()).filter((x) => x.lastReason === 'photo_missing');

  it('leave the phone with a refused claim given up, and its sending with it', async () => {
    const p = phone();
    const work = await p.typed(await p.line('640', 'Diesel'));
    const kept = await p.typed(await p.line('80', 'Toll'));
    await sendClaim(p.engine, work);
    p.refuse('create', 'expense_project_missing');
    await p.engine.syncOnce();
    const [item] = await p.engine.toCheck();
    await giveUpRefused(p.engine, item?.recordId ?? '');
    expect(p.engine.getStatus()).toMatchObject({ toCheck: 0, waiting: 0 });
    expect((await gone(p)).map((x) => x.id)).toEqual(work.localPhotos);
    // The other claim's receipt is its own.
    expect((await p.photos()).map((x) => x.id)).toEqual(expect.arrayContaining(kept.localPhotos));
  });

  it.each([['before'], ['during'], ['after']])(
    'leave it %s their upload, and none is sent that had not begun',
    async (when) => {
      const p = phone();
      const line = await p.line('640', 'Diesel');
      await p.typed(line);
      const receipt = line.receiptFileId ?? '';
      if (when === 'after') await p.engine.uploader.runOnce(true);
      const run = when === 'during' ? p.engine.uploader.runOnce(true) : undefined;
      await dropReceipt(p.engine, receipt);
      await run;
      await p.engine.uploader.runOnce(true);
      expect(p.office.uploads.size).toBe(when === 'before' ? 0 : 1);
      expect(p.engine.uploader.getStatus().waiting).toBe(0);
      // One already on its way lands, and nothing at the office names it: the files sweep takes it.
      // Here it is a photo taken off, whose row goes too.
      expect((await gone(p)).map((x) => x.id)).toEqual([receipt]);
    },
  );

  it('leave with the phone’s version when the office’s is chosen, but not one a spend typed since names', async () => {
    const p = phone();
    const work = await p.typed(await p.line('640', 'Diesel'));
    const id = work.claim?.id ?? '';
    await handOverClaim(p.engine, id, { left: true });
    await p.engine.syncOnce();
    const add = async (what: string) => {
      const more = await p.line('90', what);
      const base = claimWork(id, await p.sources());
      if (base === undefined) throw new Error('no claim');
      changeClaim(p.engine, base, (now) => ({
        ...now,
        claim: now.claim === null ? null : { ...now.claim, lines: [...now.claim.lines, more] },
        localPhotos: [...now.localPhotos, more.receiptFileId ?? ''],
      }));
      await handOverClaim(p.engine, id, { left: true });
      return more.receiptFileId ?? '';
    };
    p.office.setOnline(false);
    const tea = await add('Tea');
    const [stored] = sentClaims(p);
    if (stored === undefined) throw new Error('no claim at the office');
    p.office.put('expense_claims', id, { ...stored.record, lines: [] });
    p.office.setOnline(true);
    await p.engine.syncOnce();
    const [item] = await p.engine.toCheck();
    if (item === undefined) throw new Error('nothing to choose');
    const parking = await add('Parking');
    await chooseVersion(p.engine, item, 'theirs');
    const left = (await gone(p)).map((x) => x.id);
    expect(left).toContain(tea);
    expect(left).not.toContain(parking);
    const goesOn = claimWork(id, await p.sources());
    expect(goesOn?.claim?.lines.map((l) => l.description)).toEqual(['Parking']);
  });

  it('stay while a change already handed over names them', async () => {
    const p = phone();
    const line = await p.line('640', 'Diesel');
    const work = await p.typed(line);
    await handOverClaim(p.engine, work.claim?.id ?? '', { left: true });
    await dropReceipt(p.engine, line.receiptFileId ?? '');
    expect(await gone(p)).toEqual([]);
    await p.engine.syncOnce();
    expect(sentClaims(p)).toHaveLength(1);
  });
});
