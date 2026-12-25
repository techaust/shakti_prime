// U1: the vendors import kind (docs/03-roadmap-appendix/phase3.md §6.3) on real Postgres: a vendor
// list's rows become vendors of the group, a GSTIN already in the master updates that vendor and
// adds the row's person, a GSTIN listed twice is skipped, an archived vendor's GSTIN is refused,
// and a rollback archives only the vendors the job added.
import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type ImportJobDto,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createReadyImportFile,
  createTestPrincipal,
  principalFor,
  testGstin,
  testPhone,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { Command } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { commitImportBatch, commitImportJob } from '../../src/commands/imports/commit-job';
import { createImportJob } from '../../src/commands/imports/create-job';
import { mapImportJob } from '../../src/commands/imports/map-job';
import { previewImportJob } from '../../src/commands/imports/preview-job';
import { purgeImportRows } from '../../src/commands/imports/purge';
import { rollbackImportJob } from '../../src/commands/imports/rollback-job';
import { setItemVendor, setVendorContacts } from '../../src/commands/procurement/vendor-links';
import { archiveVendor, createVendor, updateVendor } from '../../src/commands/procurement/vendors';
import { parseImportFile } from '../../src/imports/parse';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { getImportReconciliation, listImportRows } from '../../src/queries/imports/import-queries';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';
import { stockFixture } from '../stock/stock-fixture';
import { asShownNow } from '../shown-now';

afterAll(async () => {
  // This file's items leave the catalogue when it ends (see procurement.test.ts).
  await asMigrator(
    (m) => m`update items set archived_at = coalesce(archived_at, now()), is_active = false
               where sku like ${`T-${tag}-%`}`,
  );
  await closeDb();
});
vi.setConfig({ testTimeout: 60_000 });

function run<I extends z.ZodType, O extends z.ZodType>(
  principal: Principal,
  command: Command<I, O>,
  input: unknown,
): Promise<z.output<O>> {
  return asPrincipal(principal, async (context) =>
    runCommand(command, { context, audit, outbox }, await asShownNow(command, input)),
  );
}

/** This run's word in every name, in capitals; every digit a letter of its own past F. */
const tag = newId()
  .slice(-8)
  .toUpperCase()
  .replace(/\d/g, (digit) => 'GHJKLMNPQR'[Number(digit)] ?? 'K');
/** A GSTIN of state 08 no other test or earlier run holds. */
const fresh = () => testGstin('08').gstin;

const MAPPING = {
  columns: {
    vendorName: 'Supplier',
    gstin: 'GSTIN',
    city: 'City',
    leadTimeDays: 'Lead days',
    personName: 'Person',
    personPhone: 'Mobile',
  },
};

async function startedJob(principal: Principal, csv: string): Promise<ImportJobDto> {
  const parsed = await parseImportFile(new TextEncoder().encode(csv));
  const fileId = await createReadyImportFile(1, principal.id, { name: 'vendors.csv' });
  return run(principal, createImportJob, {
    entityId: 1,
    kind: 'vendors',
    fileId,
    format: parsed.format,
    columns: parsed.columns,
    rows: parsed.rows,
  });
}

let executive: Principal;

beforeAll(async () => {
  executive = await createTestPrincipal('executive');
});

describe('the vendors import kind', () => {
  it('is refused to the General Manager, who imports but writes no purchase order', async () => {
    const gm = await createTestPrincipal('general_manager', [1]);
    await expect(startedJob(gm, 'Supplier\nRefused Traders\n')).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('adds new vendors, updates one by its GSTIN, skips a repeat and refuses an archived vendor', async () => {
    const known = fresh();
    const archived = fresh();
    const added = fresh();
    const kept = await run(executive, createVendor, {
      name: `Import known ${tag}`,
      gstin: known,
      leadTimeDays: 3,
    });
    const gone = await run(executive, createVendor, {
      name: `Import gone ${tag}`,
      gstin: archived,
    });
    await run(executive, archiveVendor, { vendorId: gone.id });

    const csv = [
      'Supplier,GSTIN,City,Lead days,Person,Mobile',
      `Import new ${tag},${added},Jaipur,7,Anil Verma,9829011111`,
      `Import known renamed ${tag},${known},,12,Sunita Rao,9829022222`,
      `Import repeat ${tag},${added},Kota,5,,`,
      `Import gone again ${tag},${archived},,,,`,
      `Import bad ${tag},08ABC,,,,`,
      `,,Udaipur,,,`,
      `Import no gstin ${tag},,Ajmer,abc,,`,
    ].join('\n');
    const job = await startedJob(executive, csv);
    await run(executive, mapImportJob, { entityId: 1, jobId: job.id, mapping: MAPPING });
    const previewed = await run(executive, previewImportJob, { entityId: 1, jobId: job.id });
    expect(previewed).toMatchObject({ state: 'previewed', validRows: 2, skippedRows: 1 });
    const rows = await asPrincipal(executive, (ctx) =>
      listImportRows(ctx, { entityId: 1, jobId: job.id, limit: 50 }),
    );
    const byRow = new Map(rows.rows.map((r) => [r.rowNo, r]));
    expect(byRow.get(3)?.state).toBe('skipped');
    expect(byRow.get(4)?.errors).toEqual([{ field: 'gstin', code: 'vendor_archived' }]);
    expect(byRow.get(5)?.errors).toEqual([{ field: 'gstin', code: 'gstin_invalid' }]);
    expect(byRow.get(6)?.errors).toEqual([{ field: 'vendorName', code: 'required' }]);
    expect(byRow.get(7)?.errors).toEqual([{ field: 'leadTimeDays', code: 'invalid' }]);

    let current = await run(executive, commitImportJob, { entityId: 1, jobId: job.id });
    while (current.state === 'committing') {
      current = await run(executive, commitImportBatch, { entityId: 1, jobId: job.id });
    }
    expect(current).toMatchObject({ state: 'committed', committedRows: 2 });

    const vendors = await asMigrator(
      (m) => m<
        {
          id: string;
          name: string;
          gstin: string;
          lead: number;
          city: string | null;
          people: string[];
        }[]
      >`
        select v.id, v.name, v.gstin, v.lead_time_days as lead, v.address_json ->> 'city' as city,
               coalesce(array_agg(c.name order by c.position) filter (where c.id is not null), '{}') as people
          from vendors v left join vendor_contacts c on c.vendor_id = v.id
         where v.gstin in (${added}, ${known})
         group by v.id order by v.gstin`,
    );
    const byGstin = new Map(vendors.map((v) => [v.gstin, v]));
    expect(byGstin.get(added)).toMatchObject({
      name: `Import new ${tag}`,
      lead: 7,
      city: 'Jaipur',
      people: ['Anil Verma'],
    });
    expect(byGstin.get(known)).toMatchObject({
      id: kept.id,
      name: `Import known renamed ${tag}`,
      lead: 12,
      people: ['Sunita Rao'],
    });

    const rolled = await run(executive, rollbackImportJob, { entityId: 1, jobId: job.id });
    expect(rolled.state).toBe('rolled_back');
    // The vendor the job added, which nothing refers to, is removed; the one it updated is put
    // back as it was, its added person taken off again (review M4, M5).
    const after = await asMigrator(
      (m) => m<
        { gstin: string; name: string; lead: number | null; active: boolean; people: number }[]
      >`
        select v.gstin, v.name, v.lead_time_days as lead, v.is_active as active,
               (select count(*)::int from vendor_contacts c where c.vendor_id = v.id) as people
          from vendors v where v.gstin in (${added}, ${known})`,
    );
    expect(after).toEqual([
      { gstin: known, name: `Import known ${tag}`, lead: 3, active: true, people: 0 },
    ]);
  });

  it('puts a vendor with no GSTIN beside the vendors and the row of its name, for the person to decide (P45)', async () => {
    const listed = `Twin Traders ${tag}`;
    const onList = await run(executive, createVendor, {
      name: listed,
      gstin: fresh(),
      address: { city: 'Jaipur' },
    });
    const gone = await run(executive, createVendor, { name: `Twin gone ${tag}` });
    await run(executive, archiveVendor, { vendorId: gone.id });
    const csv = [
      'Supplier,GSTIN,City',
      // 1: a vendor of the list, its name typed another way.
      `TWIN-TRADERS ${tag}.,,Kota`,
      // 2 and 3: twice in the file, the second with a GSTIN, which tells it apart as before.
      `Twin file ${tag},,Ajmer`,
      `twin file ${tag},${fresh()},Ajmer`,
      // 4: an archived vendor's name, and 5: a name nobody has.
      `Twin gone ${tag},,Pali`,
      `Twin none ${tag},,Pali`,
      // 6: a name of the list with a GSTIN of its own is matched by that alone.
      `Twin traders ${tag},${fresh()},Kota`,
      // 7: needs correcting, so no row is put beside it.
      `Twin none ${tag},08ABC,Pali`,
    ].join('\n');
    const job = await startedJob(executive, csv);
    const ref = { entityId: 1, jobId: job.id };
    await run(executive, mapImportJob, {
      ...ref,
      mapping: { columns: { vendorName: 'Supplier', gstin: 'GSTIN', city: 'City' } },
    });
    const previewed = await run(executive, previewImportJob, ref);
    // Nothing is left out: the person decides.
    expect(previewed).toMatchObject({ validRows: 6, invalidRows: 1, skippedRows: 0 });
    const all = await asPrincipal(executive, (ctx) => listImportRows(ctx, { ...ref, limit: 50 }));
    const beside = { inFileRowNo: null, existing: [] };
    expect(all.rows.map((r) => r.dedupe)).toEqual([
      { ...beside, vendors: [onList.id], sameNameRowNo: 6 },
      { ...beside, sameNameRowNo: 3 },
      null,
      // The archived vendor is shown too, as archived.
      { ...beside, vendors: [gone.id] },
      null,
      null,
      null,
    ]);
    // What tells the two apart: the town and the GSTIN of the one already there.
    expect(all.vendors).toEqual({
      [onList.id]: {
        id: onList.id,
        name: listed,
        gstin: onList.gstin,
        city: 'Jaipur',
        archived: false,
      },
      [gone.id]: { id: gone.id, name: gone.name, gstin: null, city: null, archived: true },
    });

    // Only those rows, however long the file, and how many they are.
    const asked = await asPrincipal(executive, (ctx) =>
      listImportRows(ctx, { ...ref, suggested: true, limit: 1 }),
    );
    expect(asked).toMatchObject({ rows: [{ rowNo: 1 }], nextAfter: 1 });
    const rest = await asPrincipal(executive, (ctx) =>
      listImportRows(ctx, { ...ref, suggested: true, limit: 50, after: 1 }),
    );
    expect(rest.rows.map((r) => r.rowNo)).toEqual([2, 4]);
    const counts = () => asPrincipal(executive, (ctx) => getImportReconciliation(ctx, ref));
    expect(await counts()).toMatchObject({ waiting: 6, suggested: 3, refused: 1 });

    // Someone who may import but reads no vendor sees that there is one, never which.
    const blind = {
      ...executive,
      permissions: executive.permissions.filter(
        (g) => g.key !== 'inventory.stock.read' && g.key !== 'procurement.po.write',
      ),
    };
    const unseen = await asPrincipal(blind, (ctx) => listImportRows(ctx, { ...ref, limit: 1 }));
    expect(unseen.rows[0]?.dedupe?.vendors).toEqual([onList.id]);
    expect(unseen.vendors).toEqual({});

    // The person adds them all the same: each is a vendor of its own, and nothing waits any more.
    let current = await run(executive, commitImportJob, ref);
    while (current.state === 'committing') current = await run(executive, commitImportBatch, ref);
    expect(await counts()).toMatchObject({ created: 6, attached: 0, suggested: 0 });
  });

  it('archives on rollback a vendor something refers to, and a re-import brings it back (review M4)', async () => {
    const free = fresh();
    const used = fresh();
    const csv = (suffix: string) =>
      [
        'Supplier,GSTIN,City',
        `Rollback free ${tag} ${suffix},${free},Jaipur`,
        `Rollback used ${tag} ${suffix},${used},Kota`,
      ].join('\n');
    const first = await committedJob(csv('one'));
    const usedId = (await vendorId(used)) ?? '';
    const item = newId();
    await asMigrator(
      (m) => m`insert into items (id, sku, name, category, hsn, unit)
                 values (${item}, ${`T-${tag}-RB`}, ${`Rollback item ${tag}`}, 'cable', '8544', 'metre')`,
    );
    await asMigrator(
      (m) => m`insert into item_vendors (id, item_id, vendor_id, created_by)
                 values (${newId()}, ${item}, ${usedId}, ${executive.id})`,
    );
    await run(executive, rollbackImportJob, { entityId: 1, jobId: first.id });
    expect(await vendorId(free)).toBeUndefined();
    expect(await activeOf(used)).toBe(false);

    // A new file with the archived vendor's GSTIN brings it back, updated.
    const second = await committedJob(csv('two'));
    expect(second.committedRows).toBe(2);
    expect(await vendorId(used)).toBe(usedId);
    expect(await activeOf(used)).toBe(true);
    const [named] = await asMigrator(
      (m) => m<{ name: string }[]>`select name from vendors where id = ${usedId}`,
    );
    expect(named?.name).toBe(`Rollback used ${tag} two`);
  });

  describe('a vendor a person archived', () => {
    /** A vendor of an undone file that something names, so the undo archives it. */
    async function addedAndUsed(gstin: string, name: string) {
      const job = await committedJob(`Supplier,GSTIN,City\n${name},${gstin},Jaipur`);
      const id = (await vendorId(gstin)) ?? '';
      const item = newId();
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`insert into items (id, sku, name, category, hsn, unit)
                   values (${item}, ${`T-${gstin}`}, ${`Item of ${name}`}, 'cable', '8544', 'metre')`;
          await tx`insert into item_vendors (id, item_id, vendor_id, created_by)
                   values (${newId()}, ${item}, ${id}, ${executive.id})`;
        }),
      );
      return { id, undo: { entityId: 1, jobId: job.id } };
    }

    /** What the check says of the file sent again. */
    async function checkedAgain(gstin: string, name: string) {
      const job = await startedJob(executive, `Supplier,GSTIN,City\n${name},${gstin},Kota`);
      const ref = { entityId: 1, jobId: job.id };
      const columns = { vendorName: 'Supplier', gstin: 'GSTIN', city: 'City' };
      await run(executive, mapImportJob, { ...ref, mapping: { columns } });
      await run(executive, previewImportJob, ref);
      const page = await asPrincipal(executive, (ctx) =>
        listImportRows(ctx, { ...ref, limit: 50 }),
      );
      return page.rows.map((r) => r.errors);
    }
    const refused = [[{ field: 'gstin', code: 'vendor_archived' }]];

    it('stays archived when the person archived it before the undo', async () => {
      const gstin = fresh();
      const name = `Person before ${tag}`;
      const vendor = await addedAndUsed(gstin, name);
      await run(executive, archiveVendor, { vendorId: vendor.id });
      await run(executive, rollbackImportJob, vendor.undo);
      expect(await checkedAgain(gstin, `${name} again`)).toEqual(refused);
    });

    it('is not removed by the undo when nothing names it, and stays archived', async () => {
      const [gstin, other] = [fresh(), fresh()];
      const name = `Person alone ${tag}`;
      const job = await committedJob(
        `Supplier,GSTIN,City\n${name},${gstin},Jaipur\n${name} other,${other},Kota`,
      );
      const id = (await vendorId(gstin)) ?? '';
      await run(executive, archiveVendor, { vendorId: id });
      await run(executive, rollbackImportJob, { entityId: 1, jobId: job.id });
      expect(await vendorId(other)).toBeUndefined();
      expect(await vendorId(gstin)).toBe(id);
      expect(await activeOf(gstin)).toBe(false);
      expect(await checkedAgain(gstin, name)).toEqual(refused);
    });

    it('stays archived when the person archives it after the undo did', async () => {
      const gstin = fresh();
      const name = `Person since ${tag}`;
      const vendor = await addedAndUsed(gstin, name);
      await run(executive, rollbackImportJob, vendor.undo);
      // Before that, a file would bring it back.
      expect(await checkedAgain(gstin, name)).toEqual([[]]);
      await run(executive, archiveVendor, { vendorId: vendor.id });
      expect(await checkedAgain(gstin, name)).toEqual(refused);
      // It is the person's archive now, so there is nothing more to archive.
      await expect(run(executive, archiveVendor, { vendorId: vendor.id })).rejects.toMatchObject({
        details: { reason: 'vendor_archived' },
      });
    });

    it('stays archived when the person archived it after a later file brought it back', async () => {
      const gstin = fresh();
      const name = `Person after ${tag}`;
      const vendor = await addedAndUsed(gstin, name);
      await run(executive, rollbackImportJob, vendor.undo);
      expect(await activeOf(gstin)).toBe(false);
      await committedJob(`Supplier,GSTIN,City\n${name} two,${gstin},Kota`);
      expect(await activeOf(gstin)).toBe(true);
      await run(executive, archiveVendor, { vendorId: vendor.id });
      expect(await checkedAgain(gstin, `${name} three`)).toEqual(refused);
    });
  });

  it('archives on rollback a vendor an order, a serial or a claim of any company names', async () => {
    const [free, ordered, supplied, claimed] = [fresh(), fresh(), fresh(), fresh()];
    const job = await committedJob(
      [
        'Supplier,GSTIN,City',
        `Undo free ${tag},${free},Jaipur`,
        `Undo ordered ${tag},${ordered},Kota`,
        `Undo supplied ${tag},${supplied},Ajmer`,
        `Undo claimed ${tag},${claimed},Pali`,
      ].join('\n'),
    );
    const stock = await stockFixture(executive.id);
    const customer = await run(executive, createLead, {
      entityId: 1,
      pipelineKey: 'farmer_pumps',
      contact: { name: `Undo customer ${tag}`, phone: testPhone() },
      account: { type: 'farm' },
    });
    const ids = await Promise.all([ordered, supplied, claimed].map(vendorId));
    const [orderedId, suppliedId, claimedId] = ids.map((id) => id ?? '');
    await asMigrator((m) =>
      m.begin(async (tx) => {
        // The order and the serial are another company's: the list of vendors is the group's.
        await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id,
                                              state, drafted_by, place_of_supply_state_code,
                                              created_by)
          values (${newId()}, 2, ${`UNDO/${stock.tag}/1`}, ${orderedId ?? ''}, ${stock.hub}, 'draft',
                  ${executive.id}, '08', ${executive.id})`;
        await tx`insert into serials (id, entity_id, item_id, serial_no, state, vendor_id, created_by)
          values (${newId()}, 2, ${stock.pump}, ${`UNDO-${stock.tag}`}, 'scrapped', ${suppliedId ?? ''},
                  ${executive.id})`;
        await tx`insert into warranty_claims (id, entity_id, claim_no, account_id, reported_fault, state,
                                              vendor_id, created_by)
          values (${newId()}, 1, ${`UNDO/${stock.tag}/WC`}, ${customer.account.id}, 'No water flow',
                  'raised', ${claimedId ?? ''}, ${executive.id})`;
      }),
    );
    const undone = await run(executive, rollbackImportJob, { entityId: 1, jobId: job.id });
    expect(undone.state).toBe('rolled_back');
    expect(await vendorId(free)).toBeUndefined();
    for (const gstin of [ordered, supplied, claimed]) expect(await activeOf(gstin)).toBe(false);
  });

  it('asks every table that names a vendor before it removes one', async () => {
    // A table that refers to vendors later stops the whole undo until the definer asks it too.
    const [found] = await asMigrator(
      (m) => m<{ tables: string[]; body: string }[]>`
        select array_agg(distinct c.conrelid::regclass::text) as tables,
               pg_get_functiondef('app.import_vendors_undo(smallint,uuid,uuid[])'::regprocedure) as body
          from pg_constraint c where c.contype = 'f' and c.confrelid = 'vendors'::regclass`,
    );
    expect(found?.tables).toEqual(
      expect.arrayContaining([
        'purchase_orders',
        'serials',
        'warranty_claims',
        'project_cost_lines',
      ]),
    );
    for (const table of found?.tables ?? []) expect(found?.body).toContain(`public.${table} `);
  });

  it('finds a vendor by an index in every table that names one', async () => {
    // Removing a vendor asks each such table for it: read whole, a table of 200,000 serials takes
    // 17 ms a vendor, and a list of 500 most of ten seconds.
    const bare = await asMigrator(
      (m) => m<{ table: string }[]>`
        select c.conrelid::regclass::text as table from pg_constraint c
         where c.contype = 'f' and c.confrelid = 'public.vendors'::regclass
           and not exists (select 1 from pg_index i
                            where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])`,
    );
    expect(bare.map((b) => b.table)).toEqual([]);
  });

  it('sets a vendor aside that a person archives between the check and the adding, and adds the rest', async () => {
    const [gone, kept, added] = [fresh(), fresh(), fresh()];
    const name = `Since ${tag}`;
    const vendor = await run(executive, createVendor, { name: `${name} gone`, gstin: gone });
    await run(executive, createVendor, { name: `${name} kept`, gstin: kept });
    const ref = await checkedJob(
      [
        'Supplier,GSTIN,City',
        `${name} new,${added},Jaipur`,
        `${name} gone,${gone},Kota`,
        `${name} kept,${kept},Pali`,
      ].join('\n'),
    );
    await run(executive, archiveVendor, { vendorId: vendor.id });
    const job = await addedJob(ref);
    expect(job).toMatchObject({
      state: 'committed',
      committedRows: 2,
      validRows: 2,
      invalidRows: 1,
      failedBatch: null,
    });
    const page = await asPrincipal(executive, (ctx) => listImportRows(ctx, { ...ref, limit: 50 }));
    expect(page.rows.map((r) => [r.state, r.errors])).toEqual([
      ['committed', []],
      ['invalid', [{ field: 'gstin', code: 'vendor_archived' }]],
      ['committed', []],
    ]);
    const cities = await asMigrator(
      (m) => m<{ gstin: string; city: string | null; active: boolean }[]>`
        select gstin, address_json ->> 'city' as city, is_active as active from vendors
         where gstin in (${gone}, ${kept}, ${added})`,
    );
    expect(new Map(cities.map((v) => [v.gstin, [v.active, v.city]]))).toEqual(
      new Map([
        [gone, [false, null]],
        [kept, [true, 'Pali']],
        [added, [true, 'Jaipur']],
      ]),
    );
  });

  it('takes the vendors in one order when it adds and when it undoes, whatever the order of the file', async () => {
    // As the database would come upon them by itself, by their GSTIN and as they were written, the
    // vendor with the highest id is the first.
    const gstins = [fresh(), fresh(), fresh()].sort();
    const ids = [newId(), newId(), newId()].sort().reverse();
    for (const [i, gstin] of gstins.entries()) {
      await asMigrator(
        (m) => m`insert into vendors (id, name, gstin, state_code, created_by)
                 values (${ids[i] ?? ''}, ${`Order ${gstin}`}, ${gstin}, '08', ${executive.id})`,
      );
    }
    const [last, , first] = ids;
    // The file names the vendor with the highest id first, and the lowest last.
    const byId = gstins.map((gstin, i) => ({ gstin, id: ids[i] ?? '' }));
    byId.sort((x, y) => (x.id < y.id ? 1 : -1));
    const ref = await checkedJob(
      ['Supplier,GSTIN,City', ...byId.map((v) => `Order ${v.gstin},${v.gstin},Kota`)].join('\n'),
    );
    await run(executive, commitImportJob, ref);

    /** Whether the last vendor is still free once the work waits for the first, held elsewhere. */
    const lastIsFree = (work: () => Promise<ImportJobDto>) =>
      asMigrator(async (holder) => {
        let working: Promise<ImportJobDto> | undefined;
        const free = await holder.begin(async (tx) => {
          const [me] = await tx<{ pid: number }[]>`
            select pg_backend_pid() as pid from vendors where id = ${first ?? ''} for update`;
          working = work();
          await vi.waitFor(
            () =>
              asMigrator(async (m) => {
                const waiting = await m`
                  select 1 from pg_stat_activity where ${me?.pid ?? 0} = any (pg_blocking_pids(pid))`;
                expect(waiting.length).toBe(1);
              }),
            { timeout: 2500, interval: 25 },
          );
          const found = await asMigrator(
            (m) => m`select 1 from vendors where id = ${last ?? ''} for update skip locked`,
          );
          return found.length === 1;
        });
        return { free, after: await working };
      });

    const adding = await lastIsFree(() => run(executive, commitImportBatch, ref));
    expect(adding.after).toMatchObject({ state: 'committed', committedRows: 3 });
    const undoing = await lastIsFree(() => run(executive, rollbackImportJob, ref));
    expect(undoing.after?.state).toBe('rolled_back');
    expect({ adding: adding.free, undoing: undoing.free }).toEqual({ adding: true, undoing: true });
  });

  describe('what a colleague wrote since', () => {
    const FULL = { ...MAPPING };
    const HEAD = 'Supplier,GSTIN,City,Lead days,Person,Mobile';
    let colleague: Principal;
    beforeAll(async () => {
      colleague = await createTestPrincipal('inventory_manager');
    });

    async function added(rows: string[]) {
      const ref = {
        entityId: 1,
        jobId: (await startedJob(executive, [HEAD, ...rows].join('\n'))).id,
      };
      await run(executive, mapImportJob, { ...ref, mapping: FULL });
      await run(executive, previewImportJob, ref);
      expect((await addedJob(ref)).state).toBe('committed');
      return ref;
    }
    const peopleOf = async (id: string) =>
      (
        await asMigrator(
          (m) => m<{ name: string; phone: string | null }[]>`
            select name, phone_e164 as phone from vendor_contacts where vendor_id = ${id}
             order by position`,
        )
      ).map((p) => [p.name, p.phone]);
    const keptRows = async (ref: { entityId: number; jobId: string }) =>
      (await asPrincipal(executive, (ctx) => listImportRows(ctx, { ...ref, limit: 50 }))).rows.map(
        (row) => row.kept,
      );

    it('keeps the people they added to a vendor the file changed, and takes off its own', async () => {
      const [gstin, edited] = [fresh(), fresh()];
      const vendor = await run(executive, createVendor, { name: `People ${tag}`, gstin });
      const second = await run(executive, createVendor, { name: `Edited ${tag}`, gstin: edited });
      const first = { name: 'Kamla Devi', role: 'Owner', phone: '+919829044441', email: null };
      await run(executive, setVendorContacts, { vendorId: vendor.id, contacts: [first] });
      const ref = await added([
        `People new ${tag},${gstin},Jaipur,4,Anil Verma,9829011111`,
        `Edited new ${tag},${edited},Jaipur,4,Sunita Rao,9829022222`,
      ]);
      const mine = { name: 'Anil Verma', role: null, phone: '+919829011111', email: null };
      const theirs = { name: 'Harish', role: 'Dispatch', phone: '+919829033333', email: null };
      await run(colleague, setVendorContacts, {
        vendorId: vendor.id,
        contacts: [first, mine, theirs],
      });
      // They corrected the number of the person the second row had added.
      await run(colleague, setVendorContacts, {
        vendorId: second.id,
        contacts: [{ ...mine, name: 'Sunita Rao', phone: '+919829055555' }],
      });

      await run(executive, rollbackImportJob, ref);
      expect(await peopleOf(vendor.id)).toEqual([
        ['Kamla Devi', '+919829044441'],
        ['Harish', '+919829033333'],
      ]);
      expect(await peopleOf(second.id)).toEqual([['Sunita Rao', '+919829055555']]);
      expect(await keptRows(ref)).toEqual([false, true]);
      const back = await asMigrator(
        (m) => m<{ name: string }[]>`
          select name from vendors where id in (${vendor.id}, ${second.id}) order by name desc`,
      );
      expect(back.map((v) => v.name)).toEqual([`People ${tag}`, `Edited ${tag}`]);
    });

    it('archives a vendor the file added once they wrote in it or its people, and says it was kept', async () => {
      const [free, filled, manned] = [fresh(), fresh(), fresh()];
      const ref = await added([
        `Free ${tag},${free},Jaipur,4,Anil Verma,9829011111`,
        `Filled ${tag},${filled},Jaipur,4,,`,
        `Manned ${tag},${manned},Jaipur,4,,`,
      ]);
      const [filledId, mannedId] = [(await vendorId(filled)) ?? '', (await vendorId(manned)) ?? ''];
      await run(colleague, updateVendor, {
        vendorId: filledId,
        name: `Filled ${tag}`,
        gstin: filled,
        address: { line1: 'Plot 4, RIICO', city: 'Jaipur' },
        paymentTermsDays: 45,
        notes: 'Pays on delivery only.',
      });
      const person = { name: 'Harish', role: null, phone: '+919829033333', email: null };
      await run(colleague, setVendorContacts, { vendorId: mannedId, contacts: [person] });

      await run(executive, rollbackImportJob, ref);
      expect(await vendorId(free)).toBeUndefined();
      const left = await asMigrator(
        (m) => m<{ active: boolean; notes: string | null; terms: number | null }[]>`
          select is_active as active, notes, payment_terms_days as terms from vendors
           where id = ${filledId}`,
      );
      expect(left).toEqual([{ active: false, notes: 'Pays on delivery only.', terms: 45 }]);
      expect(await activeOf(manned)).toBe(false);
      expect(await peopleOf(mannedId)).toEqual([['Harish', '+919829033333']]);
      expect(await keptRows(ref)).toEqual([false, true, true]);
      expect(
        await asPrincipal(executive, (ctx) => getImportReconciliation(ctx, ref)),
      ).toMatchObject({ undone: 1, kept: 2 });
    });

    it('names it as kept too when the purge of the file’s cells came before the undo', async () => {
      const [free, filled] = [fresh(), fresh()];
      const ref = await added([
        `Free ${tag},${free},Jaipur,4,,`,
        `Filled ${tag},${filled},Kota,4,,`,
      ]);
      const filledId = (await vendorId(filled)) ?? '';
      await run(colleague, updateVendor, {
        vendorId: filledId,
        name: `Filled ${tag}`,
        gstin: filled,
        notes: 'Pays on delivery only.',
      });
      const days = WORKSHOP_DEFAULTS.retention.importReconciliationDays + 1;
      await asMigrator((m) =>
        m.begin(async (tx) => {
          // The table's trigger would write the time again.
          await tx`set local session_replication_role = replica`;
          await tx`update import_jobs set updated_at = now() - make_interval(days => ${days})
                    where id = ${ref.jobId}`;
        }),
      );
      const workers = principalFor('system:workers', [1], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
      const cleared = async () =>
        (
          await asMigrator(
            (m) => m<{ at: Date | null }[]>`
              select purged_at as at from import_jobs where id = ${ref.jobId}`,
          )
        )[0]?.at != null;
      while (!(await cleared())) await run(workers, purgeImportRows, { entityId: 1 });

      await run(executive, rollbackImportJob, ref);
      expect(await vendorId(free)).toBeUndefined();
      expect(await activeOf(filled)).toBe(false);
      expect(await keptRows(ref)).toEqual([false, true]);
    });

    it('names a vendor as kept that got an item, a quote or an order since', async () => {
      const [free, supplies, quoted, ordered] = [fresh(), fresh(), fresh(), fresh()];
      const ref = await added([
        `Free ${tag},${free},Jaipur,4,,`,
        `Supplies ${tag},${supplies},Jaipur,4,,`,
        `Quoted ${tag},${quoted},Jaipur,4,,`,
        `Ordered ${tag},${ordered},Jaipur,4,,`,
      ]);
      const [a, b, c] = await Promise.all([supplies, quoted, ordered].map(vendorId));
      const stock = await stockFixture(executive.id);
      await run(colleague, setItemVendor, { vendorId: a, itemId: stock.cable });
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`insert into vendor_quotes (id, purchase_unit, unit_factor, vendor_id, item_id, entity_id, rate, valid_from,
                                              valid_until, recorded_by)
            values (${newId()}, 'metre', 1, ${b ?? ''}, ${stock.cable}, 1, 52.5, '2020-01-01', '2099-12-31',
                    ${colleague.id})`;
          await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id,
                                                deliver_to_warehouse_id, state, drafted_by,
                                                place_of_supply_state_code, created_by)
            values (${newId()}, 1, ${`KEPT/${stock.tag}/1`}, ${c ?? ''}, ${stock.hub}, 'draft',
                    ${colleague.id}, '08', ${colleague.id})`;
        }),
      );

      await run(executive, rollbackImportJob, ref);
      expect(await vendorId(free)).toBeUndefined();
      for (const gstin of [supplies, quoted, ordered]) expect(await activeOf(gstin)).toBe(false);
      expect(await keptRows(ref)).toEqual([false, true, true, true]);
      expect(
        await asPrincipal(executive, (ctx) => getImportReconciliation(ctx, ref)),
      ).toMatchObject({ undone: 1, kept: 3 });
    });

    it('holds back a row whose GSTIN moved to another vendor since the check', async () => {
      const gstin = fresh();
      const [shown, holder] = [
        await run(colleague, createVendor, { name: `Shown ${tag}`, gstin }),
        await run(colleague, createVendor, { name: `Holder ${tag}` }),
      ];
      const ref = await checkedJob(
        ['Supplier,GSTIN,City', `Moved ${tag},${gstin},Kota`].join('\n'),
      );
      const dedupe = async () =>
        (
          await asPrincipal(executive, (ctx) => listImportRows(ctx, { ...ref, limit: 50 }))
        ).rows.map((row) => row.dedupe?.updates);
      expect(await dedupe()).toEqual([shown.id]);
      await run(colleague, updateVendor, { vendorId: shown.id, name: `Shown ${tag}`, gstin: null });
      await run(colleague, updateVendor, { vendorId: holder.id, name: `Holder ${tag}`, gstin });

      expect(await run(executive, commitImportJob, ref)).toMatchObject({
        state: 'previewed',
        committedRows: 0,
      });
      const names = await asMigrator(
        (m) => m<{ name: string }[]>`
          select name from vendors where id in (${shown.id}, ${holder.id}) order by name`,
      );
      expect(names.map((v) => v.name)).toEqual([`Holder ${tag}`, `Shown ${tag}`]);
      // The row now names the vendor whose GSTIN it is, and is added once that was shown.
      expect(await dedupe()).toEqual([holder.id]);
      expect(await addedJob(ref)).toMatchObject({ state: 'committed', committedRows: 1 });
    });

    it('holds back a row whose GSTIN they entered since the check, and shows whose it is', async () => {
      const [gstin, other] = [fresh(), fresh()];
      const ref = await checkedJob(
        ['Supplier,GSTIN,City', `Theirs ${tag},${gstin},Kota`, `Alone ${tag},${other},Kota`].join(
          '\n',
        ),
      );
      const theirs = await run(colleague, createVendor, {
        name: `Hand made ${tag}`,
        gstin,
        address: { city: 'Pali' },
      });
      const nameNow = async () =>
        (
          await asMigrator(
            (m) => m<{ name: string }[]>`select name from vendors where id = ${theirs.id}`,
          )
        )[0]?.name;

      expect((await run(executive, commitImportJob, ref)).state).toBe('previewed');
      expect(await nameNow()).toBe(`Hand made ${tag}`);
      const page = await asPrincipal(executive, (ctx) =>
        listImportRows(ctx, { ...ref, limit: 50 }),
      );
      expect(page.rows.map((r) => r.dedupe)).toEqual([
        { inFileRowNo: null, existing: [], updates: theirs.id, enteredSince: true },
        null,
      ]);
      expect(page.vendors[theirs.id]).toMatchObject({ name: `Hand made ${tag}`, city: 'Pali' });
      // The page opens on that row alone.
      const looked = await asPrincipal(executive, (ctx) =>
        listImportRows(ctx, { ...ref, suggested: true, limit: 50 }),
      );
      expect(looked.rows.map((r) => r.raw.Supplier)).toEqual([`Theirs ${tag}`]);
      // Shown who it is, the person adds the rows, and the vendor is changed as the row says.
      expect(await addedJob(ref)).toMatchObject({ state: 'committed', committedRows: 2 });
      expect(await nameNow()).toBe(`Theirs ${tag}`);
    });

    it('says of a vendor on the list before the file that the row changes it, and asks nothing', async () => {
      const gstin = fresh();
      const known = await run(executive, createVendor, { name: `Before ${tag}`, gstin });
      const ref = await checkedJob(
        ['Supplier,GSTIN,City', `After ${tag},${gstin},Kota`].join('\n'),
      );
      const { rows } = await asPrincipal(executive, (ctx) =>
        listImportRows(ctx, { ...ref, limit: 50 }),
      );
      expect(rows[0]?.dedupe).toEqual({ inFileRowNo: null, existing: [], updates: known.id });
      expect(await addedJob(ref)).toMatchObject({ state: 'committed', committedRows: 1 });
    });

    it('holds it back too when they enter it while the rows go in', async () => {
      const gstin = fresh();
      const ref = await checkedJob(['Supplier,GSTIN,City', `Late ${tag},${gstin},Kota`].join('\n'));
      await run(executive, commitImportJob, ref);
      const theirs = await run(colleague, createVendor, { name: `Late hand ${tag}`, gstin });
      let current = await run(executive, commitImportBatch, ref);
      while (current.state === 'committing') current = await run(executive, commitImportBatch, ref);
      expect(current).toMatchObject({ state: 'previewed', committedRows: 0 });
      const [row] = await asMigrator(
        (m) => m<{ name: string }[]>`select name from vendors where id = ${theirs.id}`,
      );
      expect(row?.name).toBe(`Late hand ${tag}`);
    });
  });

  it('merges an address cell by cell: a blank cell keeps what the vendor has (review M5)', async () => {
    const gstin = fresh();
    await run(executive, createVendor, {
      name: `Address ${tag}`,
      gstin,
      address: { line1: 'Plot 12, RIICO', city: 'Jodhpur', pin: '342005' },
    });
    await committedJob(['Supplier,GSTIN,City', `Address ${tag},${gstin},Pali`].join('\n'));
    const [row] = await asMigrator(
      (m) => m<{ address: Record<string, string> }[]>`
        select address_json as address from vendors where gstin = ${gstin}`,
    );
    expect(row?.address).toEqual({ line1: 'Plot 12, RIICO', city: 'Pali', pin: '342005' });
  });

  it('keeps only the mapped columns of the rows once the list is committed (review L9)', async () => {
    const gstin = fresh();
    const job = await committedJob(
      ['Supplier,GSTIN,City,Rate', `Columns ${tag},${gstin},Ajmer,145.50`].join('\n'),
    );
    const rows = await asMigrator(
      (m) => m<{ raw: Record<string, string> }[]>`
        select raw_json as raw from import_rows where job_id = ${job.id}`,
    );
    expect(rows.map((r) => Object.keys(r.raw).sort())).toEqual([['City', 'GSTIN', 'Supplier']]);
  });
});

/** A job of a CSV file, mapped and checked by the Executive. */
async function checkedJob(csv: string): Promise<{ entityId: number; jobId: string }> {
  const ref = { entityId: 1, jobId: (await startedJob(executive, csv)).id };
  await run(executive, mapImportJob, {
    ...ref,
    mapping: { columns: { vendorName: 'Supplier', gstin: 'GSTIN', city: 'City' } },
  });
  await run(executive, previewImportJob, ref);
  return ref;
}

/** Adds the rows of a checked job, to its last batch. */
async function addedJob(ref: { entityId: number; jobId: string }): Promise<ImportJobDto> {
  let current = await run(executive, commitImportJob, ref);
  while (current.state === 'committing') current = await run(executive, commitImportBatch, ref);
  return current;
}

/** A job of a CSV file, mapped, checked and added by the Executive. */
async function committedJob(csv: string): Promise<ImportJobDto> {
  return addedJob(await checkedJob(csv));
}

async function vendorId(gstin: string): Promise<string | undefined> {
  const [row] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from vendors where gstin = ${gstin}`,
  );
  return row?.id;
}

async function activeOf(gstin: string): Promise<boolean | undefined> {
  const [row] = await asMigrator(
    (m) => m<{ active: boolean }[]>`select is_active as active from vendors where gstin = ${gstin}`,
  );
  return row?.active;
}
