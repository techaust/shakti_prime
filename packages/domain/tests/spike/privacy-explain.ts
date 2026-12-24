// Admin › Privacy plans (DP1, docs/runs/phase7/dp1-privacy-rights.md; AGENTS §10, EXPLAIN evidence
// for every list): `pnpm --filter @shakti/domain exec tsx tests/spike/privacy-explain.ts`.
// Fills the local database up to 5,000 made-up privacy cases and 2,000 made-up incidents of
// company 4, each case about a made-up customer's person with a phone (names under `PVX `),
// written as the table owner, set-based, kept between runs; then prints
// `EXPLAIN (ANALYZE, BUFFERS)` of every statement the register (open and all, a first page and a
// later one), a case's page, the person finder (by name and by a phone's last digits) and the
// incidents list run, under the policies as the General Manager of company 4. Local database only
// (prepareDatabase refuses any other host). Not part of CI; it lives under tests/ for the helpers.
import type { Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import {
  findPrivacySubjects,
  getPrivacyRequest,
  listPrivacyIncidents,
  listPrivacyRequests,
} from '../../src/queries/privacy/privacy';

const CASES = 5_000;
const INCIDENTS = 2_000;
const ENTITY = 4;
const PREFIX = 'PVX ';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** Runs `read`, printing the plan of every statement it executes under `label`. */
async function explained<T>(
  label: string,
  principal: Principal,
  read: (ctx: Ctx) => Promise<T>,
): Promise<T> {
  return asPrincipal(principal, async (ctx) => {
    let n = 0;
    const tx = new Proxy(ctx.tx, {
      get(target, key, receiver) {
        if (key !== 'execute') return Reflect.get(target, key, receiver) as unknown;
        return async (query: SQL) => {
          n += 1;
          const rows = (await target.execute(
            sql`explain (analyze, buffers, costs off) ${query}`,
          )) as unknown as Record<string, string>[];
          process.stdout.write(
            `\n=== ${label} (statement ${String(n)}) ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`,
          );
          return target.execute(query);
        };
      },
    });
    return read({ ...ctx, tx });
  });
}

async function seed(createdBy: string): Promise<void> {
  await asMigrator(async (m) => {
    const [have] = await m<{ n: number }[]>`
      select count(*)::int as n from privacy_requests where details like ${`${PREFIX}%`}`;
    if ((have?.n ?? 0) >= CASES) return;
    await m.begin(async (tx) => {
      await tx`
        create temporary table plan_rows on commit drop as
        select g, app.uuid_v7() as account, app.uuid_v7() as contact, app.uuid_v7() as request
          from generate_series(1, ${CASES}::int) g`;
      await tx`insert into accounts (id, type, name, created_by)
        select account, 'farm', ${PREFIX} || 'farm ' || g, ${createdBy} from plan_rows`;
      await tx`insert into account_entities (id, account_id, entity_id, created_by)
        select app.uuid_v7(), account, ${ENTITY}, ${createdBy} from plan_rows`;
      await tx`insert into contacts (id, name, created_by)
        select contact, ${PREFIX} || 'person ' || g, ${createdBy} from plan_rows`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
        select account, contact, 'owner', ${createdBy} from plan_rows`;
      await tx`insert into contact_phones (id, contact_id, e164, created_by)
        select app.uuid_v7(), contact, '+9196' || lpad(g::text, 8, '0'), ${createdBy} from plan_rows`;
      // A third open (received or in hand), the rest answered; due days spread over two years.
      await tx`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, details,
                 received_on, due_on, state, handled_by, answer, closed_at, created_by)
        select request, ${ENTITY}, (array['access','correction','erasure','grievance','consent_withdrawal'])[1 + g % 5],
               'contact', contact, ${PREFIX} || 'asked ' || g,
               date '2025-01-01' + (g % 700), date '2025-01-31' + (g % 700),
               case when g % 3 = 0 then 'received' when g % 3 = 1 then 'in_progress' else 'answered' end,
               case when g % 3 = 0 then null else ${createdBy}::uuid end,
               case when g % 3 = 2 then 'Answered in writing' end,
               case when g % 3 = 2 then now() end,
               ${createdBy}
          from plan_rows`;
      await tx`insert into privacy_incidents (id, entity_id, detected_at, nature, records_affected,
                 board_due_at, people_due_at, created_by)
        select app.uuid_v7(), ${ENTITY}, timestamptz '2024-01-01 00:00+05:30' + (g || ' hours')::interval,
               ${PREFIX} || 'incident ' || g, g % 50,
               timestamptz '2024-01-04 00:00+05:30' + (g || ' hours')::interval,
               timestamptz '2024-01-04 00:00+05:30' + (g || ' hours')::interval, ${createdBy}
          from generate_series(1, ${INCIDENTS}::int) g`;
    });
    await m`analyze privacy_requests`;
    await m`analyze privacy_incidents`;
    await m`analyze contacts`;
    await m`analyze contact_phones`;
  });
}

async function main(): Promise<void> {
  await prepareDatabase();
  const exec = await createTestPrincipal('executive');
  const manager = await createTestPrincipal('general_manager', [ENTITY]);
  await seed(exec.id);

  const open = await explained('register, open, first page', manager, (ctx) =>
    listPrivacyRequests(ctx, { entityId: ENTITY, view: 'open', limit: 50 }),
  );
  await explained('register, open, second page', manager, (ctx) =>
    listPrivacyRequests(ctx, {
      entityId: ENTITY,
      view: 'open',
      limit: 50,
      cursor: open.nextCursor ?? '',
    }),
  );
  const all = await explained('register, all, first page', manager, (ctx) =>
    listPrivacyRequests(ctx, { entityId: ENTITY, view: 'all', limit: 50 }),
  );
  await explained('register, all, second page', manager, (ctx) =>
    listPrivacyRequests(ctx, {
      entityId: ENTITY,
      view: 'all',
      limit: 50,
      cursor: all.nextCursor ?? '',
    }),
  );
  const one = open.items[0];
  if (one !== undefined) {
    await explained('a case’s page', manager, (ctx) =>
      getPrivacyRequest(ctx, { entityId: ENTITY, requestId: one.id }),
    );
  }
  await explained('person finder, by name', manager, (ctx) =>
    findPrivacySubjects(ctx, { entityId: ENTITY, kind: 'contact', q: `${PREFIX}person 4999` }),
  );
  await explained('person finder, by a phone’s last digits', manager, (ctx) =>
    findPrivacySubjects(ctx, { entityId: ENTITY, kind: 'contact', q: '00004999' }),
  );
  const incidents = await explained('incidents, first page', manager, (ctx) =>
    listPrivacyIncidents(ctx, { entityId: ENTITY, limit: 50 }),
  );
  await explained('incidents, second page', manager, (ctx) =>
    listPrivacyIncidents(ctx, { entityId: ENTITY, limit: 50, cursor: incidents.nextCursor ?? '' }),
  );
  await closeDb();
}

await main();
