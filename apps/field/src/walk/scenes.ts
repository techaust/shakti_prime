import { keepReceipt, NO_CLAIM, type ClaimWork, type DraftLine } from '../capture/capture';
import {
  changeClaim,
  claimRows,
  claimWork,
  handOverClaim,
  refusalOf,
  refusedChanges,
  reviseClaim,
  sendClaim,
  waitingClaims,
  type OfficeClaim,
} from '../capture/claims';
import type { ChecklistDraft, SignatureDraft, SurveyDraft } from '../capture/draft-kinds';
import { numberOf } from '../capture/draft-kinds';
import { changeDraft, draftsWritten, keptDrafts } from '../capture/drafts';
import {
  addSurveyPhoto,
  keepFieldPhoto,
  recordSignature,
  saveSurveyAnswers,
  submitChecklist,
  submitSurvey,
} from '../jobs/job-actions';
import type { OutboxModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import {
  atOffice,
  during,
  ENTITY,
  office,
  place,
  type App,
  type AtOffice,
  type Job,
  type OnPhone,
  type Person,
} from './phone';

/*
 * What a person does on the phone, step by step as the screens do it. Done again after a trouble, a
 * scene goes on from what the phone shows, as the person would: what is there is not done twice.
 */

/** One piece of work, and what the person was told of it. */
export interface Task {
  person: Person;
  job: Job;
  told?: 'done' | 'failed' | 'closed' | undefined;
  claimId?: string;
  /** The spends the phone said it had written down. */
  typed: Set<string>;
  pressed?: boolean;
}

export interface Scene {
  /** Set up before the trouble starts. */
  before?: (app: App, task: Task) => Promise<void>;
  /** Done, or gone on with. */
  act: (app: App, task: Task) => Promise<void>;
  /** The person begins it again, having been told that it was not kept. */
  again?: (task: Task) => void;
  /** How many of it the office has, and whether it has the whole. */
  made: (at: AtOffice) => number;
  whole?: (at: AtOffice) => boolean;
  /** Whether it still stands open on the phone. */
  open: (phone: OnPhone) => boolean;
  /** Whether the phone shows it as done, where the office's records would not tell. */
  shown?: (phone: OnPhone, task: Task) => boolean;
}

const now = (app: App) => new Date(app.engine.now()).toISOString();
/** Yesterday, as a person types a day. */
const YESTERDAY = new Date(Date.now() - 24 * 60 * 60_000)
  .toISOString()
  .slice(0, 10)
  .split('-')
  .reverse()
  .join('-');

const draftOf = async <T>(app: App, kind: string, projectId: string | null) =>
  (await keptDrafts(app.engine)).find((d) => d.kind === kind && d.projectId === projectId)
    ?.value as T | undefined;
const commandsOf = async (app: App, name: string, projectId: string) =>
  (await app.database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch()).filter(
    (c) => c.name === name && c.input.projectId === projectId,
  );
const recordsOf = async (app: App, table: string) =>
  (await app.database.get(table).query().fetch()).map((r) => ({
    id: r.id,
    ...(JSON.parse(String(r._getRaw('record'))) as Record<string, unknown>),
  })) as (Record<string, unknown> & { id: string })[];
/** The phone wrote down what was typed. */
async function written(app: App): Promise<void> {
  if (!(await draftsWritten(app.engine))) throw new Error('not kept');
}

const checkIn: Scene = {
  async act(app, task) {
    if (task.pressed === true) return;
    task.pressed = true;
    const { how } = await during(app, () =>
      app.checkIn.recordCheckIn(app.engine, {
        type: 'office_in',
        entityId: ENTITY,
        at: now(app),
        photo: app.phone.shoot('selfie'),
        position: place(),
      }),
    );
    task.told = how;
  },
  again: (task) => {
    task.pressed = false;
  },
  made: (at) => at.checkIns.length,
  open: (phone) => phone.kept.some((d) => d.kind.startsWith('check-in')),
};

const STROKES = [
  [
    { x: 10, y: 10 },
    { x: 90, y: 40 },
  ],
];
const signature: Scene = {
  async before(app, { job }) {
    changeDraft<SignatureDraft>(app.engine, { kind: 'signature', projectId: job.id }, () => ({
      strokes: STROKES,
      name: 'Bhanwar Lal',
    }));
    await written(app);
  },
  async act(app, task) {
    const { job } = task;
    const form = { kind: 'signature', projectId: job.id };
    const pad = await draftOf<SignatureDraft>(app, 'signature', job.id);
    if (pad === undefined || pad.strokes.length === 0) return;
    const signatureId = pad.signatureId ?? app.engine.newRecordId();
    changeDraft<SignatureDraft>(app.engine, form, () => ({ ...pad, signatureId }));
    const { how } = await during(app, () =>
      recordSignature(app.engine, app.files, {
        entityId: ENTITY,
        projectId: job.id,
        signatureId,
        handoverStepId: job.steps.handover ?? '',
        strokes: pad.strokes,
        pad: { width: 100, height: 50 },
        signerName: pad.name,
        position: place,
        at: now(app),
      }),
    );
    task.told = how;
    if (how === 'done') changeDraft(app.engine, form, () => undefined);
  },
  made: (at) => at.signatures,
  open: (phone) => phone.kept.some((d) => d.kind === 'signature'),
  shown: (phone, { job }) => phone.signatures > 0 || phone.signed[job.id] !== undefined,
};

export const sourcesOf = async (app: App) => ({
  waiting: await waitingClaims(app.engine),
  refused: await refusedChanges(app.engine),
  office: (await recordsOf(app, SYNC_TABLES.expenseClaims)) as unknown as OfficeClaim[],
  drafts: (await keptDrafts(app.engine))
    .filter((d) => d.kind.startsWith('claim:'))
    .map((d) => d.value as ClaimWork),
});
export const rowOf = async (app: App, id: string) =>
  claimRows(await sourcesOf(app)).find((r) => r.id === id);
export async function workOf(app: App, id: string): Promise<ClaimWork> {
  const sources = await sourcesOf(app);
  return (
    refusalOf(id, sources)?.work ??
    claimWork(id, sources) ?? {
      ...NO_CLAIM,
      claim: { id, entityId: ENTITY, known: false, lines: [] },
    }
  );
}
/** Whether the claim can still be changed, as My claims shows it. */
export const canChange = async (app: App, id: string): Promise<boolean> => {
  const row = await rowOf(app, id);
  return row === undefined || ['onPhone', 'draft', 'refused'].includes(row.standing);
};
const withLines = (work: ClaimWork, change: (lines: DraftLine[]) => DraftLine[]): ClaimWork => ({
  ...work,
  claim: work.claim && { ...work.claim, lines: change([...work.claim.lines]) },
});

/** A spend typed, then photographed. */
export async function spend(
  app: App,
  task: Task,
  what: string,
  projectId: string | null = null,
): Promise<void> {
  const id = (task.claimId ??= app.engine.newRecordId());
  const work = await workOf(app, id);
  let line = work.claim?.lines.find((l) => l.description === what);
  if (line === undefined) {
    const typed: DraftLine = {
      id: app.engine.newRecordId(),
      category: 'fuel',
      spentOn: YESTERDAY,
      amount: '1,240',
      description: what,
      receiptFileId: null,
      projectId,
    };
    line = typed;
    changeClaim(app.engine, work, (held) => withLines(held, (lines) => [...lines, typed]));
    if ((await during(app, () => written(app))).how === 'done') task.typed.add(what);
  }
  const { id: lineId, receiptFileId } = line;
  if (!app.open() || receiptFileId !== null) return;
  const { how } = await during(app, async () => {
    const photo = app.phone.shoot('receipt');
    const local = await keepReceipt(app.engine, { entityId: ENTITY, photo, at: now(app) });
    await reviseClaim(app.engine, await workOf(app, id), (held) => ({
      ...withLines(held, (lines) =>
        lines.map((l) => (l.id === lineId ? { ...l, receiptFileId: local } : l)),
      ),
      localPhotos: [...held.localPhotos, local],
    }));
    await written(app);
  });
  if (how === 'failed') task.told = 'failed';
}

const claim: Scene = {
  async act(app, task) {
    const id = (task.claimId ??= app.engine.newRecordId());
    for (const what of ['fuel to Bagru', 'pipe and clamp']) {
      if (!app.open() || !(await canChange(app, id))) return;
      await spend(app, task, what);
      if (!app.open()) return;
      // Put away between the two spends.
      await during(app, () => handOverClaim(app.engine, id, { left: true }));
    }
    if (!app.open() || !(await canChange(app, id))) return;
    const work = await workOf(app, id);
    task.told = (await during(app, () => sendClaim(app.engine, work))).how;
  },
  made: (at) => at.claims.length,
  whole: ({ claims: [first] }) =>
    first?.state === 'submitted' &&
    first.lines.length === 2 &&
    first.lines.every((l) => l.receiptFileId !== null),
  open: (phone) => phone.kept.some((d) => d.kind.startsWith('claim')),
};

const checklist: Scene = {
  async act(app, task) {
    const { job, person } = task;
    const { qcStep, checklistId } = person;
    const form = { kind: `checklist:${qcStep}`, projectId: job.id };
    const sent = await commandsOf(app, 'projects.qc.submit', job.id);
    const checks = await recordsOf(app, SYNC_TABLES.qcInspections);
    if (sent.length > 0 || checks.some((c) => c.projectId === job.id)) return;
    const filled = async () =>
      (await draftOf<ChecklistDraft>(app, form.kind, job.id)) ?? { answers: {}, typed: {} };
    if ((await filled()).answers.panel_photo === undefined) {
      const { how } = await during(app, async () => {
        const local = await keepFieldPhoto(app.engine, {
          purpose: 'qc_photo',
          entityId: ENTITY,
          photo: app.phone.shoot('panel'),
          position: place,
          at: now(app),
        });
        changeDraft<ChecklistDraft>(app.engine, form, () => ({
          answers: { earthing: true, panel_photo: [local] },
          typed: {},
          at: app.engine.now(),
        }));
        await written(app);
      });
      if (how !== 'done') {
        task.told = how;
        return;
      }
    }
    const { answers } = await filled();
    const { how } = await during(app, () =>
      submitChecklist(app.engine, {
        entityId: ENTITY,
        projectId: job.id,
        milestoneId: job.steps[qcStep] ?? '',
        milestoneKey: qcStep,
        checklistId,
        answers: Object.entries(answers).map(([key, value]) => ({ key, value })),
      }),
    );
    task.told = how;
    if (how === 'done') changeDraft(app.engine, form, () => undefined);
  },
  made: (at) => at.checks,
  open: (phone) => phone.kept.some((d) => d.kind.startsWith('checklist')),
};

/** As the person types them, a decimal comma among them. */
const ANSWERS: Readonly<Record<string, string>> = {
  pumpType: 'submersible',
  drive: 'grid',
  pipeMaterial: 'hdpe',
  staticLevelM: '30',
  drawdownM: '4,5',
  deliveryHeightM: '2',
  pipeLengthM: '40',
  pipeInnerDiameterMm: '50',
  flowLph: '5000',
};
const survey: Scene = {
  async act(app, task) {
    const { job } = task;
    const form = { kind: 'survey', projectId: job.id };
    const ids = { entityId: ENTITY, projectId: job.id };
    if ((await commandsOf(app, 'projects.survey.submit', job.id)).length > 0) return;
    const saves = await commandsOf(app, 'projects.survey.save', job.id);
    const [record] = (await recordsOf(app, SYNC_TABLES.surveys)).filter(
      (s) => s.projectId === job.id,
    );
    if (record?.state === 'submitted') return;
    const kept = saves[0]?.input.surveyId as string | undefined;
    const surveyId = record?.id ?? kept ?? app.engine.newRecordId();
    /** Types the answers that are nowhere yet, and saves what is typed. */
    const save = async (fields: readonly string[]) => {
      const has = Object.assign(
        {},
        record?.answers,
        ...(await commandsOf(app, 'projects.survey.save', job.id)).map((c) => c.input.answers),
        await draftOf<SurveyDraft>(app, 'survey', job.id),
      ) as Record<string, unknown>;
      for (const field of fields.filter((f) => has[f] === undefined)) {
        changeDraft<SurveyDraft>(app.engine, form, (held) => ({
          ...held,
          [field]: { text: ANSWERS[field] ?? '', at: app.engine.now() },
        }));
      }
      await written(app);
      const typed = (await draftOf<SurveyDraft>(app, 'survey', job.id)) ?? {};
      const edited = Object.keys(typed);
      if (edited.length === 0) return;
      await saveSurveyAnswers(app.engine, {
        ...ids,
        surveyId,
        answers: Object.fromEntries(
          Object.entries(typed).map(([f, { text }]) => [f, numberOf(text) ?? text]),
        ),
        edited,
        editedAt: Object.fromEntries(Object.entries(typed).map(([f, { at }]) => [f, at])),
      });
      changeDraft<SurveyDraft>(app.engine, form, (held) => {
        const left = Object.entries(held ?? {}).filter(([f, answer]) => answer !== typed[f]);
        return left.length === 0 ? undefined : Object.fromEntries(left);
      });
    };
    const fields = Object.keys(ANSWERS);
    // Where one is not kept the screen stops, and says so.
    const step = async (work: () => Promise<unknown>) => {
      const { how } = await during(app, work);
      // The survey is done with its last step, whatever was kept before.
      task.told = how === 'done' ? undefined : how;
      return how === 'done';
    };
    if (!(await step(() => save(fields.slice(0, 4))))) return;
    const photos =
      (await commandsOf(app, 'projects.survey.photo.add', job.id)).length +
      (await recordsOf(app, SYNC_TABLES.surveyPhotos)).filter((p) => p.projectId === job.id).length;
    const added = () =>
      addSurveyPhoto(app.engine, {
        ...ids,
        surveyId,
        photo: app.phone.shoot('site'),
        position: place,
        at: now(app),
        sitePhoto: true,
      });
    if (photos === 0 && !(await step(added))) return;
    if (!(await step(() => save(fields)))) return;
    if (await step(() => submitSurvey(app.engine, { ...ids, surveyId }))) task.told = 'done';
  },
  made: (at) => at.surveys.filter((s) => s.state === 'submitted').length,
  whole: ({ surveys: [first], surveyPhotos }) =>
    first !== undefined &&
    Object.keys(first.answers).length === Object.keys(ANSWERS).length &&
    first.answers.drawdownM === 4.5 &&
    surveyPhotos === 1,
  open: (phone) =>
    phone.kept.some((d) => d.kind === 'survey') ||
    phone.outbox.some((c) => c.name.startsWith('projects.survey.')),
};

export const SCENES = { 'check-in': checkIn, signature, claim, checklist, survey } as const;
export type SceneName = keyof typeof SCENES;

export async function newTask(person?: Person): Promise<Task> {
  const who = person ?? (await office<Person>('person'));
  const job = await office<Job>('job', { assignees: [who.userId] });
  return { person: who, job, typed: new Set() };
}
/** What the office has of a task: a claim's own, of the person's; else the job's. */
export async function madeOf(task: Task): Promise<AtOffice> {
  const all = await atOffice(task.person.userId, [task.job.id]);
  return task.claimId === undefined
    ? all
    : { ...all, claims: all.claims.filter((c) => c.id === task.claimId) };
}
