import logger from '@nozbe/watermelondb/utils/common/logger';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { t } from '../i18n';
import { createSyncEngine, type SyncEngine } from '../sync/engine';
import { withUploads } from '../test/with-uploads';
import type { OutboxModel } from '../sync/models';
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
  type FakeOffice,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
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
    createSyncEngine(memoryDatabase(`capture-screen-${String(n)}`), transport, { now: office.now }),
    transport.photos,
    { now: office.now },
  );
  await engine.syncOnce();
  return engine;
}

const outbox = (engine: SyncEngine) =>
  engine.database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch();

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
});
