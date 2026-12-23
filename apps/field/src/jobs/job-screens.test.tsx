import logger from '@nozbe/watermelondb/utils/common/logger';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { t } from '../i18n';
import { createSyncEngine, type SyncEngine } from '../sync/engine';
import { withUploads } from '../test/with-uploads';
import type { OutboxModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { SyncEngineProvider } from '../sync/sync-context';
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
import { ChecklistScreen } from './checklist-screen';
import { JobScreen } from './job-screen';
import { MaterialScreen } from './material-screen';
import type { PhotoFiles } from './photo-files';
import { SignatureScreen } from './signature-screen';
import { SurveyScreen } from './survey-screen';
import { TodayScreen } from './today-screen';

// F3's screens (docs/03-roadmap-appendix/phase4.md §8.4): what the engineer sees of their day and
// their job, and what each press keeps on the phone for the office, on WatermelonDB's LokiJS
// adapter with the office played in memory and a stand-in for the camera and the position.

logger.silence();
const COLD_START_MS = 20_000;
const HERE = { lat: 26.5012, lng: 74.8503, accuracyM: 9 };
let n = 0;

interface Job {
  projectId: string;
  slotId: string;
  dispatchId: string;
}

function seed(office: FakeOffice): Job {
  const siteId = officeId();
  const projectId = officeId();
  const surveyStep = officeId();
  const slotId = officeId();
  const dispatchId = officeId();
  office.put('reference', '00000000-0000-7000-8000-000000000002', companyRecord());
  office.put('customer_sites', siteId, siteRecord(officeId()));
  office.put('projects', projectId, projectRecord(siteId));
  office.put('project_milestones', surveyStep, stepRecord(projectId, 1, 'survey'));
  office.put('project_milestones', officeId(), stepRecord(projectId, 2, 'install'));
  office.put('project_milestones', officeId(), stepRecord(projectId, 3, 'handover'));
  office.put(
    'schedule_slots',
    slotId,
    slotRecord(projectId, surveyStep, new Date(office.now() - 30 * 60_000).toISOString()),
  );
  office.put('checklists', officeId(), checklistRecord(officeId(), 'install'));
  office.put('material_issues', dispatchId, materialRecord(projectId));
  return { projectId, slotId, dispatchId };
}

async function synced(office: FakeOffice): Promise<SyncEngine> {
  n += 1;
  const transport = office.transport(PERSON);
  // F5: the uploader sends the photos beside the engine (`test/with-uploads.ts`).
  const engine = withUploads(
    createSyncEngine(memoryDatabase(`job-screens-${String(n)}`), transport, {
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
  engine.database
    .get<OutboxModel>(SYNC_TABLES.outbox)
    .query()
    .fetch()
    .then((rows) => rows.sort((a, b) => a.seq - b.seq));

describe('the Today screen', () => {
  it(
    "lists today's visit with its customer and step, then the other jobs, and opens the job",
    async () => {
      const office = fakeOffice();
      const job = seed(office);
      const other = officeId();
      office.put('projects', other, {
        ...projectRecord(officeId()),
        projectNo: 'SS/PRJ/2026-27/0002',
      });
      const engine = await synced(office);
      const opened: string[] = [];
      await render(
        <SyncEngineProvider value={engine}>
          <TodayScreen
            onOpenJob={(id) => {
              opened.push(id);
            }}
            now={() => new Date(office.now())}
          />
        </SyncEngineProvider>,
      );
      expect(await screen.findByLabelText(t('today.visitsTitle'))).toBeTruthy();
      // The visit, and the other job of the same customer.
      expect(screen.getByText(`${t('jobs.stepNames.survey')}, Kishangarh`)).toBeTruthy();
      expect(screen.getByText('Bhanwar Lal')).toBeTruthy();
      expect(screen.getByText('Bhanwar Lal, Kishangarh')).toBeTruthy();
      expect(screen.getByText('SS/PRJ/2026-27/0002')).toBeTruthy();
      await fireEvent.press(
        screen.getByRole('button', {
          name: t('today.openJobOf', { place: 'Bhanwar Lal, Kishangarh' }),
        }),
      );
      expect(opened).toEqual([job.projectId]);
    },
    COLD_START_MS,
  );

  it(
    'names the subsidy stage of a PM Surya Ghar visit, whose project has no steps',
    async () => {
      const office = fakeOffice();
      const projectId = officeId();
      office.put('projects', projectId, {
        ...projectRecord(officeId()),
        segment: 'residential_rooftop',
        scheme: 'pm_surya_ghar',
        flow: 'surya_ghar',
      });
      office.put(
        'schedule_slots',
        officeId(),
        slotRecord(projectId, null, new Date(office.now()).toISOString(), {
          subsidyStage: 'net_metering',
        }),
      );
      const engine = await synced(office);
      await render(
        <SyncEngineProvider value={engine}>
          <TodayScreen onOpenJob={() => undefined} now={() => new Date(office.now())} />
        </SyncEngineProvider>,
      );
      expect(
        await screen.findByText(`${t('jobs.stageNames.net_metering')}, Kishangarh`),
      ).toBeTruthy();
    },
    COLD_START_MS,
  );

  it('says nothing is planned when the phone holds no job, and keeps F1’s words', async () => {
    const engine = await synced(fakeOffice());
    await render(
      <SyncEngineProvider value={engine}>
        <TodayScreen onOpenJob={() => undefined} />
      </SyncEngineProvider>,
    );
    expect(await screen.findByText(t('today.emptyTitle'))).toBeTruthy();
  });

  it('says it is reading until the phone has read its records, never that nothing is planned', async () => {
    const office = fakeOffice();
    seed(office);
    const engine = await synced(office);
    let release: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => {
      release = resolve;
    });
    const reading: SyncEngine = {
      ...engine,
      waitingCommands: () => slow.then(() => engine.waitingCommands()),
    };
    await render(
      <SyncEngineProvider value={reading}>
        <TodayScreen onOpenJob={() => undefined} now={() => new Date(office.now())} />
      </SyncEngineProvider>,
    );
    expect(screen.getByText(t('today.reading'))).toBeTruthy();
    expect(screen.queryByText(t('today.emptyTitle'))).toBeNull();
    await act(() => {
      release();
    });
    expect(await screen.findByLabelText(t('today.visitsTitle'))).toBeTruthy();
    expect(screen.queryByText(t('today.reading'))).toBeNull();
  });

  it('says nothing has come from the office yet on a phone that never reached it', async () => {
    const office = fakeOffice();
    office.setOnline(false);
    const engine = await synced(office);
    await render(
      <SyncEngineProvider value={engine}>
        <TodayScreen onOpenJob={() => undefined} />
      </SyncEngineProvider>,
    );
    expect(await screen.findByText(t('today.notReached'))).toBeTruthy();
    expect(screen.queryByText(t('today.emptyTitle'))).toBeNull();
  });
});

describe('the Job screen', () => {
  it(
    "shows the customer's phone as its last four digits and the manager, and marks the visit done",
    async () => {
      const office = fakeOffice();
      const job = seed(office);
      const engine = await synced(office);
      const opened: unknown[] = [];
      await render(
        <SyncEngineProvider value={engine}>
          <JobScreen
            projectId={job.projectId}
            onOpen={(section) => {
              opened.push(section);
            }}
            onBack={() => undefined}
            now={() => new Date(office.now())}
          />
        </SyncEngineProvider>,
      );
      expect(await screen.findByText(t('jobs.phone', { last4: '4321' }))).toBeTruthy();
      expect(screen.getByText('Meena Sharma')).toBeTruthy();
      expect(screen.getByText('Kishangarh, Ajmer, 305801')).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: t('jobs.markVisitDone') }));
      expect(await screen.findByText(t('jobs.visitDoneWaiting'))).toBeTruthy();
      expect((await outbox(engine)).map((r) => [r.name, r.recordId])).toEqual([
        ['projects.slot.done', job.slotId],
      ]);
      await fireEvent.press(
        screen.getByRole('button', {
          name: t('jobs.checklistButton', { step: t('jobs.stepNames.install') }),
        }),
      );
      expect(opened).toEqual([{ kind: 'checklist', stepKey: 'install' }]);
      await fireEvent.press(screen.getByRole('button', { name: t('jobs.signatureButton') }));
      expect(opened).toEqual([{ kind: 'checklist', stepKey: 'install' }, { kind: 'signature' }]);
    },
    COLD_START_MS,
  );
});

describe('the Survey screen', () => {
  it(
    'saves only the answers changed, takes a site photo with its place, and submits once complete',
    async () => {
      const office = fakeOffice();
      const job = seed(office);
      const engine = await synced(office);
      await render(
        <SyncEngineProvider value={engine}>
          <SurveyScreen
            projectId={job.projectId}
            onBack={() => undefined}
            capture={fakeCapture({ position: HERE })}
          />
        </SyncEngineProvider>,
      );
      expect(await screen.findByText(t('survey.saveFirst'))).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: t('survey.save') }));
      expect(await screen.findByText(t('survey.nothingChanged'))).toBeTruthy();
      await fireEvent.press(
        screen.getByRole('radio', { name: t('survey.choices.pumpType.submersible') }),
      );
      await fireEvent.changeText(screen.getByLabelText(t('survey.fields.staticLevelM')), 'thirty');
      await fireEvent.press(screen.getByRole('button', { name: t('survey.save') }));
      expect(
        await screen.findByText(
          t('survey.numberInvalid', { field: t('survey.fields.staticLevelM') }),
        ),
      ).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText(t('survey.fields.staticLevelM')), '30');
      await fireEvent.press(screen.getByRole('button', { name: t('survey.save') }));
      expect(await screen.findByText(t('survey.saved'))).toBeTruthy();
      const [save] = await outbox(engine);
      expect(save?.input).toMatchObject({
        projectId: job.projectId,
        answers: { pumpType: 'submersible', staticLevelM: 30 },
      });
      expect(Object.keys(save?.input.editedAt as object).sort()).toEqual([
        'pumpType',
        'staticLevelM',
      ]);
      // A site photo, taken here.
      await fireEvent.press(screen.getByRole('radio', { name: t('survey.sitePhoto') }));
      await fireEvent.press(await screen.findByRole('button', { name: t('survey.takePhoto') }));
      expect(
        screen.getByText(t('photos.position', { lat: '26.50120', lng: '74.85030' })),
      ).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'shutter' }));
      expect(await screen.findByText(t('survey.photoWaiting', { number: 1 }))).toBeTruthy();
      const rows = await outbox(engine);
      expect(rows[1]?.name).toBe('projects.survey.photo.add');
      expect(rows[1]?.input).toMatchObject({ requirementCode: 'site_photos' });
      // Submit waits for every field.
      await fireEvent.press(screen.getByRole('button', { name: t('survey.submit') }));
      expect(await outbox(engine)).toHaveLength(2);
    },
    COLD_START_MS,
  );
});

describe('the Checklist screen', () => {
  it(
    'asks for every item, takes the photo item’s photo and sends the checklist for sign-off',
    async () => {
      const office = fakeOffice();
      const job = seed(office);
      const engine = await synced(office);
      await render(
        <SyncEngineProvider value={engine}>
          <ChecklistScreen
            projectId={job.projectId}
            stepKey="install"
            onBack={() => undefined}
            capture={fakeCapture({ position: HERE })}
          />
        </SyncEngineProvider>,
      );
      await fireEvent.press(await screen.findByRole('button', { name: t('checklist.submit') }));
      expect(await screen.findByText(t('checklist.incomplete'))).toBeTruthy();
      await fireEvent.press(screen.getByRole('radio', { name: t('checklist.yes') }));
      await fireEvent.press(screen.getByRole('button', { name: t('checklist.takePhoto') }));
      await fireEvent.press(screen.getByRole('button', { name: 'shutter' }));
      expect(await screen.findByText(t('checklist.photos', { count: 1 }))).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: t('checklist.submit') }));
      expect(await screen.findByText(t('checklist.sent'))).toBeTruthy();
      const [row] = await outbox(engine);
      expect(row?.name).toBe('projects.qc.submit');
      expect(row?.photos).toHaveLength(1);
      expect(row?.input.answers).toEqual([
        { key: 'earthing', value: true },
        { key: 'panel_photo', value: row?.photos },
      ]);
    },
    COLD_START_MS,
  );
});

describe('the Material screen', () => {
  it(
    'shows what was sent with its serial, never a value, and records the arrival with a photo',
    async () => {
      const office = fakeOffice();
      const job = seed(office);
      const engine = await synced(office);
      await render(
        <SyncEngineProvider value={engine}>
          <MaterialScreen
            projectId={job.projectId}
            onBack={() => undefined}
            capture={fakeCapture()}
          />
        </SyncEngineProvider>,
      );
      expect(
        await screen.findByText(t('material.challan', { number: 'SMP/DC/2026-27/0007' })),
      ).toBeTruthy();
      expect(screen.getByText(t('material.driver', { name: 'Suresh' }))).toBeTruthy();
      expect(screen.getByText(/SP5-0001/)).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: t('material.recordArrival') }));
      // No position: the photo is still kept, with its time, and the screen says so.
      expect(screen.getByText(t('photos.noPosition'))).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'shutter' }));
      // The photo is kept, and nothing is recorded until the person says so.
      expect(await screen.findByText(t('material.photoTaken'))).toBeTruthy();
      expect(await outbox(engine)).toEqual([]);
      await fireEvent.press(screen.getByRole('button', { name: t('material.recordArrival') }));
      expect(await screen.findByText(t('material.arrivalWaiting'))).toBeTruthy();
      const [row] = await outbox(engine);
      expect([row?.name, row?.recordId]).toEqual(['inventory.dispatch.arrive', job.dispatchId]);
    },
    COLD_START_MS,
  );
});

describe('the Signature screen', () => {
  const touchHistory = {
    numberActiveTouches: 1,
    indexOfSingleActiveTouch: 0,
    mostRecentTimeStamp: 1,
    touchBank: [
      {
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
      },
    ],
  };

  it(
    'asks for the signature and the name, then keeps the drawn PNG for the handover step',
    async () => {
      const office = fakeOffice();
      const job = seed(office);
      const engine = await synced(office);
      const written: Uint8Array[] = [];
      const files: PhotoFiles = {
        keep: (uri) => Promise.resolve(uri),
        write: (bytes, name) => {
          written.push(bytes);
          return Promise.resolve(`file:///documents/photos/${name}`);
        },
        drop: () => undefined,
      };
      await render(
        <SyncEngineProvider value={engine}>
          <SignatureScreen
            projectId={job.projectId}
            onBack={() => undefined}
            capture={fakeCapture({ position: HERE })}
            files={files}
          />
        </SyncEngineProvider>,
      );
      await fireEvent.press(await screen.findByRole('button', { name: t('signature.accept') }));
      expect(await screen.findByText(t('signature.needsInk'))).toBeTruthy();
      const pad = screen.getByLabelText(t('signature.pad'));
      await fireEvent(pad, 'layout', { nativeEvent: { layout: { width: 300, height: 200 } } });
      await fireEvent(pad, 'responderGrant', {
        nativeEvent: { locationX: 10, locationY: 10 },
        touchHistory,
      });
      await fireEvent(pad, 'responderMove', {
        nativeEvent: { locationX: 60, locationY: 40, touches: [] },
        touchHistory,
      });
      await fireEvent.press(screen.getByRole('button', { name: t('signature.accept') }));
      expect(await screen.findByText(t('signature.needsName'))).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText(t('signature.name')), 'Bhanwar Lal');
      const kept = jest.spyOn(engine.database.localStorage, 'set');
      await fireEvent.press(screen.getByRole('button', { name: t('signature.accept') }));
      await waitFor(async () => {
        expect((await outbox(engine)).map((r) => r.name)).toEqual(['projects.handover.sign']);
      });
      expect(written).toHaveLength(1);
      expect([...(written[0] ?? new Uint8Array(0)).subarray(1, 4)]).toEqual([0x50, 0x4e, 0x47]);
      const [row] = await outbox(engine);
      expect(row?.input).toMatchObject({ projectId: job.projectId, signerName: 'Bhanwar Lal' });
      // The draft had the signature's id before it was recorded, so it is never taken for another.
      expect(JSON.stringify(kept.mock.calls[0])).toContain(String(row?.input.signatureId));
      expect(
        await screen.findByText(
          t('signature.taken', { name: 'Bhanwar Lal', time: '2026-11-28 10:00' }),
        ),
      ).toBeTruthy();
    },
    COLD_START_MS,
  );
});
