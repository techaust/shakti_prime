import logger from '@nozbe/watermelondb/utils/common/logger';
import type { Database } from '@nozbe/watermelondb';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { PHOTO_MISSING } from '../auth/api';
import type * as device from '../capture/device';
import { t } from '../i18n';
import type { OutboxModel, PhotoModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { whole } from '../dates';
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
  stepRecord,
  type FakeOffice,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { officeApi, openApp } from '../test/open-app';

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

/** A job with an installation checklist, a delivery on the way and a handover step. */
function putJob(office: FakeOffice, projectNo: string, customerName: string): Job {
  const siteId = officeId();
  const id = officeId();
  office.put('customer_sites', siteId, siteRecord(officeId()));
  office.put('projects', id, { ...projectRecord(siteId), projectNo, customerName });
  office.put('project_milestones', officeId(), stepRecord(id, 1, 'survey'));
  office.put('project_milestones', officeId(), stepRecord(id, 2, 'install'));
  office.put('project_milestones', officeId(), stepRecord(id, 3, 'handover'));
  office.put('material_issues', officeId(), {
    ...materialRecord(id),
    challanNo: `CH/${projectNo.slice(-4)}`,
  });
  return { id, no: projectNo };
}

async function twoJobs() {
  const office = fakeOffice();
  office.put('reference', '00000000-0000-7000-8000-000000000002', companyRecord());
  const a = putJob(office, A, 'Bhanwar Lal');
  const b = putJob(office, B, 'Kamla Devi');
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

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));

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
    await screen.findByText(new RegExp(whole(job.no)));
    await openWork(work);
  },
};

const outbox = async () =>
  (await mockPhone.database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch()).sort(
    (x, y) => x.seq - y.seq,
  );
const inputs = async (name: string) =>
  (await outbox()).filter((r) => r.name === name).map((r) => r.input);

/** A line drawn on the signature pad. */
async function sign(pad: ReturnType<typeof screen.getByLabelText>): Promise<void> {
  const touch = {
    touchActive: true,
    startPageX: 10,
    startPageY: 10,
    startTimeStamp: 0,
    currentPageX: 60,
    currentPageY: 40,
    currentTimeStamp: 1,
    previousPageX: 10,
    previousPageY: 10,
    previousTimeStamp: 0,
  };
  const touchHistory = {
    numberActiveTouches: 1,
    indexOfSingleActiveTouch: 0,
    mostRecentTimeStamp: 1,
    touchBank: [touch],
  };
  await fireEvent(pad, 'layout', { nativeEvent: { layout: { width: 300, height: 200 } } });
  await fireEvent(pad, 'responderGrant', {
    nativeEvent: { locationX: 10, locationY: 10 },
    touchHistory,
  });
  await fireEvent(pad, 'responderMove', {
    nativeEvent: { locationX: 60, locationY: 40, touches: [] },
    touchHistory,
  });
}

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
      await sign(screen.getByLabelText(t('signature.pad')));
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
      await sign(screen.getByLabelText(t('signature.pad')));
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
        await screen.findByText('CH/0002');
        expect(screen.queryByRole('button', { name: 'shutter' })).toBeNull();
        await phone.today();
        await openJob(a, work);
        await screen.findByText('CH/0001');
      }
      await fromToday(b, work);
      await screen.findByText('CH/0002');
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

describe("a job's work", () => {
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
              t('jobs.line', { name: `${customer}, Kishangarh`, number: whole(job.no) }),
            ),
          ).toBeTruthy();
          if (i % 2 === 0) await back();
          else await phone.phoneBack();
          // The job itself, by its customer as the title and the steps under it.
          expect(await screen.findByRole('header', { name: customer })).toBeTruthy();
          expect(screen.getByRole('header', { name: t('jobs.steps') })).toBeTruthy();
          expect(screen.getByText(new RegExp(whole(job.no)))).toBeTruthy();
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
      await sign(screen.getByLabelText(t('signature.pad')));
      const atHandover = move(4);
      await press(t('signature.accept'));
      expect(await screen.findByText(t('signature.signedWaits'))).toBeTruthy();
      expect(await taken('signature')).toEqual([atHandover]);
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
