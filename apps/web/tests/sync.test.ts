import {
  ErrorEnvelope,
  newId,
  SyncPullResponse,
  SyncPushResponse,
  type Principal,
  type StaffRoleKey,
  type SyncChange,
  type SyncCommand,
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
  completeMilestone,
  executeCommand,
  memoryKeyValue,
  memoryLogger,
  WORKSHOP_DEFAULTS,
} from '@shakti/domain';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Auth } from '../src/auth/create-auth';
import { authDeviceStore } from '../src/auth/mobile-devices';
import { parseMobileKeys, type MobileKeys } from '../src/auth/mobile-keys';
import { signMobileAccessToken } from '../src/auth/mobile-tokens';
import type { Env } from '../src/realtime/keys';
import { syncPullRoute, syncPushRoute, type SyncRouteDeps } from '../src/sync/routes';

// The field app's sync protocol against the real routes and Postgres (docs/03-roadmap-appendix/
// phase4.md §7.4, §13; ADR 0012; PRD FLD-02): a pull that reads only the person's working set
// under their own row security, cursors no one else can use, a working set that shrinks, pushes
// applied once however often they are sent, every conflict reason the F2 collections give, two
// phones merging one site field by field, and a phone five days offline with 500 commands. The
// people are made in company 2 (company 1 is the wrong one), their phones signed in through the
// auth module's own device store, and their bearer tokens signed with a key pair made at test
// time. Orders, customers and projects are written with the migrator connection, with synthetic
// values; the office's own edits run as commands.

const ISSUER = 'http://localhost:3000';
const APP = '1.0.0';
const E = 2;
const OTHER = 1;
const P = '01990000-0000-7000-8000-0000f2';
const fixed = (n: number) => `${P}${n.toString(16).padStart(6, '0')}`;
const PRICE_LIST = fixed(0x000001);
let serial = 0x000100;
const nextId = () => fixed((serial += 1));

const keyValue = memoryKeyValue();
const logger = memoryLogger();
let env: Env;
let keys: MobileKeys;
let teamId: string;
let otherTeamId: string;
let startedAt: string;
/** The office person who records the customers and orders (never a phone's person). */
let office: string;

let address = 0;
const nextAddress = () =>
  `10.9.${String(Math.floor(address / 250))}.${String((address++ % 250) + 1)}`;

function deps(): SyncRouteDeps {
  return {
    // The sync routes use the mobile routes' front only, which never reaches the auth instance.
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

/** Removes this file's projects, orders, customers and sites. */
async function removeRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      // The scheduling board and the slot finder read a company's first 200 engineers, so this file's
      // leave the company, and are never removed themselves: the audit trail names them.
      await tx`delete from user_entity_roles where entity_id = ${E} and user_id in
                 (select id from users where name = 'sync field_engineer')`;
      const orders = tx`select id from sales_orders where price_list_id = ${PRICE_LIST}`;
      const projects = tx`select id from projects where sales_order_id in (${orders})`;
      await tx`delete from project_assignments where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where sales_order_id in (${orders})`;
      await tx`delete from sales_orders where price_list_id = ${PRICE_LIST}`;
      await tx`delete from customer_sites where id::text like ${`${P}%`}`;
      await tx`delete from account_entities where account_id::text like ${`${P}%`}`;
      await tx`delete from accounts where id::text like ${`${P}%`}`;
      await tx`delete from price_lists where id = ${PRICE_LIST}`;
    }),
  );
}

interface Phone {
  principal: Principal;
  token: string;
}

/** A person of `roleKey` in company `entityId` with one phone signed in, and their bearer token. */
async function phone(roleKey: StaffRoleKey, entityId = E): Promise<Phone> {
  const user = await createTestUser([{ entityId, roleKey }], { name: `sync ${roleKey}` });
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
  return {
    principal: principalFor(roleKey, [entityId], { id: user.id }),
    token: access.token,
  };
}

function headers(p: Phone, extra: Record<string, string> = {}): Record<string, string> {
  return {
    authorization: `Bearer ${p.token}`,
    'x-app-version': APP,
    'x-forwarded-for': nextAddress(),
    ...extra,
  };
}

function pullRequest(p: Phone, since?: string, limit?: number): Request {
  const url = new URL(`${ISSUER}/api/v1/sync/pull`);
  if (since !== undefined) url.searchParams.set('since', since);
  if (limit !== undefined) url.searchParams.set('limit', String(limit));
  return new Request(url, { headers: headers(p) });
}

async function pullOnce(p: Phone, since?: string, limit?: number) {
  const response = await syncPullRoute(pullRequest(p, since, limit), deps());
  return { status: response.status, body: (await response.json()) as unknown };
}

/**
 * A whole round of pulls from `since`: every change, the cursor it ends with, and how many changes
 * had come at each page's end. `limit` is the page size, or tells it from the changes so far.
 */
async function pullAll(
  p: Phone,
  since?: string,
  limit?: (soFar: number) => number,
): Promise<{ changes: SyncChange[]; cursor: string; pages: number; ends: number[] }> {
  const changes: SyncChange[] = [];
  const ends: number[] = [];
  let cursor = since;
  for (let pages = 1; pages < 100; pages += 1) {
    const { status, body } = await pullOnce(p, cursor, limit?.(changes.length));
    expect(status, JSON.stringify(body)).toBe(200);
    const page = SyncPullResponse.parse(body);
    changes.push(...page.changes);
    ends.push(changes.length);
    cursor = page.nextCursor;
    if (!page.hasMore) return { changes, cursor, pages, ends };
  }
  throw new Error('the pull never finished');
}

async function expiredReason(p: Phone, since: string): Promise<unknown> {
  const { status, body } = await pullOnce(p, since);
  expect(status).toBe(400);
  return ErrorEnvelope.parse(body).error.details?.reason;
}

async function push(p: Phone, commands: SyncCommand[], batchKey = crypto.randomUUID()) {
  const response = await syncPushRoute(
    new Request(`${ISSUER}/api/v1/sync/push`, {
      method: 'POST',
      headers: headers(p, { 'content-type': 'application/json', 'idempotency-key': batchKey }),
      body: JSON.stringify({ commands }),
    }),
    deps(),
  );
  const body = (await response.json()) as unknown;
  return { status: response.status, body };
}

async function pushed(p: Phone, commands: SyncCommand[], batchKey?: string) {
  const { status, body } = await push(p, commands, batchKey);
  expect(status, JSON.stringify(body)).toBe(200);
  return SyncPushResponse.parse(body).results;
}

const ids = (changes: readonly SyncChange[], collection: SyncChange['collection']) =>
  changes.filter((c) => c.collection === collection).map((c) => c.id);

interface Project {
  id: string;
  siteId: string;
  accountId: string;
  steps: string[];
}

/**
 * A confirmed order of a new customer with a site, and its project of `steps` open steps, owned by
 * `owner` with `assignees` on it.
 */
async function makeProject(options: {
  owner?: string | null;
  assignees?: readonly string[];
  steps?: number;
  entityId?: number;
  state?: 'active' | 'completed';
  finishedDaysAgo?: number;
}): Promise<Project> {
  const entityId = options.entityId ?? E;
  const account = nextId();
  const site = nextId();
  const order = nextId();
  const project = nextId();
  const steps = Array.from({ length: options.steps ?? 3 }, () => nextId());
  const team = entityId === E ? teamId : otherTeamId;
  const by = office;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', 'sync suite customer', ${by})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${nextId()}, ${account}, ${entityId}, ${by}, ${team}, ${by})`;
      await tx`insert into customer_sites (id, account_id, type, address, village, district, pin, lat, lng, created_by)
        values (${site}, ${account}, 'borewell', 'sync suite address line', 'sync suite village',
                'sync suite district', '302001', 26.912434, 75.787270, ${by})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                 price_list_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                 tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${entityId}, ${`F2/SO/2098-99/${inLetters(order.slice(-6))}`}, '2098-99', ${account}, 'farm',
                ${site}, ${tierId('dealer')}, ${PRICE_LIST}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0,
                now(), ${by}, ${by})`;
      const finished = options.state === 'completed';
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                 segment, scheme, flow, state, state_changed_at, owner_id, created_by)
        values (${project}, ${entityId}, ${`F2/PRJ/2098-99/${inLetters(project.slice(-6))}`}, '2098-99', ${order},
                ${account}, ${site}, 'farmer_pumps', 'none', 'standard', ${finished ? 'completed' : 'active'},
                now() - make_interval(days => ${options.finishedDaysAgo ?? 0}), ${options.owner ?? null}, ${by})`;
      for (const [i, step] of steps.entries()) {
        await tx`insert into project_milestones (id, entity_id, project_id, position, key, state, done_at, done_by)
          values (${step}, ${entityId}, ${project}, ${i + 1}, ${`step_${String(i + 1)}`},
                  ${finished ? 'done' : 'open'}, ${finished ? new Date() : null}, ${finished ? by : null})`;
      }
      for (const person of options.assignees ?? []) {
        await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
          values (${nextId()}, ${entityId}, ${project}, ${person}, ${by})`;
      }
    }),
  );
  return { id: project, siteId: site, accountId: account, steps };
}

async function assign(projectId: string, personId: string): Promise<void> {
  await asMigrator(
    (m) => m`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
      values (${nextId()}, ${E}, ${projectId}, ${personId}, ${personId})`,
  );
}

async function unassign(projectId: string, personId: string): Promise<void> {
  await asMigrator(
    (m) =>
      m`delete from project_assignments where project_id = ${projectId} and person_id = ${personId}`,
  );
}

/**
 * Makes the project, its steps and its site an hour old, as rows changed before the overlap a
 * round reads again: written with triggers off, so their change times stay as set.
 */
async function age(p: Project): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const hourAgo = tx`now() - interval '1 hour'`;
      await tx`update projects set created_at = ${hourAgo}, updated_at = ${hourAgo}, state_changed_at = ${hourAgo}
                where id = ${p.id}`;
      await tx`update project_milestones set created_at = ${hourAgo} where project_id = ${p.id}`;
      await tx`update customer_sites set created_at = ${hourAgo}, updated_at = ${hourAgo} where id = ${p.siteId}`;
    }),
  );
}

const completeStep = (p: Project, index: number, clientTime = new Date()): SyncCommand => ({
  id: p.steps[index] ?? '',
  name: 'projects.milestone.complete',
  input: { entityId: E, projectId: p.id, milestoneKey: `step_${String(index + 1)}` },
  idempotencyKey: crypto.randomUUID(),
  clientTime: clientTime.toISOString(),
});

/**
 * A site edit as the field app sends it: the fields the person changed, each dated in `editedAt`,
 * with the required type as the phone holds it (`borewell`), unchanged unless `fields` sets it.
 */
const editSite = (p: Project, fields: Record<string, unknown>, clientTime: Date): SyncCommand => ({
  id: p.siteId,
  name: 'crm.site.upsert',
  input: {
    entityId: E,
    accountId: p.accountId,
    siteId: p.siteId,
    type: 'borewell',
    ...fields,
    editedAt: Object.fromEntries(Object.keys(fields).map((f) => [f, clientTime.toISOString()])),
  },
  idempotencyKey: crypto.randomUUID(),
  clientTime: clientTime.toISOString(),
});

/** The office changes a site's columns as `office`, so the row's stamps name them now. */
async function officeEdits(siteId: string, set: Record<string, string>): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`select set_config('app.user_id', ${office}, true)`;
      await tx`update customer_sites set ${tx(set)} where id = ${siteId}`;
    }),
  );
}

async function stepStates(p: Project): Promise<string[]> {
  const rows = await asMigrator(
    (m) => m<{ state: string }[]>`
      select state from project_milestones where project_id = ${p.id} order by position`,
  );
  return rows.map((r) => r.state);
}

beforeAll(async () => {
  await removeRows();
  teamId = await createTestTeam(E, 'sync suite team');
  otherTeamId = await createTestTeam(OTHER, 'sync suite other team');
  await asMigrator(
    (m) => m`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
      values (${PRICE_LIST}, ${tierId('dealer')}, ${E}, 9300, '2090-01-01', now())`,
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
  const [row] = await asMigrator((m) => m<{ at: string }[]>`select now()::text as at`);
  startedAt = row?.at ?? '';
  office = (
    await createTestUser([
      { entityId: E, roleKey: 'project_manager' },
      { entityId: OTHER, roleKey: 'project_manager' },
    ])
  ).id;
});

afterAll(async () => {
  await removeRows();
  await closeAuthDb();
  await closeDb();
});

describe('sync pull', () => {
  it("answers the engineer's own working set, under their own row security", async () => {
    const engineer = await phone('field_engineer');
    const colleague = await phone('field_engineer');
    const elsewhere = await phone('field_engineer', OTHER);
    const mine = await makeProject({ assignees: [engineer.principal.id] });
    const theirs = await makeProject({ assignees: [colleague.principal.id] });
    const otherCompany = await makeProject({
      entityId: OTHER,
      assignees: [elsewhere.principal.id],
    });
    const longDone = await makeProject({
      assignees: [engineer.principal.id],
      state: 'completed',
      finishedDaysAgo: WORKSHOP_DEFAULTS.field.finishedProjectDays + 1,
    });

    const { changes } = await pullAll(engineer);
    expect(ids(changes, 'projects')).toEqual([mine.id]);
    expect(ids(changes, 'project_milestones').sort()).toEqual([...mine.steps].sort());
    expect(ids(changes, 'customer_sites')).toEqual([mine.siteId]);
    for (const absent of [theirs, otherCompany, longDone]) {
      expect(changes.map((c) => c.id)).not.toContain(absent.id);
      expect(changes.map((c) => c.id)).not.toContain(absent.siteId);
    }
    const project = changes.find((c) => c.id === mine.id);
    expect(project).toMatchObject({
      op: 'upsert',
      record: {
        entityId: E,
        customerName: 'sync suite customer',
        village: 'sync suite village',
        siteId: mine.siteId,
        state: 'active',
        assigneeIds: [engineer.principal.id],
      },
    });
    // The place, never the address line.
    const site = changes.find((c) => c.id === mine.siteId);
    expect(site).toMatchObject({
      record: { village: 'sync suite village', lat: 26.912434, lng: 75.78727, archived: false },
    });
    expect(JSON.stringify(site)).not.toContain('address line');
    // Reference data: the person's company only.
    const companies = changes.filter(
      (c) => c.collection === 'reference' && c.op === 'upsert' && c.record.kind === 'company',
    );
    expect(companies.map((c) => (c.op === 'upsert' ? c.record.entityId : null))).toEqual([E]);
  });

  it('pages a round and carries on from each page, then sends only what changed', async () => {
    const manager = await phone('project_manager');
    const projects = [
      await makeProject({ owner: manager.principal.id, steps: 4 }),
      await makeProject({ owner: manager.principal.id, steps: 4 }),
      await makeProject({ owner: manager.principal.id, steps: 4 }),
    ];
    const whole = await pullAll(manager);
    // Pages of 3, but for the middle of the reference data: every item in use, hundreds on a
    // database used before, which full pages carry to its last two records. A page then ends after
    // the first of the person's three projects, and others inside their steps and their sites.
    const reference = ids(whole.changes, 'reference').length;
    const paged = await pullAll(manager, undefined, (soFar) => {
      const left = reference - 2 - soFar;
      if (left <= 0) return 3;
      return Math.min(left, soFar < 12 ? 3 : WORKSHOP_DEFAULTS.field.syncPageLimit);
    });
    expect(paged.pages).toBeGreaterThan(3);
    expect(new Set(paged.changes.map((c) => c.id))).toEqual(
      new Set(whole.changes.map((c) => c.id)),
    );
    const own = ['projects', 'project_milestones', 'customer_sites'] as const;
    expect(
      own.filter((collection) =>
        paged.ends.some((n) =>
          [paged.changes[n - 1], paged.changes[n]].every((c) => c?.collection === collection),
        ),
      ),
    ).toEqual(own);

    // Nothing of these changed since: the next round sends none of them again.
    for (const p of projects) await age(p);
    const settled = await pullAll(manager);
    const quiet = await pullAll(manager, settled.cursor);
    // The project's own collections: the company's reference data and offices (F4) are other
    // suites' to change while this one runs.
    const projectRecords = (changes: readonly SyncChange[]) =>
      changes
        .filter((c) => ['projects', 'project_milestones', 'customer_sites'].includes(c.collection))
        .map((c) => c.id);
    expect(projectRecords(quiet.changes)).toEqual([]);

    // The office completes a step: the project and its steps come again.
    const [first] = projects;
    if (first === undefined) throw new Error('no project');
    await executeCommand(manager.principal, { entityIds: [E] }, completeMilestone, {
      entityId: E,
      projectId: first.id,
      milestoneKey: 'step_1',
    });
    const after = await pullAll(manager, quiet.cursor);
    expect(ids(after.changes, 'projects')).toEqual([first.id]);
    expect(ids(after.changes, 'project_milestones').sort()).toEqual([...first.steps].sort());
    const step = after.changes.find((c) => c.id === first.steps[0]);
    expect(step).toMatchObject({ record: { state: 'done', doneBy: manager.principal.id } });
  });

  it("refuses another person's cursor, an edited one and one past its days as expired", async () => {
    const engineer = await phone('field_engineer');
    const other = await phone('field_engineer');
    await makeProject({ assignees: [engineer.principal.id] });
    const { cursor } = await pullAll(engineer);
    // The other person's pull never reads the engineer's rows through the engineer's cursor.
    expect(await expiredReason(other, cursor)).toBe('cursor_expired');
    const [payload, signature] = cursor.split('.');
    const body = JSON.parse(Buffer.from(payload ?? '', 'base64url').toString()) as {
      b: [string, string, string];
    };
    body.b[0] = (Number.parseInt(body.b[0], 36) - 60_000).toString(36);
    const edited = `${Buffer.from(JSON.stringify(body)).toString('base64url')}.${signature ?? ''}`;
    expect(await expiredReason(engineer, edited)).toBe('cursor_expired');
    expect(await expiredReason(engineer, 'not-a-cursor')).toBe('cursor_expired');
    // Still good for the engineer themselves.
    expect((await pullOnce(engineer, cursor)).status).toBe(200);
  });

  it('starts again when a record leaves the working set or an old one joins it', async () => {
    const engineer = await phone('field_engineer');
    const kept = await makeProject({ assignees: [engineer.principal.id] });
    const leaving = await makeProject({ assignees: [engineer.principal.id] });
    const first = await pullAll(engineer);
    expect(ids(first.changes, 'projects').sort()).toEqual([kept.id, leaving.id].sort());

    await unassign(leaving.id, engineer.principal.id);
    expect(await expiredReason(engineer, first.cursor)).toBe('cursor_expired');
    const again = await pullAll(engineer);
    expect(ids(again.changes, 'projects')).toEqual([kept.id]);
    expect(again.changes.map((c) => c.id)).not.toContain(leaving.siteId);

    // Put on a project made before the last round: it is not "changed", so the pull starts again.
    await assign(leaving.id, engineer.principal.id);
    expect(await expiredReason(engineer, again.cursor)).toBe('cursor_expired');
    expect(ids((await pullAll(engineer)).changes, 'projects').sort()).toEqual(
      [kept.id, leaving.id].sort(),
    );
  });

  it('refuses an app below the minimum version, a missing bearer and a bad page size', async () => {
    const engineer = await phone('field_engineer');
    const old = await syncPullRoute(
      new Request(`${ISSUER}/api/v1/sync/pull`, {
        headers: { ...headers(engineer), 'x-app-version': '0.9.0' },
      }),
      deps(),
    );
    expect(old.status).toBe(403);
    expect(ErrorEnvelope.parse(await old.json()).error.details?.reason).toBe('app_update_required');
    const anonymous = await syncPullRoute(
      new Request(`${ISSUER}/api/v1/sync/pull`, { headers: { 'x-app-version': APP } }),
      deps(),
    );
    expect(anonymous.status).toBe(401);
    expect((await pullOnce(engineer, undefined, 5000)).status).toBe(400);
  });
});

describe('sync push', () => {
  it('answers 415 to a body that does not say it is JSON, and applies nothing (SR1-L9)', async () => {
    const engineer = await phone('field_engineer');
    const project = await makeProject({ assignees: [engineer.principal.id] });
    const response = await syncPushRoute(
      new Request(`${ISSUER}/api/v1/sync/push`, {
        method: 'POST',
        headers: headers(engineer, {
          'content-type': 'text/plain',
          'idempotency-key': crypto.randomUUID(),
        }),
        body: JSON.stringify({ commands: [completeStep(project, 0)] }),
      }),
      deps(),
    );
    expect(response.status).toBe(415);
    expect(response.headers.get('content-disposition')).toBe('attachment');
    expect(ErrorEnvelope.parse(await response.json()).error).toMatchObject({
      code: 'validation_failed',
      details: { reason: 'content_type_not_json' },
    });
    expect(await stepStates(project)).toEqual(['open', 'open', 'open']);
  });

  it('applies commands in order, and replays a batch sent again after a lost answer', async () => {
    const engineer = await phone('field_engineer');
    const project = await makeProject({ assignees: [engineer.principal.id] });
    const batch = [completeStep(project, 0), completeStep(project, 1)];
    const batchKey = crypto.randomUUID();
    const first = await pushed(engineer, batch, batchKey);
    expect(first.map((r) => r.status)).toEqual(['applied', 'applied']);
    const again = await pushed(engineer, batch, batchKey);
    expect(again.map((r) => r.status)).toEqual(['replayed', 'replayed']);
    expect(again.map((r) => (r.status === 'replayed' ? r.output : null))).toEqual(
      first.map((r) => (r.status === 'applied' ? r.output : null)),
    );
    expect(await stepStates(project)).toEqual(['done', 'done', 'open']);
    const events = await asOutboxPublisher(
      (o) => o<{ n: number }[]>`
        select count(*)::int as n from outbox_events
         where aggregate_id = ${project.id} and type = 'projects.project.milestone_completed'
           and created_at >= ${startedAt}::timestamptz`,
    );
    expect(events[0]?.n).toBe(2);
    // The batch's own key with other commands is refused.
    const mismatch = await push(engineer, [completeStep(project, 2)], batchKey);
    expect(mismatch.status).toBe(409);
    expect(ErrorEnvelope.parse(mismatch.body).error.details?.reason).toBe('idempotency_mismatch');
  });

  it("answers a step done elsewhere with the server's record, and holds the next for it", async () => {
    const engineer = await phone('field_engineer');
    const manager = await phone('project_manager');
    const project = await makeProject({
      owner: manager.principal.id,
      assignees: [engineer.principal.id],
    });
    await executeCommand(manager.principal, { entityIds: [E] }, completeMilestone, {
      entityId: E,
      projectId: project.id,
      milestoneKey: 'step_1',
    });
    const done = completeStep(project, 0);
    const later = { ...completeStep(project, 0), idempotencyKey: crypto.randomUUID() };
    const next = completeStep(project, 1);
    const results = await pushed(engineer, [done, later, next]);
    expect(results[0]).toMatchObject({
      status: 'conflict',
      reason: 'state_changed',
      server: { state: 'done', doneBy: manager.principal.id, key: 'step_1' },
    });
    expect(results[1]).toEqual({
      idempotencyKey: later.idempotencyKey,
      id: done.id,
      status: 'held',
      blockedBy: done.idempotencyKey,
    });
    // Another record of the batch is not held by it.
    expect(results[2]?.status).toBe('applied');
  });

  it('answers a project the engineer was taken off as removed, with no record', async () => {
    const engineer = await phone('field_engineer');
    const project = await makeProject({ assignees: [engineer.principal.id] });
    await unassign(project.id, engineer.principal.id);
    const [result] = await pushed(engineer, [completeStep(project, 0)]);
    expect(result).toMatchObject({ status: 'conflict', reason: 'record_removed', server: null });
    expect(await stepStates(project)).toEqual(['open', 'open', 'open']);
  });

  it('refuses a command the field app does not push, and one the person may not run', async () => {
    const engineer = await phone('field_engineer');
    const project = await makeProject({ assignees: [engineer.principal.id] });
    const unknown: SyncCommand = {
      ...completeStep(project, 0),
      id: project.id,
      name: 'projects.project.cancel',
      input: { entityId: E, projectId: project.id, reason: 'not from a phone' },
    };
    const site = editSite(project, { village: 'changed by an engineer' }, new Date());
    const results = await pushed(engineer, [unknown, site]);
    expect(results[0]).toMatchObject({
      status: 'rejected',
      error: { code: 'validation_failed', reason: 'sync_command_unknown' },
    });
    expect(results[1]).toMatchObject({ status: 'rejected', error: { code: 'forbidden' } });
    // A command naming another company is refused before it reads anything.
    const [wrong] = await pushed(engineer, [
      {
        ...completeStep(project, 0),
        input: { entityId: OTHER, projectId: project.id, milestoneKey: 'step_1' },
      },
    ]);
    expect(wrong).toMatchObject({ status: 'rejected', error: { code: 'forbidden' } });
  });

  it("merges two phones' edits of one site field by field", async () => {
    const north = await phone('project_manager');
    const south = await phone('project_manager');
    const project = await makeProject({
      owner: north.principal.id,
      assignees: [south.principal.id],
    });
    const monday = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000);
    const tuesday = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    // Offline, one changes the village and the other the map point; then both change the PIN.
    const [northVillage, northPin] = await pushed(north, [
      editSite(project, { village: 'north village' }, monday),
      editSite(project, { pin: '302002' }, tuesday),
    ]);
    expect(northVillage?.status).toBe('applied');
    expect(northPin?.status).toBe('applied');
    const southEdit = editSite(project, { pin: '302003', district: 'south district' }, monday);
    const [southPoint, southPin] = await pushed(south, [
      editSite(project, { location: { lat: 26.5, lng: 75.5 } }, monday),
      southEdit,
    ]);
    expect(southPoint?.status).toBe('applied');
    // North's PIN came later than south's edit: south sees it, and their district still applies.
    expect(southPin).toMatchObject({
      status: 'conflict',
      reason: 'field_newer_on_server',
      server: { pin: '302002', district: 'south district', village: 'north village' },
      fields: ['pin'],
    });
    const [site] = await asMigrator(
      (m) => m<{ village: string; pin: string; district: string; lat: string; lng: string }[]>`
        select village, pin, district, lat::text, lng::text from customer_sites where id = ${project.siteId}`,
    );
    expect(site).toEqual({
      village: 'north village',
      pin: '302002',
      district: 'south district',
      lat: '26.500000',
      lng: '75.500000',
    });
    // Sent again after a lost answer, south's edit is the same conflict and changes nothing more.
    const [southPinAgain] = await pushed(south, [southEdit]);
    expect(southPinAgain).toMatchObject({ status: 'conflict', reason: 'field_newer_on_server' });
  });

  it("changes only the fields the phone changed: the office's later type stays, unreported", async () => {
    const manager = await phone('project_manager');
    const project = await makeProject({ owner: manager.principal.id });
    // The phone pulled the site as a borewell and went offline; the office then made it a rooftop.
    await officeEdits(project.siteId, { type: 'rooftop' });
    // After that, the phone changes only the village; its edit carries its old copy of the type.
    const [later] = await pushed(manager, [
      editSite(project, { village: 'phone village' }, new Date()),
    ]);
    expect(later).toMatchObject({
      status: 'applied',
      output: { siteId: project.siteId, newerOnServer: [] },
    });
    // Made before the office's change, an edit of another field reports no conflict on the type.
    await officeEdits(project.siteId, { type: 'factory' });
    const [earlier] = await pushed(manager, [
      editSite(project, { district: 'phone district' }, new Date(Date.now() - 60 * 60 * 1000)),
    ]);
    expect(earlier).toMatchObject({ status: 'applied', output: { newerOnServer: [] } });
    const [site] = await asMigrator(
      (m) => m<{ type: string; village: string; district: string }[]>`
        select type, village, district from customer_sites where id = ${project.siteId}`,
    );
    expect(site).toEqual({ type: 'factory', village: 'phone village', district: 'phone district' });
  });

  it('refuses an edit of a site that names no field it changed, and changes nothing', async () => {
    const manager = await phone('project_manager');
    const project = await makeProject({ owner: manager.principal.id });
    const edit = editSite(project, {}, new Date());
    // The edit carries a district but names no field as changed: taken as made, it would change
    // nothing and the phone would drop it unseen. Naming only a field it does not carry is the same.
    const unnamed = { ...edit, input: { ...edit.input, district: 'phone district' } };
    const elsewhere = {
      ...edit,
      idempotencyKey: crypto.randomUUID(),
      input: { ...edit.input, editedAt: { village: edit.clientTime } },
    };
    // Each in its own push: a batch holds a record's later command behind a refused one.
    for (const command of [unnamed, elsewhere]) {
      const [result] = await pushed(manager, [command]);
      expect(result).toMatchObject({
        status: 'rejected',
        error: { code: 'validation_failed', reason: 'site_edit_no_fields' },
      });
    }
    const [site] = await asMigrator(
      (m) => m<{ district: string | null; field_changed_at: unknown }[]>`
        select district, field_changed_at from customer_sites where id = ${project.siteId}`,
    );
    expect(site).toEqual({ district: 'sync suite district', field_changed_at: {} });
  });

  it("keeps an office edit that commits while the phone's edit waits for the site", async () => {
    const manager = await phone('project_manager');
    const project = await makeProject({ owner: manager.principal.id });
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const edit = editSite(project, { village: 'phone village', pin: '302009' }, hourAgo);
    let pushing: ReturnType<typeof push> | undefined;
    let waited = false;
    // The office's edit holds the site's row; the push starts, reaches the row and waits for it,
    // then the office's edit commits. The phone's command decides on the row as it then stands.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`select set_config('app.user_id', ${office}, true)`;
        await tx`update customer_sites set village = 'office village' where id = ${project.siteId}`;
        pushing = push(manager, [edit]);
        // Another connection watches for the push's command waiting on the row.
        await asMigrator(async (probe) => {
          for (let i = 0; i < 100 && !waited; i += 1) {
            await new Promise((done) => setTimeout(done, 50));
            const [row] = await probe<{ n: number }[]>`
              select count(*)::int as n from pg_stat_activity
               where wait_event_type = 'Lock' and query ilike '%from "customer_sites"%for update%'`;
            waited = (row?.n ?? 0) > 0;
          }
        });
      }),
    );
    expect(waited).toBe(true);
    if (pushing === undefined) throw new Error('the push never started');
    const { status, body } = await pushing;
    expect(status).toBe(200);
    const [result] = SyncPushResponse.parse(body).results;
    expect(result).toMatchObject({
      status: 'conflict',
      reason: 'field_newer_on_server',
      server: { village: 'office village', pin: '302009' },
      fields: ['village'],
    });
    const [site] = await asMigrator(
      (m) => m<{ village: string; pin: string }[]>`
        select village, pin from customer_sites where id = ${project.siteId}`,
    );
    expect(site).toEqual({ village: 'office village', pin: '302009' });
  });

  it('syncs a phone five days offline with 500 commands, without loss or a second effect (FLD-02)', async () => {
    const engineer = await phone('field_engineer');
    const manager = await phone('project_manager');
    const projects: Project[] = [];
    for (let i = 0; i < 20; i += 1) {
      projects.push(
        await makeProject({
          owner: manager.principal.id,
          assignees: [engineer.principal.id],
          steps: 25,
        }),
      );
    }
    const { cursor } = await pullAll(engineer);
    const fiveDaysAgo = Date.now() - 5 * 24 * 60 * 60 * 1000;
    const outbox: SyncCommand[] = [];
    for (let step = 0; step < 25; step += 1) {
      for (const project of projects) {
        const at = new Date(fiveDaysAgo + outbox.length * 15 * 60 * 1000);
        outbox.push(completeStep(project, step, at));
      }
    }
    expect(outbox).toHaveLength(500);

    const batches = Array.from({ length: 5 }, (_, i) => outbox.slice(i * 100, i * 100 + 100));
    for (const [i, batch] of batches.entries()) {
      const key = crypto.randomUUID();
      const results = await pushed(engineer, batch, key);
      expect(results.every((r) => r.status === 'applied')).toBe(true);
      // The third batch's answer is lost: the phone sends it again whole.
      if (i === 2) {
        const again = await pushed(engineer, batch, key);
        expect(again.every((r) => r.status === 'replayed')).toBe(true);
      }
    }
    // And the whole outbox once more, as a phone that lost every answer would.
    for (const batch of batches) {
      const again = await pushed(engineer, batch);
      expect(again.every((r) => r.status === 'replayed')).toBe(true);
    }

    for (const project of projects) {
      expect(await stepStates(project)).toEqual(Array.from({ length: 25 }, () => 'done'));
    }
    const projectIds = projects.map((p) => p.id);
    const [events] = await asOutboxPublisher(
      (o) => o<{ n: number }[]>`
        select count(*)::int as n from outbox_events
         where aggregate_id = any (${projectIds}) and type = 'projects.project.milestone_completed'
           and created_at >= ${startedAt}::timestamptz`,
    );
    expect(events?.n).toBe(500);
    const [audited] = await asMigrator(
      (m) => m<{ n: number; steps: number }[]>`
        select count(*)::int as n, count(distinct aggregate_id)::int as steps from audit_logs
         where command = 'projects.milestone.complete' and outcome = 'ok'
           and actor_principal_id = ${engineer.principal.id} and created_at >= ${startedAt}::timestamptz`,
    );
    expect(audited).toEqual({ n: 500, steps: 500 });

    // The phone's pull from before it went offline brings every step done.
    const after = await pullAll(engineer, cursor);
    const doneSteps = after.changes.filter(
      (c) =>
        c.collection === 'project_milestones' && c.op === 'upsert' && c.record.state === 'done',
    );
    expect(new Set(doneSteps.map((c) => c.id)).size).toBe(500);
  }, 180_000);
});
