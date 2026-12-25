import logger from '@nozbe/watermelondb/utils/common/logger';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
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
  slotRecord,
  stepRecord,
  type FakeOffice,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { rupees } from '../capture/capture';
import { draftsKey } from '../capture/draft-people';
import { closeDrafts } from '../capture/drafts';
import { dayOf } from '../dates';
import { CheckInScreen } from './check-in-screen';
import { ExpensesScreen } from './expenses-screen';

// The Check in and Claims screens (docs/03-roadmap-appendix/phase4.md §8.5): what the person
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
const claims = (engine: SyncEngine, capture = fakeCapture(), shown = true) => (
  <SyncEngineProvider value={engine}>
    <ExpensesScreen capture={capture} shown={shown} />
  </SyncEngineProvider>
);
const checkIn = (engine: SyncEngine, capture = fakeCapture(), shown = true) => (
  <SyncEngineProvider value={engine}>
    <CheckInScreen capture={capture} shown={shown} />
  </SyncEngineProvider>
);
const inputs = async (engine: SyncEngine) =>
  (await outbox(engine)).sort((a, b) => a.seq - b.seq).map((r) => r.input);
/** A visit to a job in a village, at an hour of the day the tests stand in. */
function visitAt(office: FakeOffice, village: string, startsAt: string, projectNo: string) {
  const [siteId, projectId, stepId] = [officeId(), officeId(), officeId()];
  office.put('customer_sites', siteId, siteRecord(officeId()));
  office.put('projects', projectId, { ...projectRecord(siteId), village, projectNo });
  office.put('project_milestones', stepId, stepRecord(projectId, 1, 'install'));
  office.put('schedule_slots', officeId(), slotRecord(projectId, stepId, startsAt));
  return projectId;
}
/** The phone hears from the office while the screen shows. */
const hears = (engine: SyncEngine, office: FakeOffice) =>
  act(async () => {
    office.advance(1000);
    await engine.syncOnce();
  });
const event = (type: string, occurredAt: string, projectId: string | null = null) => ({
  entityId: ENTITY,
  type,
  occurredAt,
  attendanceSiteId: null,
  projectId,
  siteId: projectId === null ? null : officeId(),
});

describe('the Check in screen', () => {
  it(
    'says how far the office is, and the shutter checks the person in',
    async () => {
      const engine = await synced(fakeOffice());
      await render(checkIn(engine, fakeCapture({ position: NEAR })));
      expect(
        await screen.findByText(
          t('checkIn.distance', {
            away: t('checkIn.metres', { count: 100 }),
            place: 'Ajmer office',
          }),
        ),
      ).toBeTruthy();
      expect(screen.getByText(t('checkIn.notYet'))).toBeTruthy();
      expect(screen.queryByText(t('checkIn.forReview'))).toBeNull();
      await press(t('checkIn.takePhoto'));
      expect(await outbox(engine)).toHaveLength(0);
      await press('shutter');
      expect(await screen.findByText(t('checkIn.inTitle'))).toBeTruthy();
      expect(
        screen.getByText(t('checkIn.since', { place: t('checkIn.theOffice'), hour: '10:00' })),
      ).toBeTruthy();
      await waitFor(async () => {
        expect(await outbox(engine)).toHaveLength(1);
      });
      const [row] = await outbox(engine);
      expect(row?.name).toBe('hr.attendance.check_in');
      expect(row?.input).toMatchObject({ entityId: ENTITY, type: 'office_in', geo: NEAR });
      expect(row?.photos).toEqual([row?.input.selfieFileId]);
      expect(screen.getByText(t('checkIn.waits'))).toBeTruthy();
    },
    COLD_START_MS,
  );

  it('checks out of where the person is, only once they have said so', async () => {
    const office = fakeOffice();
    const bagru = visitAt(office, 'Bagru', '2026-11-28T05:00:00.000Z', 'SS/PRJ/2026-27/0001');
    visitAt(office, 'Dudu', '2026-11-28T07:00:00.000Z', 'SS/PRJ/2026-27/0002');
    office.put(
      'attendance_events',
      officeId(),
      event('site_in', '2026-11-28T03:42:00.000Z', bagru),
    );
    office.put('attendance_events', officeId(), event('office_in', '2026-11-27T03:35:00.000Z'));
    office.put('attendance_events', officeId(), event('office_out', '2026-11-27T12:18:00.000Z'));
    const engine = await synced(office);
    await render(checkIn(engine, fakeCapture({ position: NEAR })));
    expect(
      await screen.findByText(t('checkIn.since', { place: 'Bagru', hour: '09:12' })),
    ).toBeTruthy();
    // The next place, and yesterday's two.
    expect(screen.getByText(t('checkIn.next', { place: 'Dudu' }))).toBeTruthy();
    const words = t('checkIn.outAt', { place: t('checkIn.theOffice') });
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.getByText('17:48')).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('checkIn.takePhoto') })).toBeNull();

    await press(t('checkIn.checkOut'));
    const visits = ['Bagru at 10:30', 'Dudu at 12:30'].join(', ');
    expect(
      screen.getByText(t('checkIn.askOutLeft', { hour: '10:00', count: 2, visits })),
    ).toBeTruthy();
    await press(t('checkIn.askOutNo'));
    expect(screen.queryByText(t('checkIn.askOut'))).toBeNull();
    await press(t('checkIn.checkOut'));
    await press(t('checkIn.askOutYes'));
    await press('shutter');
    expect(await screen.findByText(t('checkIn.outSince', { hour: '10:00' }))).toBeTruthy();
    await waitFor(async () => {
      expect(await inputs(engine)).toMatchObject([{ type: 'site_out', projectId: bagru }]);
    });
    // Today's two stand under the way in, which is open again.
    expect(screen.getByText(t('checkIn.inAt', { place: 'Bagru' }))).toBeTruthy();
    expect(screen.getByRole('button', { name: t('checkIn.takePhoto') })).toBeTruthy();
  });

  it('has the next visit chosen, before the office and the other jobs, and checks in at a second place', async () => {
    const office = fakeOffice();
    const bagru = visitAt(office, 'Bagru', '2026-11-28T05:00:00.000Z', 'SS/PRJ/2026-27/0001');
    const dudu = visitAt(office, 'Dudu', '2026-11-28T07:00:00.000Z', 'SS/PRJ/2026-27/0002');
    for (let i = 3; i < 8; i += 1) {
      const siteId = officeId();
      office.put('customer_sites', siteId, siteRecord(officeId()));
      const projectNo = `SS/PRJ/2026-27/000${String(i)}`;
      office.put('projects', officeId(), { ...projectRecord(siteId), projectNo });
    }
    const engine = await synced(office);
    await render(checkIn(engine));
    await screen.findByText(t('checkIn.where'));
    const names = () =>
      screen.getAllByRole('radio').map((r) => String(r.props.accessibilityLabel).split(',')[1]);
    expect(names()).toEqual([' Bagru', ' Dudu', ' Shakti Motor Pumps']);
    const chosen = () =>
      String(screen.getByRole('radio', { selected: true }).props.accessibilityLabel);
    expect(chosen()).toMatch(/Bagru.*10:30/);
    // Many other jobs are one press away, not a long way over the button.
    await press(t('checkIn.moreJobs', { count: 5 }));
    expect(names()).toHaveLength(8);
    await press(t('checkIn.takePhoto'));
    await press('shutter');
    await screen.findByText(t('checkIn.inTitle'));
    await waitFor(async () => {
      expect(await outbox(engine)).toHaveLength(1);
    });
    await press(t('checkIn.again'));
    expect(chosen()).toMatch(/Dudu.*12:30/);
    await press(t('checkIn.takePhoto'));
    await press('shutter');
    expect(
      await screen.findByText(t('checkIn.since', { place: 'Dudu', hour: '10:00' })),
    ).toBeTruthy();
    await waitFor(async () => {
      expect((await inputs(engine)).map((i) => [i.type, i.projectId])).toEqual([
        ['site_in', bagru],
        ['site_in', dudu],
      ]);
    });
  });

  it('is in from the shutter on, while the phone still looks for the place', async () => {
    const engine = await synced(fakeOffice());
    const looking: ((fix: undefined) => void)[] = [];
    const capture = fakeCapture();
    capture.position = () =>
      new Promise((resolve) => {
        looking.push(resolve);
      });
    const first = await render(checkIn(engine, capture));
    expect(await screen.findByText(t('checkIn.locating'))).toBeTruthy();
    await press(t('checkIn.takePhoto'));
    await press('shutter');
    expect(await screen.findByText(t('checkIn.inTitle'))).toBeTruthy();
    expect(await outbox(engine)).toHaveLength(0);
    // The app is locked meanwhile, and opened again: the person is still in.
    await first.unmount();
    await render(checkIn(engine, capture));
    expect(await screen.findByText(t('checkIn.inTitle'))).toBeTruthy();
    for (const found of looking) found(undefined);
    await waitFor(async () => {
      expect(await outbox(engine)).toHaveLength(1);
    });
  });

  it('says plainly when the office will look at a check-in, and still keeps it', async () => {
    const engine = await synced(fakeOffice());
    await render(checkIn(engine, fakeCapture({ position: FAR })));
    expect(
      await screen.findByText(
        t('checkIn.distance', {
          away: t('checkIn.kilometres', { count: '1.1' }),
          place: 'Ajmer office',
        }),
      ),
    ).toBeTruthy();
    expect(screen.getByText(t('checkIn.forReview'))).toBeTruthy();
    await press(t('checkIn.takePhoto'));
    await press('shutter');
    await waitFor(async () => {
      expect(await inputs(engine)).toMatchObject([{ type: 'office_in', geo: FAR }]);
    });
  });

  it('keeps a check-in with no place when location is off, and offers to look again', async () => {
    const office = fakeOffice();
    const [no = ''] = twoJobs(office);
    const engine = await synced(office);
    await render(checkIn(engine));
    expect(await screen.findByText(t('checkIn.noPosition'))).toBeTruthy();
    expect(screen.getByText(new RegExp(t('checkIn.withoutPlace')))).toBeTruthy();
    expect(screen.getByRole('button', { name: t('checkIn.tryAgain') })).toBeTruthy();
    // At a job's site, then out of it.
    await fireEvent.press(screen.getByRole('radio', { name: new RegExp(no) }));
    await press(t('checkIn.takePhoto'));
    await press('shutter');
    await screen.findByText(t('checkIn.inTitle'));
    await waitFor(async () => {
      expect(await outbox(engine)).toHaveLength(1);
    });
    await press(t('checkIn.checkOut'));
    expect(screen.getByText(t('checkIn.askOutWhy', { hour: '10:00' }))).toBeTruthy();
    await press(t('checkIn.askOutYes'));
    await press('shutter');
    await waitFor(async () => {
      expect((await inputs(engine)).map((i) => i.type)).toEqual(['site_in', 'site_out']);
    });
    for (const input of await inputs(engine)) expect(input).not.toHaveProperty('geo');
    const photos = await engine.database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();
    expect(photos.map((p) => p.position)).toEqual([null, null]);
  });

  it('sends the place of the press, never the one the screen opened with', async () => {
    const engine = await synced(fakeOffice());
    const phone = {
      position: NEAR as typeof NEAR | undefined,
      now: new Date(Date.UTC(2026, 10, 28, 4)),
    };
    await render(checkIn(engine, fakeCapture(phone)));
    await screen.findByText(/^100 m/);
    const later = async (position: typeof NEAR | undefined, start: string) => {
      Object.assign(phone, { position, now: new Date(phone.now.getTime() + 60 * 60_000) });
      const before = (await outbox(engine)).length;
      await press(start);
      if (start === t('checkIn.checkOut')) await press(t('checkIn.askOutYes'));
      await press('shutter');
      await waitFor(async () => {
        expect(await outbox(engine)).toHaveLength(before + 1);
      });
      return (await inputs(engine)).at(-1);
    };
    expect(await later(FAR, t('checkIn.takePhoto'))).toMatchObject({ geo: FAR });
    await screen.findByText(t('checkIn.inTitle'));
    // Location turned off since: no place, not the last one known.
    expect(await later(undefined, t('checkIn.checkOut'))).not.toHaveProperty('geo');
  });

  it('finds the place again when the person comes back to the screen', async () => {
    const engine = await synced(fakeOffice());
    const phone = { position: NEAR };
    const capture = fakeCapture(phone);
    const view = await render(checkIn(engine, capture));
    await screen.findByText(/^100 m/);
    await view.rerender(checkIn(engine, capture, false));
    phone.position = FAR;
    await view.rerender(checkIn(engine, capture));
    expect(await screen.findByText(/^1\.1 km/)).toBeTruthy();
  });

  it('closes the camera when another page opens over it', async () => {
    const engine = await synced(fakeOffice());
    const view = await render(checkIn(engine));
    await screen.findByText(t('checkIn.where'));
    await press(t('checkIn.takePhoto'));
    await view.rerender(checkIn(engine, fakeCapture(), false));
    await view.rerender(checkIn(engine));
    expect(await screen.findByText(t('checkIn.where'))).toBeTruthy();
    expect(await outbox(engine)).toHaveLength(0);
  });

  it('asks a person of two companies which office they are at', async () => {
    const office = fakeOffice();
    secondCompany(office);
    const engine = await synced(office);
    await render(checkIn(engine));
    await screen.findByText(t('checkIn.where'));
    await pick('Ajmer office, Shakti Motor Pumps');
    await pick(`${t('checkIn.atOffice')}, ${OTHER_COMPANY.brandName}`);
    await press(t('checkIn.takePhoto'));
    await press('shutter');
    await waitFor(async () => {
      expect(await inputs(engine)).toMatchObject([
        { type: 'office_in', entityId: OTHER_COMPANY.entityId },
      ]);
    });
  });

  it('says so when the phone could not keep it, and lets the person take the photo again', async () => {
    const engine = await synced(fakeOffice());
    const full = { ...engine, addPhoto: () => Promise.reject(new Error('full')) };
    await render(checkIn(full));
    await screen.findByText(t('checkIn.where'));
    await press(t('checkIn.takePhoto'));
    await press('shutter');
    expect(await screen.findByText(t('drafts.notDone'))).toBeTruthy();
    expect(screen.getByRole('button', { name: t('checkIn.takePhoto') })).toBeTruthy();
    expect(await outbox(engine)).toHaveLength(0);
  });

  it('tells two jobs of one customer apart by their numbers', async () => {
    const office = fakeOffice();
    const jobs = twoJobs(office);
    await render(checkIn(await synced(office)));
    for (const no of jobs) {
      expect(await screen.findByRole('radio', { name: new RegExp(no) })).toBeTruthy();
    }
  });
});

const TODAY = dayOf('2026-11-28T04:30:00.000Z');
const amount = (n: string) => t('expenses.rupees', { amount: n });
/** Opens the claim begun today from the list. */
const openToday = async () => {
  await fireEvent.press(await screen.findByRole('button', { name: new RegExp(`^${TODAY}`) }));
};
const fill = async (rupeesTyped: string, what: string) => {
  await fireEvent.changeText(await screen.findByLabelText(t('expenses.amount')), rupeesTyped);
  await fireEvent.changeText(screen.getByLabelText(t('expenses.description')), what);
};
const photograph = async () => {
  await press(t('expenses.photograph'));
  await press('shutter');
  await screen.findByText(t('expenses.receiptPhoto'));
};

describe('the Claims screen', () => {
  it(
    'says what is missing before a claim is sent, then keeps it and its photo for the office',
    async () => {
      const engine = await synced(fakeOffice());
      await render(claims(engine));
      expect(await screen.findByText(t('expenses.emptyTitle'))).toBeTruthy();
      await press(t('expenses.newClaim'));
      // Its first spend, at once; saved with nothing in it, it says what each box needs.
      await press(t('expenses.saveSpend'));
      expect(screen.getByText(t('expenses.wrong.amount'))).toBeTruthy();
      expect(screen.getByText(t('expenses.wrong.category'))).toBeTruthy();
      await fill('640.5', 'Diesel');
      await pick(t('expenses.categories.fuel'));
      expect(screen.queryByText(t('expenses.wrong.amount'))).toBeNull();
      await press(t('expenses.saveSpend'));
      expect(await screen.findByText(t('expenses.receiptsLeft', { count: 1 }))).toBeTruthy();
      expect(screen.getByText(t('expenses.addTo', { spends: '“Fuel”' }))).toBeTruthy();
      await press(t('expenses.send'));
      expect(await screen.findByText(t('expenses.problems.receiptMissing'))).toBeTruthy();
      expect(await outbox(engine)).toHaveLength(0);

      await fireEvent.press(screen.getByRole('button', { name: /^Fuel/ }));
      await photograph();
      await press(t('expenses.saveSpend'));
      await press(t('expenses.send'));
      expect(await screen.findByText(t('expenses.sent'))).toBeTruthy();
      const rows = (await outbox(engine)).sort((a, b) => a.seq - b.seq);
      expect(rows.map((r) => r.name)).toEqual([
        'finance.expense.claim.create',
        'finance.expense.claim.submit',
      ]);
      const lines = rows[0]?.input.lines as Record<string, unknown>[];
      expect(lines).toEqual([
        expect.objectContaining({
          category: 'fuel',
          amount: '640.50',
          spentOn: '2026-11-28',
          projectId: null,
        }),
      ]);
      expect(rows[0]?.photos).toEqual([lines[0]?.receiptFileId]);
      expect(await screen.findByText(t('expenses.unsent.toSend'))).toBeTruthy();
    },
    COLD_START_MS,
  );

  const record = (state: string, total: string, extra: Record<string, unknown> = {}) => ({
    entityId: ENTITY,
    state,
    total,
    submittedAt: state === 'draft' ? null : '2026-11-27T06:00:00.000Z',
    rejectionReason: null,
    createdAt: '2026-11-27T05:00:00.000Z',
    lines: [
      {
        id: officeId(),
        category: 'food',
        spentOn: '2026-11-26',
        amount: total,
        description: 'Lunch for two',
        receiptFileId: officeId(),
        projectId: null,
        overLimit: false,
      },
    ],
    ...extra,
  });

  it('gives the day of a claim a line that no long label shares', async () => {
    const office = fakeOffice();
    office.put('expense_claims', officeId(), record('manager_approved', '1000.00'));
    await render(claims(await synced(office)));
    const label = t('expenses.states.manager_approved');
    expect(await screen.findByText(label)).toBeTruthy();
    // The nearest part of the page that holds both the day and the amount holds nothing longer.
    let line = screen.getByText(/^27-/).parent;
    while (line !== null && within(line).queryByText(amount('1,000.00')) === null) {
      line = line.parent;
    }
    if (line === null) throw new Error('the day and the amount share no line');
    expect(within(line).queryByText(label)).toBeNull();
  });

  it('lists each claim with where it stands and what is to come back, and opens only a draft', async () => {
    const office = fakeOffice();
    office.put('expense_claims', officeId(), record('submitted', '124340.50'));
    office.put('expense_claims', officeId(), record('approved', '1000.00'));
    office.put('expense_claims', officeId(), record('reimbursed', '75.00'));
    const why = 'The bill is not readable.';
    office.put(
      'expense_claims',
      officeId(),
      record('rejected', '540.00', { rejectionReason: why }),
    );
    const draft = officeId();
    office.put('expense_claims', draft, record('draft', '80.00'));
    const engine = await synced(office);
    await render(claims(engine));
    expect(await screen.findByText(t('expenses.states.submitted'))).toBeTruthy();
    expect(screen.getByText(t('expenses.states.rejected'))).toBeTruthy();
    expect(screen.getByText(t('expenses.turnedDownWhy', { reason: why }))).toBeTruthy();
    // The draft, the one paid back and the one turned down are no part of the sum.
    expect(screen.getByText(amount('1,25,340.50'))).toBeTruthy();
    const parts = [
      t('expenses.owedApproved', { amount: '1,000.00' }),
      t('expenses.owedWaiting', { amount: '1,24,340.50' }),
    ].join(', ');
    expect(screen.getByText(t('expenses.owedFrom', { parts }))).toBeTruthy();
    const rows = screen.getAllByRole('button', { name: /27-/ });
    expect(rows).toHaveLength(1);
    for (const row of rows) await fireEvent.press(row);
    expect(
      await screen.findByText(t('expenses.claimOf', { day: dayOf('2026-11-27') })),
    ).toBeTruthy();
    // Read and left as it is, nothing is sent; changed and left, the change goes.
    await press(t('expenses.backToAll'));
    await screen.findByText(t('expenses.title'));
    expect(await outbox(engine)).toHaveLength(0);
    await fireEvent.press(await screen.findByRole('button', { name: /27-/ }));
    await fireEvent.press(await screen.findByRole('button', { name: /^Food/ }));
    expect(screen.getByLabelText(t('expenses.spentOn')).props.value).toBe('26-11-2026');
    await fill('95', 'Lunch for three');
    await press(t('expenses.saveSpend'));
    await press(t('expenses.backToAll'));
    await waitFor(async () => {
      expect((await outbox(engine)).map((r) => r.name)).toEqual(['finance.expense.claim.update']);
    });
    expect(await inputs(engine)).toMatchObject([
      { id: draft, lines: [{ amount: '95.00', spentOn: '2026-11-26' }] },
    ]);
  });

  it('writes a total with lakh commas', () => {
    expect(
      ['7.50', '340.50', '1000.00', '24750.05', '124750.00', '12345678.90'].map(rupees),
    ).toEqual(['7.50', '340.50', '1,000.00', '24,750.05', '1,24,750.00', '1,23,45,678.90']);
  });

  it('hands a claim over as the person leaves it, once each spend is complete, and never twice', async () => {
    const engine = await synced(fakeOffice());
    const view = await render(claims(engine));
    await screen.findByText(t('expenses.emptyTitle'));
    // Opened and left with nothing typed: nothing is kept of it.
    await press(t('expenses.newClaim'));
    await press(t('expenses.backToClaim'));
    await press(t('expenses.backToAll'));
    expect(await screen.findByText(t('expenses.emptyTitle'))).toBeTruthy();

    await press(t('expenses.newClaim'));
    await fill('640', '');
    await photograph();
    await press(t('expenses.backToClaim'));
    await press(t('expenses.backToAll'));
    expect(await screen.findByText(t('expenses.unsent.onPhone'))).toBeTruthy();
    expect(await outbox(engine)).toHaveLength(0);

    await openToday();
    await fireEvent.press(await screen.findByRole('button', { name: /^Spend 1/ }));
    // As it was typed, its photo with it.
    expect(screen.getByLabelText(t('expenses.amount')).props.value).toBe('640');
    expect(screen.getByText(t('expenses.receiptPhoto'))).toBeTruthy();
    await pick(t('expenses.categories.fuel'));
    await fill('640', 'Diesel');
    // Another place of the app is opened, and the screen goes: handed over once.
    await view.rerender(claims(engine, fakeCapture(), false));
    await view.unmount();
    await waitFor(async () => {
      expect((await outbox(engine)).map((r) => r.name)).toEqual(['finance.expense.claim.create']);
      expect(await engine.database.localStorage.get(draftsKey(PERSON))).toEqual({});
    });
    const [create] = await outbox(engine);
    expect(create?.photos).toHaveLength(1);
    await render(claims(engine));
    expect(await screen.findByText(t('expenses.states.draft'))).toBeTruthy();
    // Opened again before it has gone, it is as it was handed over, and is sent with its photo.
    await openToday();
    expect(await screen.findByRole('button', { name: /^Fuel.*640\.00$/ })).toBeTruthy();
    await press(t('expenses.send'));
    await screen.findByText(t('expenses.sent'));
    const rows = (await outbox(engine)).sort((a, b) => a.seq - b.seq);
    expect(rows.map((r) => r.name)).toEqual([
      'finance.expense.claim.create',
      'finance.expense.claim.update',
      'finance.expense.claim.submit',
    ]);
    expect(rows[1]?.photos).toEqual(create?.photos);
  });

  it('keeps two claims at once, each as it was typed, through a lock', async () => {
    const engine = await synced(fakeOffice());
    const first = await render(claims(engine));
    await screen.findByText(t('expenses.emptyTitle'));
    for (const typed of ['640', '1,240']) {
      await press(t('expenses.newClaim'));
      await fill(typed, '');
      await press(t('expenses.backToClaim'));
      await press(t('expenses.backToAll'));
      await screen.findByText(t('expenses.owed'));
    }
    expect(screen.getAllByText(t('expenses.unsent.onPhone'))).toHaveLength(2);
    await waitFor(async () => {
      const kept = await engine.database.localStorage.get(draftsKey(PERSON));
      expect(JSON.stringify(kept)).toMatch(/"640".*"1,240"/);
    });
    await first.unmount();
    closeDrafts(engine.database);
    await render(claims(engine));
    expect(await screen.findByText(amount('640.00'))).toBeTruthy();
    expect(screen.getByText(amount('1,240.00'))).toBeTruthy();
  });

  it('asks before a spend is removed, and takes its photo off the phone with it', async () => {
    const engine = await synced(fakeOffice());
    await render(claims(engine));
    await screen.findByText(t('expenses.emptyTitle'));
    await press(t('expenses.newClaim'));
    await fill('2860', '12 pipe clamps');
    await photograph();
    const ask = async (answer: string) => {
      await press(t('expenses.moreForSpend'));
      await press(t('expenses.removeLine'));
      expect(
        screen.getByText(
          t('expenses.askRemoveWhy', { amount: '2,860.00', what: '12 pipe clamps' }),
        ),
      ).toBeTruthy();
      await press(answer);
    };
    await ask(t('expenses.removeNo'));
    expect(screen.getByLabelText(t('expenses.amount')).props.value).toBe('2860');
    await ask(t('expenses.removeYes'));
    expect(await screen.findByText(t('expenses.noLines'))).toBeTruthy();
    await waitFor(async () => {
      const [photo] = await engine.database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();
      expect(photo?.lastReason).toBe('photo_missing');
    });
  });

  it('refuses a day that is none, and an amount that could be read two ways', async () => {
    const engine = await synced(fakeOffice());
    await render(claims(engine));
    await screen.findByText(t('expenses.emptyTitle'));
    await press(t('expenses.newClaim'));
    await fill('640,50', 'Diesel');
    await pick(t('expenses.categories.fuel'));
    await fireEvent.changeText(screen.getByLabelText(t('expenses.spentOn')), '31-11-2026');
    await press(t('expenses.saveSpend'));
    expect(screen.getByText('Write 640.50, with a point.')).toBeTruthy();
    // What was typed stays, to be put right.
    expect(screen.getByLabelText(t('expenses.amount')).props.value).toBe('640,50');
    expect(screen.getByText(t('expenses.wrong.day'))).toBeTruthy();
    expect(screen.queryByText(t('expenses.wrong.description'))).toBeNull();
  });

  it('names the company of a claim, and never files it before a person of several has chosen', async () => {
    const office = fakeOffice();
    secondCompany(office);
    const [no = ''] = twoJobs(office);
    const engine = await synced(office);
    await render(claims(engine));
    await screen.findByText(t('expenses.emptyTitle'));
    await press(t('expenses.newClaim'));
    expect(screen.getByText(t('expenses.whichCompany'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('expenses.send') })).toBeNull();
    await press(t('expenses.addLine'));
    expect(screen.getByText(t('expenses.companyFirst'))).toBeTruthy();
    // A job of the first company does not go along to the second.
    await pick('Shakti Motor Pumps');
    await press(t('expenses.addLine'));
    await fill('640', 'Diesel');
    await pick(t('expenses.categories.fuel'));
    await fireEvent.press(screen.getByRole('radio', { name: new RegExp(no) }));
    await press(t('expenses.saveSpend'));
    await pick(OTHER_COMPANY.brandName);
    await fireEvent.press(await screen.findByRole('button', { name: /^Fuel/ }));
    expect(screen.getByLabelText(t('expenses.amount')).props.value).toBe('640');
    expect(screen.queryByRole('radio', { name: new RegExp(no) })).toBeNull();
    // Its receipt is filed under the company chosen, which then stays.
    await photograph();
    await press(t('expenses.saveSpend'));
    expect(screen.queryByRole('radio', { name: 'Shakti Motor Pumps' })).toBeNull();
    expect(screen.getByText(OTHER_COMPANY.brandName)).toBeTruthy();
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

describe('what the office takes away while it is open', () => {
  it(
    'closes the camera of a job that is gone, and never records it as the office',
    async () => {
      const office = fakeOffice();
      const [, projectNo = ''] = twoJobs(office);
      const engine = await synced(office);
      const job = [...office.records.values()].find((r) => r.record.projectNo === projectNo);
      if (job === undefined) throw new Error('no job');
      await render(checkIn(engine, fakeCapture({ position: NEAR, now: new Date(office.now()) })));
      const radio = () => screen.findByRole('radio', { name: new RegExp(projectNo) });
      await fireEvent.press(await radio());
      await press(t('checkIn.takePhoto'));
      expect(screen.getByRole('button', { name: 'shutter' })).toBeTruthy();
      office.remove(job.id);
      await hears(engine, office);
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: 'shutter' })).toBeNull();
      });
      expect(await outbox(engine)).toEqual([]);
      // Given back, neither the camera nor the choice comes back by itself.
      office.put('projects', job.id, job.record);
      await hears(engine, office);
      expect((await radio()).props.accessibilityState).toEqual({ selected: false });
      expect(screen.queryByRole('button', { name: 'shutter' })).toBeNull();
    },
    COLD_START_MS,
  );

  it(
    'goes back to the list from a claim that is gone, with its spend and its camera',
    async () => {
      const office = fakeOffice();
      const [draft, line] = [officeId(), officeId()];
      const record = {
        entityId: ENTITY,
        state: 'draft',
        total: '640.00',
        createdAt: new Date(office.now()).toISOString(),
        submittedAt: null,
        rejectionReason: null,
        lines: [
          {
            id: line,
            category: 'fuel',
            spentOn: '2026-11-28',
            amount: '640.00',
            description: 'Diesel',
            receiptFileId: null,
            projectId: null,
            overLimit: false,
          },
        ],
      };
      office.put('expense_claims', draft, record);
      const engine = await synced(office);
      await render(claims(engine));
      const row = () => screen.findByRole('button', { name: /640\.00/ });
      await fireEvent.press(await row());
      await fireEvent.press(await screen.findByRole('button', { name: /^Fuel/ }));
      await press(t('expenses.photograph'));
      expect(screen.getByRole('button', { name: 'shutter' })).toBeTruthy();
      const atList = async () => {
        await waitFor(() => {
          expect(screen.getByRole('header', { name: t('expenses.title') })).toBeTruthy();
        });
        expect(screen.queryByRole('button', { name: 'shutter' })).toBeNull();
      };
      // Sent from the website meanwhile: there is nothing left to change here.
      office.put('expense_claims', draft, {
        ...record,
        state: 'submitted',
        submittedAt: record.createdAt,
      });
      await hears(engine, office);
      await atList();
      office.remove(draft);
      await hears(engine, office);
      expect(await screen.findByText(t('expenses.emptyTitle'))).toBeTruthy();
      office.put('expense_claims', draft, record);
      await hears(engine, office);
      expect(await row()).toBeTruthy();
      await atList();
    },
    COLD_START_MS,
  );
});
