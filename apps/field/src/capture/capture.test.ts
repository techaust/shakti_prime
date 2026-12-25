import logger from '@nozbe/watermelondb/utils/common/logger';
import { createSyncEngine, type SyncEngine } from '../sync/engine';
import { withUploads } from '../test/with-uploads';
import { SYNC_TABLES } from '../sync/schema';
import {
  attendanceSiteRecord,
  ENTITY,
  fakeOffice,
  officeId,
  PERSON,
  type FakeOffice,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import {
  dayTyped,
  draftProblem,
  lineGaps,
  measure,
  moneyText,
  keepReceipt,
  saveClaim,
  sumOf,
  toBePaidBack,
  typedDay,
  type ClaimWork,
  type DraftClaim,
} from './capture';
import { recordCheckIn } from './check-in';
import { changeClaim, handOverClaim, sendClaim } from './claims';

// F4 on the phone (docs/03-roadmap-appendix/phase4.md §8.5, PRD FLD-01 and HR-01): a check-in and
// an expense claim made with no signal are kept on the phone with their photos, wait in the outbox
// until each photo is uploaded, and reach the office once, however often the phone sends them.
// The office's side is played in memory under the same contracts (`test/fake-office.ts`).

logger.silence();
let n = 0;

function phone(office: FakeOffice): SyncEngine {
  n += 1;
  const transport = office.transport(PERSON);
  // F5: the uploader sends the photos beside the engine (`test/with-uploads.ts`).
  return withUploads(
    createSyncEngine(memoryDatabase(`capture-${String(n)}`), transport, {
      owner: PERSON,
      now: office.now,
    }),
    transport.photos,
    { now: office.now },
  );
}

const photo = (name: string) => ({
  uri: `file:///photos/${name}.jpg`,
  contentType: 'image/jpeg',
  size: 120_000,
  sha256: 'f'.repeat(64),
});
const HERE = { lat: 26.4508, lng: 74.6399, accuracyM: 12 };

describe('the phone’s own measure of a check-in', () => {
  const office = { id: 'o', name: 'Ajmer office', lat: 26.4499, lng: 74.6399, radiusM: 200 };

  it('reads the nearest place and its distance, and what the office will mark for review', () => {
    expect(measure(HERE, [office])).toEqual({ place: office, distanceM: 100, forReview: false });
    expect(measure({ ...HERE, lat: 26.46 }, [office]).forReview).toBe(true);
    expect(measure({ ...HERE, accuracyM: 500 }, [office]).forReview).toBe(true);
    expect(measure(HERE, [])).toEqual({ place: null, distanceM: null, forReview: true });
  });
});

describe('a draft claim', () => {
  const line = {
    id: 'l1',
    category: 'fuel' as const,
    spentOn: '27-11-2026',
    amount: '640.5',
    description: 'Diesel',
    receiptFileId: null,
    projectId: null,
  };
  const draft: DraftClaim = { id: 'c1', entityId: ENTITY, known: false, lines: [line] };

  it('reads an amount as rupees with paise, never zero', () => {
    expect(moneyText('640.5')).toBe('640.50');
    expect(moneyText(' 80 ')).toBe('80.00');
    expect(moneyText('0')).toBeUndefined();
    expect(moneyText('12.345')).toBeUndefined();
    expect(moneyText('ten')).toBeUndefined();
  });

  it('reads an amount typed as the app writes one, with commas, and no other comma', () => {
    expect(['1,240', '1,24,750.5', '12,34,567.05'].map(moneyText)).toEqual([
      '1240.00',
      '124750.50',
      '1234567.05',
    ]);
    // Half a rupee as some write it, or a slip: asked again, never guessed.
    for (const typed of ['640,50', '1,2', ',500', '1,,240', '1 240', '1,250,000', '0,75,000']) {
      expect(moneyText(typed)).toBeUndefined();
    }
  });

  it('reads a day as the app writes one, and none that is not in the calendar', () => {
    expect(dayTyped('28-11-2026')).toBe('2026-11-28');
    expect(dayTyped(' 5-3-2026 ')).toBe('2026-03-05');
    expect(typedDay('2026-11-28')).toBe('28-11-2026');
    for (const typed of ['', '31-11-2026', '2026-11-28', '28-11-26', 'today']) {
      expect(dayTyped(typed)).toBeUndefined();
    }
  });

  it('names what each spend still needs, and adds what can be read', () => {
    expect(lineGaps(line)).toEqual(['receipt']);
    expect(lineGaps({ ...line, receiptFileId: 'p1' })).toEqual([]);
    expect(
      lineGaps({ ...line, amount: '', category: null, spentOn: '31-11-2026', description: ' ' }),
    ).toEqual(['amount', 'receipt', 'category', 'description', 'day']);
    expect(sumOf(['0.10', '0.20', '1240.00'])).toBe('1240.30');
  });

  it('saves without a receipt, and is sent for approval only with one on every line', () => {
    expect(draftProblem(draft, false)).toBeUndefined();
    expect(draftProblem(draft, true)).toBe('receiptMissing');
    expect(draftProblem({ ...draft, lines: [] }, true)).toBe('noLines');
    expect(draftProblem({ ...draft, lines: [{ ...line, amount: '0' }] }, false)).toBe(
      'amountInvalid',
    );
  });
});

describe('what is to be paid back', () => {
  const claim = (state: string, total: string) => ({ state, total });

  it('adds the claims sent and neither paid back nor turned down, to the paisa', () => {
    expect(
      toBePaidBack([
        claim('submitted', '640.50'),
        claim('manager_approved', '1240.10'),
        claim('approved', '80.20'),
        claim('draft', '999.99'),
        claim('rejected', '500.00'),
        claim('reimbursed', '2500.00'),
      ]),
    ).toBe('1960.80');
  });

  it('loses no paisa where adding rupees would, and is nothing without a claim', () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(toBePaidBack([claim('submitted', '0.10'), claim('submitted', '0.20')])).toBe('0.30');
    expect(toBePaidBack([claim('approved', '99999999.99'), claim('approved', '0.01')])).toBe(
      '100000000.00',
    );
    expect(toBePaidBack([claim('approved', '0.05')])).toBe('0.05');
    expect(toBePaidBack([])).toBe('0.00');
  });
});

describe('FLD-01: a check-in and a claim made offline', () => {
  it('wait with their photos, then reach the office once, however often they are sent', async () => {
    const office = fakeOffice();
    office.put('attendance_sites', officeId(), attendanceSiteRecord());
    const engine = phone(office);
    await engine.syncOnce();
    expect(await engine.database.get(SYNC_TABLES.attendanceSites).query().fetchCount()).toBe(1);

    office.setOnline(false);
    const at = new Date(office.now()).toISOString();
    const checkInId = await recordCheckIn(engine, {
      type: 'office_in',
      entityId: ENTITY,
      photo: photo('selfie'),
      position: HERE,
      at,
    });
    const receipt = await keepReceipt(engine, { entityId: ENTITY, photo: photo('bill'), at });
    const claimId = engine.newRecordId();
    await saveClaim(
      engine,
      {
        id: claimId,
        entityId: ENTITY,
        known: false,
        lines: [
          {
            id: engine.newRecordId(),
            category: 'fuel',
            spentOn: '27-11-2026',
            amount: '410',
            description: 'Diesel for the visit',
            receiptFileId: receipt,
            projectId: null,
          },
        ],
      },
      { submit: true, localPhotos: new Set([receipt]) },
    );
    expect(await engine.syncOnce()).toEqual({ kind: 'offline' });
    expect(engine.getStatus().waiting).toBe(3);
    expect(office.uploads.size).toBe(0);

    // Back online, and the first answer is lost on a weak signal: sent again, nothing doubles.
    office.setOnline(true);
    office.loseNextAnswer();
    await engine.syncOnce();
    const done = await engine.syncOnce();
    expect(done).toMatchObject({ kind: 'done' });
    expect(office.uploads.size).toBe(2);
    expect([...office.checkIns.keys()]).toEqual([checkInId]);
    const keys = office.effects.map((e) => e.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(office.effects.map((e) => e.name)).toEqual([
      'hr.attendance.check_in',
      'finance.expense.claim.create',
      'finance.expense.claim.submit',
    ]);
    // The office got its own file ids, never the phone's.
    const sentSelfie = office.checkIns.get(checkInId)?.selfieFileId;
    expect([...office.uploads.values()].map((u) => u.fileId)).toContain(sentSelfie);
    expect(engine.getStatus()).toMatchObject({ waiting: 0, toCheck: 0 });
    const claims = await engine.database.get(SYNC_TABLES.expenseClaims).query().fetch();
    expect(claims.map((c) => c.id)).toEqual([claimId]);
    expect(String(claims[0]?._getRaw('state'))).toBe('submitted');
  });

  it('never sends a photo’s bytes again once they landed, when the answer to complete is lost', async () => {
    const office = fakeOffice();
    const engine = phone(office);
    const at = new Date(office.now()).toISOString();
    const checkInId = await recordCheckIn(engine, {
      type: 'office_in',
      entityId: ENTITY,
      photo: photo('selfie'),
      position: HERE,
      at,
    });

    // The office completes the upload, but its answer never reaches the phone.
    office.loseNextComplete();
    expect(await engine.syncOnce()).toEqual({ kind: 'offline' });
    expect(office.checkIns.size).toBe(0);

    // The next sync sends complete again with the photo's own key: answered, not refused, and the
    // check-in goes; the selfie's bytes were sent once, never written back after the checks.
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', sent: 1 });
    expect([...office.checkIns.keys()]).toEqual([checkInId]);
    expect(office.sends).toHaveLength(1);
    expect(office.sends.filter((s) => s.afterComplete)).toEqual([]);
    expect(engine.getStatus()).toMatchObject({ waiting: 0, toCheck: 0 });
  });

  it('sends the bytes again when the store holds others than the photo declared', async () => {
    const office = fakeOffice();
    const engine = phone(office);
    const at = new Date(office.now()).toISOString();
    await recordCheckIn(engine, {
      type: 'office_in',
      entityId: ENTITY,
      photo: photo('selfie'),
      position: HERE,
      at,
    });
    office.spoilNextSend();
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', sent: 0 });
    expect(engine.getStatus().waiting).toBe(1);
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', sent: 1 });
    expect(office.sends.map((s) => s.afterComplete)).toEqual([false, false]);
    expect(office.checkIns.size).toBe(1);
  });

  it('puts a change whose photo left the phone on To check, and sends the rest', async () => {
    const office = fakeOffice();
    const engine = phone(office);
    const at = new Date(office.now()).toISOString();
    const lost = photo('selfie-cleared');
    office.loseOnPhone(lost.uri);
    await recordCheckIn(engine, {
      type: 'office_in',
      entityId: ENTITY,
      photo: lost,
      position: HERE,
      at,
    });
    const receipt = await keepReceipt(engine, { entityId: ENTITY, photo: photo('bill'), at });
    const claimId = engine.newRecordId();
    await saveClaim(
      engine,
      {
        id: claimId,
        entityId: ENTITY,
        known: false,
        lines: [
          {
            id: engine.newRecordId(),
            category: 'fuel',
            spentOn: '27-11-2026',
            amount: '410',
            description: 'Diesel for the visit',
            receiptFileId: receipt,
            projectId: null,
          },
        ],
      },
      { submit: true, localPhotos: new Set([receipt]) },
    );

    // Not "offline": the phone has signal, and the claim behind the check-in still goes.
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', sent: 2, toCheck: 1 });
    expect(engine.getStatus()).toMatchObject({ offline: false, waiting: 0, toCheck: 1 });
    expect(office.checkIns.size).toBe(0);
    expect(office.effects.map((e) => e.name)).toEqual([
      'finance.expense.claim.create',
      'finance.expense.claim.submit',
    ]);
    const [held] = await engine.toCheck();
    expect(held).toMatchObject({ name: 'hr.attendance.check_in', status: 'rejected' });
    expect(held?.reason).toBe('photo_missing');
  });

  it('keeps a command waiting, and those behind it on its record, until its photo is uploaded', async () => {
    const office = fakeOffice();
    const transport = office.transport(PERSON);
    n += 1;
    const engine = createSyncEngine(
      memoryDatabase(`capture-${String(n)}`),
      {
        pull: (since, limit) => transport.pull(since, limit),
        push: (key, commands) => transport.push(key, commands),
      },
      { owner: PERSON, now: office.now },
    );
    const at = new Date(office.now()).toISOString();
    const receipt = await keepReceipt(engine, { entityId: ENTITY, photo: photo('bill'), at });
    const claimId = engine.newRecordId();
    await saveClaim(
      engine,
      {
        id: claimId,
        entityId: ENTITY,
        known: false,
        lines: [
          {
            id: engine.newRecordId(),
            category: 'food',
            spentOn: '27-11-2026',
            amount: '90',
            description: 'Lunch at the site',
            receiptFileId: receipt,
            projectId: null,
          },
        ],
      },
      { submit: true, localPhotos: new Set([receipt]) },
    );
    await engine.syncOnce();
    expect(office.effects).toEqual([]);
    expect(engine.getStatus().waiting).toBe(2);
  });
});

describe('a claim sent for approval', () => {
  const claimOf = async (engine: SyncEngine): Promise<ClaimWork> => {
    const receipt = await keepReceipt(engine, {
      entityId: ENTITY,
      photo: photo('bill'),
      at: new Date(engine.now()).toISOString(),
    });
    const line = {
      id: engine.newRecordId(),
      category: 'fuel' as const,
      spentOn: '27-11-2026',
      amount: '410',
      description: 'Diesel for the visit',
      receiptFileId: receipt,
      projectId: null,
    };
    return {
      claim: { id: engine.newRecordId(), entityId: ENTITY, known: false, lines: [line] },
      saved: null,
      localPhotos: [receipt],
    };
  };

  it('goes once, however often it is pressed in one instant', async () => {
    const engine = phone(fakeOffice());
    const work = await claimOf(engine);
    changeClaim(engine, work, (now) => now);
    await Promise.all([sendClaim(engine, work), sendClaim(engine, work), sendClaim(engine, work)]);
    expect((await engine.waitingCommands()).map((c) => c.name)).toEqual([
      'finance.expense.claim.create',
      'finance.expense.claim.submit',
    ]);
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', toCheck: 0 });
  });

  it('is not sent with a day still to come', async () => {
    const engine = phone(fakeOffice());
    const work = await claimOf(engine);
    const [line] = work.claim?.lines ?? [];
    if (work.claim === null || line === undefined) throw new Error('no claim');
    const late = { ...line, spentOn: '01-12-2099' };
    expect(lineGaps(late)).toEqual([]);
    expect(lineGaps(late, '2026-11-28')).toEqual(['day']);
    expect(lineGaps({ ...line, spentOn: '28-11-2026' }, '2026-11-28')).toEqual([]);
    const wrong = { ...work, claim: { ...work.claim, lines: [late] } };
    changeClaim(engine, wrong, (now) => now);
    await expect(sendClaim(engine, wrong)).rejects.toThrow('not ready');
    await handOverClaim(engine, work.claim.id, { left: true });
    expect(await engine.waitingCommands()).toEqual([]);
  });
});

describe('a change of a claim the office holds to what it began from', () => {
  const spend = (description: string, receiptFileId: string | null = null) => ({
    id: officeId(),
    category: 'fuel' as const,
    spentOn: '27-11-2026',
    amount: '640',
    description,
    receiptFileId,
    projectId: null,
  });
  const wordsAt = (office: FakeOffice, id: string) =>
    (office.records.get(id)?.record.lines as { description: string }[]).map((l) => l.description);

  it('names a receipt as the office knows it, also when it was just sent from this phone', async () => {
    const office = fakeOffice();
    const engine = phone(office);
    const receipt = await keepReceipt(engine, {
      entityId: ENTITY,
      photo: photo('diesel'),
      at: new Date(office.now()).toISOString(),
    });
    const localPhotos = new Set([receipt]);
    const claim = { id: officeId(), entityId: ENTITY };
    const [diesel, tea] = [spend('Diesel', receipt), spend('Tea')];
    const save = (known: boolean, lines: DraftClaim['lines'], from?: DraftClaim['lines']) =>
      saveClaim(
        engine,
        { ...claim, known, lines },
        { submit: false, localPhotos, ...(from === undefined ? {} : { from }) },
      );
    // The claim with its photo, then that spend taken off for another, before the phone has heard of
    // the first: only what the change began from names the photo.
    await save(false, [diesel]);
    await save(true, [tea], [diesel]);
    await engine.syncOnce();
    expect(await engine.toCheck()).toEqual([]);
    expect(wordsAt(office, claim.id)).toEqual(['Tea']);
    const seen = office.pushes.flat().find((c) => c.name === 'finance.expense.claim.update')?.input
      .seen as { lines: { receiptFileId: string }[] };
    expect(seen.lines[0]?.receiptFileId).not.toBe(receipt);
  });

  it('that was made anew over another is sent as a change once the person chose it', async () => {
    const office = fakeOffice();
    const engine = phone(office);
    const claim = { id: officeId(), entityId: ENTITY };
    office.put('expense_claims', claim.id, {
      entityId: ENTITY,
      state: 'draft',
      total: '90.00',
      submittedAt: null,
      rejectionReason: null,
      createdAt: new Date(office.now()).toISOString(),
      lines: [{ ...spend('Toll'), spentOn: '2026-11-27', amount: '90.00', overLimit: false }],
    });
    await saveClaim(
      engine,
      { ...claim, known: false, lines: [spend('Diesel')] },
      { submit: false, localPhotos: new Set() },
    );
    await engine.syncOnce();
    const [crossed] = await engine.toCheck();
    expect(crossed).toMatchObject({ status: 'conflict', reason: 'field_newer_on_server' });
    expect(wordsAt(office, claim.id)).toEqual(['Toll']);
    await engine.resolve(crossed?.id ?? '', 'mine');
    await engine.syncOnce();
    expect(await engine.toCheck()).toEqual([]);
    expect(wordsAt(office, claim.id)).toEqual(['Diesel']);
  });
});
