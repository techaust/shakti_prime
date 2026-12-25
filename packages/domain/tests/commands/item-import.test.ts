import { type ImportJobDto, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createReadyImportFile,
  createTestPrincipal,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { defineCommand, type Command } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { archiveItem, createItem, restoreItem } from '../../src/commands/catalogue/items';
import { createKit } from '../../src/commands/catalogue/kits';
import { commitImportBatch, commitImportJob } from '../../src/commands/imports/commit-job';
import { createImportJob } from '../../src/commands/imports/create-job';
import { mapImportJob } from '../../src/commands/imports/map-job';
import { previewImportJob } from '../../src/commands/imports/preview-job';
import { rollbackImportJob } from '../../src/commands/imports/rollback-job';
import { parseImportFile } from '../../src/imports/parse';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { getItem } from '../../src/queries/catalogue/catalogue-queries';
import { listImportRows } from '../../src/queries/imports/import-queries';
import { asShownNow } from '../shown-now';

// The items import kind (phase3 §6.1, C5) on real Postgres: who may import, each refusal with its
// reason, a known code changing its item through `catalogue.item.update`, a new one made through
// `catalogue.item.create`, a row the catalogue no longer takes at commit set aside whole, and the
// rollback. Items are shared and never cleaned, so every code carries the run's tag.

afterAll(closeDb);
vi.setConfig({ testTimeout: 60_000 });

const tag = testTag(8).toUpperCase();
let seq = 0;
const code = (kind: string) => `T-${tag}-IMP-${kind}-${String((seq += 1))}`;

function run<I extends z.ZodType, O extends z.ZodType>(
  principal: Principal,
  command: Command<I, O>,
  input: unknown,
): Promise<z.output<O>> {
  return asPrincipal(principal, async (context) =>
    runCommand(command, { context, audit, outbox }, await asShownNow(command, input)),
  );
}

async function startedJob(principal: Principal, csv: string, entityId = 1): Promise<ImportJobDto> {
  const parsed = await parseImportFile(new TextEncoder().encode(csv));
  const fileId = await createReadyImportFile(entityId, principal.id, { name: 'items.csv' });
  return run(principal, createImportJob, {
    entityId,
    kind: 'items',
    fileId,
    format: parsed.format,
    columns: parsed.columns,
    rows: parsed.rows,
  });
}

async function rowsOf(principal: Principal, jobId: string) {
  const page = await asPrincipal(principal, (ctx) =>
    listImportRows(ctx, { entityId: 1, jobId, limit: 200 }),
  );
  return page.rows;
}

async function committed(principal: Principal, job: ImportJobDto): Promise<ImportJobDto> {
  let current = await run(principal, commitImportJob, { entityId: job.entityId, jobId: job.id });
  while (current.state === 'committing') {
    current = await run(principal, commitImportBatch, { entityId: job.entityId, jobId: job.id });
  }
  return current;
}

const HEADER =
  'Item code,Item name,Category,HSN,Unit,Purchase unit,Factor,Serial,Warranty,Supplier warranty,Barcode,Serial pattern';
const MAPPING = {
  columns: {
    sku: 'Item code',
    itemName: 'Item name',
    category: 'Category',
    hsn: 'HSN',
    unit: 'Unit',
    purchaseUnit: 'Purchase unit',
    purchaseUnitFactor: 'Factor',
    isSerialTracked: 'Serial',
    warrantyMonths: 'Warranty',
    supplierWarrantyMonths: 'Supplier warranty',
    barcode: 'Barcode',
    serialPattern: 'Serial pattern',
  },
};

async function itemBySku(sku: string) {
  const [row] = await asMigrator(
    (m) => m<
      {
        id: string;
        name: string;
        hsn: string;
        unit: string;
        purchase_unit: string | null;
        purchase_unit_factor: string | null;
        warranty_months: number | null;
        barcode: string | null;
        archived: boolean;
      }[]
    >`select id, name, hsn, unit, purchase_unit, purchase_unit_factor, warranty_months, barcode,
             archived_at is not null as archived
        from items where sku = ${sku}`,
  );
  return row;
}

let gm: Principal;

beforeAll(async () => {
  // A General Manager holds imports.write and catalogue.write, and works in every company.
  gm = await createTestPrincipal('general_manager');
});

describe('items imports: who may import', () => {
  it('refuses a GM acting for one company, and a role without catalogue.write', async () => {
    const csv = `${HEADER}\n${code('ONE')},Cable one,Cable,8544,Metre,,,,,,,\n`;
    const one = await createTestPrincipal('general_manager', [1]);
    await expect(startedJob(one, csv)).rejects.toMatchObject({
      code: 'forbidden',
      details: { reason: 'catalogue_needs_all_companies' },
    });
    // An Inventory Manager holds catalogue.write but not imports.write.
    const inventory = await createTestPrincipal('inventory_manager');
    await expect(startedJob(inventory, csv)).rejects.toMatchObject({ code: 'forbidden' });
    const caller = await createTestPrincipal('tele_caller_cc', [1]);
    await expect(startedJob(caller, csv)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('refuses the later steps to a GM who now acts for one company', async () => {
    const job = await startedJob(
      gm,
      `${HEADER}\n${code('TWO')},Cable two,Cable,8544,Metre,,,,,,,\n`,
    );
    const one = { ...gm, entityIds: [1] };
    await expect(
      run(one, mapImportJob, { entityId: 1, jobId: job.id, mapping: MAPPING }),
    ).rejects.toMatchObject({ details: { reason: 'catalogue_needs_all_companies' } });
    await run(gm, mapImportJob, { entityId: 1, jobId: job.id, mapping: MAPPING });
    await expect(run(one, previewImportJob, { entityId: 1, jobId: job.id })).rejects.toMatchObject({
      details: { reason: 'catalogue_needs_all_companies' },
    });
    const previewed = await run(gm, previewImportJob, { entityId: 1, jobId: job.id });
    await expect(
      run(one, commitImportJob, { entityId: 1, jobId: previewed.id }),
    ).rejects.toMatchObject({ details: { reason: 'catalogue_needs_all_companies' } });
  });

  it('refuses a mapping without the item code column', async () => {
    const job = await startedJob(gm, `${HEADER}\n${code('MAP')},Cable,Cable,8544,Metre,,,,,,,\n`);
    await expect(
      run(gm, mapImportJob, {
        entityId: 1,
        jobId: job.id,
        mapping: { columns: { itemName: 'Item name' } },
      }),
    ).rejects.toMatchObject({ details: { reason: 'import_mapping_incomplete' } });
  });
});

describe('items imports: rows checked, added and changed', () => {
  it('refuses each bad row with its reason, adds new codes and changes known ones', async () => {
    const known = await run(gm, createItem, {
      sku: code('KNOWN'),
      name: 'Known cable',
      category: 'cable',
      hsn: '8544',
      unit: 'metre',
      specs: { cores: 2 },
      warrantyMonths: 6,
    });
    const otherBarcode = `BC${tag}${String((seq += 1))}`;
    await run(gm, createItem, {
      sku: code('HOLDER'),
      name: 'Barcode holder',
      category: 'cable',
      hsn: '8544',
      unit: 'metre',
      specs: {},
      barcode: otherBarcode,
    });
    const fresh = code('NEW');
    const freshBarcode = `BC${tag}${String((seq += 1))}`;
    const lines = [
      HEADER,
      // 1: a new cable bought in coils of 100 metres.
      `${fresh},Cable 4 core,Cable,8544 11 00,Mtr,Pcs,100,No,12,18,${freshBarcode},`,
      // 2: the known item, its warranty and HSN changed; a blank name keeps its own.
      `${known.sku},,,85444999,,,,,24,,,`,
      // 3: the same code again: skipped.
      `${fresh},Cable 4 core again,Cable,8544,Metre,,,,,,,`,
      // 4 to 11: one refusal each.
      `${code('CAT')},Thing,Gadget,8544,Metre,,,,,,,`,
      `${code('HSN')},Thing,Cable,85441,Metre,,,,,,,`,
      `${code('UNIT')},Thing,Cable,8544,Furlong,,,,,,,`,
      `${code('PAT')},Pump thing,Other,8413,Nos,,,Yes,,,,SP[0-9`,
      `${code('BAR')},Thing,Cable,8544,Metre,,,,,,${otherBarcode},`,
      `${code('BAR2')},Thing,Cable,8544,Metre,,,,,,${freshBarcode},`,
      `${code('PUMP')},A new pump,Pump,8413,Nos,,,,,,,`,
      `${code('MISS')},,Cable,8544,Metre,,,,,,,`,
      // 12: a factor missing for a purchase unit other than the stock unit.
      `${code('FAC')},Thing,Cable,8544,Metre,Nos,,,,,,`,
    ];
    const job = await startedJob(gm, lines.join('\n') + '\n');
    await run(gm, mapImportJob, { entityId: 1, jobId: job.id, mapping: MAPPING });
    const previewed = await run(gm, previewImportJob, { entityId: 1, jobId: job.id });
    expect(previewed).toMatchObject({ validRows: 2, skippedRows: 1, invalidRows: 9 });
    const rows = await rowsOf(gm, job.id);
    expect(rows.map((r) => [r.rowNo, r.state, r.errors])).toEqual([
      [1, 'valid', []],
      [2, 'valid', []],
      [3, 'skipped', []],
      [4, 'invalid', [{ field: 'category', code: 'category_unknown' }]],
      [5, 'invalid', [{ field: 'hsn', code: 'hsn_invalid' }]],
      [6, 'invalid', [{ field: 'unit', code: 'unit_unknown' }]],
      [7, 'invalid', [{ field: 'serialPattern', code: 'serial_pattern_invalid' }]],
      [8, 'invalid', [{ field: 'barcode', code: 'barcode_taken' }]],
      [9, 'invalid', [{ field: 'barcode', code: 'barcode_taken' }]],
      [10, 'invalid', [{ field: 'category', code: 'item_details_needed' }]],
      [11, 'invalid', [{ field: 'itemName', code: 'required' }]],
      [12, 'invalid', [{ field: 'purchaseUnitFactor', code: 'invalid' }]],
    ]);

    const done = await committed(gm, previewed);
    expect(done).toMatchObject({ state: 'committed', committedRows: 2 });
    expect(await itemBySku(fresh)).toMatchObject({
      name: 'Cable 4 core',
      hsn: '85441100',
      unit: 'metre',
      purchase_unit: 'nos',
      purchase_unit_factor: '100.000',
      warranty_months: 12,
      barcode: freshBarcode,
    });
    expect(await itemBySku(known.sku)).toMatchObject({
      name: 'Known cable',
      hsn: '85444999',
      warranty_months: 24,
    });
    const after = await rowsOf(gm, job.id);
    expect(after.slice(0, 2).map((r) => r.createdType)).toEqual(['item', null]);

    // Each item went through its own command: audited as the importer, for no one company.
    const audits = await asMigrator(
      (m) => m<{ command: string; aggregate_id: string }[]>`
        select command, aggregate_id from audit_logs
         where actor_principal_id = ${gm.id} and aggregate_type = 'item' and outcome = 'ok'
           and aggregate_id = any(${[known.id, after[0]?.createdId ?? known.id]})
         order by created_at`,
    );
    // The commit audits its update and its create in one transaction, at one created_at, in
    // either order: compare the commands as a set.
    expect(audits.map((a) => a.command).sort()).toEqual([
      'catalogue.item.create',
      'catalogue.item.create',
      'catalogue.item.update',
    ]);

    // The rollback takes the new item out of sale; the change to the known item stays.
    const back = await run(gm, rollbackImportJob, { entityId: 1, jobId: job.id });
    expect(back.state).toBe('rolled_back');
    expect(await itemBySku(fresh)).toMatchObject({ archived: true });
    expect(await itemBySku(known.sku)).toMatchObject({ archived: false, warranty_months: 24 });
  });

  it('sets aside a row the catalogue no longer takes at commit, and never half-writes its item', async () => {
    const late = code('LATE');
    const sharedBarcode = `BC${tag}${String((seq += 1))}`;
    const kept = code('KEPT');
    const job = await startedJob(
      gm,
      [
        HEADER,
        `${late},Late cable,Cable,8544,Metre,,,,12,,${sharedBarcode},`,
        `${kept},Kept cable,Cable,8544,Metre,,,,6,,,`,
      ].join('\n') + '\n',
    );
    await run(gm, mapImportJob, { entityId: 1, jobId: job.id, mapping: MAPPING });
    const previewed = await run(gm, previewImportJob, { entityId: 1, jobId: job.id });
    expect(previewed.validRows).toBe(2);
    // Someone gives the barcode to another item between the check and the commit.
    await run(gm, createItem, {
      sku: code('THIEF'),
      name: 'Barcode taken since',
      category: 'cable',
      hsn: '8544',
      unit: 'metre',
      specs: {},
      barcode: sharedBarcode,
    });
    const done = await committed(gm, previewed);
    expect(done).toMatchObject({ state: 'committed', committedRows: 1, invalidRows: 1 });
    const rows = await rowsOf(gm, job.id);
    expect(rows.map((r) => [r.state, r.errors])).toEqual([
      ['invalid', [{ field: 'barcode', code: 'barcode_taken' }]],
      ['committed', []],
    ]);
    // Nothing of the refused row reached the catalogue.
    expect(await itemBySku(late)).toBeUndefined();
    expect(await itemBySku(kept)).toMatchObject({ warranty_months: 6 });
  });

  it('keeps on rollback an item a kit still sold holds', async () => {
    const inKit = code('KIT');
    const job = await startedJob(gm, `${HEADER}\n${inKit},Kit cable,Cable,8544,Metre,,,,,,,\n`);
    await run(gm, mapImportJob, { entityId: 1, jobId: job.id, mapping: MAPPING });
    await committed(gm, await run(gm, previewImportJob, { entityId: 1, jobId: job.id }));
    const item = await itemBySku(inKit);
    if (item === undefined) throw new Error('the item was not added');
    await run(gm, createKit, {
      sku: code('K'),
      name: 'Kit holding it',
      components: [{ itemId: item.id, qty: '10' }],
    });
    const back = await run(gm, rollbackImportJob, { entityId: 1, jobId: job.id });
    expect(back.state).toBe('rolled_back');
    expect(await itemBySku(inKit)).toMatchObject({ archived: false });
  });

  /** An items job of these lines, checked. */
  async function checkedJob(lines: readonly string[]): Promise<ImportJobDto> {
    const job = await startedJob(gm, [HEADER, ...lines].join('\n') + '\n');
    await run(gm, mapImportJob, { entityId: 1, jobId: job.id, mapping: MAPPING });
    return run(gm, previewImportJob, { entityId: 1, jobId: job.id });
  }

  const undo = (job: ImportJobDto) => run(gm, rollbackImportJob, { entityId: 1, jobId: job.id });
  const archived = async (skus: readonly string[]) =>
    Promise.all(skus.map(async (sku) => (await itemBySku(sku))?.archived));

  it('brings back what its undo took out of sale when the file is sent again', async () => {
    const [one, two] = [code('AGAIN'), code('AGAIN')];
    const lines = (months: number) => [
      `${one},Cable sent again,Cable,8544,Metre,,,,${String(months)},,,`,
      `${two},Second cable again,Cable,8544,Metre,,,,6,,,`,
    ];
    await committed(gm, await checkedJob(lines(12))).then(undo);
    const ids = [(await itemBySku(one))?.id, (await itemBySku(two))?.id];
    // Only an import's row brings one back, never a call of its own.
    await expect(run(gm, restoreItem, { itemId: String(ids[0]) })).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(await archived([one, two])).toEqual([true, true]);

    // The corrected file: both rows are ready, and add the same two items again.
    const again = await checkedJob(lines(18));
    expect((await rowsOf(gm, again.id)).map((r) => [r.state, r.errors])).toEqual([
      ['valid', []],
      ['valid', []],
    ]);
    const done = await committed(gm, again);
    expect(done).toMatchObject({ state: 'committed', committedRows: 2, invalidRows: 0 });
    expect(await archived([one, two])).toEqual([false, false]);
    expect(await itemBySku(one)).toMatchObject({ id: ids[0], warranty_months: 18 });
    expect((await rowsOf(gm, again.id)).map((r) => [r.createdType, r.createdId])).toEqual([
      ['item', ids[0]],
      ['item', ids[1]],
    ]);
    // Coming back is on the Activity log of each item, by the person who imported.
    const audits = await asMigrator(
      (m) => m<{ aggregate_id: string; before: unknown; after: unknown }[]>`
        select aggregate_id, before_json as before, after_json as after from audit_logs
         where actor_principal_id = ${gm.id} and command = 'catalogue.item.restore'
           and outcome = 'ok' and aggregate_id = any(${ids.map(String)})`,
    );
    expect(audits.map((a) => a.aggregate_id).sort()).toEqual(ids.map(String).sort());
    expect(audits[0]).toMatchObject({ before: { isActive: false }, after: { isActive: true } });

    // It is this job's now, so its own undo takes the items out of sale again, and so on.
    await undo(done);
    expect(await archived([one, two])).toEqual([true, true]);
    expect((await checkedJob(lines(24))).validRows).toBe(2);
  });

  it('never brings back an item a person took out of sale', async () => {
    const [before, after, free] = [code('BEFORE'), code('AFTER'), code('FREE')];
    const lines = [before, after, free].map((sku) => `${sku},Taken out,Cable,8544,Metre,,,,,,,`);
    const takeOut = async (sku: string) => {
      const item = await itemBySku(sku);
      if (item === undefined) throw new Error('the item was not added');
      await run(gm, archiveItem, { itemId: item.id });
    };
    // One a person takes out before the undo, which leaves it as it is.
    const first = await committed(gm, await checkedJob(lines));
    await takeOut(before);
    await undo(first);
    const second = await checkedJob(lines);
    const refused = ['invalid', [{ field: 'sku', code: 'item_archived' }]];
    expect((await rowsOf(gm, second.id)).map((r) => [r.state, r.errors])).toEqual([
      refused,
      ['valid', []],
      ['valid', []],
    ]);
    // One a person takes out after a second file brought it back: the first undo no longer counts,
    // with that second file standing and with it undone as well.
    const added = await committed(gm, second);
    expect(added).toMatchObject({ committedRows: 2 });
    await takeOut(after);
    const states = async (job: ImportJobDto) => (await rowsOf(gm, job.id)).map((r) => r.state);
    expect(await states(await checkedJob(lines))).toEqual(['invalid', 'invalid', 'valid']);
    await undo(added);
    const last = await checkedJob(lines);
    expect(await states(last)).toEqual(['invalid', 'invalid', 'valid']);
    await committed(gm, last);
    expect(await archived([before, after, free])).toEqual([true, true, false]);
  });

  it('leaves out an item a person takes out of sale after the undo did', async () => {
    const [kept, free] = [code('STAYOUT'), code('COMEBACK')];
    const lines = [kept, free].map((sku) => `${sku},Undone,Cable,8544,Metre,,,,,,,`);
    await committed(gm, await checkedJob(lines)).then(undo);
    const itemId = (await itemBySku(kept))?.id;
    const sheet = () => asPrincipal(gm, (ctx) => getItem(ctx, { itemId: String(itemId) }));
    expect(await sheet()).toMatchObject({ isActive: false, takenOutByUndo: true });
    expect(await run(gm, archiveItem, { itemId })).toMatchObject({ isActive: false });
    expect(await sheet()).toMatchObject({ isActive: false, takenOutByUndo: false });
    // It is the person's word now: no file brings it back, and there is nothing more to take out.
    const again = await checkedJob(lines);
    expect((await rowsOf(gm, again.id)).map((r) => [r.state, r.errors])).toEqual([
      ['invalid', [{ field: 'sku', code: 'item_archived' }]],
      ['valid', []],
    ]);
    await expect(run(gm, archiveItem, { itemId })).rejects.toMatchObject({
      details: { reason: 'catalogue_item_missing' },
    });
  });

  it('sets a row aside when its item was brought back and taken out by a person since the check', async () => {
    const sku = code('SINCE');
    const line = `${sku},Cable since,Cable,8544,Metre,,,,,,,`;
    await committed(gm, await checkedJob([line])).then(undo);
    const waiting = await checkedJob([
      line,
      `${code('OTHER')},Other cable,Cable,8544,Metre,,,,,,,`,
    ]);
    expect(waiting.validRows).toBe(2);
    await committed(gm, await checkedJob([line]));
    const item = await itemBySku(sku);
    await run(gm, archiveItem, { itemId: item?.id });
    const done = await committed(gm, waiting);
    expect(done).toMatchObject({ state: 'committed', committedRows: 1, invalidRows: 1 });
    expect((await rowsOf(gm, done.id))[0]?.errors).toEqual([
      { field: 'sku', code: 'item_archived' },
    ]);
    expect(await archived([sku])).toEqual([true]);
  });
});

describe('catalogue.item.restore', () => {
  /** What an import batch does for one of its rows. */
  const asImportRow = defineCommand({
    name: 'test.import_row.restore',
    permission: 'catalogue.write',
    minScope: 'entity',
    input: z.object({ itemId: z.string() }).strict(),
    output: z.object({ isActive: z.boolean() }).strict(),
    auditFields: [],
    async handler(ctx, input) {
      const item = await ctx.run(restoreItem, input, { inImportBatch: true });
      return { isActive: item.isActive };
    },
  });

  /** An item a person took out of sale. */
  async function takenOut(): Promise<string> {
    const made = await run(gm, createItem, {
      sku: code('OUT'),
      name: 'Cable taken out',
      category: 'cable',
      hsn: '8544',
      unit: 'metre',
      specs: {},
    });
    await run(gm, archiveItem, { itemId: made.id });
    return made.id;
  }

  it('is denied without catalogue.write, and for a request of one company', async () => {
    const itemId = await takenOut();
    const caller = await createTestPrincipal('tele_caller_cc', [1]);
    await expect(run(caller, restoreItem, { itemId })).rejects.toMatchObject({ code: 'forbidden' });
    const one = await createTestPrincipal('general_manager', [1]);
    await expect(run(one, restoreItem, { itemId })).rejects.toMatchObject({
      code: 'forbidden',
      details: { reason: 'catalogue_needs_all_companies' },
    });
  });

  it('is refused to an item no undo took out of sale, in an import or outside one', async () => {
    const itemId = await takenOut();
    for (const attempt of [
      () => run(gm, restoreItem, { itemId }),
      () => run(gm, asImportRow, { itemId }),
    ]) {
      await expect(attempt()).rejects.toMatchObject({
        code: 'not_found',
        details: { reason: 'catalogue_item_missing' },
      });
    }
    const [row] = await asMigrator(
      (m) =>
        m<
          { out: boolean }[]
        >`select archived_at is not null as out from items where id = ${itemId}`,
    );
    expect(row?.out).toBe(true);
  });
});
