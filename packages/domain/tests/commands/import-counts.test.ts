import {
  type ImplementedImportKind,
  type ImportJobDto,
  type ImportReconciliationDto,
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
import { createLead } from '../../src/commands/crm/create-lead';
import { commitImportBatch, commitImportJob } from '../../src/commands/imports/commit-job';
import { createImportJob } from '../../src/commands/imports/create-job';
import { mapImportJob } from '../../src/commands/imports/map-job';
import { previewImportJob } from '../../src/commands/imports/preview-job';
import { rollbackImportJob } from '../../src/commands/imports/rollback-job';
import { createVendor } from '../../src/commands/procurement/vendors';
import { parseImportFile } from '../../src/imports/parse';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { getImportReconciliation } from '../../src/queries/imports/import-queries';
import { stockMove } from '../../src/stock/move';
import { stockFixture, type StockFixture } from '../stock/stock-fixture';

// The counts of an import against what it did, for every kind, by a real file of each on real
// Postgres: a file that adds records says so, and one that changes a record already there says that
// (the visual audit's P30), before and after its undo. Opening stock goes into company 3, as import-opening-stock.test.ts does,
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
  return asPrincipal(exec, (context) => runCommand(command, { context, audit, outbox }, input));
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

/** The counts of a file once it is added, and once it is undone. */
interface Counts {
  added: ImportReconciliationDto;
  undone: ImportReconciliationDto;
}

/** Adds a file from its first step to its last, then undoes it, and answers its counts. */
async function countsOf(
  kind: ImplementedImportKind,
  lines: readonly string[],
  mapping: Record<string, unknown>,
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
  const added = await counts();
  expect((await run(rollbackImportJob, ref)).state).toBe('rolled_back');
  return { added, undone: await counts() };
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
    const known = `CK-${f.tag}`;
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
        `CN-${f.tag},Counted new cable ${f.tag},Cable,8544,Metre`,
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
      // An item the undo took out of sale is not sold again by a file, so its second run is left.
      for (let time = 0; time < (kind === 'items' ? 1 : 2); time++) {
        const { added, undone } = await countsOf(kind, lines, mapping);
        const ofFile = { kind, rowsIn: lines.length - 1, refused: 0, waiting: 0, suggested: 0 };
        expect(added).toMatchObject({ ...ofFile, ...counts, undone: 0 });
        // Taken back: what the file made, and a vendor's earlier details; never a change that stays.
        const { created, attached, skipped } = counts;
        expect(undone).toMatchObject({
          ...ofFile,
          created: 0,
          attached: attachedStay === true ? attached : 0,
          undone: attachedStay === true ? created : created + attached,
          skipped,
        });
      }
    },
  );
});
