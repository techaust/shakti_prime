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
import { createSyncEngine, PUSH_BATCH, type SyncEngine } from './engine';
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

function phone(office: FakeOffice, by = PERSON, owner?: string): SyncEngine {
  n += 1;
  return createSyncEngine(memoryDatabase(`phone-${String(n)}`), office.transport(by), {
    now: office.now,
    ...(owner === undefined ? {} : { owner }),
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

  it("empties another person's store before the first sync on a shared phone", async () => {
    const office = fakeOffice();
    job(office);
    const database = memoryDatabase(`shared-${String(n)}`);
    const first = createSyncEngine(database, office.transport(), {
      now: office.now,
      owner: 'first@shaktisupreme.in',
    });
    await first.syncOnce();
    await first.enqueue({
      recordId: officeId(),
      collection: 'projects',
      name: 'projects.milestone.complete',
      input: {},
    });
    const empty = fakeOffice();
    const second = createSyncEngine(database, empty.transport(), {
      now: empty.now,
      owner: 'second@shaktisupreme.in',
    });
    await second.syncOnce();
    expect(await ids(second, SYNC_TABLES.projects)).toEqual([]);
    expect(await ids(second, SYNC_TABLES.outbox)).toEqual([]);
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
      { now: office.now },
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
    const busy = createSyncEngine(memoryDatabase(`busy-${String(n)}`), {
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
    });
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

    // South keeps theirs: sent again as a change made now, it is the later one.
    office.advance(60 * 1000);
    await south.resolve(conflict?.id ?? '', 'mine');
    await south.syncOnce();
    expect(office.records.get(j.siteId)?.record).toMatchObject({ village: 'Kishangarh East' });
    expect(south.getStatus()).toMatchObject({ waiting: 0, toCheck: 0 });
  });
});
