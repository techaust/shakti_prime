import type { Database } from '@nozbe/watermelondb';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import Storage from 'expo-sqlite/kv-store';
import { router } from 'expo-router';
import { t } from '../i18n';
import { keepLook } from '../look-store';
import type { OutboxModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { no, ok, tokenPair } from '../test/fake-api';
import { fakeCapture } from '../test/fake-capture';
import {
  checklistRecord,
  companyRecord,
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
import { drawLine, officeApi, openApp } from '../test/open-app';

jest.mock('../../global.css', () => ({}));
jest.mock('../observability/sentry', () => ({ startSentry: () => false }));
jest.mock('../auth/api', () => ({
  ...(jest.requireActual('../auth/api') as object),
  createApi: () => mockPhone.api,
}));
jest.mock('../sync/native-database', () => ({ phoneDatabase: () => mockPhone.database }));
jest.mock('./photo-files', () => ({
  devicePhotoFiles: {
    keep: (uri: string) => Promise.resolve(uri),
    write: (_bytes: Uint8Array, name: string) => Promise.resolve(`file:///documents/${name}`),
    drop: () => undefined,
    list: () => [],
  },
}));
jest.mock('../capture/device', () => ({
  get deviceCapture() {
    return mockPhone.capture;
  },
}));

// A day's work on one job, from Today and back to it, with the real app and the real router
// (`test/open-app.tsx`): what each screen says next is what the next press does, and what the
// office is sent is what it takes.

logger.silence();
const TEST_MS = 60_000;
const HERE = { lat: 26.5012, lng: 74.8503, accuracyM: 9 };
const CUSTOMER = 'Bhanwar Lal';
const PLACE = `${CUSTOMER}, Kishangarh`;
let n = 0;
let mockPhone: {
  api: ReturnType<typeof officeApi>;
  database: Database;
  capture: ReturnType<typeof fakeCapture>;
};

/** A visit of today that has begun, at any hour the tests run (a day in India). */
function begunToday(): string {
  const [day, ist] = [24 * 60 * 60_000, 5.5 * 60 * 60_000];
  const midnight = Math.floor((Date.now() + ist) / day) * day - ist;
  return new Date(Math.max(midnight, Date.now() - 10 * 60_000)).toISOString();
}

interface Job {
  id: string;
  steps: Record<string, string>;
  slotId: string;
}

/** One job, at the step named, with a checklist for its installation and a visit for the step. */
function putJob(office: FakeOffice, at: 'survey' | 'install' | 'handover'): Job {
  const [siteId, id, slotId] = [officeId(), officeId(), officeId()];
  office.put('reference', '00000000-0000-7000-8000-000000000002', companyRecord());
  office.put('customer_sites', siteId, siteRecord(officeId()));
  office.put('projects', id, projectRecord(siteId));
  const keys = ['survey', 'install', 'handover'];
  const steps = Object.fromEntries(
    keys.map((key, i) => {
      const stepId = officeId();
      const done = i < keys.indexOf(at);
      office.put('project_milestones', stepId, {
        ...stepRecord(id, i + 1, key),
        ...(done ? { state: 'done', doneAt: '2026-11-20T04:30:00.000Z', doneBy: PERSON } : {}),
      });
      return [key, stepId];
    }),
  );
  office.put('schedule_slots', slotId, slotRecord(id, steps[at] ?? null, begunToday()));
  const checklist = checklistRecord(officeId(), 'install');
  (checklist.items as Record<string, unknown>[]).push(
    { key: 'depth', label: 'Pump depth', kind: 'number', min: 1, max: 300 },
    { key: 'shown', label: 'What the customer was shown', kind: 'text', min: null, max: null },
  );
  office.put('checklists', officeId(), checklist);
  return { id, steps, slotId };
}

async function openedAt(at: Parameters<typeof putJob>[1]) {
  const office = fakeOffice();
  const job = putJob(office, at);
  // Another job of the person's, with no visit.
  office.put('projects', officeId(), {
    ...projectRecord(officeId()),
    projectNo: 'SS/PRJ/2026-27/0002',
    customerName: 'Kamla Devi',
  });
  n += 1;
  mockPhone = {
    api: officeApi(office),
    database: memoryDatabase(`job-journeys-${String(n)}`),
    capture: fakeCapture({ position: HERE, now: new Date() }),
  };
  const phone = await openApp();
  await screen.findByRole('button', { name: t('today.openJobOf', { place: PLACE }) });
  return { office, job, phone };
}

const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole('button', { name }));
const has = (name: string) => screen.queryByRole('button', { name }) !== null;
const header = (name: string) => screen.findByRole('header', { name });
const type = async (label: string, value: string) =>
  fireEvent.changeText(await screen.findByLabelText(label), value);
const typed = async (label: string) => (await screen.findByLabelText(label)).props.value as unknown;

/** From its place on the day's line, where it stands before and after its visit is done. */
const openJob = () => press(/SS\/PRJ\/2026-27\/0001/);
/** The way back above the title. */
const back = (place: string) => press(t('jobs.backTo', { place }));
const outbox = async () =>
  (await mockPhone.database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch()).sort(
    (x, y) => x.seq - y.seq,
  );
const INSTALL = t('checklist.title', { step: t('jobs.stepNames.install') });

/** Everything goes to the office from Settings, and Today again. */
async function sendNow(): Promise<void> {
  await act(() => {
    router.navigate('/settings');
  });
  await press(t('sync.retry'));
  await waitFor(async () => {
    expect(await outbox()).toEqual([]);
  });
  await act(() => {
    router.navigate('/');
  });
}

describe('a day at a job', () => {
  it(
    'with no signal: Today, the job, its checklist with a photo, sent, the visit done, Today',
    async () => {
      const { office, job, phone } = await openedAt('install');
      office.setOnline(false);
      await phone.wake();
      expect(await screen.findByText(t('today.nothingKept'))).toBeTruthy();
      await openJob();
      await header(CUSTOMER);
      expect(screen.getByText(t('jobs.band.checklist', { step: 'Installation' }))).toBeTruthy();
      // The work comes first: nothing is offered as done yet but the visit, under More.
      expect(has(t('jobs.markVisitDone'))).toBe(false);
      await press(t('jobs.main.checklist'));

      await header(INSTALL);
      await fireEvent.press(await screen.findByRole('radio', { name: t('checklist.yes') }));
      await type('Pump depth', '45');
      await type('What the customer was shown', 'How to switch the pump on and off.');
      // Sent too early, the item left out says what it asks, and nothing is asked or kept to send.
      await press(t('checklist.submit'));
      expect(screen.getByText(t('checklist.leftOut', { count: 1 }))).toBeTruthy();
      expect(screen.getByText(t('checklist.wrong.photo'))).toBeTruthy();
      expect(screen.queryByText(t('checklist.askSend'))).toBeNull();
      await press(t('checklist.takeName', { item: 'Photo of the panel' }));
      await press('shutter');
      expect(await screen.findByText(t('checklist.photos', { count: 1 }))).toBeTruthy();
      await press(t('checklist.submit'));
      expect(screen.getByText(t('checklist.askSendWhy'))).toBeTruthy();
      expect(await outbox()).toEqual([]);
      await press(t('checklist.sendYes'));
      // Kept, and said to be kept: never that the office has it.
      expect(await screen.findByText(t('checklist.sent'))).toBeTruthy();
      expect(screen.queryByText(/^Sent/)).toBeNull();
      await press(t('jobs.backToJob'));

      await header(CUSTOMER);
      expect(await screen.findByText(t('jobs.band.visitDone'))).toBeTruthy();
      expect(has(t('jobs.markDone'))).toBe(false);
      await press(t('jobs.markVisitDone'));
      expect((await outbox()).map((r) => r.name)).toEqual(['projects.qc.submit']);
      await press(t('jobs.askNo'));
      expect(screen.queryByText(t('jobs.askVisit'))).toBeNull();
      await press(t('jobs.markVisitDone'));
      await press(t('jobs.askYes'));
      // Now the job waits, and says for whom: its step is not offered before the sign-off.
      expect(await screen.findByText(t('jobs.band.decision'))).toBeTruthy();
      expect(screen.getByText(t('jobs.band.decisionKept', { step: 'Installation' }))).toBeTruthy();
      for (const done of [t('jobs.markVisitDone'), t('jobs.markDone')])
        expect(has(done)).toBe(false);
      await back(t('tabs.today'));

      expect(await screen.findByText(t('today.otherJobs'))).toBeTruthy();
      expect(screen.getByText(t('today.kept', { count: 2 }))).toBeTruthy();
      expect(office.effects).toEqual([]);

      office.setOnline(true);
      await sendNow();
      expect(office.effects.map((e) => [e.name, e.recordId])).toEqual([
        ['projects.qc.submit', job.steps.install],
        ['projects.slot.done', job.slotId],
      ]);
      const [upload] = [...office.uploads.values()];
      expect(upload?.photo.capture).toMatchObject(HERE);
      await openJob();
      expect(
        await screen.findByText(t('jobs.band.decisionWhy', { step: 'Installation' })),
      ).toBeTruthy();
    },
    TEST_MS,
  );

  it(
    'leaves the survey half done, and finds it as it was: from the job, after a lock, and after a restart',
    async () => {
      const { office, phone } = await openedAt('survey');
      office.setOnline(false);
      await openJob();
      expect(
        await screen.findByText(new RegExp(t('jobs.band.countNone', { total: 9, done: 0 }))),
      ).toBeTruthy();
      await press(t('jobs.main.survey'));
      const field = (key: string) => t(`survey.fields.${key}` as Parameters<typeof t>[0]);
      await type(field('staticLevelM'), '42');
      await type(field('drawdownM'), '6,5');
      await fireEvent.press(screen.getByRole('radio', { name: t('survey.choices.drive.solar') }));
      expect(screen.getByText(t('survey.count', { done: 3, total: 9 }))).toBeTruthy();
      await phone.phoneBack();
      await header(CUSTOMER);
      expect(
        await screen.findByText(new RegExp(t('jobs.band.count', { done: 3, total: 9 }))),
      ).toBeTruthy();
      // One save for the visit to the page, with each answer's own time.
      await waitFor(async () => {
        expect((await outbox()).map((r) => r.input.answers)).toEqual([
          { staticLevelM: 42, drawdownM: 6.5, drive: 'solar' },
        ]);
      });

      const asItWas = async () => {
        expect(await screen.findByText(t('survey.count', { done: 3, total: 9 }))).toBeTruthy();
        expect(await typed(field('staticLevelM'))).toBe('42');
        expect(
          screen.getByRole('radio', { name: t('survey.choices.drive.solar') }).props
            .accessibilityState,
        ).toEqual({ selected: true });
      };
      await press(t('jobs.main.survey'));
      await asItWas();
      await phone.lockAndOpen();
      await openJob();
      await press(t('jobs.main.survey'));
      await asItWas();
      await phone.app.unmount();
      await openApp();
      await openJob();
      await press(t('jobs.main.survey'));
      await asItWas();

      // Submitted too early, each box says what it asks, and the survey is not sent.
      await press(t('survey.submit'));
      expect(screen.getByText(t('survey.leftOut', { count: 6 }))).toBeTruthy();
      expect(screen.getByText(t('survey.ask.pipeLengthM'))).toBeTruthy();
      expect(screen.queryByText(t('survey.askSubmit'))).toBeNull();
      await type(field('deliveryHeightM'), '3');
      await type(field('pipeLengthM'), '60');
      await type(field('pipeInnerDiameterMm'), '50');
      await type(field('flowLph'), '9000');
      for (const choice of ['pumpType.submersible', 'pipeMaterial.hdpe'] as const) {
        await fireEvent.press(screen.getByRole('radio', { name: t(`survey.choices.${choice}`) }));
      }
      await press(t('survey.submit'));
      expect(await screen.findByText(t('survey.askSubmitNoPhoto'))).toBeTruthy();
      await press(t('survey.submitYes'));
      // Read, not shown as boxes, and nothing says the office has it.
      expect(await screen.findByText(t('survey.submittedWaiting'))).toBeTruthy();
      expect(screen.queryByLabelText(field('staticLevelM'))?.props.onChangeText).toBeUndefined();

      office.setOnline(true);
      await sendNow();
      const survey = [...office.records.values()].find((r) => r.collection === 'surveys')?.record;
      expect(survey).toMatchObject({
        state: 'submitted',
        answers: { staticLevelM: 42, drawdownM: 6.5, flowLph: 9000, pipeMaterial: 'hdpe' },
      });
    },
    TEST_MS,
  );

  it(
    'corrects a checklist that was sent back: the reason first, the answers there, the photo not sent twice',
    async () => {
      const { office, job } = await openedAt('install');
      await openJob();
      await press(t('jobs.main.checklist'));
      await fireEvent.press(await screen.findByRole('radio', { name: t('checklist.yes') }));
      await type('Pump depth', '45');
      await type('What the customer was shown', 'The switch.');
      await press(t('checklist.takeName', { item: 'Photo of the panel' }));
      await press('shutter');
      await screen.findByText(t('checklist.photos', { count: 1 }));
      await press(t('checklist.submit'));
      await press(t('checklist.sendYes'));
      await screen.findByText(t('checklist.answersKept'));
      await sendNow();

      const inspections = () =>
        [...office.records.values()].filter((r) => r.collection === 'qc_inspections');
      const [first] = inspections();
      const reason = 'The depth is not what the store sent pipe for. Measure it again.';
      office.put('qc_inspections', first?.id ?? '', {
        ...first?.record,
        state: 'rejected',
        decidedAt: new Date(office.now()).toISOString(),
        rejectReason: reason,
      });
      await sendNow();

      // It waits for the person on Today, with its reason, and opens from there at once.
      expect(
        await screen.findByText(t('today.sentBackWhy', { place: PLACE, reason })),
      ).toBeTruthy();
      await press(t('today.openSentBack', { place: PLACE }));
      expect(await screen.findByText(t('checklist.sentBackBand'))).toBeTruthy();
      expect(screen.getByText(reason)).toBeTruthy();
      expect(await typed('Pump depth')).toBe('45');
      expect(await typed('What the customer was shown')).toBe('The switch.');
      expect(
        screen.getByRole('radio', { name: t('checklist.yes') }).props.accessibilityState,
      ).toEqual({ selected: true });
      expect(await screen.findByText(t('checklist.photos', { count: 1 }))).toBeTruthy();
      expect(await screen.findByText(t('uploads.sent'))).toBeTruthy();
      expect(screen.getByText(t('checklist.count', { done: 4, total: 4 }))).toBeTruthy();

      // From the job too, the same work is the one main button.
      await back(CUSTOMER);
      expect(
        await screen.findByText(t('jobs.band.correct', { step: 'Installation' })),
      ).toBeTruthy();
      await press(t('jobs.main.correctName'));
      await type('Pump depth', '52');
      const sends = office.sends.length;
      await press(t('checklist.again'));
      await press(t('checklist.sendYes'));
      await screen.findByText(t('checklist.answersKept'));
      await sendNow();
      expect(office.sends).toHaveLength(sends);
      const second = inspections().find((i) => i.id !== first?.id);
      const answers = (record: Record<string, unknown> | undefined) =>
        Object.fromEntries(
          (record?.answers as { key: string; value: unknown }[]).map((a) => [a.key, a.value]),
        );
      expect(second?.record).toMatchObject({ state: 'submitted', milestoneId: job.steps.install });
      expect(answers(second?.record)).toEqual({ ...answers(first?.record), depth: 52 });
      await openJob();
      expect(await screen.findByText(t('jobs.band.visitDone'))).toBeTruthy();
    },
    TEST_MS,
  );

  it(
    'takes the customer’s signature: what they sign for, cleared only when asked, then who signed and the step done',
    async () => {
      const { office, job } = await openedAt('handover');
      office.setOnline(false);
      await openJob();
      expect(await screen.findByText(t('jobs.band.signature'))).toBeTruthy();
      await press(t('jobs.main.signature'));
      await header(t('signature.title'));
      expect(screen.getByText(/^Bhanwar Lal accepts the work of Shakti Motor Pumps/)).toBeTruthy();
      const pad = () => screen.getByLabelText(t('signature.pad'));
      const blank = pad().children.length;
      // The bar is away while the customer holds the phone.
      expect(screen.queryByRole('tab', { name: t('tabs.checkIn') })).toBeNull();
      expect(has(t('signature.clear'))).toBe(false);
      await drawLine(pad());
      await press(t('signature.clear'));
      await press(t('signature.clearNo'));
      expect(pad().children.length).toBeGreaterThan(blank);
      await press(t('signature.clear'));
      await press(t('signature.clearYes'));
      expect(pad().children).toHaveLength(blank);
      await drawLine(pad());
      await press(t('signature.accept'));
      expect(screen.getByText(t('signature.needsName'))).toBeTruthy();
      expect(await outbox()).toEqual([]);
      await type(t('signature.name'), 'Ramesh Choudhary');
      await press(t('signature.accept'));
      expect(await screen.findByText(t('signature.signedWaits'))).toBeTruthy();
      expect(screen.getByText('Ramesh Choudhary')).toBeTruthy();
      expect(await screen.findByRole('image', { name: t('signature.picture') })).toBeTruthy();
      expect(screen.getByRole('tab', { name: new RegExp(t('tabs.checkIn')) })).toBeTruthy();

      office.setOnline(true);
      await sendNow();
      expect([...office.signatures.values()]).toEqual([
        expect.objectContaining({ projectId: job.id, signerName: 'Ramesh Choudhary' }),
      ]);
      // The job does not ask the customer again, and goes on to the visit and the step.
      await openJob();
      await press(t('jobs.markVisitDone'));
      await press(t('jobs.askYes'));
      expect(await screen.findByText(t('jobs.band.stepNoCheck'))).toBeTruthy();
      await press(t('jobs.markDone'));
      expect(screen.getByText(t('jobs.askStepWhy'))).toBeTruthy();
      await press(t('jobs.askYes'));
      expect(await screen.findByText(t('jobs.band.office'))).toBeTruthy();
      await sendNow();
      expect(office.effects.map((e) => e.name)).toEqual([
        'projects.handover.sign',
        'projects.slot.done',
        'projects.milestone.complete',
      ]);
    },
    TEST_MS,
  );
});

/** Android hands its Back to the window on top, and React Native's `Modal` closes by it. */
const closeTop = () => {
  const [top] = screen.container.queryAll(
    (part) => part.type === 'Modal' && part.props.visible === true,
  );
  if (top === undefined) throw new Error('nothing lies on top');
  return fireEvent(top, 'requestClose');
};

describe('the phone’s own Back', () => {
  it(
    'closes what lies on top first, a sheet or a question, then the work, then the job',
    async () => {
      const { phone } = await openedAt('install');
      await openJob();
      await press(t('jobs.more'));
      await closeTop();
      expect(screen.queryByText(t('jobs.markVisitDone'))).toBeNull();
      await press(t('jobs.more'));
      await press(t('jobs.markVisitDone'));
      await closeTop();
      expect(screen.queryByText(t('jobs.askVisit'))).toBeNull();
      expect(await outbox()).toEqual([]);
      await press(t('jobs.main.checklist'));
      await header(INSTALL);
      await phone.phoneBack();
      await header(CUSTOMER);
      await phone.phoneBack();
      expect(await screen.findByText(t('today.otherJobs'))).toBeTruthy();
    },
    TEST_MS,
  );
});

describe('the authenticator code asked over an open job', () => {
  it(
    'puts a question away while it is asked, and brings it back once the code is given',
    async () => {
      const { phone } = await openedAt('install');
      await openJob();
      await press(t('jobs.more'));
      await press(t('jobs.markVisitDone'));
      expect(screen.getByText(t('jobs.askVisit'))).toBeTruthy();
      // The office no longer takes the phone's access, and its renewal asks for the code.
      const { syncPull } = mockPhone.api;
      mockPhone.api.syncPull = () => no('unauthorized');
      mockPhone.api.refresh.mockImplementation(() => no('second_factor_due'));
      await phone.wake();
      expect(await screen.findByText(t('codeAgain.title'))).toBeTruthy();
      expect(screen.queryByText(t('jobs.askVisit'), { includeHiddenElements: true })).toBeNull();
      mockPhone.api.syncPull = syncPull;
      mockPhone.api.refresh.mockImplementation(() => ok(tokenPair(4)));
      await type(t('signIn.code'), '492039');
      await press(t('codeAgain.submit'));
      expect(await screen.findByText(t('jobs.askVisit'))).toBeTruthy();
      expect(screen.queryByText(t('codeAgain.title'))).toBeNull();
      expect(await outbox()).toEqual([]);
    },
    TEST_MS,
  );
});

describe('how the app looks', () => {
  const LOOK = 'shakti.look';
  const looks = () => {
    expect(JSON.parse(Storage.getItemSync(LOOK) ?? '{}')).toEqual({
      theme: 'dark',
      contrast: 'high',
    });
  };
  afterAll(() => {
    keepLook({ theme: 'phone', contrast: 'standard' });
  });

  it(
    'is kept across a restart and a sign-out',
    async () => {
      const { phone } = await openedAt('install');
      const settings = () =>
        act(() => {
          router.navigate('/settings');
        });
      const contrast = () =>
        screen.getByRole('checkbox', { name: new RegExp(`^${t('look.contrast')}`) });
      const chosen = async () => {
        await settings();
        const dark = await screen.findByRole('radio', { name: t('look.dark') });
        expect(dark.props.accessibilityState).toEqual({ selected: true });
        expect(contrast().props.accessibilityState).toEqual({ checked: true });
        looks();
      };
      await settings();
      await fireEvent.press(await screen.findByRole('radio', { name: t('look.dark') }));
      await fireEvent.press(contrast());
      await phone.app.unmount();
      await openApp();
      await chosen();
      await press(t('settings.signOut'));
      await press(t('settings.signOutYes'));
      await screen.findByLabelText(t('signIn.password'));
      looks();
      await phone.app.unmount();
    },
    TEST_MS,
  );
});
