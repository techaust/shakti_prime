import {
  newId,
  type ImplementedImportKind,
  type ImportJobDto,
  type ImportReconciliationDto,
  type ImportRowDto,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createReadyImportFile,
  createTestPrincipal,
  testGstin,
  testPhone,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { Command } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { createItem } from '../../src/commands/catalogue/items';
import { createKit } from '../../src/commands/catalogue/kits';
import { createLead } from '../../src/commands/crm/create-lead';
import { commitImportBatch, commitImportJob } from '../../src/commands/imports/commit-job';
import { createImportJob } from '../../src/commands/imports/create-job';
import { mapImportJob } from '../../src/commands/imports/map-job';
import { previewImportJob } from '../../src/commands/imports/preview-job';
import { rollbackImportJob } from '../../src/commands/imports/rollback-job';
import { createVendor } from '../../src/commands/procurement/vendors';
import { parseImportFile } from '../../src/imports/parse';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { getImportReconciliation, listImportRows } from '../../src/queries/imports/import-queries';
import { stockMove } from '../../src/stock/move';
import { stockFixture, type StockFixture } from '../stock/stock-fixture';
import { asShownNow } from '../shown-now';

// The counts of an import against what it did, for every kind, by a real file of each on real
// Postgres: a file that adds records says so, and one that changes a record already there says that
// (the visual audit's P30), before and after its undo, which counts apart a record it kept because it
// is in use. Opening stock goes into company 3, as import-opening-stock.test.ts does,
// since a company takes one opening; every other kind into company 1.

vi.setConfig({ testTimeout: 60_000 });

const OPENING_ENTITY = 3;
const PIN = '999909';
let exec: Principal;
let f: StockFixture;

function run<I extends z.ZodType, O extends z.ZodType>(
  command: Command<I, O>,
  input: unknown,
): Promise<z.output<O>> {
  return asPrincipal(exec, async (context) =>
    runCommand(command, { context, audit, outbox }, await asShownNow(command, input)),
  );
}

/** Any opening stock of company 3 a stopped run left behind is reversed. */
async function clearOpenings(): Promise<void> {
  const open = await asMigrator(
    (m) => m<{ id: string }[]>`
      select m.id from stock_movements m
       where m.entity_id = ${OPENING_ENTITY} and m.reason = 'opening'
         and not exists (select 1 from stock_movements r where r.reverses_id = m.id)`,
  );
  if (open.length === 0) return;
  await asPrincipal(exec, ({ tx }) =>
    stockMove(
      tx,
      open.map((o) => ({ reason: 'reversal' as const, reversesId: o.id })),
    ),
  );
}

const clearPins = () => asMigrator((m) => m`delete from pin_codes where pin = ${PIN}`);

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  f = await stockFixture(exec.id);
  await clearOpenings();
  await clearPins();
});
afterAll(async () => {
  await clearOpenings();
  await clearPins();
  await asMigrator(
    (m) => m`update items set archived_at = coalesce(archived_at, now()), is_active = false
               where sku like ${`%${f.tag}%`}`,
  );
  await closeDb();
});

/** The counts of a file once it is added, and once it is undone, with its rows then. */
interface Counts {
  added: ImportReconciliationDto;
  undone: ImportReconciliationDto;
  rows: ImportRowDto[];
}

/**
 * Adds a file from its first step to its last, then undoes it, and answers its counts. `use` runs
 * between the two, with the rows as they were added.
 */
async function countsOf(
  kind: ImplementedImportKind,
  lines: readonly string[],
  mapping: Record<string, unknown>,
  use?: (rows: readonly ImportRowDto[]) => Promise<unknown>,
): Promise<Counts> {
  const entityId = kind === 'opening_stock' ? OPENING_ENTITY : 1;
  const parsed = await parseImportFile(new TextEncoder().encode(`${lines.join('\n')}\n`));
  const fileId = await createReadyImportFile(entityId, exec.id, { name: `${kind}.csv` });
  const job: ImportJobDto = await run(createImportJob, {
    entityId,
    kind,
    fileId,
    format: parsed.format,
    columns: parsed.columns,
    rows: parsed.rows,
  });
  const ref = { entityId, jobId: job.id };
  await run(mapImportJob, { ...ref, mapping });
  await run(previewImportJob, ref);
  let current = await run(commitImportJob, ref);
  while (current.state === 'committing') current = await run(commitImportBatch, ref);
  expect(current.state).toBe('committed');
  const counts = () => asPrincipal(exec, (ctx) => getImportReconciliation(ctx, ref));
  const rowsNow = async () =>
    (await asPrincipal(exec, (ctx) => listImportRows(ctx, { ...ref, limit: 200 }))).rows;
  const added = await counts();
  if (use !== undefined) await use(await rowsNow());
  expect((await run(rollbackImportJob, ref)).state).toBe('rolled_back');
  return { added, undone: await counts(), rows: await rowsNow() };
}

const PEOPLE = {
  columns: { contactName: 'Name', phone: 'Mobile', village: 'Village' },
  defaults: { pipelineKey: 'farmer_pumps', accountType: 'farm', siteType: 'borewell' },
};

/** A customer of company 1 and its mobile number. */
async function customerPhone(): Promise<string> {
  const phone = testPhone();
  await run(createLead, {
    entityId: 1,
    pipelineKey: 'farmer_pumps',
    contact: { name: `Counted customer ${f.tag}`, phone },
    account: { type: 'farm' },
  });
  return phone;
}

/** Items files made so far. */
let files = 0;

/** A file of each kind and what its import does, row by row. */
const FILES: Record<
  ImplementedImportKind,
  () => Promise<{
    lines: string[];
    mapping: Record<string, unknown>;
    counts: { created: number; attached: number; skipped: number };
    /** Whether the undo leaves the records it was added to as the file made them. */
    attachedStay?: true;
  }>
> = {
  // Every row that is not a repeat makes a lead, one whose customer is known already included.
  leads: async () => ({
    lines: [
      'Name,Mobile,Village',
      `New lead ${f.tag},${testPhone()},Sikar`,
      `Known lead ${f.tag},${await customerPhone()},Sikar`,
    ],
    mapping: PEOPLE,
    counts: { created: 2, attached: 0, skipped: 0 },
  }),
  accounts: async () => ({
    lines: [
      'Name,Mobile,Village',
      `New customer ${f.tag},${testPhone()},Sikar`,
      `Counted customer ${f.tag},${await customerPhone()},Sikar`,
    ],
    mapping: { ...PEOPLE, defaults: { accountType: 'farm', siteType: 'borewell' } },
    counts: { created: 1, attached: 1, skipped: 0 },
    attachedStay: true,
  }),
  pin_codes: async () => {
    await asMigrator(
      (m) => m`insert into pin_codes (id, pin, office_name, district, created_by)
                 values (gen_random_uuid(), ${PIN}, 'Counted H.O', 'Fixture', ${exec.id})`,
    );
    return {
      lines: [
        'Pincode,OfficeName,District',
        `${PIN},Counted H.O,Fixture corrected`,
        `${PIN},Counted new B.O,Fixture`,
      ],
      mapping: { columns: { pin: 'Pincode', officeName: 'OfficeName', district: 'District' } },
      counts: { created: 1, attached: 1, skipped: 0 },
      attachedStay: true,
    };
  },
  vendors: async () => {
    const { gstin } = testGstin('08');
    await run(createVendor, { name: `Counted vendor ${f.tag}`, gstin });
    const added = testGstin('08').gstin;
    return {
      lines: [
        'Supplier,GSTIN',
        `Counted vendor new ${f.tag},${added}`,
        `Counted vendor plain ${f.tag},`,
        `Counted vendor renamed ${f.tag},${gstin}`,
        `Counted vendor repeat ${f.tag},${added}`,
      ],
      mapping: { columns: { vendorName: 'Supplier', gstin: 'GSTIN' } },
      counts: { created: 2, attached: 1, skipped: 1 },
    };
  },
  opening_stock: () =>
    Promise.resolve({
      lines: [
        'Hub,Bin,SKU,Qty,Cost,Serial',
        `H${f.tag},A1,SC-${f.tag},10,100,`,
        `H${f.tag},A1,SP-${f.tag},1,5000,CNT-${f.tag}-1`,
      ],
      mapping: {
        columns: {
          hub: 'Hub',
          bin: 'Bin',
          sku: 'SKU',
          qty: 'Qty',
          unitCost: 'Cost',
          serialNo: 'Serial',
        },
      },
      counts: { created: 2, attached: 0, skipped: 0 },
    }),
  items: async () => {
    // Codes of their own each time: an item is never removed.
    const n = String((files += 1));
    const known = `CK-${f.tag}-${n}`;
    await run(createItem, {
      sku: known,
      name: `Counted cable ${f.tag}`,
      category: 'cable',
      hsn: '8544',
      unit: 'metre',
      specs: {},
    });
    return {
      lines: [
        'Code,Name,Category,HSN,Unit',
        `CN-${f.tag}-${n},Counted new cable ${f.tag},Cable,8544,Metre`,
        `${known},Counted renamed cable ${f.tag},Cable,8544,Metre`,
      ],
      mapping: {
        columns: { sku: 'Code', itemName: 'Name', category: 'Category', hsn: 'HSN', unit: 'Unit' },
      },
      counts: { created: 1, attached: 1, skipped: 0 },
      attachedStay: true,
    };
  },
  installed_base: async () => ({
    lines: [
      'SKU,Serial,Mobile,Delivered,Warranty until',
      `SP-${f.tag},CIB-${f.tag}-1,${await customerPhone()},10-03-2025,09-03-2027`,
    ],
    mapping: {
      columns: {
        sku: 'SKU',
        serialNo: 'Serial',
        phone: 'Mobile',
        deliveredOn: 'Delivered',
        warrantyUntil: 'Warranty until',
      },
    },
    counts: { created: 1, attached: 0, skipped: 0 },
  }),
};

describe('the counts of an import say what it did', () => {
  // Twice over, since a corrected file is sent again after an undo.
  it.each(Object.keys(FILES) as ImplementedImportKind[])(
    'counts new and already-there records of a %s file, added and undone, twice',
    async (kind) => {
      const { lines, mapping, counts, attachedStay } = await FILES[kind]();
      for (let time = 0; time < 2; time++) {
        const { added, undone, rows } = await countsOf(kind, lines, mapping);
        const ofFile = { kind, rowsIn: lines.length - 1, refused: 0, waiting: 0, suggested: 0 };
        expect(added).toMatchObject({ ...ofFile, ...counts, undone: 0, kept: 0 });
        // Taken back: what the file made, and a vendor's earlier details; never a change that stays.
        const { created, attached, skipped } = counts;
        expect(undone).toMatchObject({
          ...ofFile,
          created: 0,
          attached: attachedStay === true ? attached : 0,
          undone: attachedStay === true ? created : created + attached,
          kept: 0,
          skipped,
        });
        expect(rows.filter((row) => row.kept)).toEqual([]);
      }
    },
  );

  /**
   * How a colleague puts one record of a file of each kind in use before its undo, and the type of
   * the row that names it; null where an undo keeps nothing: an office of the PIN code list goes
   * whatever its sites say, and opening stock that moved on refuses the undo whole.
   */
  const USED: Record<
    ImplementedImportKind,
    { type: ImportRowDto['createdType']; use: (id: string) => Promise<unknown> } | null
  > = {
    leads: {
      type: 'opportunity',
      use: async (id) => {
        const colleague = await createTestPrincipal('general_manager');
        await asMigrator(
          (m) => m`update opportunities set updated_by = ${colleague.id} where id = ${id}`,
        );
      },
    },
    accounts: {
      type: 'account',
      use: async (id) => {
        const colleague = await createTestPrincipal('general_manager');
        await asMigrator(
          (m) => m`update accounts set updated_by = ${colleague.id} where id = ${id}`,
        );
      },
    },
    vendors: {
      type: 'vendor_update',
      use: (id) =>
        asMigrator((m) => m`update vendors set notes = 'Changed since' where id = ${id}`),
    },
    items: {
      type: 'item',
      use: (id) =>
        run(createKit, {
          sku: `KIT-${f.tag}`,
          name: `Counted kit ${f.tag}`,
          components: [{ itemId: id, qty: '10' }],
        }),
    },
    installed_base: {
      type: 'serial',
      use: (id) =>
        asMigrator(
          (m) => m`
            insert into warranty_claims (id, entity_id, claim_no, account_id, item_id, serial_id,
                                         reported_fault, state, created_by)
            select ${newId()}, s.entity_id, ${`CNT-${f.tag}/1`}, s.account_id, s.item_id, s.id,
                   'No water', 'serial_identified', ${exec.id}
              from serials s where s.id = ${id}`,
        ),
    },
    pin_codes: null,
    opening_stock: null,
  };

  it.each((Object.keys(USED) as ImplementedImportKind[]).filter((kind) => USED[kind] !== null))(
    'counts a record of a %s file its undo kept, because it is in use, as kept',
    async (kind) => {
      const used = USED[kind];
      if (used === null) throw new Error('nothing of this kind is kept');
      const file = await FILES[kind]();
      let inUse: string | null = null;
      const { added, undone, rows } = await countsOf(
        kind,
        file.lines,
        file.mapping,
        async (now) => {
          inUse = now.find((row) => row.createdType === used.type)?.createdId ?? null;
          if (inUse === null) throw new Error('the file made no record of this type');
          await used.use(inUse);
        },
      );
      // The row that names it says so, and no other.
      expect(rows.filter((row) => row.kept).map((row) => [row.state, row.createdId])).toEqual([
        ['rolled_back', inUse],
      ]);
      expect(undone).toMatchObject({ created: 0, kept: 1 });
      // Taken back, kept and changed: together, every row that was added.
      expect(undone.undone + undone.kept + undone.attached).toBe(added.created + added.attached);
      expect(undone.attached).toBe(file.attachedStay === true ? added.attached : 0);
    },
  );
});
