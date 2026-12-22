import type { Database } from '@nozbe/watermelondb';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { closeDrafts } from '../capture/drafts';
import { t } from '../i18n';
import { createSyncEngine, type EngineOptions, type SyncEngine } from '../sync/engine';
import type { OutboxModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { SyncEngineProvider } from '../sync/sync-context';
import { fakeCapture } from '../test/fake-capture';
import {
  checklistRecord,
  fakeOffice,
  officeId,
  PERSON,
  projectRecord,
  stepRecord,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { ChecklistScreen } from './checklist-screen';
import { SURVEY_FIELDS, SurveyScreen } from './survey-screen';
import { unsavedWork } from './unsaved-work';

// What a person typed for a job and did not save (`capture/drafts.ts`): kept on the phone when the
// app is closed, each person's apart, gone with its job or with the person's records, and never sent
// under another.

logger.silence();
const COLD_START_MS = 20_000;
const OWNER = 'engineer@shakti.test';
const LEVEL = t('survey.fields.staticLevelM');
let n = 0;

function phone() {
  const office = fakeOffice();
  const [a, b] = [officeId(), officeId()];
  office.put('projects', a, projectRecord(officeId()));
  office.put('projects', b, { ...projectRecord(officeId()), projectNo: 'SS/PRJ/2026-27/0002' });
  for (const id of [a, b]) {
    office.put('project_milestones', officeId(), stepRecord(id, 1, 'install'));
  }
  office.put('checklists', officeId(), checklistRecord(officeId(), 'install'));
  n += 1;
  const database = memoryDatabase(`unsaved-${String(n)}`);
  const open = async (owner = OWNER, options: EngineOptions = {}): Promise<SyncEngine> => {
    const engine = createSyncEngine(database, office.transport(PERSON), {
      now: office.now,
      owner,
      ...options,
    });
    await engine.syncOnce();
    return engine;
  };
  return { office, database, a, b, open };
}

const survey = (engine: SyncEngine, projectId: string) => (
  <SyncEngineProvider value={engine}>
    <SurveyScreen projectId={projectId} onBack={() => undefined} capture={fakeCapture()} />
  </SyncEngineProvider>
);
const checklist = (engine: SyncEngine, projectId: string) => (
  <SyncEngineProvider value={engine}>
    <ChecklistScreen
      projectId={projectId}
      stepKey="install"
      onBack={() => undefined}
      capture={fakeCapture()}
    />
  </SyncEngineProvider>
);
const keptDrafts = (database: Database, owner = OWNER) =>
  database.localStorage.get<Record<string, unknown>>(`drafts.${owner}`);
const outbox = (engine: SyncEngine) =>
  engine.database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch();

/** Types a level and waits until the phone has kept it. */
async function typeLevel(database: Database, value: string): Promise<void> {
  await fireEvent.changeText(await screen.findByLabelText(LEVEL), value);
  await waitFor(async () => {
    expect(JSON.stringify(await keptDrafts(database))).toContain(`"${value}"`);
  });
}

describe('work typed and not saved', () => {
  it(
    'is there again after the app was closed, and leaves the phone once saved',
    async () => {
      const { database, a, open } = phone();
      const first = await render(survey(await open(), a));
      await typeLevel(database, '120');
      await first.unmount();
      closeDrafts(database);
      const engine = await open();
      await render(survey(engine, a));
      expect(await screen.findByDisplayValue('120')).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: t('survey.save') }));
      expect(await screen.findByText(t('survey.saved'))).toBeTruthy();
      await waitFor(async () => {
        expect(await keptDrafts(database)).toEqual({});
      });
      expect((await outbox(engine))[0]?.input.answers).toEqual({ staticLevelM: 120 });
    },
    COLD_START_MS,
  );

  it('is never shown to another person on the same phone, and leaves it with the records', async () => {
    const { database, a, open } = phone();
    const first = await render(survey(await open(), a));
    await typeLevel(database, '120');
    await first.unmount();
    closeDrafts(database);
    const second = await render(survey(await open('other@shakti.test'), a));
    expect((await screen.findByLabelText(LEVEL)).props.value).toBe('');
    expect(await keptDrafts(database)).toBeUndefined();
    await second.unmount();
    closeDrafts(database);
    await render(survey(await open(), a));
    expect((await screen.findByLabelText(LEVEL)).props.value).toBe('');
  });

  it('leaves with the records while the app stays open, a write on its way included', async () => {
    const { database, a, open } = phone();
    const first = await render(survey(await open(), a));
    await fireEvent.changeText(await screen.findByLabelText(LEVEL), '120');
    await first.unmount();
    // The same app, never closed: someone else signs in, then the first person again.
    await open('other@shakti.test');
    const engine = await open();
    await render(survey(engine, a));
    expect((await screen.findByLabelText(LEVEL)).props.value).toBe('');
    expect(await keptDrafts(database)).toBeUndefined();
    expect(await unsavedWork(engine)).toEqual([]);
  });

  it('is named by its form and its job', async () => {
    const { a, b, open } = phone();
    const engine = await open();
    const view = await render(survey(engine, a));
    await fireEvent.changeText(await screen.findByLabelText(LEVEL), '120');
    await view.rerender(checklist(engine, b));
    await fireEvent.press(await screen.findByRole('radio', { name: t('checklist.yes') }));
    expect(await unsavedWork(engine)).toEqual([
      `${t('survey.title')}, SS/PRJ/2026-27/0001`,
      `${t('checklist.title', { step: t('jobs.stepNames.install') })}, SS/PRJ/2026-27/0002`,
    ]);
  });

  it('is dropped once its job has left the person’s work', async () => {
    const { office, database, a, b, open } = phone();
    const first = await render(survey(await open(), a));
    await typeLevel(database, '120');
    await first.rerender(survey(await open(), b));
    await typeLevel(database, '30');
    await first.unmount();
    closeDrafts(database);
    office.remove(a);
    await render(survey(await open(), b));
    expect(await screen.findByDisplayValue('30')).toBeTruthy();
    await waitFor(async () => {
      expect(Object.keys((await keptDrafts(database)) ?? {})).toEqual([`survey:${b}`]);
    });
  });

  it('goes with the survey when it is submitted, never left behind', async () => {
    const { a, open } = phone();
    const engine = await open();
    await render(survey(engine, a));
    await screen.findByLabelText(LEVEL);
    for (const name of ['pumpType.submersible', 'drive.solar', 'pipeMaterial.hdpe'] as const) {
      await fireEvent.press(screen.getByRole('radio', { name: t(`survey.choices.${name}`) }));
    }
    for (const field of SURVEY_FIELDS.pump.slice(3)) {
      await fireEvent.changeText(screen.getByLabelText(t(`survey.fields.${field}`)), '12');
    }
    await fireEvent.press(screen.getByRole('button', { name: t('survey.submit') }));
    expect(await screen.findByText(t('survey.submittedWaiting'))).toBeTruthy();
    const rows = (await outbox(engine)).sort((x, y) => x.seq - y.seq);
    expect(rows.map((r) => r.name)).toEqual(['projects.survey.save', 'projects.survey.submit']);
    expect(rows[0]?.input.answers).toMatchObject({ pumpType: 'submersible', flowLph: 12 });
    expect(rows[1]?.input.surveyId).toBe(rows[0]?.input.surveyId);
  });

  it('puts a photo with the job it was taken for, whichever job is open when it is kept', async () => {
    const { a, b, open } = phone();
    let kept: () => void = () => undefined;
    const engine = await open(OWNER, {
      files: {
        keep: (uri) =>
          new Promise((resolve) => {
            kept = () => {
              resolve(uri);
            };
          }),
        write: (_bytes, name) => Promise.resolve(name),
        drop: () => undefined,
      },
    });
    const view = await render(checklist(engine, a));
    await fireEvent.press(await screen.findByRole('button', { name: t('checklist.takePhoto') }));
    await fireEvent.press(screen.getByRole('button', { name: 'shutter' }));
    await view.rerender(checklist(engine, b));
    await act(() => {
      kept();
    });
    expect(await screen.findByText(t('checklist.photos', { count: 0 }))).toBeTruthy();
    await view.rerender(checklist(engine, a));
    expect(await screen.findByText(t('checklist.photos', { count: 1 }))).toBeTruthy();
  });
});
