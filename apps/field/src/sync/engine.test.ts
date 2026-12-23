import { Q } from '@nozbe/watermelondb';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { IdSchema, SyncCommand } from '@shakti/contracts';
import {
  ENTITY,
  fakeOffice,
  milestoneRecord,
  officeId,
  PERSON,
  projectRecord,
  siteRecord,
  type FakeOffice,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { AppUpdateRequiredError, createSyncEngine, PUSH_BATCH, type SyncEngine } from './engine';
import type { OutboxModel } from './models';
import { SYNC_TABLES } from './schema';

// The app's side of the sync protocol on WatermelonDB's LokiJS adapter in Node (docs/03-roadmap-
// appendix/phase4.md §7.4, §13; ADR 0012; PRD FLD-02), against the office's side played in memory
// under the same contracts (`test/fake-office.ts`).

const DAY = 24 * 60 * 60 * 1000;
logger.silence();
let n = 0;

interface Job {
  projectId: string;
  siteId: string;
  steps: string[];
}

/** A project of the person with its site and steps, at the office. */
function job(office: FakeOffice, steps = 3): Job {
  const siteId = officeId();
  const projectId = officeId();
  const site = siteRecord(officeId());
  office.put('customer_sites', siteId, site);
  office.put('projects', projectId, projectRecord(siteId));
  const stepIds = Array.from({ length: steps }, (_, i) => {
    const id = officeId();
    office.put('project_milestones', id, milestoneRecord(projectId, i + 1));
    return id;
  });
  return { projectId, siteId, steps: stepIds };
}

function phone(office: FakeOffice, by = PERSON, owner = by): SyncEngine {
  n += 1;
  return createSyncEngine(memoryDatabase(`phone-${String(n)}`), office.transport(by), {
    now: office.now,
    owner,
  });
}

async function ids(engine: SyncEngine, table: string): Promise<string[]> {
  const rows = await engine.database.get(table).query().fetch();
  return rows.map((r) => r.id).sort();
}

const completeStep = (engine: SyncEngine, j: Job, index: number) =>
  engine.enqueue({
    recordId: j.steps[index] ?? '',
    collection: 'project_milestones',
    name: 'projects.milestone.complete',
    input: { entityId: ENTITY, projectId: j.projectId, milestoneKey: `step_${String(index + 1)}` },
  });

/** A site edit as a screen makes it: the phone's copy of the type, and the fields changed. */
const editSite = (engine: SyncEngine, j: Job, fields: Record<string, unknown>) =>
  engine.enqueue({
    recordId: j.siteId,
    collection: 'customer_sites',
    name: 'crm.site.upsert',
    input: {
      entityId: ENTITY,
      accountId: officeId(),
      siteId: j.siteId,
      type: 'borewell',
      ...fields,
    },
    edited: Object.keys(fields),
  });

it('keeps no work for nobody: an engine that is not told whose it is does not start', () => {
  expect(() => phone(fakeOffice(), PERSON, '')).toThrow('whose work');
});

describe('pulling the working set', () => {
  it('keeps every record the office sends, page by page, each checked against its contract', async () => {
    const office = fakeOffice({ pageSize: 2 });
    const first = job(office);
    const second = job(office);
    // A record the contract refuses never reaches the store.
    office.put('projects', officeId(), { entityId: ENTITY, projectNo: '' });
    const engine = phone(office);
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', sent: 0 });
    expect(await ids(engine, SYNC_TABLES.projects)).toEqual(
      [first.projectId, second.projectId].sort(),
    );
    expect(await ids(engine, SYNC_TABLES.projectMilestones)).toEqual(
      [...first.steps, ...second.steps].sort(),
    );
    expect(await ids(engine, SYNC_TABLES.customerSites)).toEqual(
      [first.siteId, second.siteId].sort(),
    );
    const steps = await engine.database
      .get(SYNC_TABLES.projectMilestones)
      .query(Q.where('project_id', first.projectId))
      .fetch();
    expect(steps).toHaveLength(3);
  });

  it('brings changes since its cursor, and starts again when a record has left the work', async () => {
    const office = fakeOffice();
    const kept = job(office);
    const leaving = job(office);
    const engine = phone(office);
    await engine.syncOnce();
    office.put('project_milestones', kept.steps[0] ?? '', {
      ...milestoneRecord(kept.projectId, 1),
      state: 'done',
    });
    await engine.syncOnce();
    const step = await engine.database.get(SYNC_TABLES.projectMilestones).find(kept.steps[0] ?? '');
    expect((step as unknown as { record: { state: string } }).record.state).toBe('done');

    // Taken off a project: the office cannot send the removal, so the phone pulls everything again.
    office.remove(leaving.projectId);
    for (const id of [leaving.siteId, ...leaving.steps]) office.remove(id);
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done' });
    expect(await ids(engine, SYNC_TABLES.projects)).toEqual([kept.projectId]);
    expect(await ids(engine, SYNC_TABLES.customerSites)).toEqual([kept.siteId]);
  });

  it("empties another person's records on a shared phone, and keeps their commands for them", async () => {
    const office = fakeOffice();
    const first = job(office);
    const database = memoryDatabase(`shared-${String(n)}`);
    const FIRST = PERSON;
    const SECOND = '01a21d7b-ba63-77bb-afdc-c19e89ace56c';
    const asFirst = () =>
      createSyncEngine(database, office.transport(FIRST), {
        now: office.now,
        owner: 'first@shaktisupreme.in',
      });
    const firstPhone = asFirst();
    await firstPhone.syncOnce();
    // Steps done offline; then the engineer signs out at the depot and a colleague signs in.
    office.setOnline(false);
    await completeStep(firstPhone, first, 0);
    await completeStep(firstPhone, first, 1);
    office.setOnline(true);

    const other = fakeOffice();
    const theirs = job(other);
    const second = createSyncEngine(database, other.transport(SECOND), {
      now: other.now,
      owner: 'second@shaktisupreme.in',
    });
    expect(await second.syncOnce()).toMatchObject({ kind: 'done', sent: 0 });
    // The colleague reads only their own work, and the first person's steps are neither sent
    // under the colleague's sign-in nor shown to them, only counted as kept.
    expect(await ids(second, SYNC_TABLES.projects)).toEqual([theirs.projectId]);
    expect(other.pushes).toEqual([]);
    expect(await second.toCheck()).toEqual([]);
    expect(second.getStatus()).toMatchObject({ waiting: 0, toCheck: 0, othersWaiting: 2 });

    // Back on the phone, the first person's steps go out under their own sign-in.
    const again = asFirst();
    expect(await again.syncOnce()).toMatchObject({ kind: 'done', sent: 2 });
    expect(office.effects.map((e) => e.recordId)).toEqual(first.steps.slice(0, 2));
    expect(again.getStatus()).toMatchObject({ waiting: 0, othersWaiting: 0 });
    expect(await ids(again, SYNC_TABLES.projects)).toEqual([first.projectId]);
  });

  it("dates a command on the office's clock, whatever the phone's own says", async () => {
    const office = fakeOffice();
    const j = job(office);
    // The phone's clock runs three days ahead of the office's.
    const engine = createSyncEngine(memoryDatabase(`ahead-${String(n)}`), office.transport(), {
      owner: PERSON,
      now: () => office.now() + 3 * DAY,
    });
    await engine.syncOnce();
    office.setOnline(false);
    await editSite(engine, j, { village: 'phone village' });
    const [row] = await engine.database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch();
    expect(row?.clientTime).toBe(new Date(office.now()).toISOString());
    expect(row?.input.editedAt).toEqual({ village: row?.clientTime });
  });
});

describe('pushing the outbox', () => {
  it('syncs a phone five days offline with 500 commands, in order, without loss or a second effect (FLD-02)', async () => {
    const office = fakeOffice();
    const jobs = Array.from({ length: 20 }, () => job(office, 25));
    const engine = phone(office);
    await engine.syncOnce();

    office.setOnline(false);
    const made: string[] = [];
    for (let step = 0; step < 25; step += 1) {
      for (const j of jobs) {
        office.advance((5 * DAY) / 500);
        made.push(await completeStep(engine, j, step));
        // Every hour or so the app tries, finds no network, and keeps everything.
        if (made.length % 50 === 0) expect(await engine.syncOnce()).toEqual({ kind: 'offline' });
      }
    }
    expect(made).toHaveLength(500);
    for (const id of made) expect(IdSchema.safeParse(id).success).toBe(true);
    expect(engine.getStatus().waiting).toBe(500);

    // Back online; the answer to the third batch is lost on a weak signal.
    office.setOnline(true);
    let pushes = 0;
    const transport = office.transport();
    const watched = createSyncEngine(
      engine.database,
      {
        pull: (since, limit) => transport.pull(since, limit),
        push: (key, commands) => {
          pushes += 1;
          if (pushes === 3) office.loseNextAnswer();
          return transport.push(key, commands);
        },
      },
      { owner: PERSON, now: office.now },
    );
    expect(await watched.syncOnce()).toEqual({ kind: 'offline' });
    expect(await watched.syncOnce()).toMatchObject({ kind: 'done', toCheck: 0 });
    expect(watched.getStatus()).toMatchObject({ waiting: 0, toCheck: 0, offline: false });

    // Each command acted once, in the order it was made, whatever was sent again.
    expect(office.effects).toHaveLength(500);
    expect(new Set(office.effects.map((e) => e.key)).size).toBe(500);
    for (const batch of office.pushes) expect(batch.length).toBeLessThanOrEqual(PUSH_BATCH);
    const firstSends = new Map<string, string>();
    for (const command of office.pushes.flat()) {
      if (!firstSends.has(command.idempotencyKey))
        firstSends.set(command.idempotencyKey, command.clientTime);
    }
    const times = [...firstSends.values()];
    expect([...times].sort()).toEqual(times);
    // The 100 commands of the lost answer were sent again with their own keys.
    expect(office.pushes.flat()).toHaveLength(600);
    for (const command of office.pushes.flat()) SyncCommand.parse(command);
    // And the store shows every step done.
    const done = await engine.database.get(SYNC_TABLES.projectMilestones).query().fetch();
    expect(
      done.filter((r) => (r as unknown as { record: { state: string } }).record.state === 'done'),
    ).toHaveLength(500);
  });

  it('keeps a step done at the office as a conflict with its record, and holds the next for it', async () => {
    const office = fakeOffice();
    const j = job(office);
    const engine = phone(office);
    await engine.syncOnce();
    await completeStep(engine, j, 0);
    await completeStep(engine, j, 0);
    await completeStep(engine, j, 1);
    office.put('project_milestones', j.steps[0] ?? '', {
      ...milestoneRecord(j.projectId, 1),
      state: 'done',
    });
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', toCheck: 1 });
    const [conflict, ...others] = await engine.toCheck();
    expect(others).toEqual([]);
    expect(conflict).toMatchObject({ status: 'conflict', reason: 'state_changed' });
    expect(conflict?.server).toMatchObject({ state: 'done', key: 'step_1' });
    // The second command for the same step waits behind it, unsent; the other step went.
    expect(engine.getStatus().waiting).toBe(1);
    expect(office.effects.map((e) => e.recordId)).toEqual([j.steps[1]]);

    // The person sees it and keeps the office's: the waiting command goes next time.
    await engine.resolve(conflict?.id ?? '', 'theirs');
    await engine.syncOnce();
    const [again] = await engine.toCheck();
    expect(again).toMatchObject({ status: 'conflict', reason: 'state_changed' });
    await engine.resolve(again?.id ?? '', 'theirs');
    expect(engine.getStatus()).toMatchObject({ waiting: 0, toCheck: 0 });
  });

  it('keeps a removed record and a refusal for the person, and sends a "not now" again later', async () => {
    const office = fakeOffice();
    const j = job(office);
    const engine = phone(office);
    await engine.syncOnce();
    await completeStep(engine, j, 0);
    await engine.enqueue({
      recordId: j.projectId,
      collection: 'projects',
      name: 'projects.project.cancel',
      input: { entityId: ENTITY, projectId: j.projectId },
    });
    office.remove(j.steps[0] ?? '');
    await engine.syncOnce();
    const items = await engine.toCheck();
    expect(items.map((i) => [i.status, i.reason, i.server])).toEqual([
      ['conflict', 'record_removed', null],
      ['rejected', 'sync_command_unknown', null],
    ]);

    const office2 = fakeOffice();
    const busy = createSyncEngine(
      memoryDatabase(`busy-${String(n)}`),
      {
        pull: (since, limit) => office2.transport().pull(since, limit),
        push: (_key, commands) =>
          Promise.resolve({
            ok: true,
            data: {
              results: commands.map((c) => ({
                idempotencyKey: c.idempotencyKey,
                id: c.id,
                status: 'rejected' as const,
                error: { code: 'conflict' as const, reason: 'concurrent_change' },
              })),
              serverTime: '2026-11-28T06:00:00.000Z',
            },
          }),
      },
      { owner: PERSON },
    );
    await busy.enqueue({
      recordId: officeId(),
      collection: 'project_milestones',
      name: 'projects.milestone.complete',
      input: {},
    });
    await busy.syncOnce();
    expect(busy.getStatus()).toMatchObject({ waiting: 1, toCheck: 0 });
    const [waiting] = await busy.database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch();
    expect(waiting?.attempts).toBe(1);
  });

  it('changes only the fields the person changed: the type the office changed since stays', async () => {
    const office = fakeOffice();
    const j = job(office);
    const engine = phone(office);
    await engine.syncOnce();
    office.setOnline(false);
    office.advance(60 * 60 * 1000);
    office.editSite(j.siteId, { type: 'rooftop' });
    office.advance(60 * 60 * 1000);
    await editSite(engine, j, { village: 'phone village' });
    office.setOnline(true);
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', sent: 1, toCheck: 0 });
    expect(office.records.get(j.siteId)?.record).toMatchObject({
      type: 'rooftop',
      village: 'phone village',
    });
  });

  it('refuses to keep a site edit that names no field the person changed', async () => {
    const office = fakeOffice();
    const j = job(office);
    const engine = phone(office);
    await engine.syncOnce();
    const input = { entityId: ENTITY, accountId: officeId(), siteId: j.siteId, type: 'borewell' };
    const base = {
      recordId: j.siteId,
      collection: 'customer_sites',
      name: 'crm.site.upsert',
      input,
    } as const;
    const refusal = (made: Promise<string>) =>
      made.then(
        () => null,
        (error: unknown) => (error instanceof Error ? error.message : String(error)),
      );
    // @ts-expect-error -- a merge command must name the fields the person changed.
    const unnamed = engine.enqueue(base);
    expect(await refusal(unnamed)).toMatch('edited');
    expect(await refusal(engine.enqueue({ ...base, edited: [] }))).toMatch('edited');
    expect(engine.getStatus()).toMatchObject({ waiting: 0 });
    expect(await engine.database.get(SYNC_TABLES.outbox).query().fetchCount()).toBe(0);
    // Named, the same edit is kept and sent.
    await engine.enqueue({ ...base, input: { ...input, village: 'Mine' }, edited: ['village'] });
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', sent: 1, toCheck: 0 });
  });

  it('stops a round at a refusal for now, and sends that command first next time', async () => {
    const office = fakeOffice();
    const jobs = Array.from({ length: 6 }, () => job(office, 25));
    const engine = phone(office);
    await engine.syncOnce();
    const made: string[] = [];
    for (let step = 0; step < 25; step += 1) {
      for (const j of jobs) made.push(await completeStep(engine, j, step));
    }
    const transport = office.transport();
    const sent: string[][] = [];
    let busyOnce = true;
    const watched = createSyncEngine(
      engine.database,
      {
        pull: (since, limit) => transport.pull(since, limit),
        async push(key, commands) {
          sent.push(commands.map((c) => c.idempotencyKey));
          const [head, ...rest] = commands;
          if (!busyOnce || head === undefined) return transport.push(key, commands);
          busyOnce = false;
          // The office answers the first command "not now" and holds the rest of its project.
          const answer = await transport.push(
            key,
            rest.filter((c) => c.input.projectId !== head.input.projectId),
          );
          if (!answer.ok) return answer;
          const results = commands.map(
            (c) =>
              answer.data.results.find((r) => r.idempotencyKey === c.idempotencyKey) ??
              (c === head
                ? {
                    idempotencyKey: c.idempotencyKey,
                    id: c.id,
                    status: 'rejected' as const,
                    error: { code: 'conflict' as const, reason: 'concurrent_change' },
                  }
                : {
                    idempotencyKey: c.idempotencyKey,
                    id: c.id,
                    status: 'held' as const,
                    blockedBy: head.idempotencyKey,
                  }),
          );
          return { ok: true, data: { ...answer.data, results } };
        },
      },
      { owner: PERSON, now: office.now },
    );
    expect(await watched.syncOnce()).toMatchObject({ kind: 'done' });
    // One batch only: nothing made after the refused command went in a later batch.
    expect(sent).toHaveLength(1);
    expect(watched.getStatus()).toMatchObject({ toCheck: 0 });
    expect(watched.getStatus().waiting).toBe(made.length - office.effects.length);
    expect(await watched.syncOnce()).toMatchObject({ kind: 'done', toCheck: 0 });
    expect(sent[1]?.[0]).toBe(sent[0]?.[0]);
    expect(office.effects).toHaveLength(150);
    expect(watched.getStatus().waiting).toBe(0);
  });

  it("merges two phones' edits of one site field by field, and sends the person's choice again", async () => {
    const office = fakeOffice();
    const j = job(office);
    const north = phone(office, PERSON);
    const south = phone(office, '01a21d7b-ba63-77bb-afdc-c19e89ace56b');
    await north.syncOnce();
    await south.syncOnce();
    office.setOnline(false);
    await editSite(south, j, { pin: '305802', village: 'Kishangarh East' });
    office.advance(60 * 60 * 1000);
    await editSite(north, j, { village: 'Kishangarh West', district: 'Ajmer' });
    office.setOnline(true);
    await north.syncOnce();
    await south.syncOnce();
    // South's PIN went in; the village north changed after south did stays north's.
    const site = office.records.get(j.siteId)?.record;
    expect(site).toMatchObject({ pin: '305802', village: 'Kishangarh West' });
    const [conflict] = await south.toCheck();
    expect(conflict).toMatchObject({ status: 'conflict', reason: 'field_newer_on_server' });
    expect(conflict?.server).toMatchObject({ village: 'Kishangarh West', pin: '305802' });
    expect(conflict?.kept).toEqual(['village']);

    // South keeps theirs: sent again as a change made now, it is the later one.
    office.advance(60 * 1000);
    await south.resolve(conflict?.id ?? '', 'mine');
    await south.syncOnce();
    expect(office.records.get(j.siteId)?.record).toMatchObject({ village: 'Kishangarh East' });
    expect(south.getStatus()).toMatchObject({ waiting: 0, toCheck: 0 });
  });
});

describe('the choice for each answer', () => {
  const NORTH = '01a21d7b-ba63-77bb-afdc-c19e89ace56b';

  /** North changed the village and the district after this phone did, which changed the PIN too. */
  async function siteToCheck() {
    const office = fakeOffice();
    const j = job(office);
    const mine = phone(office);
    const north = phone(office, NORTH);
    await mine.syncOnce();
    await north.syncOnce();
    office.setOnline(false);
    await editSite(mine, j, { pin: '305802', village: 'Silora', district: 'Tonk' });
    office.advance(60 * 60 * 1000);
    await editSite(north, j, { village: 'Rupangarh', district: 'Nagaur' });
    office.setOnline(true);
    await north.syncOnce();
    await mine.syncOnce();
    const [row] = await mine.toCheck();
    expect(row?.kept).toEqual(['district', 'village']);
    office.advance(60 * 1000);
    const site = () => office.records.get(j.siteId)?.record;
    const waiting = async () => (await mine.waitingCommands()).map((c) => c.input);
    return { office, j, mine, north, id: row?.id ?? '', site, waiting };
  }

  it('sends only the answer chosen, dated now, and leaves the office its others', async () => {
    const { office, j, mine, id, site, waiting } = await siteToCheck();
    await mine.resolve(id, { mine: ['village'] });
    expect(await waiting()).toEqual([
      {
        entityId: ENTITY,
        accountId: expect.any(String),
        siteId: j.siteId,
        type: 'borewell',
        village: 'Silora',
        editedAt: { village: new Date(office.now()).toISOString() },
      },
    ]);
    await mine.syncOnce();
    expect(site()).toMatchObject({ pin: '305802', village: 'Silora', district: 'Nagaur' });
    expect(mine.getStatus()).toMatchObject({ waiting: 0, toCheck: 0 });
  });

  it('writes over no change the office made since to an answer that had gone in', async () => {
    const { office, j, mine, north, id, site } = await siteToCheck();
    await north.syncOnce();
    await editSite(north, j, { pin: '305801' });
    await north.syncOnce();
    office.advance(60 * 1000);
    await mine.resolve(id, 'mine');
    await mine.syncOnce();
    expect(site()).toMatchObject({ pin: '305801', village: 'Silora', district: 'Tonk' });
  });

  it('keeps the office’s when no answer is chosen, or one that was never in question', async () => {
    for (const chosen of [[], ['pin']]) {
      const { mine, id, site, waiting } = await siteToCheck();
      await mine.resolve(id, { mine: chosen });
      expect(await waiting()).toEqual([]);
      expect(await mine.toCheck()).toEqual([]);
      expect(site()).toMatchObject({ pin: '305802', village: 'Rupangarh', district: 'Nagaur' });
    }
  });

  it('chooses among a survey’s answers', async () => {
    const office = fakeOffice();
    const j = job(office);
    const mine = phone(office);
    const north = phone(office, NORTH);
    const surveyId = officeId();
    const save = (engine: SyncEngine, answers: Record<string, unknown>) =>
      engine.enqueue({
        recordId: surveyId,
        collection: 'surveys',
        name: 'projects.survey.save',
        input: { entityId: ENTITY, projectId: j.projectId, surveyId, answers },
        edited: Object.keys(answers),
      });
    await save(mine, { drawdownM: 6, staticLevelM: 40, remarks: 'Gate' });
    office.advance(60 * 60 * 1000);
    await save(north, { drawdownM: 7, staticLevelM: 41 });
    await north.syncOnce();
    await mine.syncOnce();
    const [row] = await mine.toCheck();
    expect(row?.kept).toEqual(['drawdownM', 'staticLevelM']);
    // Who changed each is in the office's record.
    expect(row?.server).toMatchObject({
      answeredBy: { drawdownM: 'Sunita Devi', staticLevelM: 'Sunita Devi', remarks: 'Kishan Lal' },
    });
    office.advance(60 * 1000);
    await mine.resolve(row?.id ?? '', { mine: ['staticLevelM'] });
    const [again] = await mine.waitingCommands();
    expect(again?.input).toMatchObject({ surveyId, projectId: j.projectId });
    expect(again?.input.answers).toEqual({ staticLevelM: 40 });
    await mine.syncOnce();
    expect(office.records.get(surveyId)?.record.answers).toEqual({
      drawdownM: 7,
      staticLevelM: 40,
      remarks: 'Gate',
    });
  });
});

describe('the update gate and the uploader (F5)', () => {
  it('keeps no new work while the gate is on, and tells the uploader when a photo is kept', async () => {
    const office = fakeOffice();
    let gated = true;
    const kept: string[] = [];
    n += 1;
    const engine = createSyncEngine(memoryDatabase(`phone-${String(n)}`), office.transport(), {
      owner: PERSON,
      now: office.now,
      blocked: () => gated,
      onPhotoKept: (id) => kept.push(id),
    });
    const photo = {
      purpose: 'attendance_selfie' as const,
      entityId: ENTITY,
      uri: 'file:///photos/selfie.jpg',
      name: 'selfie.jpg',
      contentType: 'image/jpeg',
      size: 120_000,
      sha256: 'f'.repeat(64),
      takenAt: new Date(office.now()).toISOString(),
    };
    await expect(engine.addPhoto(photo)).rejects.toBeInstanceOf(AppUpdateRequiredError);
    await expect(
      engine.enqueue({
        name: 'hr.attendance.check_in',
        entityId: ENTITY,
        input: {},
      } as unknown as Parameters<SyncEngine['enqueue']>[0]),
    ).rejects.toBeInstanceOf(AppUpdateRequiredError);
    expect(await engine.database.get(SYNC_TABLES.photos).query().fetchCount()).toBe(0);
    expect(await engine.database.get(SYNC_TABLES.outbox).query().fetchCount()).toBe(0);
    expect(kept).toEqual([]);

    gated = false;
    const id = await engine.addPhoto(photo);
    expect(kept).toEqual([id]);
  });
});
