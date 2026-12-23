import logger from '@nozbe/watermelondb/utils/common/logger';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { t } from '../i18n';
import { createSyncEngine, type SyncEngine } from '../sync/engine';
import { withUploads } from '../test/with-uploads';
import type { OutboxModel, PhotoModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { SyncEngineProvider } from '../sync/sync-context';
import { fakeCapture } from '../test/fake-capture';
import {
  attendanceSiteRecord,
  companyRecord,
  ENTITY,
  fakeOffice,
  officeId,
  PERSON,
  projectRecord,
  siteRecord,
  type FakeOffice,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { rupees } from '../capture/capture';
import { draftsKey } from '../capture/draft-people';
import { closeDrafts } from '../capture/drafts';
import { CheckInScreen } from './check-in-screen';
import { ExpensesScreen } from './expenses-screen';

// The Check in and My expenses screens (docs/03-roadmap-appendix/phase4.md §8.5): what the person
// sees and what each press keeps on the phone for the office, on WatermelonDB's LokiJS adapter
// and the office played in memory, with a stand-in for the camera and the position.

logger.silence();
const COLD_START_MS = 20_000;
let n = 0;

/** 100 m north of the fake office's Ajmer office, and 1.1 km. */
const NEAR = { lat: 26.4508, lng: 74.6399, accuracyM: 12 };
const FAR = { lat: 26.4599, lng: 74.6399, accuracyM: 12 };

async function synced(office: FakeOffice): Promise<SyncEngine> {
  office.put('reference', '00000000-0000-7000-8000-000000000002', companyRecord());
  office.put('attendance_sites', officeId(), attendanceSiteRecord());
  n += 1;
  const transport = office.transport(PERSON);
  // F5: the uploader sends the photos beside the engine (`test/with-uploads.ts`).
  const engine = withUploads(
    createSyncEngine(memoryDatabase(`capture-screen-${String(n)}`), transport, {
      owner: PERSON,
      now: office.now,
    }),
    transport.photos,
    { now: office.now },
  );
  await engine.syncOnce();
  return engine;
}

const outbox = (engine: SyncEngine) =>
  engine.database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch();

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const pick = (name: string) => fireEvent.press(screen.getByRole('radio', { name }));

const OTHER_COMPANY = { entityId: 3, brandName: 'Agro Solar Hub' };
const secondCompany = (office: FakeOffice) => {
  office.put('reference', '00000000-0000-7000-8000-000000000003', {
    ...companyRecord(),
    ...OTHER_COMPANY,
  });
};
/** Two jobs of one customer in one village, and their numbers. */
function twoJobs(office: FakeOffice): string[] {
  return ['SS/PRJ/2026-27/0001', 'SS/PRJ/2026-27/0002'].map((projectNo) => {
    const siteId = officeId();
    office.put('customer_sites', siteId, siteRecord(officeId()));
    office.put('projects', officeId(), { ...projectRecord(siteId), projectNo });
    return projectNo;
  });
}
const claims = (engine: SyncEngine, capture = fakeCapture()) => (
  <SyncEngineProvider value={engine}>
    <ExpensesScreen capture={capture} />
  </SyncEngineProvider>
);

describe('the Check in screen', () => {
  it(
    'shows the distance to the office, takes the selfie and keeps the check-in for the office',
    async () => {
      const engine = await synced(fakeOffice());
      const capture = fakeCapture({ position: NEAR });
      await render(
        <SyncEngineProvider value={engine}>
          <CheckInScreen capture={capture} />
        </SyncEngineProvider>,
      );
      expect(
        await screen.findByText(t('checkIn.distance', { metres: 100, place: 'Ajmer office' })),
      ).toBeTruthy();
      expect(screen.queryByText(t('checkIn.forReview'))).toBeNull();
      // Nothing is kept before the photo.
      await fireEvent.press(screen.getByRole('button', { name: t('checkIn.checkIn') }));
      expect(await outbox(engine)).toHaveLength(0);
      await fireEvent.press(screen.getByRole('button', { name: t('checkIn.takeSelfie') }));
      await fireEvent.press(screen.getByRole('button', { name: 'shutter' }));
      expect(await screen.findByText(t('checkIn.selfieTaken'))).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: t('checkIn.checkIn') }));
      expect(await screen.findByText(t('checkIn.doneIn', { time: '10:00 am' }))).toBeTruthy();
      const [row] = await outbox(engine);
      expect(row?.name).toBe('hr.attendance.check_in');
      expect(row?.input).toMatchObject({ entityId: ENTITY, type: 'office_in', geo: NEAR });
      expect(row?.photos).toEqual([row?.input.selfieFileId]);
    },
    COLD_START_MS,
  );

  it('says plainly when a check-in will be marked for review, and still keeps it', async () => {
    const engine = await synced(fakeOffice());
    await render(
      <SyncEngineProvider value={engine}>
        <CheckInScreen capture={fakeCapture({ position: FAR })} />
      </SyncEngineProvider>,
    );
    expect(
      await screen.findByText(t('checkIn.distance', { metres: 1112, place: 'Ajmer office' })),
    ).toBeTruthy();
    expect(screen.getByText(t('checkIn.forReview'))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t('checkIn.takeSelfie') }));
    await fireEvent.press(screen.getByRole('button', { name: 'shutter' }));
    await fireEvent.press(await screen.findByRole('button', { name: t('checkIn.checkOut') }));
    await waitFor(async () => {
      expect((await outbox(engine)).map((r) => r.input.type)).toEqual(['office_out']);
    });
  });

  it('asks for the location when the phone cannot find it', async () => {
    const engine = await synced(fakeOffice());
    await render(
      <SyncEngineProvider value={engine}>
        <CheckInScreen capture={fakeCapture()} />
      </SyncEngineProvider>,
    );
    expect(await screen.findByText(t('checkIn.noPosition'))).toBeTruthy();
  });

  it('keeps a check-in with no place when location is off, and says it will be reviewed', async () => {
    const office = fakeOffice();
    const [no = ''] = twoJobs(office);
    const engine = await synced(office);
    await render(
      <SyncEngineProvider value={engine}>
        <CheckInScreen capture={fakeCapture()} />
      </SyncEngineProvider>,
    );
    expect(await screen.findByText(t('checkIn.withoutPlace'))).toBeTruthy();
    await press(t('checkIn.takeSelfie'));
    await press('shutter');
    await press(t('checkIn.checkIn'));
    expect(await screen.findByText(t('checkIn.doneIn', { time: '10:00 am' }))).toBeTruthy();
    // And at a job's site.
    await pick(t('checkIn.atVisit', { place: `Bhanwar Lal, Kishangarh · ${no}` }));
    await press(t('checkIn.takeSelfie'));
    await press('shutter');
    await press(t('checkIn.checkOut'));
    expect(await screen.findByText(t('checkIn.doneOut', { time: '10:00 am' }))).toBeTruthy();
    const rows = (await outbox(engine)).sort((a, b) => a.seq - b.seq);
    expect(rows.map((r) => r.input.type)).toEqual(['office_in', 'site_out']);
    for (const row of rows) expect(row.input).not.toHaveProperty('geo');
    const photos = await engine.database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();
    expect(photos.map((p) => p.position)).toEqual([null, null]);
  });

  it('sends the place of the press, never the one the screen opened with', async () => {
    const engine = await synced(fakeOffice());
    const phone = {
      position: NEAR as typeof NEAR | undefined,
      now: new Date(Date.UTC(2026, 10, 28, 4)),
    };
    await render(
      <SyncEngineProvider value={engine}>
        <CheckInScreen capture={fakeCapture(phone)} />
      </SyncEngineProvider>,
    );
    await screen.findByText(t('checkIn.distance', { metres: 100, place: 'Ajmer office' }));
    const checkInLater = async (position: typeof NEAR | undefined) => {
      Object.assign(phone, { position, now: new Date(phone.now.getTime() + 60 * 60_000) });
      const before = (await outbox(engine)).length;
      await press(t('checkIn.takeSelfie'));
      await press('shutter');
      await press(t('checkIn.checkIn'));
      await waitFor(async () => {
        expect(await outbox(engine)).toHaveLength(before + 1);
      });
      return (await outbox(engine)).sort((a, b) => a.seq - b.seq).at(-1)?.input;
    };
    expect(await checkInLater(FAR)).toMatchObject({ geo: FAR });
    expect(
      await screen.findByText(t('checkIn.distance', { metres: 1112, place: 'Ajmer office' })),
    ).toBeTruthy();
    // Location turned off since: no place, not the last one known.
    expect(await checkInLater(undefined)).not.toHaveProperty('geo');
  });

  it('finds the place again when the person comes back to the screen', async () => {
    const engine = await synced(fakeOffice());
    const phone = { position: NEAR };
    const capture = fakeCapture(phone);
    const checkIn = (shown: boolean) => (
      <SyncEngineProvider value={engine}>
        <CheckInScreen capture={capture} shown={shown} />
      </SyncEngineProvider>
    );
    const view = await render(checkIn(true));
    await screen.findByText(t('checkIn.distance', { metres: 100, place: 'Ajmer office' }));
    await view.rerender(checkIn(false));
    phone.position = FAR;
    await view.rerender(checkIn(true));
    expect(
      await screen.findByText(t('checkIn.distance', { metres: 1112, place: 'Ajmer office' })),
    ).toBeTruthy();
  });

  it('tells two jobs of one customer apart by their numbers', async () => {
    const office = fakeOffice();
    const jobs = twoJobs(office);
    const engine = await synced(office);
    await render(
      <SyncEngineProvider value={engine}>
        <CheckInScreen capture={fakeCapture()} />
      </SyncEngineProvider>,
    );
    for (const no of jobs) {
      expect(await screen.findByRole('radio', { name: new RegExp(no) })).toBeTruthy();
    }
  });
});

describe('the My expenses screen', () => {
  it(
    'refuses to send a claim without a receipt, then keeps the claim and its photo for the office',
    async () => {
      const engine = await synced(fakeOffice());
      await render(
        <SyncEngineProvider value={engine}>
          <ExpensesScreen capture={fakeCapture()} />
        </SyncEngineProvider>,
      );
      expect(await screen.findByText(t('expenses.emptyTitle'))).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: t('expenses.newClaim') }));
      await fireEvent.changeText(screen.getByLabelText(t('expenses.amount')), '640.5');
      await fireEvent.changeText(screen.getByLabelText(t('expenses.description')), 'Diesel');
      await fireEvent.press(screen.getByRole('radio', { name: t('expenses.categories.fuel') }));
      await fireEvent.press(screen.getByRole('button', { name: t('expenses.send') }));
      expect(await screen.findByText(t('expenses.problems.receiptMissing'))).toBeTruthy();
      expect(await outbox(engine)).toHaveLength(0);

      await fireEvent.press(screen.getByRole('button', { name: t('expenses.addReceipt') }));
      await fireEvent.press(screen.getByRole('button', { name: 'shutter' }));
      expect(await screen.findByText(t('expenses.receiptAdded'))).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: t('expenses.send') }));
      expect(await screen.findByText(t('expenses.sent'))).toBeTruthy();
      const rows = await outbox(engine);
      expect(rows.map((r) => r.name)).toEqual([
        'finance.expense.claim.create',
        'finance.expense.claim.submit',
      ]);
      const lines = rows[0]?.input.lines as Record<string, unknown>[];
      expect(lines[0]).toMatchObject({ category: 'fuel', amount: '640.50', projectId: null });
      expect(rows[0]?.photos).toEqual([lines[0]?.receiptFileId]);
    },
    COLD_START_MS,
  );

  it('lists each claim with its state, and opens only a draft', async () => {
    const office = fakeOffice();
    const claim = (state: string, total: string) => ({
      entityId: ENTITY,
      state,
      total,
      submittedAt: state === 'draft' ? null : '2026-11-27T06:00:00.000Z',
      rejectionReason: null,
      createdAt: '2026-11-27T05:00:00.000Z',
      lines: [],
    });
    office.put('expense_claims', officeId(), claim('submitted', '340.50'));
    office.put('expense_claims', officeId(), claim('draft', '0.00'));
    const engine = await synced(office);
    await render(
      <SyncEngineProvider value={engine}>
        <ExpensesScreen capture={fakeCapture()} />
      </SyncEngineProvider>,
    );
    expect(await screen.findByText(t('expenses.states.submitted'))).toBeTruthy();
    expect(screen.getByText(t('expenses.states.draft'))).toBeTruthy();
    const draftRow = t('expenses.claimRow', { day: '2026-11-27', total: '0.00', count: 0 });
    await fireEvent.press(screen.getByText(draftRow));
    expect(await screen.findByText(t('expenses.claimTitle'))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t('expenses.saveDraft') }));
    await waitFor(async () => {
      expect((await outbox(engine)).map((r) => r.name)).toEqual(['finance.expense.claim.update']);
    });
  });

  it('writes a total with lakh commas', async () => {
    expect(
      ['7.50', '340.50', '1000.00', '24750.05', '124750.00', '12345678.90'].map(rupees),
    ).toEqual(['7.50', '340.50', '1,000.00', '24,750.05', '1,24,750.00', '1,23,45,678.90']);
    const office = fakeOffice();
    office.put('expense_claims', officeId(), {
      entityId: ENTITY,
      state: 'submitted',
      total: '124750.00',
      submittedAt: '2026-11-27T06:00:00.000Z',
      rejectionReason: null,
      createdAt: '2026-11-27T05:00:00.000Z',
      lines: [],
    });
    await render(claims(await synced(office)));
    expect(await screen.findByText(/₹1,24,750\.00/)).toBeTruthy();
  });

  it('asks before a claim that is not saved is left, and keeps its receipts until then', async () => {
    const engine = await synced(fakeOffice());
    await render(claims(engine));
    await screen.findByText(t('expenses.emptyTitle'));
    // Nothing typed: nothing to ask.
    await press(t('expenses.newClaim'));
    await press(t('expenses.close'));
    expect(screen.queryByText(t('expenses.leaveUnsaved'))).toBeNull();
    await press(t('expenses.newClaim'));
    await fireEvent.changeText(screen.getByLabelText(t('expenses.amount')), '640');
    await fireEvent.changeText(screen.getByLabelText(t('expenses.description')), 'Diesel');
    await press(t('expenses.addReceipt'));
    await press('shutter');
    await screen.findByText(t('expenses.receiptAdded'));
    await press(t('expenses.close'));
    expect(screen.getByText(t('expenses.leaveUnsaved'))).toBeTruthy();
    await press(t('expenses.stay'));
    expect(screen.queryByText(t('expenses.leaveUnsaved'))).toBeNull();
    expect(screen.getByLabelText(t('expenses.amount')).props.value).toBe('640');
    expect(screen.getByText(t('expenses.receiptAdded'))).toBeTruthy();
    // Saved, it can be left; changed since, it asks again, and goes only on the person's word.
    await press(t('expenses.saveDraft'));
    await screen.findByText(t('expenses.savedDraft'));
    await fireEvent.changeText(screen.getByLabelText(t('expenses.amount')), '700');
    await press(t('expenses.close'));
    await press(t('expenses.leave'));
    expect(await screen.findByText(t('expenses.title'))).toBeTruthy();
    const rows = await outbox(engine);
    expect(rows.map((r) => r.name)).toEqual(['finance.expense.claim.create']);
    expect(rows[0]?.input.lines).toMatchObject([{ amount: '640.00' }]);
    expect(rows[0]?.photos).toHaveLength(1);
  });

  it('has the claim being filled there again after a lock, its receipt with it', async () => {
    const engine = await synced(fakeOffice());
    const first = await render(claims(engine));
    await screen.findByText(t('expenses.emptyTitle'));
    await press(t('expenses.newClaim'));
    await fireEvent.changeText(screen.getByLabelText(t('expenses.amount')), '640');
    await fireEvent.changeText(screen.getByLabelText(t('expenses.description')), 'Diesel');
    await press(t('expenses.addReceipt'));
    await press('shutter');
    await screen.findByText(t('expenses.receiptAdded'));
    await waitFor(async () => {
      const kept = await engine.database.localStorage.get(draftsKey(PERSON));
      expect(JSON.stringify(kept)).toMatch(/"receiptFileId":"/);
    });
    await first.unmount();
    closeDrafts(engine.database);
    await render(claims(engine));
    expect(await screen.findByDisplayValue('640')).toBeTruthy();
    await press(t('expenses.send'));
    expect(await screen.findByText(t('expenses.sent'))).toBeTruthy();
    const create = (await outbox(engine)).find((r) => r.name === 'finance.expense.claim.create');
    // The receipt is still known as a photo of this phone, which the claim waits for.
    expect(create?.photos).toHaveLength(1);
    expect(await engine.database.localStorage.get(draftsKey(PERSON))).toEqual({});
  });

  it('names the company of a claim, and never files it before a person of several has chosen', async () => {
    const one = await render(claims(await synced(fakeOffice())));
    await screen.findByText(t('expenses.emptyTitle'));
    await press(t('expenses.newClaim'));
    expect(screen.getByText(t('expenses.company', { company: 'Shakti Motor Pumps' }))).toBeTruthy();
    await one.unmount();

    const office = fakeOffice();
    secondCompany(office);
    const [no = ''] = twoJobs(office);
    const engine = await synced(office);
    await render(claims(engine));
    await screen.findByText(t('expenses.emptyTitle'));
    await press(t('expenses.newClaim'));
    expect(screen.getByText(t('expenses.whichCompany'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('expenses.send') })).toBeNull();
    // A job of the first company does not go along to the second.
    await pick('Shakti Motor Pumps');
    await fireEvent.changeText(screen.getByLabelText(t('expenses.amount')), '640');
    await fireEvent.changeText(screen.getByLabelText(t('expenses.description')), 'Diesel');
    await pick(`Bhanwar Lal, Kishangarh · ${no}`);
    await pick(OTHER_COMPANY.brandName);
    expect(screen.getByLabelText(t('expenses.amount')).props.value).toBe('640');
    expect(screen.queryByRole('radio', { name: new RegExp(no) })).toBeNull();
    // Its receipt is filed under the company chosen, which then stays.
    await press(t('expenses.addReceipt'));
    await press('shutter');
    await screen.findByText(t('expenses.receiptAdded'));
    expect(screen.queryByRole('radio', { name: 'Shakti Motor Pumps' })).toBeNull();
    expect(screen.getByText(t('expenses.companyKept'))).toBeTruthy();
    await press(t('expenses.send'));
    await screen.findByText(t('expenses.sent'));
    const create = (await outbox(engine)).find((r) => r.name === 'finance.expense.claim.create');
    expect(create?.input).toMatchObject({
      entityId: OTHER_COMPANY.entityId,
      lines: [{ projectId: null, amount: '640.00' }],
    });
    const photos = await engine.database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();
    expect(photos.map((p) => p.entityId)).toEqual([OTHER_COMPANY.entityId]);
  });

  it('tells two jobs of one customer apart in a claim', async () => {
    const office = fakeOffice();
    const jobs = twoJobs(office);
    await render(claims(await synced(office)));
    await screen.findByText(t('expenses.emptyTitle'));
    await press(t('expenses.newClaim'));
    for (const no of jobs) {
      expect(screen.getByRole('radio', { name: new RegExp(no) })).toBeTruthy();
    }
  });
});
