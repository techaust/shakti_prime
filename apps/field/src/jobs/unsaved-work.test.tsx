import type { Database } from '@nozbe/watermelondb';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SURVEY_CHOICES } from '../capture/draft-kinds';
import { closeDrafts, KEEP_RETRY_MS, keptDrafts as allDrafts } from '../capture/drafts';
import { AppState, type AppStateStatus } from 'react-native';
import { t } from '../i18n';
import {
  createSyncEngine,
  forgetRecords,
  type EngineOptions,
  type SyncEngine,
} from '../sync/engine';
import type { OutboxModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { SyncEngineProvider } from '../sync/sync-context';
import { fakeCapture } from '../test/fake-capture';
import {
  checklistRecord,
  ENTITY,
  fakeOffice,
  officeId,
  PERSON,
  projectRecord,
  stepRecord,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { ChecklistScreen } from './checklist-screen';
import { recordSignature, saveSurveyAnswers, submitSurvey } from './job-actions';
import { SURVEY_FIELDS } from './survey-answers';
import { SurveyScreen } from './survey-screen';
import { TodayScreen } from './today-screen';
import { unsavedWork } from './unsaved-work';

// What a person typed for a job and did not save (`capture/drafts.ts`): kept on the phone when the
// app is closed, each person's apart, gone with its job or 30 days after a sign-out, and never shown
// to another or sent under them.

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
  const open = async (owner = OWNER, options: Partial<EngineOptions> = {}): Promise<SyncEngine> => {
    const engine = createSyncEngine(database, office.transport(PERSON), {
      now: office.now,
      owner,
      ...options,
    });
    await engine.syncOnce();
    return engine;
  };
  /** The app closed as it kept a command, before it took the draft away: the draft is back. */
  const closedBefore = async (drafts: Record<string, unknown>) => {
    closeDrafts(database);
    await database.write(() => database.localStorage.set(`drafts.${OWNER}`, drafts));
  };
  return { office, database, a, b, open, closedBefore };
}

const survey = (engine: SyncEngine, projectId: string, shown = true) => (
  <SyncEngineProvider value={engine}>
    <SurveyScreen
      projectId={projectId}
      onBack={() => undefined}
      capture={fakeCapture()}
      shown={shown}
    />
  </SyncEngineProvider>
);
/** The person leaves the survey, the router keeping it: what is typed is handed over to be sent. */
const leaveSurvey = (view: { rerender: Rerender }, engine: SyncEngine, projectId: string) =>
  view.rerender(survey(engine, projectId, false));
type Rerender = (element: React.JSX.Element) => Promise<void>;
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

/** The app leaving the screen and coming back, as the phone tells it. */
function appStates(): (next: AppStateStatus) => void {
  const listeners = new Set<(next: AppStateStatus) => void>();
  jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((_event: string, listener: (next: AppStateStatus) => void) => {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    });
  return (next) => {
    for (const listener of listeners) listener(next);
  };
}

/** The drafts in the app's memory, as the phone's store keeps them. */
const inMemory = async (engine: SyncEngine) =>
  Object.fromEntries((await allDrafts(engine)).map((d) => [`${d.kind}:${d.projectId ?? ''}`, d]));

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
      const again = await render(survey(engine, a));
      expect(await screen.findByDisplayValue('120')).toBeTruthy();
      expect(await outbox(engine)).toEqual([]);
      await leaveSurvey(again, engine, a);
      await waitFor(async () => {
        expect(await keptDrafts(database)).toEqual({});
      });
      expect((await outbox(engine))[0]?.input.answers).toEqual({ staticLevelM: 120 });
    },
    COLD_START_MS,
  );

  it('is there as typed when it is no number, and still named before a sign-out', async () => {
    const { database, a, open } = phone();
    const first = await render(survey(await open(), a));
    await typeLevel(database, '40-45');
    await first.unmount();
    closeDrafts(database);
    const engine = await open();
    const again = await render(survey(engine, a));
    expect(await screen.findByDisplayValue('40-45')).toBeTruthy();
    expect(screen.getByText(t('survey.notNumber'))).toBeTruthy();
    // Leaving hands nothing over: the survey does not take it, and it stays where it is.
    await leaveSurvey(again, engine, a);
    expect(await outbox(engine)).toEqual([]);
    expect(await unsavedWork(engine)).toEqual([`${t('survey.title')}, SS/PRJ/2026-27/0001`]);
  });

  it('is never shown to another person on the same phone, and waits for its own', async () => {
    const { database, a, open } = phone();
    const first = await render(survey(await open(), a));
    await typeLevel(database, '120');
    await first.unmount();
    closeDrafts(database);
    const second = await render(survey(await open('other@shakti.test'), a));
    expect((await screen.findByLabelText(LEVEL)).props.value).toBe('');
    expect(await unsavedWork(await open('other@shakti.test'))).toEqual([]);
    await second.unmount();
    closeDrafts(database);
    await render(survey(await open(), a));
    expect(await screen.findByDisplayValue('120')).toBeTruthy();
  });

  it('waits for its person while the app stays open, a write on its way included', async () => {
    const { database, a, open } = phone();
    const first = await render(survey(await open(), a));
    await fireEvent.changeText(await screen.findByLabelText(LEVEL), '120');
    await first.unmount();
    // The same app, never closed: signed out, someone else signs in, then the first person again.
    await forgetRecords(database);
    const other = await render(survey(await open('other@shakti.test'), a));
    expect((await screen.findByLabelText(LEVEL)).props.value).toBe('');
    await other.unmount();
    await forgetRecords(database);
    const engine = await open();
    await render(survey(engine, a));
    expect(await screen.findByDisplayValue('120')).toBeTruthy();
    expect(JSON.stringify(await keptDrafts(database))).toContain('"120"');
    expect(await unsavedWork(engine)).toEqual([`${t('survey.title')}, SS/PRJ/2026-27/0001`]);
  });

  it('of a job that left while its person was away counts from their first sync back', async () => {
    const { office, database, a, open } = phone();
    const first = await render(survey(await open(), a));
    await typeLevel(database, '120');
    await first.unmount();
    await forgetRecords(database);
    office.remove(a);
    await open();
    await waitFor(async () => {
      expect((await keptDrafts(database))?.[`survey:${a}`]).toMatchObject({ goneAt: office.now() });
    });
  });

  it('goes 30 days after the sign-out, and its person is told once when they come back', async () => {
    const DAY = 24 * 60 * 60_000;
    const { office, database, a, open } = phone();
    const first = await render(survey(await open(), a));
    await typeLevel(database, '120');
    await first.unmount();
    // Signed in all along, they are never signed out by the days alone.
    office.advance(40 * DAY);
    await open();
    await forgetRecords(database, office.now());
    office.advance(30 * DAY - 1);
    await open('other@shakti.test');
    expect(JSON.stringify(await keptDrafts(database))).toContain('"120"');
    office.advance(1);
    const other = await open('other@shakti.test');
    expect(await keptDrafts(database)).toBeUndefined();
    const today = (engine: SyncEngine) => (
      <SyncEngineProvider value={engine}>
        <TodayScreen onOpenJob={() => undefined} />
      </SyncEngineProvider>
    );
    // Nobody else hears of it.
    const theirs = await render(today(other));
    await screen.findByText(t('today.otherJobs'));
    expect(screen.queryByText(t('drafts.lost'))).toBeNull();
    await theirs.unmount();
    // The app was never closed, and what it held in memory is gone too.
    const engine = await open();
    const back = await render(today(engine));
    expect(await screen.findByText(t('drafts.lost'))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t('drafts.lostRead') }));
    expect(screen.queryByText(t('drafts.lost'))).toBeNull();
    await back.unmount();
    const again = await render(today(await open()));
    await screen.findByText(t('today.otherJobs'));
    expect(screen.queryByText(t('drafts.lost'))).toBeNull();
    await again.unmount();
    await render(survey(engine, a));
    expect((await screen.findByLabelText(LEVEL)).props.value).toBe('');
  });

  it("is handed over when another job's survey takes the place of this one", async () => {
    const { database, a, b, open } = phone();
    const engine = await open();
    const view = await render(survey(engine, b));
    await typeLevel(database, '120');
    // Straight from the one survey to the other, which never leaves the screen in between.
    await view.rerender(survey(engine, a));
    await waitFor(async () => {
      expect((await outbox(engine)).map((r) => [r.input.projectId, r.input.answers])).toEqual([
        [b, { staticLevelM: 120 }],
      ]);
    });
    expect((await screen.findByLabelText(LEVEL)).props.value).toBe('');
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

  it('stays 30 days after its job left the person’s work, then goes', async () => {
    const DAY = 24 * 60 * 60_000;
    const { office, database, a, open } = phone();
    const first = await render(survey(await open(), a));
    await typeLevel(database, '120');
    await first.unmount();
    const job = office.records.get(a)?.record ?? {};
    /** The app closed and opened again, and synced; what the box of job A holds. */
    const later = async (days: number) => {
      closeDrafts(database);
      office.advance(days * DAY);
      const engine = await open();
      await waitFor(async () => {
        expect(await keptDrafts(database)).toEqual(await inMemory(engine));
      });
      return engine;
    };
    office.remove(a);
    // Its screen cannot be opened, so it is not named; it waits for the job.
    expect(await unsavedWork(await later(0))).toEqual([]);
    office.put('projects', a, job);
    const back = await render(survey(await later(29), a));
    expect(await screen.findByDisplayValue('120')).toBeTruthy();
    await back.unmount();
    // Gone again: the days are counted from then.
    office.remove(a);
    await later(0);
    await later(29);
    expect(Object.keys((await keptDrafts(database)) ?? {})).toEqual([`survey:${a}`]);
    await later(1);
    expect(await keptDrafts(database)).toEqual({});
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
    expect((await outbox(engine)).map((r) => r.name)).not.toContain('projects.survey.submit');
    await fireEvent.press(await screen.findByRole('button', { name: t('survey.submitYes') }));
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
        list: () => [],
      },
    });
    const takePhoto = t('checklist.takeName', { item: 'Photo of the panel' });
    const view = await render(checklist(engine, a));
    await fireEvent.press(await screen.findByRole('button', { name: takePhoto }));
    await fireEvent.press(screen.getByRole('button', { name: 'shutter' }));
    await view.rerender(checklist(engine, b));
    await act(() => {
      kept();
    });
    expect(await screen.findByText(t('checklist.noPhoto'))).toBeTruthy();
    await view.rerender(checklist(engine, a));
    expect(await screen.findByText(t('checklist.photos', { count: 1 }))).toBeTruthy();
  });
});

describe('a survey answer typed and saved later', () => {
  it('goes to the office with the time it was typed, so a later answer of someone else stays', async () => {
    const { office, database, a, open } = phone();
    // The survey is there already, and the person types over an answer without saving it.
    const begun = await open();
    await saveSurveyAnswers(begun, {
      entityId: ENTITY,
      projectId: a,
      surveyId: begun.newRecordId(),
      answers: { staticLevelM: 100 },
      edited: ['staticLevelM'],
    });
    await begun.syncOnce();
    const first = await render(survey(begun, a));
    expect(await screen.findByDisplayValue('100')).toBeTruthy();
    expect(await unsavedWork(begun)).toEqual([]);
    office.advance(60_000);
    const typedAt = office.now();
    await typeLevel(database, '120');
    // It is not handed over yet, nor when the app is opened again.
    expect(await outbox(begun)).toEqual([]);
    await first.unmount();
    closeDrafts(database);
    office.advance(60_000);
    office.editSurvey(a, { staticLevelM: 95 });
    office.advance(3 * 24 * 60 * 60_000);
    const engine = await open();
    const again = await render(survey(engine, a));
    expect(await screen.findByDisplayValue('120')).toBeTruthy();
    expect(await outbox(engine)).toEqual([]);
    await fireEvent.changeText(screen.getByLabelText(t('survey.fields.drawdownM')), '6');
    await leaveSurvey(again, engine, a);
    await waitFor(async () => {
      expect(await unsavedWork(engine)).toEqual([]);
    });
    expect((await outbox(engine))[0]?.input.editedAt).toEqual({
      staticLevelM: new Date(typedAt).toISOString(),
      drawdownM: new Date(office.now()).toISOString(),
    });
    await act(() => engine.syncOnce());
    const held = [...office.records.values()].find((r) => r.collection === 'surveys');
    expect(held?.record.answers).toEqual({ staticLevelM: 95, drawdownM: 6 });
    // The person sees both and chooses.
    expect((await outbox(engine)).map((r) => [r.reason, r.kept])).toEqual([
      ['field_newer_on_server', ['staticLevelM']],
    ]);
  });
});

describe('a phone that cannot keep what is typed', () => {
  it(
    'says so, and keeps it once it can, with no key pressed again',
    async () => {
      const { database, a, open } = phone();
      const engine = await open();
      await render(survey(engine, a));
      await screen.findByLabelText(LEVEL);
      const store = database.localStorage;
      const set = store.set.bind(store);
      let full = true;
      const write = jest
        .spyOn(store, 'set')
        .mockImplementation((...args: Parameters<typeof set>) =>
          full ? Promise.reject(new Error('database or disk is full')) : set(...args),
        );
      const leave = appStates();
      await fireEvent.changeText(screen.getByLabelText(LEVEL), '120');
      expect(await screen.findByText(t('drafts.notKept'))).toBeTruthy();
      // Room again: kept by itself, as the person leaves the app, or a few seconds on.
      full = false;
      await act(() => {
        leave('background');
      });
      await waitFor(() => {
        expect(screen.queryByText(t('drafts.notKept'))).toBeNull();
      });
      expect(JSON.stringify(await keptDrafts(database))).toContain('"120"');

      full = true;
      await fireEvent.changeText(screen.getByLabelText(LEVEL), '130');
      expect(await screen.findByText(t('drafts.notKept'))).toBeTruthy();
      full = false;
      await waitFor(
        () => {
          expect(screen.queryByText(t('drafts.notKept'))).toBeNull();
        },
        { timeout: KEEP_RETRY_MS * 2 },
      );
      expect(JSON.stringify(await keptDrafts(database))).toContain('"130"');
      write.mockRestore();
    },
    COLD_START_MS,
  );
});

describe('the work named before a sign-out', () => {
  it('leaves out what can no longer be saved', async () => {
    const { office, a, b, open } = phone();
    const engine = await open();
    const view = await render(survey(engine, a));
    await fireEvent.changeText(await screen.findByLabelText(LEVEL), '120');
    await view.rerender(checklist(engine, a));
    await fireEvent.press(await screen.findByRole('radio', { name: t('checklist.yes') }));
    await view.rerender(checklist(engine, b));
    await fireEvent.press(await screen.findByRole('radio', { name: t('checklist.yes') }));
    expect(await unsavedWork(engine)).toHaveLength(3);
    // Someone else submits job A's survey and closes its step; job B's checklist can still go.
    const colleague = createSyncEngine(
      memoryDatabase(`colleague-${String(n)}`),
      office.transport(officeId()),
      { owner: PERSON, now: office.now },
    );
    const surveyId = colleague.newRecordId();
    const answers = Object.fromEntries(
      SURVEY_FIELDS.pump.map((f) => [f, SURVEY_CHOICES[f]?.[0] ?? 100]),
    );
    const ofA = { entityId: ENTITY, projectId: a, surveyId };
    await saveSurveyAnswers(colleague, { ...ofA, answers, edited: Object.keys(answers) });
    await submitSurvey(colleague, ofA);
    await colleague.syncOnce();
    for (const { id, collection, record } of [...office.records.values()]) {
      if (collection === 'project_milestones' && record.projectId === a) {
        office.put('project_milestones', id, { ...record, state: 'done' });
      }
    }
    await act(() => engine.syncOnce());
    expect(await unsavedWork(engine)).toEqual([
      `${t('checklist.title', { step: t('jobs.stepNames.install') })}, SS/PRJ/2026-27/0002`,
    ]);
  });
});

describe('the app closed between keeping a change and clearing its draft', () => {
  it('does not bring an accepted signature or a saved answer back as not saved', async () => {
    const { office, database, a, open, closedBefore } = phone();
    office.put('project_milestones', officeId(), stepRecord(a, 2, 'handover'));
    office.setOnline(false);
    const engine = await open();
    office.setOnline(true);
    await engine.syncOnce();
    office.setOnline(false);
    const signatureId = engine.newRecordId();
    const strokes = [
      [
        { x: 1, y: 1 },
        { x: 9, y: 9 },
      ],
    ];
    await recordSignature(
      engine,
      {
        keep: (u) => Promise.resolve(u),
        write: (_b, u) => Promise.resolve(u),
        drop: () => undefined,
        list: () => [],
      },
      {
        entityId: ENTITY,
        projectId: a,
        signatureId,
        handoverStepId: officeId(),
        strokes,
        pad: { width: 10, height: 10 },
        signerName: 'Bhanwar Lal',
        position: undefined,
        at: new Date(office.now()).toISOString(),
      },
    );
    const surveyId = engine.newRecordId();
    const saved = { entityId: ENTITY, projectId: a, surveyId, answers: { staticLevelM: 120 } };
    await saveSurveyAnswers(engine, { ...saved, edited: ['staticLevelM'] });
    const draft = (kind: string, value: unknown) => ({
      [`${kind}:${a}`]: { kind, projectId: a, value },
    });
    const at = office.now();
    const typed = { staticLevelM: { text: '120', at }, drawdownM: { text: '6', at } };
    await closedBefore({
      ...draft('signature', { strokes, name: 'Bhanwar Lal', signatureId }),
      ...draft('survey', typed),
    });
    // Opened with signal: the changes go at once, and the drafts were read before they went.
    office.setOnline(true);
    const again = await open();
    await waitFor(async () => {
      expect(await keptDrafts(database)).toEqual(draft('survey', { drawdownM: typed.drawdownM }));
    });
    expect(await unsavedWork(again)).toEqual([`${t('survey.title')}, SS/PRJ/2026-27/0001`]);
  });
});
