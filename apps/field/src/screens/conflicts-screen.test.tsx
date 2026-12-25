import logger from '@nozbe/watermelondb/utils/common/logger';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { changeDraft, keptDrafts } from '../capture/drafts';
import { t } from '../i18n';
import { memoryDatabase } from '../test/memory-database';
import { createSyncEngine, type SyncEngine } from '../sync/engine';
import { SyncEngineProvider } from '../sync/sync-context';
import {
  ENTITY,
  fakeOffice,
  checklistRecord,
  officeId,
  PERSON,
  projectRecord,
  siteRecord,
  stepRecord,
} from '../test/fake-office';
import { ConflictsScreen } from './conflicts-screen';

// Changes to check (ADR 0012): each change the office did not make as sent, with both versions
// and the person's choice; nothing leaves the phone until they choose.

logger.silence();
const COLD_START_MS = 20_000;
let n = 0;

const HOUR = 60 * 60 * 1000;
const JOB = 'Bhanwar Lal, Kishangarh';
/** The office's clock stands at 11:30 in India on 28-11-2026, and later as a test moves it. */
const now = () => new Date('2026-11-28T09:00:00.000Z');

function phone(office: ReturnType<typeof fakeOffice>, owner = PERSON): SyncEngine {
  n += 1;
  return createSyncEngine(memoryDatabase(`screen-${String(n)}`), office.transport(owner), {
    owner,
    now: office.now,
  });
}
const editSite = (engine: SyncEngine, siteId: string, change: Record<string, unknown>) =>
  engine.enqueue({
    recordId: siteId,
    collection: 'customer_sites',
    name: 'crm.site.upsert',
    input: { entityId: ENTITY, accountId: officeId(), siteId, type: 'borewell', ...change },
    edited: Object.keys(change),
  });

/** A step both marked done, and a site and a survey whose answers someone changed later. */
async function phoneWithConflicts() {
  const office = fakeOffice();
  const [siteId, projectId, stepId, surveyId] = [officeId(), officeId(), officeId(), officeId()];
  office.put('customer_sites', siteId, siteRecord(officeId()));
  office.put('projects', projectId, projectRecord(siteId));
  office.put('project_milestones', stepId, stepRecord(projectId, 1, 'install'));
  const engine = phone(office);
  const other = phone(office, '01a21d7b-ba63-77bb-afdc-c19e89ace56b');
  await engine.syncOnce();
  await other.syncOnce();
  await engine.enqueue({
    recordId: stepId,
    collection: 'project_milestones',
    name: 'projects.milestone.complete',
    input: { entityId: ENTITY, projectId, milestoneKey: 'install' },
  });
  await editSite(engine, siteId, { village: 'Silora', pin: '305802' });
  const survey = (by: SyncEngine, answers: Record<string, unknown>) =>
    by.enqueue({
      recordId: surveyId,
      collection: 'surveys',
      name: 'projects.survey.save',
      input: { entityId: ENTITY, projectId, surveyId, answers },
      edited: Object.keys(answers),
    });
  await survey(engine, { staticLevelM: 38, drawdownM: 6, remarks: 'Gate at the back' });
  office.advance(HOUR);
  office.put('project_milestones', stepId, {
    ...stepRecord(projectId, 1, 'install'),
    state: 'done',
    doneAt: '2026-11-28T06:20:00.000Z',
    doneBy: officeId(),
    doneByName: 'Mohan Lal',
  });
  office.editSite(siteId, { village: 'Rupangarh' });
  await survey(other, { staticLevelM: 45, drawdownM: 5 });
  await other.syncOnce();
  await engine.syncOnce();
  return { engine, office, siteId, surveyId };
}
const show = (engine: SyncEngine, props: Partial<Parameters<typeof ConflictsScreen>[0]> = {}) =>
  render(
    <SyncEngineProvider value={engine}>
      <ConflictsScreen now={now} {...props} />
    </SyncEngineProvider>,
  );
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const choose = (name: RegExp) => fireEvent.press(screen.getByRole('radio', { name }));

describe('Changes to check', () => {
  it(
    'heads each change by what it was and whose job, and says when, and who changed it since',
    async () => {
      const { engine } = await phoneWithConflicts();
      await show(engine);
      for (const what of ['Installation', t('conflicts.commands.saveSurvey')]) {
        expect(await screen.findByRole('header', { name: `${what}, ${JOB}` })).toBeOnTheScreen();
      }
      expect(
        screen.getByRole('header', { name: `${t('conflicts.commands.editSite')}, ${JOB}` }),
      ).toBeOnTheScreen();
      // Both sides hold the step done: it says so, with who did and when, and no two sides.
      expect(screen.getByText(t('conflicts.reasons.step_already_done'))).toBeOnTheScreen();
      expect(screen.getByText(t('conflicts.youMarked'))).toBeOnTheScreen();
      expect(screen.getByText(t('conflicts.theyMarked', { name: 'Mohan Lal' }))).toBeOnTheScreen();
      expect(screen.getAllByText(/11:50/)).not.toHaveLength(0);
      const sides = screen
        .getAllByRole('radio')
        .map((one) => one.props.accessibilityLabel as string)
        .sort();
      const at = (key: 'yoursAt' | 'officeBy', when: string) =>
        t(`conflicts.${key}`, { when, name: 'Sunita Devi' });
      expect(sides).toEqual(
        [
          `Silora, ${at('yoursAt', 'today at 11:30')}`,
          `Rupangarh, ${t('conflicts.office')}`,
          `38, ${at('yoursAt', 'today at 11:30')}`,
          `45, ${at('officeBy', 'today at 12:30')}`,
          `6, ${at('yoursAt', 'today at 11:30')}`,
          `5, ${at('officeBy', 'today at 12:30')}`,
        ].sort(),
      );
      // What went in is said, and never shown as a question.
      expect(screen.getAllByText(t('conflicts.restSaved'))).toHaveLength(2);
      expect(screen.queryByText(/305802|Gate at the back/)).toBeNull();
    },
    COLD_START_MS,
  );

  it('sends nothing until every answer is chosen, then each side as it was chosen', async () => {
    const { engine, office, siteId, surveyId } = await phoneWithConflicts();
    await show(engine);
    await screen.findByText(t('conflicts.sub', { count: 3 }));
    expect(screen.getAllByRole('radio', { selected: false })).toHaveLength(6);
    await press(t('conflicts.takeOff'));
    await screen.findByText(t('conflicts.sub', { count: 2 }));
    await choose(/^Rupangarh/);
    await choose(/^38,/);
    await press(t('conflicts.send'));
    expect(screen.getByText(t('conflicts.chooseFirst'))).toBeOnTheScreen();
    expect(engine.getStatus()).toMatchObject({ waiting: 0, toCheck: 2 });
    await choose(/^5,/);
    await press(t('conflicts.send'));
    expect(await screen.findByText(t('conflicts.emptyTitle'))).toBeOnTheScreen();
    // The one answer that is theirs waits to go; the site needs nothing sent.
    expect(engine.getStatus()).toMatchObject({ waiting: 1, toCheck: 0 });
    expect(screen.getByText(t('conflicts.someWait', { count: 1 }))).toBeOnTheScreen();
    await engine.syncOnce();
    expect(office.records.get(siteId)?.record).toMatchObject({
      village: 'Rupangarh',
      pin: '305802',
    });
    expect(office.records.get(surveyId)?.record.answers).toEqual({
      staticLevelM: 38,
      drawdownM: 5,
      remarks: 'Gate at the back',
    });
  });

  it('asks afresh when an answer sent again was changed again meanwhile', async () => {
    const { engine, office, siteId } = await phoneWithConflicts();
    await show(engine);
    await screen.findByText(t('conflicts.sub', { count: 3 }));
    await choose(/^Silora/);
    for (const side of [/^45,/, /^5,/]) await choose(side);
    await press(t('conflicts.send'));
    await screen.findByText(t('conflicts.sub', { count: 1 }));
    office.advance(HOUR);
    office.editSite(siteId, { village: 'Harmara' });
    await act(async () => {
      await engine.syncOnce();
    });
    // The choice was between Silora and Rupangarh: it says nothing of the new one.
    expect(await screen.findByRole('radio', { name: /^Harmara/ })).toBeOnTheScreen();
    expect(screen.getAllByRole('radio', { selected: false })).toHaveLength(2);
    await press(t('conflicts.send'));
    expect(screen.getByText(t('conflicts.chooseFirst'))).toBeOnTheScreen();
    expect(engine.getStatus()).toMatchObject({ waiting: 0 });
  });

  it('sets the choice beside what the phone knows of the office now, and asks afresh', async () => {
    const { engine, office, siteId, surveyId } = await phoneWithConflicts();
    await show(engine);
    await screen.findByText(t('conflicts.sub', { count: 3 }));
    await choose(/^Silora/);
    for (const side of [/^45,/, /^5,/]) await choose(side);
    // Before the choice is sent the office changes both again, and the phone hears of it.
    office.advance(HOUR);
    office.editSite(siteId, { village: 'Sursura' });
    const survey = office.records.get(surveyId);
    office.put('surveys', surveyId, {
      ...survey?.record,
      answers: { staticLevelM: 47, drawdownM: 5, remarks: 'Gate at the back' },
    });
    await act(async () => {
      await engine.syncOnce();
    });
    expect(await screen.findByRole('radio', { name: /^Sursura/ })).toBeOnTheScreen();
    expect(screen.queryByRole('radio', { name: /^Rupangarh/ })).toBeNull();
    expect(screen.getByRole('radio', { name: /^47,/ })).toBeOnTheScreen();
    // The choice was between Silora and Rupangarh; the answer the office left alone keeps its own.
    expect(screen.getAllByRole('radio', { selected: true })).toHaveLength(1);
    await press(t('conflicts.send'));
    expect(screen.getByText(t('conflicts.chooseFirst'))).toBeOnTheScreen();
    expect(office.records.get(siteId)?.record.village).toBe('Sursura');
    await choose(/^Sursura/);
    await choose(/^47,/);
    await press(t('conflicts.send'));
    await screen.findByText(t('conflicts.sub', { count: 1 }));
    await engine.syncOnce();
    expect(office.records.get(siteId)?.record.village).toBe('Sursura');
  });

  it('leads to the checklist that was sent back, where that stopped a step', async () => {
    const office = fakeOffice();
    const [siteId, projectId, stepId, checklistId] = [
      officeId(),
      officeId(),
      officeId(),
      officeId(),
    ];
    office.put('customer_sites', siteId, siteRecord(officeId()));
    office.put('projects', projectId, projectRecord(siteId));
    office.put('project_milestones', stepId, stepRecord(projectId, 1, 'install'));
    office.put('checklists', checklistId, checklistRecord(checklistId, 'install'));
    office.put('qc_inspections', officeId(), {
      entityId: ENTITY,
      projectId,
      milestoneId: stepId,
      checklistId,
      state: 'rejected',
      answers: [],
      submittedAt: '2026-11-28T05:00:00.000Z',
      submittedBy: PERSON,
      decidedAt: '2026-11-28T05:30:00.000Z',
      rejectReason: 'The earthing photo is dark.',
    });
    const transport = office.transport(PERSON);
    n += 1;
    const engine = createSyncEngine(
      memoryDatabase(`screen-${String(n)}`),
      {
        ...transport,
        push: (_key, commands) =>
          Promise.resolve({
            ok: true,
            data: {
              results: commands.map((c) => ({
                idempotencyKey: c.idempotencyKey,
                id: c.id,
                status: 'rejected' as const,
                error: { code: 'invalid_state', reason: 'qc_not_signed_off' },
              })),
            },
          }) as never,
      },
      { owner: PERSON, now: office.now },
    );
    await engine.syncOnce();
    await engine.enqueue({
      recordId: stepId,
      collection: 'project_milestones',
      name: 'projects.milestone.complete',
      input: { entityId: ENTITY, projectId, milestoneKey: 'install' },
    });
    await engine.syncOnce();
    const opened: string[][] = [];
    await show(engine, { onChecklist: (...to) => void opened.push(to) });
    expect(await screen.findByText(t('conflicts.refused.qc_not_signed_off'))).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: t('conflicts.send') })).toBeNull();
    await press(t('conflicts.correct'));
    expect(opened).toEqual([[projectId, 'install']]);
    // It stays until the person takes it off.
    expect(engine.getStatus()).toMatchObject({ toCheck: 1 });
    await press(t('conflicts.takeOff'));
    expect(await screen.findByText(t('conflicts.allSent'))).toBeOnTheScreen();
  });

  it('with nothing to check, tells the truth of what still waits, and leads on', async () => {
    const office = fakeOffice();
    const engine = phone(office);
    await engine.syncOnce();
    const [onToday, onKept] = [jest.fn(), jest.fn()];
    const first = await show(engine, { onToday, onKept });
    expect(await screen.findByText(t('conflicts.allSent'))).toBeOnTheScreen();
    await press(t('conflicts.goToday'));
    expect(onToday).toHaveBeenCalledTimes(1);
    await first.unmount();
    await editSite(engine, officeId(), { village: 'Silora' });
    await show(engine, { onToday, onKept });
    expect(await screen.findByText(t('conflicts.someWait', { count: 1 }))).toBeOnTheScreen();
    await press(t('conflicts.seeKept'));
    expect(onKept).toHaveBeenCalledTimes(1);
  });

  it('says so when a choice could not be kept, and leaves it there', async () => {
    const { engine } = await phoneWithConflicts();
    await show({ ...engine, resolve: () => Promise.reject(new Error('full')) });
    await screen.findByText(t('conflicts.sub', { count: 3 }));
    await press(t('conflicts.takeOff'));
    expect(await screen.findByText(t('drafts.notDone'))).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: t('conflicts.takeOff') })).toBeOnTheScreen();
  });
});

describe('a refused claim', () => {
  const claims = (engine: SyncEngine, id: string, first: 'create' | 'update') => {
    const of = (name: string, input: object) =>
      engine.enqueue({
        recordId: id,
        collection: 'expense_claims',
        name: `finance.expense.claim.${name}`,
        input: { id, entityId: ENTITY, ...input },
      });
    const spend = (amount: string, description: string) => ({
      id: engine.newRecordId(),
      category: 'fuel',
      spentOn: '2026-11-27',
      amount,
      description,
      // One the office does not have.
      receiptFileId: officeId(),
      projectId: null,
    });
    return of(first, { lines: [spend('640.50', 'Diesel'), spend('80.00', 'Toll')] }).then(() =>
      of('submit', {}),
    );
  };
  const left = async (engine: SyncEngine) => [
    ...(await engine.toCheck()),
    ...(await engine.waitingCommands()),
  ];

  it.each([
    ['never at the office goes whole', 'create', undefined, 'askGiveUpClaim'],
    ['of a draft at the office leaves that one', 'update', 'draft', 'askGiveUpChange'],
    ['of a claim already sent leaves that one', 'update', 'submitted', 'askGiveUpChange'],
  ] as const)('%s, and only once the person has said so', async (_, first, state, asked) => {
    const office = fakeOffice();
    const engine = phone(office);
    const id = engine.newRecordId();
    const record = {
      entityId: ENTITY,
      state,
      total: '10.00',
      submittedAt: null,
      rejectionReason: null,
      createdAt: '2026-11-27T06:00:00.000Z',
      lines: [],
    };
    if (state !== undefined) office.put('expense_claims', id, record);
    await engine.syncOnce();
    await claims(engine, id, first);
    await engine.syncOnce();
    expect(await left(engine)).toHaveLength(2);
    await show(engine);
    await screen.findByRole('button', { name: t('conflicts.takeOff') });
    await press(t('conflicts.takeOff'));
    expect(screen.getByText(t(`expenses.${asked}`))).toBeOnTheScreen();
    if (state === undefined) {
      expect(
        screen.getByText(t('expenses.askGiveUpClaimWhy', { count: 2, amount: '720.50' })),
      ).toBeOnTheScreen();
    } else expect(screen.getByText(t('expenses.askGiveUpChangeWhy'))).toBeOnTheScreen();
    await press(t('expenses.removeNo'));
    expect(await left(engine)).toHaveLength(2);
    await press(t('conflicts.takeOff'));
    await press(t('expenses.giveUpClaimYes'));
    // Its sending for approval goes with it: it would only be refused after it.
    await waitFor(async () => {
      expect(await left(engine)).toEqual([]);
    });
    await engine.syncOnce();
    expect(office.records.get(id)?.record.state).toBe(state);
  });

  it('counts what was typed of it since, which goes with it', async () => {
    const office = fakeOffice();
    const engine = phone(office);
    const id = engine.newRecordId();
    await engine.syncOnce();
    await claims(engine, id, 'create');
    await engine.syncOnce();
    const typed = {
      id: engine.newRecordId(),
      category: 'food',
      spentOn: '27-11-2026',
      amount: '30',
      description: 'Tea',
      receiptFileId: null,
      projectId: null,
    };
    const claim = { id, entityId: ENTITY, known: true, lines: [typed] };
    changeDraft(engine, { kind: `claim:${id}`, projectId: null }, () => ({
      claim,
      saved: null,
      localPhotos: [],
    }));
    await show(engine);
    await screen.findByRole('button', { name: t('conflicts.takeOff') });
    await press(t('conflicts.takeOff'));
    expect(
      screen.getByText(t('expenses.askGiveUpClaimWhy', { count: 3, amount: '750.50' })),
    ).toBeOnTheScreen();
    await press(t('expenses.giveUpClaimYes'));
    await waitFor(async () => {
      expect([...(await left(engine)), ...(await keptDrafts(engine))]).toEqual([]);
    });
  });
});
