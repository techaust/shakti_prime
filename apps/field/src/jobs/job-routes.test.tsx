import logger from '@nozbe/watermelondb/utils/common/logger';
import type { Database } from '@nozbe/watermelondb';
import { fireEvent, screen } from '@testing-library/react-native';
import { t } from '../i18n';
import type { OutboxModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { fakeCapture } from '../test/fake-capture';
import {
  checklistRecord,
  companyRecord,
  fakeOffice,
  materialRecord,
  officeId,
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
jest.mock('../capture/device', () => ({
  get deviceCapture() {
    return mockPhone.capture;
  },
}));

// Work typed for one job, through every way of changing job, with the real app and the real router
// (`test/open-app.tsx`): the router keeps one copy of each job screen for every job, so nothing
// but the app itself keeps one job's work from the next.

logger.silence();
const TEST_MS = 60_000;
const HERE = { lat: 26.5012, lng: 74.8503, accuracyM: 9 };
let n = 0;
let mockPhone: { api: unknown; database: Database; capture: ReturnType<typeof fakeCapture> };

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
  mockPhone = {
    api: officeApi(office),
    database: memoryDatabase(`job-routes-${String(n)}`),
    capture: fakeCapture({ position: HERE }),
  };
  const phone = await openApp();
  await screen.findByRole('button', { name: new RegExp(B) });
  return { office, a, b, phone };
}
type Opened = Awaited<ReturnType<typeof twoJobs>>;

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));

/** From wherever the app is, by its Back buttons to Today, then the job and the work. */
async function fromToday(job: Job, work: string): Promise<void> {
  for (let i = 0; i < 4 && screen.queryByText(t('today.visitsTitle')) === null; i += 1) {
    await press(t('jobs.back'));
  }
  await openJob(job, work);
}

async function openJob(job: Job, work: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name: new RegExp(job.no) }));
  await fireEvent.press(await screen.findByRole('button', { name: work }));
}

/** Every way a person changes job. */
const WAYS: Record<string, (opened: Opened, job: Job, work: string) => Promise<void>> = {
  'Back and another job': (_opened, job, work) => fromToday(job, work),
  "the phone's own Back": async ({ phone }, job, work) => {
    for (let i = 0; i < 4 && screen.queryByText(t('today.visitsTitle')) === null; i += 1) {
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
    await fireEvent.press(await screen.findByRole('button', { name: work }));
  },
};

const outbox = async () =>
  (await mockPhone.database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch()).sort(
    (x, y) => x.seq - y.seq,
  );
const inputs = async (name: string) =>
  (await outbox()).filter((r) => r.name === name).map((r) => r.input);

describe('two jobs, one phone', () => {
  it(
    "keeps each job's survey answers to itself, and gives each survey its own id",
    async () => {
      const opened = await twoJobs();
      const { a, b, office } = opened;
      office.setOnline(false);
      const level = () => screen.getByLabelText(t('survey.fields.staticLevelM')).props.value;
      await fromToday(a, t('jobs.surveyButton'));
      await fireEvent.changeText(
        await screen.findByLabelText(t('survey.fields.staticLevelM')),
        '120',
      );
      for (const change of Object.values(WAYS)) {
        await change(opened, b, t('jobs.surveyButton'));
        await screen.findByLabelText(t('survey.fields.staticLevelM'));
        expect(level()).toBe('');
        await change(opened, a, t('jobs.surveyButton'));
        await screen.findByDisplayValue('120');
      }
      await fromToday(b, t('jobs.surveyButton'));
      await press(t('survey.save'));
      expect(await screen.findByText(t('survey.nothingChanged'))).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText(t('survey.fields.staticLevelM')), '30');
      await press(t('survey.save'));
      expect(await screen.findByText(t('survey.saved'))).toBeTruthy();
      await fromToday(a, t('jobs.surveyButton'));
      await screen.findByDisplayValue('120');
      // Neither the other job's message nor its answer is here.
      expect(screen.queryByText(t('survey.saved'))).toBeNull();
      await press(t('survey.save'));
      expect(await screen.findByText(t('survey.saved'))).toBeTruthy();
      const saves = await inputs('projects.survey.save');
      expect(saves.map((s) => [s.projectId, s.answers])).toEqual([
        [b.id, { staticLevelM: 30 }],
        [a.id, { staticLevelM: 120 }],
      ]);
      expect(new Set(saves.map((s) => s.surveyId)).size).toBe(2);
    },
    TEST_MS,
  );
});
