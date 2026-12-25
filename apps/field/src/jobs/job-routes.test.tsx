import logger from '@nozbe/watermelondb/utils/common/logger';
import type { Database } from '@nozbe/watermelondb';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { PHOTO_MISSING } from '../auth/api';
import type * as device from '../capture/device';
import { t } from '../i18n';
import type { OutboxModel, PhotoModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { cutAtLastPart, whole } from '../dates';
import { fakeCapture } from '../test/fake-capture';
import {
  checklistRecord,
  companyRecord,
  fakeOffice,
  materialRecord,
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
// The phone's camera and the making smaller of its picture, for the cases on the app's own camera.
jest.mock('expo-camera', () => ({
  useCameraPermissions: () => [{ granted: true }, () => undefined],
  CameraView: function CameraView({ ref }: { ref: { current: unknown } }) {
    ref.current = { takePictureAsync: () => mockPicture() };
    return null;
  },
}));
jest.mock('../uploads/compress', () => ({
  compressPhoto: (uri: string) =>
    Promise.resolve({ uri, contentType: 'image/jpeg', size: 90_000, sha256: 'c'.repeat(64) }),
}));

// Work typed for one job, through every way of changing job, with the real app and the real router
// (`test/open-app.tsx`): the router keeps one copy of each job screen for every job, so nothing
// but the app itself keeps one job's work from the next.

logger.silence();
const TEST_MS = 60_000;
const HERE = { lat: 26.5012, lng: 74.8503, accuracyM: 9 };
let n = 0;
let mockPhone: { api: unknown; database: Database; capture: ReturnType<typeof fakeCapture> };
/** The picture the phone's camera hands back. */
let mockPicture: () => Promise<unknown>;
/** Where the phone is and what its clock says; the test moves both. */
let where: { position: typeof HERE; now: Date };

const A = 'SS/PRJ/2026-27/0001';
const B = 'SS/PRJ/2026-27/0002';

interface Job {
  id: string;
  no: string;
}

/** A job at its handover, with a visit for it that has begun or none, and nothing on its way. */
function putAtHandover(office: FakeOffice, job: Job, visit: boolean): void {
  for (const [i, key] of ['survey', 'install'].entries()) {
    office.put('project_milestones', officeId(), {
      ...stepRecord(job.id, i + 1, key),
      state: 'done',
      doneAt: '2026-11-20T04:30:00.000Z',
    });
  }
  const handover = officeId();
  office.put('project_milestones', handover, stepRecord(job.id, 3, 'handover'));
  if (!visit) return;
  const begun = new Date(Date.now() - 60_000).toISOString();
  office.put('schedule_slots', officeId(), slotRecord(job.id, handover, begun));
}

/** A job with an installation checklist, a delivery on the way and a handover that is booked. */
function putJob(
  office: FakeOffice,
  projectNo: string,
  customerName: string,
  handover?: { visit: boolean },
): Job {
  const siteId = officeId();
  const id = officeId();
  office.put('customer_sites', siteId, siteRecord(officeId()));
  office.put('projects', id, { ...projectRecord(siteId), projectNo, customerName });
  if (handover !== undefined) {
    putAtHandover(office, { id, no: projectNo }, handover.visit);
    return { id, no: projectNo };
  }
  office.put('project_milestones', officeId(), stepRecord(id, 1, 'survey'));
  office.put('project_milestones', officeId(), stepRecord(id, 2, 'install'));
  // The office has booked its handover, so the customer can be asked to sign from now on.
  const handed = officeId();
  office.put('project_milestones', handed, stepRecord(id, 3, 'handover'));
  const booked = new Date(Date.now() + 5 * 24 * 60 * 60_000).toISOString();
  office.put('schedule_slots', officeId(), slotRecord(id, handed, booked));
  office.put('material_issues', officeId(), {
    ...materialRecord(id),
    challanNo: `CH/${projectNo.slice(-4)}`,
  });
  return { id, no: projectNo };
}

/** `handover`: both jobs stand at their handover, the first with a visit or without. */
async function twoJobs(handover?: { visit: boolean }) {
  const office = fakeOffice();
  office.put('reference', '00000000-0000-7000-8000-000000000002', companyRecord());
  const a = putJob(office, A, 'Bhanwar Lal', handover);
  const b = putJob(office, B, 'Kamla Devi', handover && { visit: false });
  const checklist = checklistRecord(officeId(), 'install');
  const items = checklist.items as Record<string, unknown>[];
  items.push({ key: 'depth', label: 'Pump depth', kind: 'number', min: 1, max: 300 });
  office.put('checklists', officeId(), checklist);
  n += 1;
  where = { position: HERE, now: new Date('2026-11-28T04:30:00.000Z') };
  mockPhone = {
    api: officeApi(office),
    database: memoryDatabase(`job-routes-${String(n)}`),
    capture: fakeCapture(where),
  };
  const phone = await openApp();
  await screen.findByRole('button', { name: new RegExp(B) });
  return { office, a, b, phone };
}
type Opened = Awaited<ReturnType<typeof twoJobs>>;

/** A job's or a delivery's number as the page writes it in very large text, as these tests run. */
const shown = (no: string) => cutAtLastPart(whole(no));

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));

const pressRadio = (name: string) => fireEvent.press(screen.getByRole('radio', { name }));

/** The way back above the title, to the job by its customer, and from the job to Today. */
const BACK = new RegExp(`^${t('jobs.backTo', { place: '(Bhanwar|Kamla|Today)' })}`);
const back = () => fireEvent.press(screen.getByRole('button', { name: BACK }));

/** Opens a piece of a job's work: under its step when it stands there, else from More. */
async function openWork(work: string): Promise<void> {
  const more = await screen.findByRole('button', { name: t('jobs.more') });
  const row = screen.queryByRole('button', { name: new RegExp(`^${work}`) });
  if (row === null) {
    await fireEvent.press(more);
    await press(work);
  } else await fireEvent.press(row);
}

/** From wherever the app is, by its Back buttons to Today, then the job and the work. */
async function fromToday(job: Job, work: string): Promise<void> {
  for (let i = 0; i < 4 && screen.queryByText(t('today.otherJobs')) === null; i += 1) {
    await back();
  }
  await openJob(job, work);
}

async function openJob(job: Job, work: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name: new RegExp(job.no) }));
  await openWork(work);
}

/** Every way a person changes job. */
const WAYS: Record<string, (opened: Opened, job: Job, work: string) => Promise<void>> = {
  'Back and another job': (_opened, job, work) => fromToday(job, work),
  "the phone's own Back": async ({ phone }, job, work) => {
    for (let i = 0; i < 4 && screen.queryByText(t('today.otherJobs')) === null; i += 1) {
      await phone.phoneBack();
    }
    await openJob(job, work);
  },
  'a locked app': async ({ phone }, job, work) => {
    await phone.lockAndOpen();
    await phone.today();
    await openJob(job, work);
  },
  'a notice that opens the job': async ({ phone }, job, work) => {
    await phone.tapNotice(job.id);
    await screen.findByText(new RegExp(shown(job.no)));
    await openWork(work);
  },
};

const outbox = async () =>
  (await mockPhone.database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch()).sort(
    (x, y) => x.seq - y.seq,
  );
const inputs = async (name: string) =>
  (await outbox()).filter((r) => r.name === name).map((r) => r.input);

/** The four pieces of a job's work, by what the row or the line that opens each begins with. */
const WORK = {
  survey: t('survey.title'),
  checklist: t('checklist.title', { step: t('jobs.stepNames.install') }),
  material: t('material.delivery', { number: 7 }),
  signature: t('signature.title'),
} as const;
/** The button on each that opens the camera, by its whole name. */
const TAKE = {
  survey: t('survey.takeName'),
  checklist: t('checklist.takeName', { item: 'Photo of the panel' }),
  material: t('material.photographNamed', { number: 7 }),
} as const;

describe('two jobs, one phone', () => {
  it(
    "keeps each job's survey answers to itself, and gives each survey its own id",
    async () => {
      const opened = await twoJobs();
      const { a, b, office } = opened;
      office.setOnline(false);
      const level = () =>
        screen.getByLabelText(t('survey.fields.staticLevelM')).props.value as unknown;
      await fromToday(a, WORK.survey);
      await fireEvent.changeText(
        await screen.findByLabelText(t('survey.fields.staticLevelM')),
        '120',
      );
      for (const change of Object.values(WAYS)) {
        await change(opened, b, WORK.survey);
        await screen.findByLabelText(t('survey.fields.staticLevelM'));
        expect(level()).toBe('');
        await change(opened, a, WORK.survey);
        await screen.findByDisplayValue('120');
      }
      await fromToday(b, WORK.survey);
      await fireEvent.changeText(
        await screen.findByLabelText(t('survey.fields.staticLevelM')),
        '30',
      );
      await fromToday(a, WORK.survey);
      await screen.findByDisplayValue('120');
      await waitFor(async () => {
        expect(await inputs('projects.survey.save')).toHaveLength(2);
      });
      const saves = await inputs('projects.survey.save');
      expect(saves.map((s) => [s.projectId, s.answers])).toEqual([
        [a.id, { staticLevelM: 120 }],
        [b.id, { staticLevelM: 30 }],
      ]);
      expect(new Set(saves.map((s) => s.surveyId)).size).toBe(2);
    },
    TEST_MS,
  );

  it(
    "keeps each job's checklist answers and photos to itself",
    async () => {
      const opened = await twoJobs();
      const { a, b, office } = opened;
      office.setOnline(false);
      const work = WORK.checklist;
      const yes = () => screen.getByRole('radio', { name: t('checklist.yes') });
      const photos = (count: number) =>
        screen.findByText(count === 0 ? t('checklist.noPhoto') : t('checklist.photos', { count }));
      await fromToday(a, work);
      await fireEvent.changeText(await screen.findByLabelText('Pump depth'), '45');
      await fireEvent.press(yes());
      await press(TAKE.checklist);
      await press('shutter');
      await photos(1);
      for (const change of Object.values(WAYS)) {
        await change(opened, b, work);
        await photos(0);
        expect(screen.getByLabelText('Pump depth').props.value).toBe('');
        expect(yes().props.accessibilityState).toEqual({ selected: false });
        await change(opened, a, work);
        await photos(1);
        expect(screen.getByLabelText('Pump depth').props.value).toBe('45');
        expect(yes().props.accessibilityState).toEqual({ selected: true });
      }
      // The other job's cannot be sent on this one's answers; this one's goes with its own.
      await fromToday(b, work);
      await photos(0);
      await press(t('checklist.submit'));
      expect(await screen.findByText(t('checklist.leftOut', { count: 3 }))).toBeTruthy();
      expect(screen.queryByText(t('checklist.askSend'))).toBeNull();
      await fromToday(a, work);
      await photos(1);
      await press(t('checklist.submit'));
      await press(t('checklist.sendYes'));
      expect(await screen.findByText(t('checklist.sent'))).toBeTruthy();
      const [sent, ...more] = await inputs('projects.qc.submit');
      expect(more).toEqual([]);
      expect(sent?.projectId).toBe(a.id);
      expect(sent?.answers).toContainEqual({ key: 'depth', value: 45 });
    },
    TEST_MS,
  );

  it(
    "keeps each job's drawn signature and signer's name to itself",
    async () => {
      const opened = await twoJobs();
      const { a, b, office } = opened;
      office.setOnline(false);
      const work = WORK.signature;
      const name = () => screen.findByLabelText(t('signature.name'));
      const blank = 1; // The line to sign on.
      const inked = () => screen.getByLabelText(t('signature.pad')).children.length - blank;
      await fromToday(a, work);
      await fireEvent.changeText(await name(), 'Bhanwar Lal');
      await drawLine(screen.getByLabelText(t('signature.pad')));
      const drawn = inked();
      expect(drawn).toBeGreaterThan(0);
      for (const change of Object.values(WAYS)) {
        await change(opened, b, work);
        expect((await name()).props.value).toBe('');
        expect(inked()).toBe(0);
        await change(opened, a, work);
        expect((await name()).props.value).toBe('Bhanwar Lal');
        expect(inked()).toBe(drawn);
      }
      await fromToday(b, work);
      await name();
      await press(t('signature.accept'));
      expect(await screen.findByText(t('signature.needsInk'))).toBeTruthy();
      await fireEvent.changeText(await name(), 'Kamla Devi');
      await drawLine(screen.getByLabelText(t('signature.pad')));
      await press(t('signature.accept'));
      expect(await screen.findByText(t('signature.signedWaits'))).toBeTruthy();
      expect(
        (await inputs('projects.handover.sign')).map((s) => [s.projectId, s.signerName]),
      ).toEqual([[b.id, 'Kamla Devi']]);
      // Accepted, it is gone from its own job and still waiting on the other.
      expect(screen.queryByLabelText(t('signature.pad'))).toBeNull();
      const drafts = await mockPhone.database.localStorage.get<object>(`drafts.${PERSON}`);
      expect(Object.keys(drafts ?? {})).toEqual([`signature:${a.id}`]);
      await fromToday(a, work);
      expect((await name()).props.value).toBe('Bhanwar Lal');
    },
    TEST_MS,
  );

  it(
    "never records one job's delivery with a camera left open for another's",
    async () => {
      const opened = await twoJobs();
      const { a, b, office, phone } = opened;
      office.setOnline(false);
      const work = WORK.material;
      // The camera has no Back of its own, so the job is changed the other three ways.
      const ways = Object.entries(WAYS).filter(([way]) => way !== 'Back and another job');
      await openJob(a, work);
      for (const [, change] of ways) {
        await fireEvent.press(await screen.findByRole('button', { name: TAKE.material }));
        expect(screen.getByRole('button', { name: 'shutter' })).toBeTruthy();
        await change(opened, b, work);
        await screen.findByText(shown('CH/0002'));
        expect(screen.queryByRole('button', { name: 'shutter' })).toBeNull();
        await phone.today();
        await openJob(a, work);
        await screen.findByText(shown('CH/0001'));
      }
      await fromToday(b, work);
      await screen.findByText(shown('CH/0002'));
      await press(TAKE.material);
      await press('shutter');
      await screen.findByText(t('material.photoTaken'));
      await press(t('material.recordNamed', { number: 7 }));
      expect(await screen.findByText(t('material.arrivalWaiting'))).toBeTruthy();
      expect((await inputs('inventory.dispatch.arrive')).map((s) => s.projectId)).toEqual([b.id]);
    },
    TEST_MS,
  );
});

/** The customer signs on the page that is open, and it is kept. */
async function sign(name: string): Promise<void> {
  await fireEvent.changeText(await screen.findByLabelText(t('signature.name')), name);
  await drawLine(screen.getByLabelText(t('signature.pad')));
  await press(t('signature.accept'));
  await screen.findByText(t('signature.signedWaits'));
}

const goTo = (place: '/check-in' | '/expenses' | '/settings') =>
  act(() => {
    router.navigate(place);
  });
/** A new claim's first spend, with only its amount typed: it stays on the phone. */
async function openSpend(): Promise<void> {
  await goTo('/expenses');
  await fireEvent.press(await screen.findByRole('button', { name: t('expenses.newClaim') }));
  await fireEvent.changeText(await screen.findByLabelText(t('expenses.amount')), '640');
}

/**
 * Every question and sheet of the app but the one that signs out over the authenticator code, where
 * no job shows: how it is opened on the first job, and its words.
 */
const ASKED: Record<
  string,
  {
    handover?: { visit: boolean };
    open: (a: Job) => Promise<void>;
    says: string;
    /** The place of the bar it was opened on, when that is no job's page. */
    place?: '/check-in' | '/expenses' | '/settings';
  }
> = {
  'the person checked out': {
    open: async () => {
      await goTo('/check-in');
      await fireEvent.press(await screen.findByRole('button', { name: t('checkIn.takePhoto') }));
      await press('shutter');
      await waitFor(async () => {
        expect(await inputs('hr.attendance.check_in')).toHaveLength(1);
      });
      await fireEvent.press(await screen.findByRole('button', { name: t('checkIn.checkOut') }));
    },
    says: t('checkIn.askOut'),
    place: '/check-in',
  },
  'the sheet of what a spend also offers': {
    open: async () => {
      await openSpend();
      await press(t('expenses.moreForSpend'));
    },
    says: t('parts.close'),
    place: '/expenses',
  },
  'a spend removed': {
    open: async () => {
      await openSpend();
      await press(t('expenses.moreForSpend'));
      await press(t('expenses.removeLine'));
    },
    says: t('expenses.askRemove'),
    place: '/expenses',
  },
  'a step marked done': {
    handover: { visit: false },
    open: async (a) => {
      await openJob(a, WORK.signature);
      await sign('Bhanwar Lal');
      await press(t('jobs.backToJob'));
      await fireEvent.press(await screen.findByRole('button', { name: t('jobs.markDone') }));
    },
    says: t('jobs.askStep', { step: t('jobs.stepNames.handover') }),
  },
  'a visit marked done': {
    handover: { visit: true },
    open: (a) => openJob(a, t('jobs.markVisitDone')),
    says: t('jobs.askVisit'),
  },
  'the sheet of what a job also offers': {
    open: async (a) => {
      await fireEvent.press(await screen.findByRole('button', { name: new RegExp(a.no) }));
      await fireEvent.press(await screen.findByRole('button', { name: t('jobs.more') }));
    },
    says: t('parts.close'),
  },
  'a checklist sent': {
    open: async (a) => {
      await openJob(a, WORK.checklist);
      await fireEvent.changeText(await screen.findByLabelText('Pump depth'), '45');
      await pressRadio(t('checklist.yes'));
      await press(TAKE.checklist);
      await press('shutter');
      await screen.findByText(t('checklist.photos', { count: 1 }));
      await press(t('checklist.submit'));
    },
    says: t('checklist.askSend'),
  },
  'a photo of a checklist taken off': {
    open: async (a) => {
      await openJob(a, WORK.checklist);
      await fireEvent.press(await screen.findByRole('button', { name: TAKE.checklist }));
      await press('shutter');
      await screen.findByText(t('checklist.photos', { count: 1 }));
      await press(t('photos.removeNamed', { photo: t('photos.number', { number: 1 }) }));
    },
    says: t('photos.askRemoveTitle'),
  },
  'a survey submitted': {
    open: async (a) => {
      await openJob(a, WORK.survey);
      for (const field of await screen.findAllByLabelText(/, in |^Water|^Drop|^Outlet|^Pipe/)) {
        if (field.type === 'TextInput') await fireEvent.changeText(field, '20');
      }
      for (const choice of ['pumpType.submersible', 'drive.grid', 'pipeMaterial.hdpe'] as const) {
        await pressRadio(t(`survey.choices.${choice}`));
      }
      await press(t('survey.submit'));
    },
    says: t('survey.askSubmit'),
  },
  'a photo of a survey taken off': {
    open: async (a) => {
      await openJob(a, WORK.survey);
      const level = t('survey.fields.staticLevelM');
      await fireEvent.changeText(await screen.findByLabelText(level), '9');
      await fireEvent.press(await screen.findByRole('button', { name: TAKE.survey }));
      await press('shutter');
      const photo = t('photos.number', { number: 1 });
      await screen.findByText(photo);
      await press(t('photos.removeNamed', { photo }));
    },
    says: t('photos.askRemoveTitle'),
  },
  'the photo of a delivery taken off': {
    open: async (a) => {
      await openJob(a, WORK.material);
      await fireEvent.press(await screen.findByRole('button', { name: TAKE.material }));
      await press('shutter');
      await screen.findByText(t('material.photoTaken'));
      await press(t('photos.removeNamed', { photo: t('material.photoOf') }));
    },
    says: t('photos.askRemoveTitle'),
  },
  'a signature cleared': {
    handover: { visit: false },
    open: async (a) => {
      await openJob(a, WORK.signature);
      await drawLine(await screen.findByLabelText(t('signature.pad')));
      await press(t('signature.clear'));
    },
    says: t('signature.askClear'),
  },
  'a signature taken again': {
    handover: { visit: false },
    open: async (a) => {
      await openJob(a, WORK.signature);
      await sign('Bhanwar Lal');
      await press(t('signature.again'));
    },
    says: t('signature.askAgain'),
  },
  'the phone signed out': {
    open: async () => {
      await act(() => {
        router.navigate('/settings');
      });
      await fireEvent.press(await screen.findByRole('button', { name: t('settings.signOut') }));
    },
    says: t('settings.askSignOut'),
    place: '/settings',
  },
};

describe('what is open when an alert opens another job', () => {
  const asked = (says: string) => screen.queryAllByText(says, { includeHiddenElements: true });
  for (const [what, { handover, open, says, place }] of Object.entries(ASKED)) {
    it(
      `closes, and is asked of neither job: ${what}`,
      async () => {
        const { a, b, office, phone } = await twoJobs(handover);
        office.setOnline(false);
        await open(a);
        expect(await screen.findByText(says)).toBeTruthy();
        // What is typed in a survey is handed over as it is left; nothing that was asked is done.
        const done = async () =>
          (await outbox()).map((r) => r.name).filter((name) => name !== 'projects.survey.save');
        const before = await done();
        await phone.tapNotice(b.id);
        await screen.findByRole('header', { name: 'Kamla Devi' });
        expect(asked(says)).toHaveLength(0);
        for (const yes of [
          t('jobs.askYes'),
          t('photos.removeYes'),
          t('settings.signOutYes'),
          t('checkIn.askOutYes'),
          t('expenses.removeYes'),
        ]) {
          expect(screen.queryByRole('button', { name: yes })).toBeNull();
        }
        // Nor does it wait on the first job for the person's next look at it.
        await phone.tapNotice(a.id);
        await screen.findByRole('header', { name: 'Bhanwar Lal' });
        expect(asked(says)).toHaveLength(0);
        if (place !== undefined) {
          await goTo(place);
          expect(asked(says)).toHaveLength(0);
        }
        expect(await done()).toEqual(before);
      },
      TEST_MS,
    );
  }

  for (const [work, one, none] of [
    ['survey', t('photos.number', { number: 1 }), t('survey.saveFirst')],
    ['checklist', t('checklist.photos', { count: 1 }), t('checklist.noPhoto')],
  ] as const) {
    it(
      `keeps a camera to the job it was opened for: ${work}`,
      async () => {
        const { a, b, office, phone } = await twoJobs();
        office.setOnline(false);
        await openJob(a, WORK[work]);
        if (work === 'survey') {
          const level = t('survey.fields.staticLevelM');
          await fireEvent.changeText(await screen.findByLabelText(level), '9');
        }
        await fireEvent.press(await screen.findByRole('button', { name: TAKE[work] }));
        const shutter = () => screen.queryByRole('button', { name: 'shutter' });
        expect(shutter()).toBeTruthy();
        await phone.tapNotice(b.id);
        await screen.findByRole('header', { name: 'Kamla Devi' });
        expect(shutter()).toBeNull();
        // The first job's camera is still the first job's.
        await phone.tapNotice(a.id);
        await screen.findByRole('header', { name: 'Bhanwar Lal' });
        await openWork(WORK[work]);
        await press('shutter');
        expect(await screen.findByText(one)).toBeTruthy();
        // Opened again there, it is not open on the second job's own page.
        await press(TAKE[work]);
        await phone.tapNotice(b.id);
        await screen.findByRole('header', { name: 'Kamla Devi' });
        await openWork(WORK[work]);
        expect(shutter()).toBeNull();
        expect(await screen.findByText(none)).toBeTruthy();
      },
      TEST_MS,
    );
  }

  it(
    "keeps a check-in's camera to its place, and a claim's to its spend",
    async () => {
      const { a, b, office, phone } = await twoJobs();
      office.setOnline(false);
      const alert = async () => {
        await phone.tapNotice(b.id);
        await screen.findByRole('header', { name: 'Kamla Devi' });
        expect(screen.queryByRole('button', { name: 'shutter' })).toBeNull();
      };
      const go = (to: '/check-in' | '/expenses') =>
        act(() => {
          router.navigate(to);
        });
      await go('/check-in');
      await fireEvent.press(await screen.findByRole('radio', { name: new RegExp(a.no) }));
      await press(t('checkIn.takePhoto'));
      await alert();
      // The camera is closed, and the place still chosen: a photo of now is taken for it.
      await go('/check-in');
      expect(screen.queryByRole('button', { name: 'shutter' })).toBeNull();
      await press(t('checkIn.takePhoto'));
      await press('shutter');
      await waitFor(async () => {
        expect(await inputs('hr.attendance.check_in')).toMatchObject([{ projectId: a.id }]);
      });

      await go('/expenses');
      await fireEvent.press(await screen.findByRole('button', { name: t('expenses.newClaim') }));
      const job = () => screen.getByRole('radio', { name: new RegExp(`^Bhanwar Lal.*${a.no}`) });
      await fireEvent.press(job());
      await press(t('expenses.photograph'));
      await alert();
      await go('/expenses');
      expect(screen.queryByRole('button', { name: 'shutter' })).toBeNull();
      expect(job().props.accessibilityState).toEqual({ selected: true });
      await press(t('expenses.photograph'));
      await press('shutter');
      expect(await screen.findByText(t('expenses.receiptPhoto'))).toBeTruthy();
      expect(job().props.accessibilityState).toEqual({ selected: true });
    },
    TEST_MS,
  );
});

/** The three screens that take a photo of the job, by its purpose, up to the open camera. */
const CAMERAS: Record<string, (job: Job) => Promise<void>> = {
  survey_photo: async (job) => {
    await fromToday(job, WORK.survey);
    await fireEvent.changeText(await screen.findByLabelText(t('survey.fields.staticLevelM')), '9');
    await fireEvent.press(await screen.findByRole('button', { name: TAKE.survey }));
  },
  qc_photo: async (job) => {
    await fromToday(job, WORK.checklist);
    await fireEvent.press(await screen.findByRole('button', { name: TAKE.checklist }));
  },
  arrival_photo: async (job) => {
    await fromToday(job, WORK.material);
    await fireEvent.press(await screen.findByRole('button', { name: TAKE.material }));
  },
};

describe('what is open when the office takes the job away, and gives it back', () => {
  /** The office takes the job from the person, and the phone hears of it; then it comes back. */
  async function takenAndBack({ office, phone }: Opened, job: Job): Promise<void> {
    const record = office.records.get(job.id)?.record ?? {};
    office.setOnline(true);
    office.remove(job.id);
    await phone.wake();
    expect(await screen.findByText(t('jobs.missing'))).toBeTruthy();
    office.put('projects', job.id, record);
    await phone.wake();
    await waitFor(() => {
      expect(screen.queryByText(t('jobs.missing'))).toBeNull();
    });
  }

  for (const [what, { handover, open, says, place }] of Object.entries(ASKED)) {
    if (place !== undefined) continue;
    it(
      `does not ask again by itself: ${what}`,
      async () => {
        const opened = await twoJobs(handover);
        opened.office.setOnline(false);
        await open(opened.a);
        expect(await screen.findByText(says)).toBeTruthy();
        await takenAndBack(opened, opened.a);
        expect(screen.queryAllByText(says, { includeHiddenElements: true })).toHaveLength(0);
      },
      TEST_MS,
    );
  }

  for (const purpose of Object.keys(CAMERAS)) {
    it(
      `does not open the camera again by itself: ${purpose}`,
      async () => {
        const opened = await twoJobs();
        opened.office.setOnline(false);
        await CAMERAS[purpose]?.(opened.a);
        expect(screen.getByRole('button', { name: 'shutter' })).toBeTruthy();
        await takenAndBack(opened, opened.a);
        expect(screen.queryByRole('button', { name: 'shutter' })).toBeNull();
      },
      TEST_MS,
    );
  }
});

describe("a job's work", () => {
  it(
    'shows the signature that is kept when a new one was begun and left',
    async () => {
      const { a, office } = await twoJobs({ visit: false });
      office.setOnline(false);
      await openJob(a, WORK.signature);
      await sign('Bhanwar Lal');
      await press(t('signature.again'));
      await press(t('signature.againYes'));
      expect(await screen.findByLabelText(t('signature.pad'))).toBeTruthy();
      await back();
      await openWork(WORK.signature);
      expect(await screen.findByText(t('signature.signedWaits'))).toBeTruthy();
      expect(screen.queryByLabelText(t('signature.pad'))).toBeNull();
      expect(await inputs('projects.handover.sign')).toHaveLength(1);
    },
    TEST_MS,
  );

  it(
    'says whose job it is, and Back opens that job, on the button and on the phone',
    async () => {
      const { a, b, phone } = await twoJobs();
      for (const [job, customer] of [
        [a, 'Bhanwar Lal'],
        [b, 'Kamla Devi'],
      ] as const) {
        await openJob(job, WORK.survey);
        for (const [i, work] of Object.values(WORK).entries()) {
          if (i > 0) await openWork(work);
          expect(
            await screen.findByText(
              t('jobs.line', { name: `${customer}, Kishangarh`, number: shown(job.no) }),
            ),
          ).toBeTruthy();
          if (i % 2 === 0) await back();
          else await phone.phoneBack();
          // The job itself, by its customer as the title and the steps under it.
          expect(await screen.findByRole('header', { name: customer })).toBeTruthy();
          expect(screen.getByRole('header', { name: t('jobs.steps') })).toBeTruthy();
          expect(screen.getByText(new RegExp(shown(job.no)))).toBeTruthy();
        }
        // From the job, Back is Today, both ways.
        if (job === a) await back();
        else await phone.phoneBack();
        expect(await screen.findByText(t('today.otherJobs'))).toBeTruthy();
      }
    },
    TEST_MS,
  );

  it(
    'keeps each photo with the place it was taken at, not where the screen was opened',
    async () => {
      const { a, office } = await twoJobs();
      office.setOnline(false);
      const move = (step: number) => {
        where.position = { ...HERE, lat: HERE.lat + step / 100 };
        where.now = new Date(where.now.getTime() + 10 * 60_000);
        return where.position;
      };
      const taken = async (purpose: string) => {
        const photos = await mockPhone.database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();
        return photos.filter((p) => p.purpose === purpose).map((p) => p.position);
      };
      // Each screen is opened, its camera opened, and the person walks on before the picture.
      await openJob(a, WORK.survey);
      await fireEvent.changeText(
        await screen.findByLabelText(t('survey.fields.staticLevelM')),
        '120',
      );
      await fireEvent.press(await screen.findByRole('button', { name: TAKE.survey }));
      const atSurvey = move(1);
      await press('shutter');
      expect(await screen.findByText(t('photos.number', { number: 1 }))).toBeTruthy();
      expect(await taken('survey_photo')).toEqual([atSurvey]);

      await fromToday(a, WORK.checklist);
      await fireEvent.press(await screen.findByRole('button', { name: TAKE.checklist }));
      const atCheck = move(2);
      await press('shutter');
      expect(await screen.findByText(t('checklist.photos', { count: 1 }))).toBeTruthy();
      expect(await taken('qc_photo')).toEqual([atCheck]);

      await fromToday(a, WORK.material);
      await fireEvent.press(await screen.findByRole('button', { name: TAKE.material }));
      const atArrival = move(3);
      await press('shutter');
      expect(await screen.findByText(t('material.photoTaken'))).toBeTruthy();
      expect(await taken('arrival_photo')).toEqual([atArrival]);

      await fromToday(a, WORK.signature);
      await fireEvent.changeText(await screen.findByLabelText(t('signature.name')), 'Bhanwar Lal');
      await drawLine(screen.getByLabelText(t('signature.pad')));
      const atHandover = move(4);
      await press(t('signature.accept'));
      expect(await screen.findByText(t('signature.signedWaits'))).toBeTruthy();
      expect(await taken('signature')).toEqual([atHandover]);
    },
    TEST_MS,
  );
});

/** What each screen's list of photos says with one taken, and the button that asks to remove it. */
const PHOTO = t('photos.number', { number: 1 });
const TAKEN: Record<string, { says: string; remove: string }> = {
  survey_photo: { says: PHOTO, remove: t('photos.removeNamed', { photo: PHOTO }) },
  qc_photo: {
    says: t('checklist.photos', { count: 1 }),
    remove: t('photos.removeNamed', { photo: PHOTO }),
  },
  arrival_photo: {
    says: t('material.photoTaken'),
    remove: t('photos.removeNamed', { photo: t('material.photoOf') }),
  },
};

describe("a photo of a job, taken with the app's own camera", () => {
  const PICTURE = { uri: 'file:///camera/1.jpg', width: 4000, height: 3000 };
  const photos = async () =>
    (await mockPhone.database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch()).filter(
      (p) => p.lastReason !== PHOTO_MISSING,
    );
  /** The job's phone, whose place is asked for and not found until `found` says so. */
  async function indoors() {
    const opened = await twoJobs();
    opened.office.setOnline(false);
    const real = (jest.requireActual('../capture/device') as typeof device).deviceCapture;
    const waiting = new Set<(fix: device.Fix | undefined) => void>();
    Object.assign(mockPhone.capture, { Camera: real.Camera });
    mockPhone.capture.position = () => new Promise((resolve) => waiting.add(resolve));
    mockPicture = () => Promise.resolve(PICTURE);
    const found = (place: typeof HERE | undefined) =>
      act(() => {
        for (const resolve of waiting) {
          resolve(place && { position: place, at: where.now.getTime() });
        }
        waiting.clear();
      });
    return { ...opened, found };
  }

  for (const purpose of Object.keys(CAMERAS)) {
    it(
      `leaves nothing when it is given up before the shutter: ${purpose}`,
      async () => {
        const { a, phone, found } = await indoors();
        await CAMERAS[purpose]?.(a);
        const before = (await outbox()).length;
        await press(t('capture.cancel'));
        expect(screen.queryByRole('button', { name: t('capture.shoot') })).toBeNull();
        await CAMERAS[purpose]?.(a);
        // The phone's Back closes the camera, then the work, then the job.
        await phone.phoneBack();
        expect(screen.queryByRole('button', { name: t('capture.shoot') })).toBeNull();
        expect(screen.queryByRole('header', { name: t('jobs.steps') })).toBeNull();
        await phone.phoneBack();
        expect(await screen.findByRole('header', { name: t('jobs.steps') })).toBeTruthy();
        await found(HERE);
        expect(await photos()).toEqual([]);
        expect(await outbox()).toHaveLength(purpose === 'survey_photo' ? before + 1 : before);
        expect(await inputs('projects.survey.photo.add')).toEqual([]);
      },
      TEST_MS,
    );

    it(
      `is on the phone at the shutter, whatever comes of its place, and can be removed: ${purpose}`,
      async () => {
        const { a, phone, found } = await indoors();
        let develop: (picture: typeof PICTURE) => void = () => undefined;
        mockPicture = () =>
          new Promise((resolve) => {
            develop = resolve;
          });
        await CAMERAS[purpose]?.(a);
        await press(t('capture.shoot'));
        // Cancel is off for the moment the picture is kept, so it never says "nothing" of a photo.
        const cancel = screen.getByRole('button', { name: t('capture.cancel') });
        expect(cancel.props.accessibilityState).toMatchObject({ disabled: true });
        await fireEvent.press(cancel);
        // The phone's own Back waits with it, and the photo is kept under its job.
        await phone.phoneBack();
        expect(screen.getByRole('button', { name: t('capture.cancel') })).toBeTruthy();
        await act(() => {
          develop(PICTURE);
        });
        await waitFor(async () => {
          expect((await photos()).map((p) => [p.purpose, p.position])).toEqual([[purpose, null]]);
        });
        // The person looks at it, and goes on with it.
        expect(await screen.findByRole('image', { name: t('capture.taken') })).toBeTruthy();
        await press(t('capture.use'));
        expect(await screen.findByText(TAKEN[purpose]?.says ?? '')).toBeTruthy();
        expect(await inputs('inventory.dispatch.arrive')).toEqual([]);
        // The place comes later, and joins the photo.
        await found(HERE);
        await waitFor(async () => {
          expect((await photos()).map((p) => p.position)).toEqual([HERE]);
        });
        await press(TAKEN[purpose]?.remove ?? '');
        expect(await screen.findByText(t('photos.askRemoveTitle'))).toBeTruthy();
        expect(await photos()).toHaveLength(1);
        await press(t('photos.removeYes'));
        await waitFor(() => {
          expect(screen.queryByText(TAKEN[purpose]?.says ?? '')).toBeNull();
        });
        if (purpose === 'survey_photo') {
          expect(await inputs('projects.survey.photo.remove')).toHaveLength(1);
        } else {
          await waitFor(async () => {
            expect(await photos()).toEqual([]);
          });
          expect((await outbox()).filter((r) => r.photos.length > 0)).toEqual([]);
        }
      },
      TEST_MS,
    );
  }

  it(
    'is no sooner kept than a signature, which waits for no place at Accept either',
    async () => {
      const { a, found } = await indoors();
      await fromToday(a, WORK.signature);
      await sign('Bhanwar Lal');
      expect((await photos()).map((p) => [p.purpose, p.position])).toEqual([['signature', null]]);
      expect(await inputs('projects.handover.sign')).toHaveLength(1);
      await found(HERE);
      await waitFor(async () => {
        expect((await photos()).map((p) => p.position)).toEqual([HERE]);
      });
      expect(await inputs('projects.handover.sign')).toHaveLength(1);
    },
    TEST_MS,
  );

  it(
    'goes to the office with the place found after it was taken, and ahead of the survey',
    async () => {
      const { a, office, phone, found } = await indoors();
      office.setOnline(true);
      await CAMERAS.survey_photo?.(a);
      await press(t('capture.shoot'));
      await fireEvent.press(await screen.findByRole('button', { name: t('capture.use') }));
      await screen.findByText(TAKEN.survey_photo?.says ?? '');
      // Everything the phone does while it looks: the uploader at the shutter, Send now.
      await act(() => {
        router.navigate('/settings');
      });
      await fireEvent.press(await screen.findByRole('button', { name: t('sync.retry') }));
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      expect(office.uploads.size).toBe(0);
      await found(HERE);
      await waitFor(() => {
        expect([...office.uploads.values()].map((u) => u.photo.capture)).toEqual([
          expect.objectContaining(HERE),
        ]);
      });
      await phone.today();
    },
    TEST_MS,
  );
});

describe('signing out', () => {
  it(
    'names what is typed and not saved first, and goes only on the person’s word',
    async () => {
      const { a, office } = await twoJobs();
      office.setOnline(false);
      await openJob(a, WORK.survey);
      await fireEvent.changeText(
        await screen.findByLabelText(t('survey.fields.staticLevelM')),
        '40-45',
      );
      await fireEvent.changeText(screen.getByLabelText(t('survey.fields.drawdownM')), '6');
      await act(() => {
        router.navigate('/settings');
      });
      // What the survey takes is handed over as the person leaves it, and waits to be sent; what it
      // does not take is still typed.
      await waitFor(async () => {
        expect((await inputs('projects.survey.save')).map((s) => s.answers)).toEqual([
          { drawdownM: 6 },
        ]);
      });
      await screen.findByText(t('settings.waiting', { count: 1 }));
      const named = [
        t('settings.unsavedShort', { work: `${t('survey.title')}, ${a.no}` }),
        t('settings.keptChanges', { count: 1 }),
        t('settings.signOutConfirm'),
      ].join(' ');
      await press(t('settings.signOut'));
      expect(await screen.findByText(named)).toBeTruthy();
      await press(t('settings.stay'));
      expect(screen.queryByText(named)).toBeNull();
      await press(t('settings.signOut'));
      await screen.findByText(named);
      await press(t('settings.signOutYes'));
      expect(await screen.findByText(t('signIn.intro'))).toBeTruthy();
    },
    TEST_MS,
  );
});
