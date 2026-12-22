// DISCOM pack plans (J10, docs/03-roadmap-appendix/phase4.md §8.3):
// `pnpm --filter @shakti/domain exec tsx tests/spike/discom-packs-explain.ts`. Fills the local
// database with 2,000 made-up PM Surya Ghar projects of company 1 (numbers under `DPX/`), each with
// its subsidy application, its three gates and five packs (10,000 packs), one of them with 40
// packs and a Field Engineer on it, and a ready PDF on every tenth pack; then prints
// `EXPLAIN (ANALYZE, BUFFERS)` under the policies, as a Project Manager and as the engineer, of the
// Subsidy tab's list of the busy project's packs and of a pack's PDF read through its pack
// (`files_discom_pack_read`), and times `listDiscomPacks()`. Removes what it made at the end.
// Local database only (prepareDatabase refuses any other host). Not part of CI.
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  tierId,
} from '@shakti/db/testing';
import { schema } from '@shakti/db';
import { and, eq, sql, type SQL } from 'drizzle-orm';
import { discomPacksQuery, listDiscomPacks } from '../../src/queries/projects/discom-packs';

const PREFIX = 'DPX/';
const PROJECTS = 2000;
const PACKS_EACH = 5;
const BUSY_PACKS = 40;

function print(label: string, rows: Record<string, string>[]): void {
  process.stdout.write(`\n=== ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`);
}

async function seed(manager: string, engineer: string): Promise<{ busy: string; file: string }> {
  await remove();
  return asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const account = (
        await tx<{ id: string }[]>`
        insert into accounts (id, type, name, created_by)
        values (app.uuid_v7(), 'household', 'Pack plan customer', ${manager}) returning id`
      )[0]?.id;
      if (account === undefined) throw new Error('no plan customer');
      await tx`
        insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                                  place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                                  tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
        select app.uuid_v7(), 1, ${PREFIX} || 'SO/' || lpad(g::text, 6, '0'), '2098-99',
               ${account}, 'household', ${tierId('retail')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0,
               now(), ${manager}, ${manager}
          from generate_series(1, ${PROJECTS}::int) g`;
      await tx`
        insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                              scheme, flow, owner_id, created_by)
        select app.uuid_v7(), 1, replace(so.so_no, 'SO/', 'PRJ/'), '2098-99', so.id, so.account_id,
               'residential_rooftop', 'pm_surya_ghar', 'surya_ghar', ${manager}, ${manager}
          from sales_orders so where so.so_no like ${`${PREFIX}%`}`;
      await tx`
        insert into subsidy_applications (id, entity_id, project_id, state, created_by)
        select app.uuid_v7(), 1, p.id, 'feasibility', ${manager}
          from projects p where p.project_no like ${`${PREFIX}%`}`;
      await tx`
        insert into subsidy_gates (id, entity_id, application_id, project_id, gate, position)
        select app.uuid_v7(), 1, a.id, a.project_id, g.gate, g.pos
          from subsidy_applications a
          join projects p on p.id = a.project_id and p.project_no like ${`${PREFIX}%`}
          cross join (values ('portal_registration', 1), ('feasibility', 2), ('net_metering', 3)) as g(gate, pos)`;
      const busy = (
        await tx<{ id: string }[]>`
        select id from projects where project_no = ${`${PREFIX}PRJ/000001`}`
      )[0]?.id;
      if (busy === undefined) throw new Error('no busy project');
      await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (app.uuid_v7(), 1, ${busy}, ${engineer}, ${manager})`;
      await tx`
        insert into discom_packs (id, entity_id, project_id, gate_id, gate, reason, requested_by, requested_at)
        select app.uuid_v7(), 1, g.project_id, g.id, g.gate,
               (array['submitted', 'resubmitted', 'prepared'])[(n % 3) + 1], ${manager},
               now() - make_interval(hours => n)
          from subsidy_gates g
          join projects p on p.id = g.project_id and p.project_no like ${`${PREFIX}%`}
          cross join lateral generate_series(1, case when p.id = ${busy}::uuid then ${BUSY_PACKS}::int
                                                     else ${PACKS_EACH}::int end) n
         where g.gate = 'feasibility'`;
      await tx`
        insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status,
                           created_by)
        select k.id, 1, 'discom_pack_pdf', 'plan', 'plan/' || k.id::text, 'plan pack', 'application/pdf', 1,
               repeat('a', 64), 'ready', ${manager}
          from discom_packs k
          join projects p on p.id = k.project_id and p.project_no like ${`${PREFIX}%`}
         where abs(hashtext(k.id::text)) % 10 = 0 or k.project_id = ${busy}::uuid`;
      await tx`
        update discom_packs k set state = 'ready', file_id = k.id, ready_at = k.requested_at
          from files f where f.id = k.id`;
      const file = (
        await tx<{ id: string }[]>`
        select file_id as id from discom_packs where project_id = ${busy} and file_id is not null
         order by requested_at desc limit 1`
      )[0]?.id;
      if (file === undefined) throw new Error('no pack file');
      for (const table of ['discom_packs', 'files', 'subsidy_gates', 'projects']) {
        await tx.unsafe(`analyze ${table}`);
      }
      return { busy, file };
    }),
  );
}

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const projects = tx`select id from projects where project_no like ${`${PREFIX}%`}`;
      await tx`delete from files where id in (select id from discom_packs where project_id in (${projects}))`;
      await tx`delete from discom_packs where project_id in (${projects})`;
      await tx`delete from subsidy_gates where project_id in (${projects})`;
      await tx`delete from subsidy_applications where project_id in (${projects})`;
      await tx`delete from project_assignments where project_id in (${projects})`;
      await tx`delete from projects where project_no like ${`${PREFIX}%`}`;
      await tx`delete from sales_orders where so_no like ${`${PREFIX}%`}`;
      await tx`delete from accounts where name = 'Pack plan customer'`;
    }),
  );
}

async function main(): Promise<void> {
  await prepareDatabase();
  const manager = await createTestPrincipal('project_manager', [1]);
  const engineer = await createTestPrincipal('field_engineer', [1]);
  const { busy, file } = await seed(manager.id, engineer.id);
  const [counts] = await asMigrator(
    (m) => m<{ packs: number; files: number }[]>`
      select (select count(*)::int from discom_packs) as packs,
             (select count(*)::int from files where purpose = 'discom_pack_pdf') as files`,
  );
  process.stdout.write(`\nrows: ${JSON.stringify(counts)}\n`);
  const k = schema.discomPacks;
  for (const [who, principal] of [
    ['Project Manager', manager],
    ['Field Engineer on the project', engineer],
  ] as const) {
    await asPrincipal(principal, async (ctx) => {
      const explain = async (label: string, query: SQL | { getSQL(): SQL }) => {
        const rows = (await ctx.tx.execute(
          sql`explain (analyze, buffers, costs off) ${query}`,
        )) as unknown as Record<string, string>[];
        print(`${who}, ${label}`, rows);
      };
      await explain(
        'the busy project’s packs, newest first',
        discomPacksQuery(ctx.tx, and(eq(k.projectId, busy), eq(k.entityId, 1))),
      );
      await explain(
        'a pack’s PDF read through its pack',
        sql`select id, status, key from files where id = ${file}::uuid`,
      );
    });
  }
  for (const run of [1, 2, 3]) {
    await asPrincipal(engineer, async (ctx) => {
      const started = performance.now();
      const list = await listDiscomPacks(ctx, { entityId: 1, projectId: busy });
      const ms = Math.round(performance.now() - started);
      process.stdout.write(
        `\nlistDiscomPacks() run ${String(run)}: ${String(list.packs.length)} packs, ${String(ms)} ms\n`,
      );
    });
  }
  await remove();
  await closeDb();
}

await main();
