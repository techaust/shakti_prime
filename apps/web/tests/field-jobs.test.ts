import {
  ErrorEnvelope,
  newId,
  SYNC_RECORD_SCHEMAS,
  SyncPullResponse,
  SyncPushResponse,
  type BuiltSyncCollection,
  type Principal,
  type StaffRoleKey,
  type SyncChange,
  type SyncCommand,
  type SyncCommandResult,
} from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { loadUserGrants } from '@shakti/db/grants';
import {
  asMigrator,
  asOutboxPublisher,
  closeDb,
  createTestTeam,
  createTestUser,
  inLetters,
  principalFor,
  tierId,
} from '@shakti/db/testing';
import {
  bookVisit,
  deliverDispatch,
  executeCommand,
  executeQuery,
  memoryFileStore,
  memoryKeyValue,
  memoryLogger,
  syncPull,
} from '@shakti/domain';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Auth } from '../src/auth/create-auth';
import { authDeviceStore } from '../src/auth/mobile-devices';
import { parseMobileKeys, type MobileKeys } from '../src/auth/mobile-keys';
import { signMobileAccessToken } from '../src/auth/mobile-tokens';
import { completeUploadFor, presignUpload } from '../src/files/uploads';
import type { Env } from '../src/realtime/keys';
import { syncPullRoute, syncPushRoute, type SyncRouteDeps } from '../src/sync/routes';

// F3 field jobs through the real sync routes on Postgres (docs/03-roadmap-appendix/phase4.md
// §8.4, §13; docs/runs/phase4/f3-field-jobs.md point 13): each new collection's pull answers the
// person's own rows only, the same on both pools, every record as the app's contract reads it, a
// proposed or cancelled visit never; each new pushable command applied, replayed after a lost
// answer with no second effect, and refused; the arrival by the engineer's own job only; and a
// field photo's place and time kept at upload. Company 2; company 1 is the other one. Customers,
// orders, projects, visits, checklists and dispatches are written with the migrator connection.

const ISSUER = 'http://localhost:3000';
const APP = '1.0.0';
const E = 2;
const OTHER = 1;
const P = '01990000-0000-7000-8000-0000f3';
const fixed = (n: number) => `${P}${n.toString(16).padStart(6, '0')}`;
const PRICE_LIST = fixed(0x000001);
const HUB = fixed(0x000002);
let serial = 0x000100;
const nextId = () => fixed((serial += 1));
/** A step key of this run, so the newest checklist of it is this file's own. */
const STEP = `f3_${inLetters(newId().slice(-6)).toLowerCase()}`;

const keyValue = memoryKeyValue();
const logger = memoryLogger();
let env: Env;
let keys: MobileKeys;
let teamId: string;
let office: Principal;

let address = 0;
const nextAddress = () =>
  `10.8.${String(Math.floor(address / 250))}.${String((address++ % 250) + 1)}`;

function deps(): SyncRouteDeps {
  return {
    auth: undefined as unknown as Auth,
    keyValue,
    devices: authDeviceStore,
    grants: loadUserGrants,
    profile: () => Promise.reject(new Error('not used by the sync routes')),
    logger,
    env,
    executeOptions: (meta) => ({ drawnFor: undefined, client: meta.client ?? {} }),
  };
}

/** Removes this file's rows. Triggers are off, so append-only rows go too. */
async function removeRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      // The scheduling board and the slot finder read a company's first 200 engineers, so this file's
      // leave the company, and are never removed themselves: the audit trail names them.
      await tx`delete from user_entity_roles where entity_id = ${E} and user_id in
                 (select id from users where name = 'field jobs field_engineer')`;
      const orders = tx`select id from sales_orders where price_list_id = ${PRICE_LIST}`;
      const projects = tx`select id from projects where sales_order_id in (${orders})`;
      await tx`delete from survey_photos where project_id in (${projects})`;
      await tx`delete from surveys where project_id in (${projects})`;
      await tx`delete from project_signatures where project_id in (${projects})`;
      await tx`delete from qc_inspections where project_id in (${projects})`;
      await tx`delete from checklists where step_key = ${STEP}`;
      await tx`delete from schedule_slots where project_id in (${projects})`;
      await tx`delete from crew_members where crew_id::text like ${`${P}%`}`;
      await tx`delete from crews where id::text like ${`${P}%`}`;
      await tx`delete from subsidy_applications where project_id in (${projects})`;
      await tx`delete from dispatches where sales_order_id in (${orders})`;
      await tx`delete from project_assignments where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where sales_order_id in (${orders})`;
      await tx`delete from sales_orders where price_list_id = ${PRICE_LIST}`;
      await tx`delete from customer_sites where id::text like ${`${P}%`}`;
      await tx`delete from account_entities where account_id::text like ${`${P}%`}`;
      await tx`delete from accounts where id::text like ${`${P}%`}`;
      await tx`delete from price_lists where id = ${PRICE_LIST}`;
      await tx`delete from warehouses where id = ${HUB}`;
    }),
  );
}

interface Phone {
  principal: Principal;
  token: string;
}

async function phone(roleKey: StaffRoleKey, entityId = E): Promise<Phone> {
  const user = await createTestUser([{ entityId, roleKey }], { name: `field jobs ${roleKey}` });
  const deviceId = crypto.randomUUID();
  const now = new Date();
  await authDeviceStore.signIn({
    userId: user.id,
    device: { deviceId, platform: 'android', appVersion: APP },
    refreshHash: createHash('sha256').update(newId()).digest('hex'),
    expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
    now,
  });
  const access = await signMobileAccessToken(
    { userId: user.id, deviceId, roleKey, entityIds: [entityId] },
    keys,
    { issuer: ISSUER, now: new Date(now.getTime() + 1000) },
  );
  return { principal: principalFor(roleKey, [entityId], { id: user.id }), token: access.token };
}

function headers(p: Phone, extra: Record<string, string> = {}): Record<string, string> {
  return {
    authorization: `Bearer ${p.token}`,
    'x-app-version': APP,
    'x-forwarded-for': nextAddress(),
    ...extra,
  };
}

async function pullOnce(p: Phone, since?: string) {
  const url = new URL(`${ISSUER}/api/v1/sync/pull`);
  if (since !== undefined) url.searchParams.set('since', since);
  const response = await syncPullRoute(new Request(url, { headers: headers(p) }), deps());
  return { status: response.status, body: (await response.json()) as unknown };
}

async function pullAll(p: Phone): Promise<{ changes: SyncChange[]; cursor: string }> {
  const changes: SyncChange[] = [];
  let cursor: string | undefined;
  for (let pages = 1; pages < 100; pages += 1) {
    const { status, body } = await pullOnce(p, cursor);
    expect(status, JSON.stringify(body)).toBe(200);
    const page = SyncPullResponse.parse(body);
    changes.push(...page.changes);
    cursor = page.nextCursor;
    if (!page.hasMore) return { changes, cursor };
  }
  throw new Error('the pull never finished');
}

async function pushed(p: Phone, commands: SyncCommand[], batchKey = crypto.randomUUID()) {
  const response = await syncPushRoute(
    new Request(`${ISSUER}/api/v1/sync/push`, {
      method: 'POST',
      headers: headers(p, { 'content-type': 'application/json', 'idempotency-key': batchKey }),
      body: JSON.stringify({ commands }),
    }),
    deps(),
  );
  const body = (await response.json()) as unknown;
  expect(response.status, JSON.stringify(body)).toBe(200);
  return SyncPushResponse.parse(body).results;
}

const ids = (changes: readonly SyncChange[], collection: SyncChange['collection']) =>
  changes
    .filter((c) => c.op === 'upsert' && c.collection === collection)
    .map((c) => c.id)
    .sort();

const command = (name: string, id: string, input: Record<string, unknown>): SyncCommand => ({
  id,
  name,
  input,
  idempotencyKey: crypto.randomUUID(),
  clientTime: new Date().toISOString(),
});

interface Job {
  id: string;
  orderId: string;
  steps: Record<string, string>;
}

/** A confirmed order and its active farmer-pumps project, run by the office, the people on it. */
async function makeJob(assignees: readonly string[], entityId = E): Promise<Job> {
  const account = nextId();
  const site = nextId();
  const order = nextId();
  const project = nextId();
  const keys = ['survey', STEP, 'dispatch', 'handover'];
  const steps = Object.fromEntries(keys.map((k) => [k, nextId()]));
  const by = office.id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', 'field jobs customer', ${by})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${nextId()}, ${account}, ${entityId}, ${by}, ${teamId}, ${by})`;
      await tx`insert into customer_sites (id, account_id, type, village, pin, created_by)
        values (${site}, ${account}, 'borewell', 'field jobs village', '302001', ${by})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                 price_list_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                 tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${entityId}, ${`F3/SO/2098-99/${inLetters(order.slice(-6))}`}, '2098-99', ${account},
                'farm', ${site}, ${tierId('dealer')}, ${PRICE_LIST}, '08', 'intra', 'confirmed', 0, 0, 0, 0,
                0, 0, 0, now(), ${by}, ${by})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                 segment, scheme, flow, owner_id, created_by)
        values (${project}, ${entityId}, ${`F3/PRJ/2098-99/${inLetters(project.slice(-6))}`}, '2098-99',
                ${order}, ${account}, ${site}, 'farmer_pumps', 'none', 'standard', ${by}, ${by})`;
      for (const [i, key] of keys.entries()) {
        await tx`insert into project_milestones (id, entity_id, project_id, position, key)
          values (${steps[key] ?? ''}, ${entityId}, ${project}, ${i + 1}, ${key})`;
      }
      for (const person of assignees) {
        await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
          values (${nextId()}, ${entityId}, ${project}, ${person}, ${by})`;
      }
    }),
  );
  return { id: project, orderId: order, steps };
}

/** The job's project put on the subsidy flow, so it has stages and no steps. */
async function onSubsidy(job: Job): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from project_milestones where project_id = ${job.id}`;
      await tx`update projects set segment = 'residential_rooftop', scheme = 'pm_surya_ghar',
                                   flow = 'surya_ghar' where id = ${job.id}`;
      await tx`insert into subsidy_applications (id, entity_id, project_id, created_by)
        values (${nextId()}, ${E}, ${job.id}, ${office.id})`;
    }),
  );
}

/** A visit of the job's survey step by the engineer, in the state given, from `hours` ahead. */
async function visit(
  job: Job,
  engineerId: string,
  state: 'proposed' | 'confirmed' | 'done' | 'cancelled',
  hours = 2,
): Promise<string> {
  const id = nextId();
  const by = office.id;
  await asMigrator(
    (
      m,
    ) => m`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at,
                 ends_at, state, proposed_by, confirmed_at, confirmed_by, done_at, done_by, cancel_reason,
                 created_by)
      values (${id}, ${E}, ${job.id}, ${job.steps.survey ?? ''}, ${engineerId},
              now() + make_interval(hours => ${hours}), now() + make_interval(hours => ${hours + 1}),
              ${state}, ${by},
              ${state === 'confirmed' || state === 'done' ? new Date() : null},
              ${state === 'confirmed' || state === 'done' ? by : null},
              ${state === 'done' ? new Date() : null}, ${state === 'done' ? engineerId : null},
              ${state === 'cancelled' ? 'the customer asked to wait' : null}, ${by})`,
  );
  return id;
}

/** A delivery of the job's order that has left the hub, with nothing issued on it. */
async function inTransit(job: Job): Promise<string> {
  // An id of its own, since the outbox keeps every earlier run's events.
  const id = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                 state, consignment_value, departed_at, driver_name, created_by)
      values (${id}, ${E}, ${800_000 + ((serial += 1) % 100_000)}, 'delivery', ${job.orderId}, ${HUB},
              'in_transit', 0, now(), 'Field jobs driver', ${office.id})`,
  );
  return id;
}

/** A ready file of the purpose the person uploaded. */
async function readyFile(by: Principal, purpose: string): Promise<string> {
  const id = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                status, created_by)
      values (${id}, ${E}, ${purpose}, 'test', ${`test/${id}`}, 'site.png',
              ${purpose === 'signature' ? 'image/png' : 'image/jpeg'}, 1, ${'f'.repeat(64)}, 'ready',
              ${by.id})`,
  );
  return id;
}

type FieldPurpose = 'survey_photo' | 'signature' | 'arrival_photo' | 'qc_photo';

/**
 * A field photo uploaded as the phone does it (F4's pipeline): `/files/presign`, the bytes to the
 * store, `/files/:id/complete`. Its checks are left running (`scanning`): the phone sends the
 * command naming it in the same round, before the file check worker has run.
 */
async function uploaded(by: Phone, purpose: FieldPurpose): Promise<string> {
  const store = memoryFileStore();
  const png = purpose === 'signature';
  const bytes = new Uint8Array(Buffer.from(`${purpose} ${newId()}`));
  const contentType = png ? 'image/png' : 'image/jpeg';
  const call = { requestId: newId(), options: { drawnFor: undefined } };
  const slot = await presignUpload(
    by.principal,
    {
      entityId: E,
      purpose,
      name: png ? 'signature.png' : 'photo.jpg',
      contentType,
      size: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      capture: { at: new Date().toISOString(), lat: 26.9, lng: 75.8, accuracyM: 10 },
    },
    call,
    store,
  );
  const [row] = await asMigrator(
    (m) => m<{ key: string }[]>`select key from files where id = ${slot.fileId}`,
  );
  await store.put(row?.key ?? '', bytes, contentType);
  const file = await completeUploadFor(by.principal, slot.fileId, purpose, call, store);
  expect(file.status).toBe('scanning');
  return slot.fileId;
}

/** A newer version of this run's checklist, with a yes or no item and a photo item. */
async function publishChecklist(version: number): Promise<string> {
  const id = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into checklists (id, entity_id, segment, step_key, version, items_json, published_by)
      values (${id}, ${E}, 'farmer_pumps', ${STEP}, ${version},
              '[{"key": "earthing", "label": "Earthing done", "kind": "yes_no", "min": null, "max": null},
                {"key": "panel", "label": "Photo of the panel", "kind": "photo_required", "min": null, "max": null}]'::jsonb,
              ${office.id})`,
  );
  return id;
}

async function deliveredEvents(dispatchId: string): Promise<number> {
  const [row] = await asOutboxPublisher(
    (m) => m<{ n: number }[]>`select count(*)::int as n from outbox_events
      where type = 'inventory.dispatch.delivered' and aggregate_id = ${dispatchId}`,
  );
  return row?.n ?? 0;
}

beforeAll(async () => {
  await removeRows();
  teamId = await createTestTeam(E, 'field jobs team');
  const user = await createTestUser([{ entityId: E, roleKey: 'project_manager' }], {
    name: 'Field jobs office',
  });
  office = principalFor('project_manager', [E], { id: user.id });
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
        values (${PRICE_LIST}, ${tierId('dealer')}, ${E}, 9301, '2090-01-01', now())`;
      await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
        values (${HUB}, ${`F3${inLetters(HUB.slice(-4)).toUpperCase()}`}, 'Field jobs hub', 'godown', '08', '302001',
                ${office.id})`;
    }),
  );
  const { exportJWK, generateKeyPair } = await import('jose');
  const { privateKey } = await generateKeyPair('ES256', { extractable: true });
  const jwk = await exportJWK(privateKey);
  env = {
    BETTER_AUTH_URL: ISSUER,
    MOBILE_JWT_PRIVATE_KEY: JSON.stringify(jwk),
    MOBILE_JWT_PUBLIC_KEY: JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }),
  };
  const parsed = await parseMobileKeys(env);
  if (parsed === undefined) throw new Error('no key pair');
  keys = parsed;
});

afterAll(async () => {
  await removeRows();
  await closeAuthDb();
  await closeDb();
});

const F3_COLLECTIONS = [
  'schedule_slots',
  'checklists',
  'qc_inspections',
  'surveys',
  'survey_photos',
  'material_issues',
] as const satisfies readonly BuiltSyncCollection[];

describe('the pull of the F3 collections', () => {
  it("answers the engineer's own rows only, on both pools, a proposed or cancelled visit never, each record as the app reads it", async () => {
    const engineer = await phone('field_engineer');
    const colleague = await phone('field_engineer');
    const elsewhere = await phone('field_engineer', OTHER);
    const job = await makeJob([engineer.principal.id]);
    const theirs = await makeJob([colleague.principal.id]);
    const me = engineer.principal.id;
    const confirmed = await visit(job, me, 'confirmed');
    const done = await visit(job, me, 'done', -3);
    const proposed = await visit(job, me, 'proposed', 4);
    const cancelled = await visit(job, me, 'cancelled', 6);
    const tooFar = await visit(job, me, 'confirmed', 24 * 20);
    const theirVisit = await visit(theirs, colleague.principal.id, 'confirmed');
    // Two versions of this run's checklist: only the newest reaches the phone, under one id.
    const [v1, v2] = [newId(), newId()];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        for (const [id, version] of [
          [v1, 1],
          [v2, 2],
        ] as const) {
          await tx`insert into checklists (id, entity_id, segment, step_key, version, items_json, published_by)
            values (${id}, ${E}, 'farmer_pumps', ${STEP}, ${version},
                    '[{"key": "earthing", "label": "Earthing done", "kind": "yes_no", "min": null, "max": null}]'::jsonb,
                    ${office.id})`;
        }
      }),
    );
    const inspection = newId();
    const survey = newId();
    const photo = nextId();
    const photoFile = await readyFile(engineer.principal, 'survey_photo');
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into qc_inspections (id, entity_id, project_id, milestone_id, checklist_id, answers_json,
                   submitted_at, submitted_by)
          values (${inspection}, ${E}, ${job.id}, ${job.steps[STEP] ?? ''}, ${v1},
                  '[{"key": "earthing", "value": true}]'::jsonb, now(), ${me})`;
        await tx`insert into surveys (id, entity_id, project_id, kind, engineer_id, answers_json, created_by)
          values (${survey}, ${E}, ${job.id}, 'pump', ${me}, '{"drive": "grid"}'::jsonb, ${me})`;
        await tx`insert into survey_photos (id, entity_id, survey_id, project_id, file_id, requirement_code, added_by)
          values (${photo}, ${E}, ${survey}, ${job.id}, ${photoFile}, 'site_photos', ${me})`;
      }),
    );
    const dispatch = await inTransit(job);
    const theirDispatch = await inTransit(theirs);

    const { changes, cursor } = await pullAll(engineer);
    expect(ids(changes, 'schedule_slots')).toEqual([confirmed, done].sort());
    for (const never of [proposed, cancelled, tooFar, theirVisit]) {
      expect(ids(changes, 'schedule_slots')).not.toContain(never);
    }
    const checklist = changes.filter(
      (c) => c.op === 'upsert' && c.collection === 'checklists' && c.record.stepKey === STEP,
    );
    expect(checklist).toHaveLength(1);
    expect(checklist[0]).toMatchObject({ record: { checklistId: v2, version: 2 } });
    expect(ids(changes, 'qc_inspections')).toEqual([inspection]);
    expect(ids(changes, 'surveys')).toEqual([survey]);
    expect(ids(changes, 'survey_photos')).toEqual([photo]);
    expect(ids(changes, 'material_issues')).toEqual([dispatch]);
    expect(ids(changes, 'material_issues')).not.toContain(theirDispatch);
    // Every record is what the app validates, and the job carries no phone beyond four digits.
    for (const change of changes) {
      if (change.op !== 'upsert') continue;
      expect(() =>
        SYNC_RECORD_SCHEMAS[change.collection as BuiltSyncCollection].parse(change.record),
      ).not.toThrow();
    }
    const project = changes.find((c) => c.op === 'upsert' && c.id === job.id);
    expect(project).toMatchObject({
      record: { customerPhoneLast4: null, managerName: 'Field jobs office' },
    });
    // No F3 record names a value, a rate, a cost or a phone number.
    const keysOf = (value: unknown): string[] =>
      Array.isArray(value)
        ? value.flatMap(keysOf)
        : typeof value === 'object' && value !== null
          ? Object.entries(value).flatMap(([k, v]) => [k, ...keysOf(v)])
          : [];
    const f3Keys = changes
      .filter((c) => (F3_COLLECTIONS as readonly string[]).includes(c.collection))
      .flatMap((c) => (c.op === 'upsert' ? keysOf(c.record) : []));
    // (`value` is a quality check's answer, `{ key, value }`.)
    expect(f3Keys.filter((k) => k !== 'value' && /value|cost|rate|price|phone/i.test(k))).toEqual(
      [],
    );

    // The colleague and the engineer of another company read none of them.
    for (const other of [colleague, elsewhere]) {
      const theirChanges = (await pullAll(other)).changes;
      for (const collection of F3_COLLECTIONS) {
        for (const id of ids(changes, collection)) {
          if (collection === 'checklists') continue;
          expect(ids(theirChanges, collection)).not.toContain(id);
        }
      }
    }
    // Both pools answer the same.
    const read = (pool: 'reader' | 'app_user') =>
      executeQuery(
        engineer.principal,
        { requestId: newId(), entityIds: [E] },
        syncPull({ limit: 1000, cursorKey: new Uint8Array(32) }),
        { name: 'fieldJobsPull', pool },
      );
    const [reader, user] = await Promise.all([read('reader'), read('app_user')]);
    if (reader.kind !== 'changes' || user.kind !== 'changes') throw new Error('no changes');
    for (const collection of F3_COLLECTIONS) {
      expect(ids(reader.response.changes, collection)).toEqual(
        ids(user.response.changes, collection),
      );
    }
    // Another person's cursor is refused as expired.
    const { status, body } = await pullOnce(colleague, cursor);
    expect(status).toBe(400);
    expect(ErrorEnvelope.parse(body).error.details?.reason).toBe('cursor_expired');
  });

  it('a PM Surya Ghar visit reaches the engineer on it only, by its stage, and is recorded done from the phone', async () => {
    const engineer = await phone('field_engineer');
    const colleague = await phone('field_engineer');
    const elsewhere = await phone('field_engineer', OTHER);
    const job = await makeJob([]);
    await onSubsidy(job);
    const start = Date.now() + 2 * 3_600_000;
    const booked = await executeCommand(office, {}, bookVisit, {
      entityId: E,
      projectId: job.id,
      subsidyStage: 'survey',
      engineerId: engineer.principal.id,
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(start + 3_600_000).toISOString(),
    });

    const { changes } = await pullAll(engineer);
    const record = changes.find((c) => c.id === booked.id);
    expect(record).toMatchObject({
      collection: 'schedule_slots',
      record: { projectId: job.id, milestoneId: null, subsidyStage: 'survey', state: 'confirmed' },
    });
    expect(ids(changes, 'projects')).toEqual([job.id]);
    for (const other of [colleague, elsewhere]) {
      const theirs = (await pullAll(other)).changes;
      expect(ids(theirs, 'schedule_slots')).not.toContain(booked.id);
      expect(ids(theirs, 'projects')).not.toContain(job.id);
    }

    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update schedule_slots set starts_at = now() - interval '1 hour', ends_at = now()
                  where id = ${booked.id}`;
      }),
    );
    const results = await pushed(engineer, [
      command('projects.slot.done', booked.id, { entityId: E, slotId: booked.id }),
    ]);
    expect(results).toMatchObject([{ status: 'applied' }]);
  });

  it('each person on a project holds their own visits and their crew’s, never a colleague’s there', async () => {
    const [surveyor, installer, leader, helper] = [
      await phone('field_engineer'),
      await phone('field_engineer'),
      await phone('field_engineer'),
      await phone('field_engineer'),
    ];
    const runner = await phone('project_manager');
    const everyone = [surveyor, installer, leader, helper].map((p) => p.principal.id);
    const crewId = nextId();
    const standard = await makeJob(everyone);
    const rooftop = await makeJob(everyone);
    await onSubsidy(rooftop);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update projects set owner_id = ${runner.principal.id}
                  where id in (${standard.id}, ${rooftop.id})`;
        await tx`insert into crews (id, entity_id, name, lead_id, created_by)
          values (${crewId}, ${E}, ${`Field jobs crew ${crewId.slice(-6)}`}, ${leader.principal.id}, ${office.id})`;
        for (const member of [leader, helper]) {
          await tx`insert into crew_members (id, entity_id, crew_id, person_id, created_by)
            values (${nextId()}, ${E}, ${crewId}, ${member.principal.id}, ${office.id})`;
        }
      }),
    );
    for (const job of [standard, rooftop]) {
      const book = async (who: { engineerId: string } | { crewId: string }, hours: number) => {
        const start = Date.now() + hours * 3_600_000;
        const slot = await executeCommand(office, {}, bookVisit, {
          entityId: E,
          projectId: job.id,
          ...(job === rooftop
            ? { subsidyStage: 'survey' as const }
            : { milestoneId: job.steps.survey ?? '' }),
          ...who,
          startsAt: new Date(start).toISOString(),
          endsAt: new Date(start + 3_600_000).toISOString(),
        });
        return slot.id;
      };
      const base = job === rooftop ? 40 : 10;
      const survey = await book({ engineerId: surveyor.principal.id }, base);
      const installation = await book({ engineerId: installer.principal.id }, base + 5);
      const crewVisit = await book({ crewId }, base + 10);
      for (const [person, own] of [
        [surveyor, [survey]],
        [installer, [installation]],
        [leader, [crewVisit]],
        [helper, [crewVisit]],
        // Whoever runs the project goes on none of them; the board shows them the visits.
        [runner, []],
      ] as const) {
        const { changes } = await pullAll(person);
        expect(ids(changes, 'projects')).toContain(job.id);
        const held = ids(changes, 'schedule_slots');
        expect([survey, installation, crewVisit].filter((v) => held.includes(v))).toEqual(own);
      }
    }
  });
});

describe('the push of the F3 commands', () => {
  const answered = (results: SyncCommandResult[]) =>
    results.map((r) =>
      r.status === 'conflict'
        ? `conflict:${r.reason}`
        : r.status === 'rejected'
          ? `rejected:${r.error.reason ?? r.error.code}`
          : r.status,
    );

  it('applies the survey, its photo, the visit done, the quality check and the signature, replays them, and merges two phones', async () => {
    const engineer = await phone('field_engineer');
    const second = await phone('field_engineer');
    const job = await makeJob([engineer.principal.id, second.principal.id]);
    const slot = await visit(job, engineer.principal.id, 'confirmed', -1);
    const checklistId = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into checklists (id, entity_id, segment, step_key, version, items_json, published_by)
        values (${checklistId}, ${E}, 'farmer_pumps', ${STEP}, 3,
                '[{"key": "earthing", "label": "Earthing done", "kind": "yes_no", "min": null, "max": null}]'::jsonb,
                ${office.id})`,
    );
    const surveyId = newId();
    const photoId = newId();
    const earlier = new Date(Date.now() - 30 * 60_000).toISOString();
    const save = (fields: Record<string, unknown>, at: string) =>
      command('projects.survey.save', surveyId, {
        entityId: E,
        projectId: job.id,
        surveyId,
        answers: fields,
        editedAt: Object.fromEntries(Object.keys(fields).map((k) => [k, at])),
      });
    const batch = [
      save({ pumpType: 'submersible', staticLevelM: 30 }, earlier),
      command('projects.survey.photo.add', photoId, {
        entityId: E,
        projectId: job.id,
        surveyId,
        photoId,
        fileId: await readyFile(engineer.principal, 'survey_photo'),
        requirementCode: 'site_photos',
      }),
      command('projects.slot.done', slot, { entityId: E, slotId: slot, note: 'Site seen' }),
      command('projects.handover.sign', newId(), {
        entityId: E,
        projectId: job.id,
        signatureId: newId(),
        fileId: await readyFile(engineer.principal, 'signature'),
        signerName: 'Customer at the site',
      }),
    ];
    const batchKey = crypto.randomUUID();
    expect(answered(await pushed(engineer, batch, batchKey))).toEqual([
      'applied',
      'applied',
      'applied',
      'applied',
    ]);
    // The answer was lost: the same batch again runs nothing twice.
    expect(answered(await pushed(engineer, batch, batchKey))).toEqual([
      'replayed',
      'replayed',
      'replayed',
      'replayed',
    ]);
    const counts = await asMigrator(
      (m) => m<{ photos: number; signatures: number }[]>`
        select (select count(*)::int from survey_photos where survey_id = ${surveyId}) as photos,
               (select count(*)::int from project_signatures where project_id = ${job.id}) as signatures`,
    );
    expect(counts).toEqual([{ photos: 1, signatures: 1 }]);

    // The second phone's older edit of the static level meets the first's later one.
    const later = await pushed(second, [save({ staticLevelM: 31 }, new Date().toISOString())]);
    expect(answered(later)).toEqual(['applied']);
    const merged = await pushed(engineer, [save({ staticLevelM: 28, drawdownM: 4 }, earlier)]);
    expect(merged[0]).toMatchObject({
      status: 'conflict',
      reason: 'field_newer_on_server',
      fields: ['staticLevelM'],
      server: { answers: { pumpType: 'submersible', staticLevelM: 31, drawdownM: 4 } },
    });

    // An incomplete survey is refused with its reason; the quality check of the step applies.
    const submit = command('projects.survey.submit', surveyId, {
      entityId: E,
      projectId: job.id,
      surveyId,
    });
    expect(answered(await pushed(engineer, [submit]))).toEqual(['rejected:survey_incomplete']);
    const qc = command('projects.qc.submit', newId(), {
      entityId: E,
      projectId: job.id,
      milestoneKey: STEP,
      checklistId,
      answers: [{ key: 'earthing', value: true }],
    });
    expect(answered(await pushed(engineer, [qc]))).toEqual(['applied']);

    // Complete, submit, and a save or a photo after it is a change of state.
    await pushed(engineer, [
      save(
        {
          drive: 'grid',
          pipeMaterial: 'hdpe',
          deliveryHeightM: 2,
          pipeLengthM: 40,
          pipeInnerDiameterMm: 50,
          flowLph: 5000,
        },
        new Date().toISOString(),
      ),
    ]);
    expect(
      answered(await pushed(engineer, [{ ...submit, idempotencyKey: crypto.randomUUID() }])),
    ).toEqual(['applied']);
    const after = await pushed(engineer, [
      save({ flowLph: 10 }, new Date().toISOString()),
      command('projects.survey.photo.remove', photoId, {
        entityId: E,
        projectId: job.id,
        surveyId,
        photoId,
      }),
    ]);
    expect(answered(after)).toEqual(['conflict:state_changed', 'conflict:state_changed']);
  });

  it("records an arrival by the engineer's own job only, once, and answers the office's delivery first as a change of state", async () => {
    const engineer = await phone('field_engineer');
    const stranger = await phone('field_engineer');
    const job = await makeJob([engineer.principal.id]);
    const dispatch = await inTransit(job);
    const arrive = (who: Phone, dispatchId: string) =>
      readyFile(who.principal, 'arrival_photo').then((photo) =>
        command('inventory.dispatch.arrive', dispatchId, {
          entityId: E,
          projectId: job.id,
          dispatchId,
          arrivalPhotoFileId: photo,
        }),
      );
    // Someone not on the job: the delivery is not theirs to see.
    const refused = await pushed(stranger, [await arrive(stranger, dispatch)]);
    expect(refused[0]).toMatchObject({
      status: 'conflict',
      reason: 'record_removed',
      server: null,
    });
    const mine = await arrive(engineer, dispatch);
    const batchKey = crypto.randomUUID();
    expect(answered(await pushed(engineer, [mine], batchKey))).toEqual(['applied']);
    expect(answered(await pushed(engineer, [mine], batchKey))).toEqual(['replayed']);
    expect(await deliveredEvents(dispatch)).toBe(1);
    const [order] = await asMigrator(
      (m) => m<{ state: string }[]>`select state from sales_orders where id = ${job.orderId}`,
    );
    expect(order?.state).toBe('dispatched');

    // The office delivers the next one first.
    const next = await makeJob([engineer.principal.id]);
    const second = await inTransit(next);
    await executeCommand(office, { entityIds: [E], requestId: newId() }, deliverDispatch, {
      entityId: E,
      dispatchId: second,
      arrivalPhotoFileId: await readyFile(office, 'arrival_photo'),
    });
    const late = await pushed(engineer, [
      command('inventory.dispatch.arrive', second, {
        entityId: E,
        projectId: next.id,
        dispatchId: second,
        arrivalPhotoFileId: await readyFile(engineer.principal, 'arrival_photo'),
      }),
    ]);
    expect(late[0]).toMatchObject({
      status: 'conflict',
      reason: 'state_changed',
      server: { state: 'delivered' },
    });
    expect(await deliveredEvents(second)).toBe(1);
  });
});

describe('the F3 commands with a photo just uploaded', () => {
  const answered = (results: SyncCommandResult[]) =>
    results.map((r) =>
      r.status === 'conflict'
        ? `conflict:${r.reason}`
        : r.status === 'rejected'
          ? `rejected:${r.error.reason ?? r.error.code}`
          : r.status,
    );

  it('applies each command naming a file whose checks are still running, as the phone sends it', async () => {
    const engineer = await phone('field_engineer');
    const job = await makeJob([engineer.principal.id]);
    const checklistId = await publishChecklist(10);
    const dispatch = await inTransit(job);
    const surveyId = newId();
    const photoId = newId();
    const batch = [
      command('projects.survey.save', surveyId, {
        entityId: E,
        projectId: job.id,
        surveyId,
        answers: { drive: 'solar' },
        editedAt: { drive: new Date().toISOString() },
      }),
      command('projects.survey.photo.add', photoId, {
        entityId: E,
        projectId: job.id,
        surveyId,
        photoId,
        fileId: await uploaded(engineer, 'survey_photo'),
        requirementCode: 'site_photos',
      }),
      command('projects.qc.submit', job.steps[STEP] ?? '', {
        entityId: E,
        projectId: job.id,
        milestoneKey: STEP,
        checklistId,
        answers: [
          { key: 'earthing', value: true },
          { key: 'panel', value: [await uploaded(engineer, 'qc_photo')] },
        ],
      }),
      command('inventory.dispatch.arrive', dispatch, {
        entityId: E,
        projectId: job.id,
        dispatchId: dispatch,
        arrivalPhotoFileId: await uploaded(engineer, 'arrival_photo'),
      }),
      command('projects.handover.sign', job.steps.handover ?? '', {
        entityId: E,
        projectId: job.id,
        signatureId: newId(),
        fileId: await uploaded(engineer, 'signature'),
        signerName: 'Customer at the site',
      }),
    ];
    expect(answered(await pushed(engineer, batch))).toEqual([
      'applied',
      'applied',
      'applied',
      'applied',
      'applied',
    ]);
    // A file its checks refused afterwards is refused by the next command naming it.
    const refused = await uploaded(engineer, 'signature');
    await asMigrator((m) => m`update files set status = 'rejected' where id = ${refused}`);
    const again = await pushed(engineer, [
      command('projects.handover.sign', job.steps.handover ?? '', {
        entityId: E,
        projectId: job.id,
        signatureId: newId(),
        fileId: refused,
        signerName: 'Customer at the site',
      }),
    ]);
    expect(answered(again)).toEqual(['rejected:signature_file']);
  });

  it('answers a newer checklist, and a job on hold, with the command’s own reason for the phone to name', async () => {
    const engineer = await phone('field_engineer');
    const job = await makeJob([engineer.principal.id]);
    const older = await publishChecklist(11);
    await publishChecklist(12);
    const qc = command('projects.qc.submit', job.steps[STEP] ?? '', {
      entityId: E,
      projectId: job.id,
      milestoneKey: STEP,
      checklistId: older,
      answers: [
        { key: 'earthing', value: true },
        { key: 'panel', value: [await uploaded(engineer, 'qc_photo')] },
      ],
    });
    const [changed] = await pushed(engineer, [qc]);
    expect(changed).toMatchObject({
      status: 'rejected',
      error: { code: 'conflict', reason: 'qc_checklist_changed' },
    });

    // The office puts the job on hold before the phone's survey and signature arrive.
    const surveyId = newId();
    await pushed(engineer, [
      command('projects.survey.save', surveyId, {
        entityId: E,
        projectId: job.id,
        surveyId,
        answers: { drive: 'grid' },
        editedAt: { drive: new Date().toISOString() },
      }),
    ]);
    // (As the office's hold would leave it; the guard on a project's moves is the command's.)
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update projects set state = 'on_hold', hold_reason = 'The customer asked to wait'
          where id = ${job.id}`;
      }),
    );
    const held = await pushed(engineer, [
      command('projects.survey.save', surveyId, {
        entityId: E,
        projectId: job.id,
        surveyId,
        answers: { drive: 'solar' },
        editedAt: { drive: new Date().toISOString() },
      }),
      command('projects.handover.sign', job.steps.handover ?? '', {
        entityId: E,
        projectId: job.id,
        signatureId: newId(),
        fileId: await uploaded(engineer, 'signature'),
        signerName: 'Customer at the site',
      }),
      { ...qc, idempotencyKey: crypto.randomUUID() },
    ]);
    expect(answered(held)).toEqual([
      'rejected:survey_project_not_active',
      'rejected:signature_project_not_active',
      'rejected:qc_project_not_active',
    ]);
  });
});

describe('a field photo’s place and time', () => {
  it('is stored when the upload begins, and refused for a file that is not a field photo', async () => {
    const engineer = await phone('field_engineer');
    const store = memoryFileStore();
    const call = { requestId: newId(), options: { drawnFor: undefined } };
    const slot = await presignUpload(
      engineer.principal,
      {
        entityId: E,
        purpose: 'survey_photo',
        name: 'roof.jpg',
        contentType: 'image/jpeg',
        size: 2048,
        sha256: 'a'.repeat(64),
        capture: { at: '2026-11-30T05:30:00.000Z', lat: 26.9, lng: 75.8, accuracyM: 12 },
      },
      call,
      store,
    );
    const [row] = await asMigrator(
      (m) => m<{ at: string; lat: string; lng: string; acc: number }[]>`
        select captured_at::text as at, captured_lat::text as lat, captured_lng::text as lng,
               captured_accuracy_m as acc
          from files where id = ${slot.fileId}`,
    );
    expect(row).toMatchObject({ lat: '26.900000', lng: '75.800000', acc: 12 });
    await expect(
      presignUpload(
        engineer.principal,
        {
          entityId: E,
          purpose: 'attendance_selfie',
          name: 'me.jpg',
          contentType: 'image/jpeg',
          size: 2048,
          sha256: 'a'.repeat(64),
          capture: { at: '2026-11-30T05:30:00.000Z', lat: null, lng: null, accuracyM: null },
        },
        { requestId: newId(), options: { drawnFor: undefined } },
        store,
      ),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });
});
