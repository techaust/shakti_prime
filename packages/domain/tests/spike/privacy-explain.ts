// Admin › Privacy plans (DP1, docs/runs/phase7/dp1-privacy-rights.md; AGENTS §10, EXPLAIN evidence
// for every list): `pnpm --filter @shakti/domain exec tsx tests/spike/privacy-explain.ts`.
// Fills the local database up to 5,000 made-up privacy cases and 2,000 made-up incidents of
// company 4, each case about a made-up customer's person with a phone (names under `PVX `),
// written as the table owner, set-based, kept between runs; then prints
// `EXPLAIN (ANALYZE, BUFFERS)` of every statement the register (open and all, a first page and a
// later one), a case's page, the person finder (by name and by a phone's last digits) and the
// incidents list run, under the policies as the General Manager of company 4, and what an erasure
// asks about on a busy customer two people share (fu-erase-own) as the Executive. Local database only
// (prepareDatabase refuses any other host). Not part of CI; it lives under tests/ for the helpers.
import { newId, type Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  PIPELINE_SEED,
  prepareDatabase,
  stageId,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { listPrivacyItems } from '../../src/queries/privacy/items';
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

/**
 * A customer of company 4 two people share, with 100 leads, three repeat enquiries on each, 500
 * notes and 200 tasks nothing shows whose they are, beside three notes on each of the 5,000 made-up customers; and the erasure
 * request in hand of one of the two.
 */
async function seedShared(createdBy: string): Promise<string> {
  const requestId = newId();
  await asMigrator(async (m) => {
    await m.begin(async (tx) => {
      const [account, asker, other] = [newId(), newId(), newId()];
      await tx`insert into activities (id, entity_id, account_id, type, actor_principal_id, body)
        select app.uuid_v7(), ${ENTITY}, a.id, 'note', ${createdBy}, ${PREFIX} || 'note'
          from accounts a cross join generate_series(1, 3)
         where a.name like ${`${PREFIX}farm %`}
           and not exists (select 1 from activities x where x.account_id = a.id)`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', ${`${PREFIX}shared`}, ${createdBy})`;
      await tx`insert into account_entities (id, account_id, entity_id, created_by)
        values (app.uuid_v7(), ${account}, ${ENTITY}, ${createdBy})`;
      await tx`insert into contacts (id, name, created_by)
        values (${asker}, ${`${PREFIX}asker`}, ${createdBy}), (${other}, ${`${PREFIX}other`}, ${createdBy})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by, created_at)
        values (${account}, ${asker}, 'owner', ${createdBy}, now() - interval '2 days'),
               (${account}, ${other}, 'family', ${createdBy}, now() - interval '1 day')`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, created_by)
        select app.uuid_v7(), ${ENTITY}, ${account}, ${PIPELINE_SEED[0]?.id ?? ''}, ${stageId(1, 1)}, ${createdBy}
          from generate_series(1, 100)`;
      await tx`insert into activities (id, entity_id, account_id, type, actor_principal_id, body)
        select app.uuid_v7(), ${ENTITY}, ${account}, 'note', ${createdBy}, ${PREFIX} || 'note ' || g
          from generate_series(1, 500) g`;
      await tx`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, kind, title, due_at, created_by)
        select app.uuid_v7(), ${ENTITY}, o.id, ${account}, ${createdBy}, 'follow_up', ${PREFIX} || 'task', now(), ${createdBy}
          from opportunities o cross join generate_series(1, 2) where o.account_id = ${account}`;
      // Three repeat enquiries on each lead, which name either of the two or nobody.
      await tx`insert into activities (id, entity_id, account_id, opportunity_id, type, actor_principal_id, payload_json)
        select app.uuid_v7(), ${ENTITY}, ${account}, o.id, 'enquiry_repeated', ${createdBy},
               case g when 1 then jsonb_build_object('contactId', ${asker}::uuid)
                      when 2 then jsonb_build_object('contactId', ${other}::uuid) else '{}'::jsonb end
          from opportunities o cross join generate_series(1, 3) g where o.account_id = ${account}`;
      await tx`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, details,
                 received_on, due_on, state, handled_by, created_by)
        values (${requestId}, ${ENTITY}, 'erasure', 'contact', ${asker}, ${`${PREFIX}asked`}, '2026-01-01',
                '2026-01-31', 'in_progress', ${createdBy}, ${createdBy})`;
    });
    await m`analyze activities`;
    await m`analyze opportunities`;
    await m`analyze tasks`;
  });
  return requestId;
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
  const requestId = await seedShared(exec.id);
  const asked = await explained('what an erasure asks about', exec, (ctx) =>
    listPrivacyItems(ctx, { entityId: ENTITY, requestId }),
  );
  process.stdout.write(`\n${String(asked.items.length)} records asked about\n`);
  await closeDb();
}

await main();
