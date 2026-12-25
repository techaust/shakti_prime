// What the pages of a purchase order, a vendor, an item's reorder level and an import showed (AGENTS.md §5, "What the page
// showed"), each press held to it by two people on two connections, in both orders: the first
// change still open, then saved or taken back. And what a press does with a mark or a rate that is
// not the writer's own: a preferred mark another vendor holds, and the rates of a draft whose writer
// may not read them. Values are test data.
import { newId, type AsReadChange, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  closeDb,
  createReadyImportFile,
  createTestPrincipal,
  testPhone,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand, executeQuery } from '../../src/command/execute';
import { commitImportJob } from '../../src/commands/imports/commit-job';
import { createImportJob } from '../../src/commands/imports/create-job';
import { mapImportJob } from '../../src/commands/imports/map-job';
import { previewImportJob } from '../../src/commands/imports/preview-job';
import {
  cancelPurchaseOrder,
  createPurchaseOrder,
  updatePurchaseOrder,
} from '../../src/commands/procurement/orders';
import { setReorderRule } from '../../src/commands/procurement/reorder';
import { setItemVendor, setVendorContacts } from '../../src/commands/procurement/vendor-links';
import { archiveVendor, createVendor, updateVendor } from '../../src/commands/procurement/vendors';
import { getImportJob } from '../../src/queries/imports/import-queries';
import { getPurchaseOrder, listReorderRules } from '../../src/queries/procurement/order-queries';
import { getItemVendorFacts, getVendor } from '../../src/queries/procurement/vendor-queries';
import { readBefore, toldOf } from '../as-read-press';
import { heldCommand, meets } from '../held-command';
import { stockFixture, type StockFixture } from '../stock/stock-fixture';

const tag = testTag(6).toUpperCase();
let seq = 0;
const next = () => String((seq += 1));

let f: StockFixture;
let mine: Principal;
let theirs: Principal;
/** Writes orders and may not read supplier rates. */
let withoutRates: Principal;
let importer: Principal;
let otherImporter: Principal;
let meter: string;
const vendors: string[] = [];

type Page = Parameters<typeof executeQuery<Record<string, unknown>>>[2];

/** Runs a command as its page's action does, with the input as it comes. */
const press = (
  who: Principal,
  command: AnyCommand,
  input: unknown,
  idempotencyKey?: string,
): Promise<Record<string, unknown>> =>
  executeCommand(
    who,
    {},
    command as Parameters<typeof executeCommand>[2],
    input as never,
    idempotencyKey === undefined ? {} : { idempotencyKey },
  ) as Promise<Record<string, unknown>>;

/** The change a refused press was told of. */
function whatWasTold(change: AsReadChange | undefined): AsReadChange {
  if (change === undefined) throw new Error('the press was not told of a change');
  return change;
}

/** A record without some of its fields. */
const without = (record: object, ...fields: string[]) =>
  Object.fromEntries(Object.entries(record).filter(([field]) => !fields.includes(field)));

const read = (who: Principal, page: Page) => executeQuery(who, {}, page);

async function vendor(what: string): Promise<string> {
  const { id } = await press(mine, createVendor, { name: `Seen ${tag} ${what} ${next()}` });
  vendors.push(String(id));
  return String(id);
}

const orderPage =
  (purchaseOrderId: string): Page =>
  async (ctx) => {
    const order = await getPurchaseOrder(ctx, { purchaseOrderId });
    return {
      deliverToWarehouseId: order.deliverToWarehouseId,
      expectedAt: order.expectedAt,
      notes: order.notes,
      lines: order.lines.map((l) => ({
        itemId: l.itemId,
        qty: l.qty,
        ...('unitRate' in l ? { unitRate: l.unitRate } : {}),
      })),
    };
  };

const draftOf = async (vendorId: string, who = mine) =>
  String(
    (
      await press(who, createPurchaseOrder, {
        entityId: 1,
        vendorId,
        deliverToWarehouseId: f.hub,
        lines: [
          { itemId: f.cable, qty: '10', rate: '100' },
          { itemId: meter, qty: '2', rate: '900.5' },
        ],
      })
    ).id,
  );

const itemPage =
  (vendorId: string, itemId: string): Page =>
  (ctx) =>
    getItemVendorFacts(ctx, { vendorId, itemId });

const importPage =
  (jobId: string): Page =>
  async (ctx) => {
    const job = await getImportJob(ctx, { entityId: 1, jobId });
    return { readyRows: job.validRows - job.committedRows, mapping: job.mapping };
  };

const MAPPING = {
  columns: { contactName: 'Name', phone: 'Mobile', village: 'Village' },
  defaults: { pipelineKey: 'farmer_pumps', accountType: 'farm', siteType: 'borewell' },
};
const BARE = { ...MAPPING, columns: { contactName: 'Name', phone: 'Mobile' } };

async function checkedImport(): Promise<string> {
  const job = await press(importer, createImportJob, {
    entityId: 1,
    kind: 'leads',
    fileId: await createReadyImportFile(1, importer.id, { name: 'seen.csv', size: 40 }),
    format: 'csv',
    columns: ['Name', 'Mobile', 'Village'],
    rows: [1, 2].map(() => [`Asha ${tag} ${next()}`, testPhone(), 'Bassi']),
  });
  const jobId = String(job.id);
  await press(importer, mapImportJob, {
    entityId: 1,
    jobId,
    mapping: MAPPING,
    seen: { mapping: job.mapping },
  });
  await press(importer, previewImportJob, { entityId: 1, jobId });
  return jobId;
}

/** Everything a refused press may not add to: the record, its events, its trail and the numbers. */
async function everything(ids: readonly string[]) {
  const all = [...ids];
  return asMigrator(async (m) => ({
    orders: await m`select * from purchase_orders where id = any(${all}::uuid[]) order by id`,
    lines: await m`select l.*, r.unit_rate, r.amount from po_lines l
                     left join po_line_rates r on r.po_line_id = l.id
                    where l.po_id = any(${all}::uuid[]) order by l.id`,
    vendors: await m`select * from vendors where id = any(${all}::uuid[]) order by id`,
    people:
      await m`select * from vendor_contacts where vendor_id = any(${all}::uuid[]) order by id`,
    links: await m`select * from item_vendors
                    where vendor_id = any(${all}::uuid[]) or item_id = any(${all}::uuid[]) order by id`,
    rules: await m`select * from reorder_rules where item_id = any(${all}::uuid[]) order by id`,
    imports: await m`select * from import_jobs where id = any(${all}::uuid[]) order by id`,
    rows: await m`select * from import_rows where job_id = any(${all}::uuid[]) order by job_id, row_no`,
    events: await m`select id from outbox_events where aggregate_id = any(${all}) order by id`,
    trail: await m`select id from audit_logs
                    where outcome = 'ok' and (aggregate_id = any(${all})
                      or input_json ->> 'purchaseOrderId' = any(${all}) or input_json ->> 'jobId' = any(${all}))
                    order by id`,
    numbers: await m`select * from document_sequences where entity_id = 1 order by 1, 2, 3`,
  }));
}

beforeAll(async () => {
  mine = await createTestPrincipal('inventory_manager');
  theirs = await createTestPrincipal('inventory_manager');
  withoutRates = await createTestPrincipal('inventory_manager', [1], {
    permissions: mine.permissions.filter((g) => g.key !== 'procurement.rate.read'),
  });
  importer = await createTestPrincipal('general_manager', [1]);
  otherImporter = await createTestPrincipal('general_manager', [1]);
  f = await stockFixture(mine.id);
  meter = newId();
  await asMigrator(async (m) => {
    await m`insert into items (id, sku, name, category, hsn, unit, purchase_unit,
                               purchase_unit_factor, is_active)
      values (${meter}, ${`SEEN-${tag}`}, ${`Seen cable coil ${tag}`}, 'cable', '8544', 'metre',
              'nos', 100, true)`;
    await m`insert into tax_rates (id, item_id, rate_pct, effective_from) values
      (${newId()}, ${f.cable}, 18, '2020-01-01'), (${newId()}, ${meter}, 18, '2020-01-01')`;
  });
});
afterAll(async () => {
  await asMigrator(
    (m) => m`update items set archived_at = coalesce(archived_at, now()), is_active = false
               where id = any(${[f.cable, f.pump, meter]}::uuid[])`,
  );
  await closeDb();
});

/** One command of a page: what it shows, and the press of two people on it. */
interface Pressed {
  ids: string[];
  page: Page;
  people: readonly [Principal, Principal];
  command: AnyCommand;
  /** The input of either's press, made from the page they read. */
  input: (who: 'mine' | 'theirs', seen: Record<string, unknown>) => unknown;
  /** What the second to press is told is another now. */
  changed: (first: 'mine' | 'theirs') => string[];
  /** The press of the page as it was told, where the record still takes one. */
  over?: boolean;
}

/** The reorder level of an item nobody else uses, first with the rules given. */
async function levelOf(rules: readonly { level: string; qty: string }[]): Promise<Pressed> {
  const itemId = newId();
  await asMigrator(
    (m) => m`insert into items (id, sku, name, category, hsn, unit, is_active) values
      (${itemId}, ${`SEEN-${tag}-${next()}`}, ${`Seen wire ${tag}`}, 'cable', '8544', 'metre', true)`,
  );
  const key = { entityId: 1, itemId, warehouseId: f.hub };
  const none = { reorderLevel: null, reorderQty: null };
  for (const { level, qty } of rules)
    await press(mine, setReorderRule, { ...key, reorderLevel: level, reorderQty: qty, seen: none });
  return {
    ids: [itemId],
    page: async (ctx) => {
      const [rule] = await listReorderRules(ctx, { entityId: 1, itemId });
      return rule === undefined
        ? none
        : { reorderLevel: rule.reorderLevel, reorderQty: rule.reorderQty };
    },
    people: [mine, theirs],
    command: setReorderRule,
    input: (who, seen) => ({
      ...key,
      reorderLevel: who === 'mine' ? '10' : '20',
      reorderQty: who === 'mine' ? '100' : '200',
      seen,
    }),
    changed: () => ['reorderLevel', 'reorderQty'],
  };
}

const cases: Readonly<Record<string, () => Promise<Pressed>>> = {
  'procurement.po.update': async () => {
    const id = await draftOf(await vendor('order'));
    return {
      ids: [id],
      page: orderPage(id),
      people: [mine, theirs],
      command: updatePurchaseOrder,
      input: (who, seen) =>
        who === 'mine'
          ? { purchaseOrderId: id, notes: 'Deliver before noon', seen }
          : { purchaseOrderId: id, lines: [{ itemId: f.cable, qty: '60', rate: '88' }], seen },
      changed: (first) => (first === 'mine' ? ['notes'] : ['lines']),
    };
  },
  'procurement.po.cancel': async () => {
    const id = await draftOf(await vendor('cancelled order'));
    return {
      ids: [id],
      page: async (ctx) => ({
        state: (await getPurchaseOrder(ctx, { purchaseOrderId: id })).state,
      }),
      people: [mine, theirs],
      command: cancelPurchaseOrder,
      input: (who, seen) => ({ purchaseOrderId: id, reason: `Drafted twice, ${who}`, seen }),
      changed: () => ['state'],
      over: true,
    };
  },
  'procurement.vendor.update': async () => {
    const id = await vendor('edited');
    return {
      ids: [id],
      page: async (ctx) => {
        const sheet = await getVendor(ctx, { vendorId: id });
        return without(sheet.vendor, 'id', 'isActive', 'updatedAt');
      },
      people: [mine, theirs],
      command: updateVendor,
      input: (who, seen) => ({
        vendorId: id,
        ...seen,
        ...(who === 'mine' ? { notes: 'Delivers on Mondays' } : { leadTimeDays: 9 }),
        seen,
      }),
      changed: (first) => (first === 'mine' ? ['notes'] : ['leadTimeDays']),
    };
  },
  'procurement.vendor.contact.set': async () => {
    const id = await vendor('people');
    return {
      ids: [id],
      page: async (ctx) => ({
        contacts: (await getVendor(ctx, { vendorId: id })).contacts.map(
          ({ name, role, phone, email }) => ({ name, role, phone, email }),
        ),
      }),
      people: [mine, theirs],
      command: setVendorContacts,
      input: (who, seen) => ({
        vendorId: id,
        contacts: [...(seen.contacts as object[]), { name: who === 'mine' ? 'Ravi' : 'Meena' }],
        seen,
      }),
      changed: () => ['contacts'],
    };
  },
  // Two vendors nobody has marked yet: the one link a lock could hold does not exist.
  'procurement.item_vendor.set': async () => {
    const [a, b] = [await vendor('first mark'), await vendor('second mark')];
    const itemId = newId();
    await asMigrator(
      (m) => m`insert into items (id, sku, name, category, hsn, unit, is_active) values
        (${itemId}, ${`SEEN-${tag}-${next()}`}, ${`Seen lug ${tag}`}, 'cable', '8544', 'nos', true)`,
    );
    return {
      ids: [a, b, itemId],
      // The two sheets show the same of the item: no link, and nobody preferred.
      page: itemPage(a, itemId),
      people: [mine, theirs],
      command: setItemVendor,
      input: (who, seen) => ({
        vendorId: who === 'mine' ? a : b,
        itemId,
        isPreferred: true,
        seen: { ...seen, supplies: false, vendorItemCode: null, isPreferred: false },
      }),
      changed: () => ['preferredVendor'],
    };
  },
  // The first rule of a hub, which has no row to wait for, and one that stands.
  'procurement.reorder_rule.set': () => levelOf([]),
  'procurement.reorder_rule.set (one that stands)': () => levelOf([{ level: '5', qty: '50' }]),
  'imports.job.map': async () => {
    const jobId = await checkedImport();
    return {
      ids: [jobId],
      page: async (ctx) => ({ mapping: (await importPage(jobId)(ctx)).mapping }),
      people: [importer, otherImporter],
      command: mapImportJob,
      input: (who, seen) => ({
        entityId: 1,
        jobId,
        mapping:
          who === 'mine'
            ? BARE
            : { ...MAPPING, columns: { contactName: 'Village', phone: 'Mobile' } },
        seen,
      }),
      changed: () => ['mapping'],
    };
  },
};

describe('two people on the page of one record', () => {
  for (const [name, make] of Object.entries(cases)) {
    for (const first of ['mine', 'theirs'] as const) {
      const second = first === 'mine' ? 'theirs' : 'mine';

      it(`${name}: ${second} waits for ${first} and is told, and the refused press writes nothing`, async () => {
        const { ids, page, people, command, input, changed, over } = await make();
        const by = { mine: people[0], theirs: people[1] };
        const seen = { mine: await read(by.mine, page), theirs: await read(by.theirs, page) };
        const held = await heldCommand(by[first], command, input(first, seen[first]));
        let stood: unknown;
        const met = await meets(
          {
            ...held,
            commit: async () => {
              const answer = await held.commit();
              stood = await everything(ids);
              return answer;
            },
          },
          () => toldOf(press(by[second], command, input(second, seen[second]))),
        );
        expect(met).toMatchObject({ waited: true, refused: undefined });
        const told = whatWasTold(met.other);
        expect(told.changed).toEqual(changed(first));
        expect(told.by).toMatchObject({ kind: 'person' });
        expect(await everything(ids)).toEqual(stood);

        // Read again as told, the same press goes through: nothing typed was lost.
        if (over !== true) {
          await press(by[second], command, input(second, told.now));
          expect(await everything(ids)).not.toEqual(stood);
        }
      });

      it(`${name}: ${second} waits for ${first}, whose change is taken back, and goes through`, async () => {
        const { page, people, command, input } = await make();
        const by = { mine: people[0], theirs: people[1] };
        const seen = await read(by[second], page);
        const held = await heldCommand(by[first], command, input(first, seen));
        const met = await meets(held, () => press(by[second], command, input(second, seen)), {
          takenBack: true,
        });
        expect(met).toMatchObject({ waited: true, refused: undefined });
        expect(met.other).toBeDefined();
      });
    }

    it(`${name}: a press sent again because its answer was lost is answered as before`, async () => {
      const { ids, page, people, command, input, over } = await make();
      const [me, colleague] = people;
      const sent = input('mine', await read(me, page));
      const key = newId();
      const answer = await press(me, command, sent, key);
      if (over !== true)
        await press(colleague, command, input('theirs', await read(colleague, page)));
      const stood = await everything(ids);
      expect(await press(me, command, sent, key)).toEqual(answer);
      expect(await everything(ids)).toEqual(stood);
    });

    it(`${name}: a page that sends nothing of what it showed is not run`, async () => {
      const { ids, page, people, command, input } = await make();
      const bare = without(input('mine', await read(people[0], page)) as object, 'seen');
      if (['procurement.vendor.update', 'procurement.vendor.contact.set'].includes(name)) {
        // An import adds and takes back without a page.
        expect(command.input.safeParse(bare).success).toBe(true);
        return;
      }
      const stood = await everything(ids);
      await expect(press(people[0], command, bare)).rejects.toMatchObject({
        details: { reason: 'conflict' },
      });
      expect(await everything(ids)).toEqual(stood);
    });
  }
});

describe('imports.job.commit: the check that was read', () => {
  const add = (who: Principal, jobId: string, seen: unknown, key?: string) =>
    press(who, commitImportJob, { entityId: 1, jobId, seen }, key);
  const rematched = async (jobId: string) => {
    const { mapping } = await read(otherImporter, importPage(jobId));
    await press(otherImporter, mapImportJob, {
      entityId: 1,
      jobId,
      mapping: BARE,
      seen: { mapping },
    });
  };

  it('a check run again meanwhile is waited for and told, and nothing goes in', async () => {
    const jobId = await checkedImport();
    const seen = await read(importer, importPage(jobId));
    await rematched(jobId);
    const held = await heldCommand(otherImporter, previewImportJob, { entityId: 1, jobId });
    let stood: unknown;
    const met = await meets(
      {
        ...held,
        commit: async () => {
          const answer = await held.commit();
          stood = await everything([jobId]);
          return answer;
        },
      },
      () => toldOf(add(importer, jobId, seen)),
    );
    expect(met).toMatchObject({ waited: true, refused: undefined });
    const told = whatWasTold(met.other);
    expect(told).toMatchObject({ changed: ['mapping'], by: { kind: 'person' } });
    expect(await everything([jobId])).toEqual(stood);
    expect(await add(importer, jobId, told.now)).toMatchObject({ state: 'committing' });
  });

  it('a new match taken back leaves the rows as they were read', async () => {
    const jobId = await checkedImport();
    const seen = await read(importer, importPage(jobId));
    const held = await heldCommand(otherImporter, mapImportJob, {
      entityId: 1,
      jobId,
      mapping: BARE,
      seen: { mapping: seen.mapping },
    });
    const met = await meets(held, () => add(importer, jobId, seen), { takenBack: true });
    expect(met).toMatchObject({ waited: true, other: { state: 'committing' } });
  });

  it('two who add the same check at once add it once, and a lost answer is given again', async () => {
    const jobId = await checkedImport();
    const seen = await read(importer, importPage(jobId));
    const key = newId();
    const held = await heldCommand(importer, commitImportJob, { entityId: 1, jobId, seen });
    const met = await meets(held, () => add(otherImporter, jobId, seen, key));
    expect(met).toMatchObject({ waited: true, other: { state: 'committing' } });
    const stood = await everything([jobId]);
    expect(await add(otherImporter, jobId, seen, key)).toEqual(met.other);
    expect(await everything([jobId])).toEqual(stood);
  });

  it('columns are not matched again once a colleague has started to add the rows', async () => {
    const jobId = await checkedImport();
    const seen = await read(importer, importPage(jobId));
    const held = await heldCommand(importer, commitImportJob, { entityId: 1, jobId, seen });
    const met = await meets(held, () =>
      press(otherImporter, mapImportJob, {
        entityId: 1,
        jobId,
        mapping: BARE,
        seen: { mapping: seen.mapping },
      }),
    );
    expect(met).toMatchObject({ waited: true, refused: 'import_job_state' });
  });

  it('a press without the check it showed is not run', async () => {
    const jobId = await checkedImport();
    await expect(press(importer, commitImportJob, { entityId: 1, jobId })).rejects.toMatchObject({
      details: { reason: 'conflict' },
    });
  });
});

describe('the preferred vendor of an item', () => {
  let itemId: string;
  let own: string;
  let holder: string;
  let third: string;
  const mark = (who: Principal, vendorId: string, seen: unknown, isPreferred = true) =>
    press(who, setItemVendor, { vendorId, itemId, isPreferred, seen });
  const facts = (who: Principal, vendorId: string) => read(who, itemPage(vendorId, itemId));
  const preferred = async () =>
    (
      await asMigrator(
        (m) => m<{ vendor_id: string }[]>`
          select vendor_id from item_vendors where item_id = ${itemId} and is_preferred`,
      )
    ).map((row) => row.vendor_id);

  beforeAll(async () => {
    itemId = newId();
    await asMigrator(
      (m) => m`insert into items (id, sku, name, category, hsn, unit, is_active) values
        (${itemId}, ${`SEEN-${tag}-MARK`}, ${`Seen gland ${tag}`}, 'cable', '8544', 'nos', true)`,
    );
    [own, holder, third] = [await vendor('own'), await vendor('holder'), await vendor('third')];
    await mark(theirs, holder, await facts(theirs, holder));
  });

  it('the page says who has the mark, and one moved meanwhile is told by name', async () => {
    const seen = await readBefore(mine, itemPage(own, itemId), {
      by: theirs,
      command: setItemVendor,
      input: { vendorId: third, itemId, isPreferred: true, seen: await facts(theirs, third) },
    });
    expect(seen).toMatchObject({ supplies: false, preferredVendor: { id: holder } });
    const stood = await everything([itemId, own, holder, third]);
    const told = await toldOf(mark(mine, own, seen));
    expect(told).toMatchObject({
      changed: ['preferredVendor'],
      by: { kind: 'person', name: 'test inventory_manager' },
      now: { preferredVendor: { id: third } },
    });
    expect(await everything([itemId, own, holder, third])).toEqual(stood);
    expect(await preferred()).toEqual([third]);

    await mark(mine, own, told.now);
    expect(await preferred()).toEqual([own]);
  });

  it('a press that takes no mark is not refused for one that moved', async () => {
    const seen = await facts(mine, own);
    await mark(theirs, holder, await facts(theirs, holder));
    // Its own mark went with it, so what the page showed of this vendor is no longer so.
    expect(await toldOf(mark(mine, own, seen, false))).toMatchObject({ changed: ['isPreferred'] });
    const other = await facts(mine, third);
    await mark(theirs, own, await facts(theirs, own));
    expect(await mark(mine, third, other, false)).toMatchObject({ link: { isPreferred: false } });
    expect(await preferred()).toEqual([own]);
  });

  it('a mark whose vendor is off the list since is told, by nobody', async () => {
    const seen = await facts(mine, third);
    expect(seen).toMatchObject({ preferredVendor: { id: own } });
    await press(theirs, setItemVendor, {
      vendorId: own,
      itemId,
      supplies: false,
      seen: await facts(theirs, own),
    });
    expect(await toldOf(mark(mine, third, seen))).toMatchObject({
      changed: ['preferredVendor'],
      by: null,
      now: { preferredVendor: null },
    });
  });

  it('a page that does not say who has the mark cannot take it', async () => {
    const older = without(await facts(mine, third), 'preferredVendor');
    await expect(mark(mine, third, older)).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'conflict' },
    });
  });

  it('an item only a quote names is not added over a code or a mark given meanwhile', async () => {
    const vendorId = await vendor('quoted');
    const shown = { supplies: false, vendorItemCode: null, isPreferred: false };
    const code = { vendorId, itemId, vendorItemCode: 'Q-7', isPreferred: true };
    const held = await heldCommand(theirs, setItemVendor, {
      ...code,
      seen: await facts(theirs, vendorId),
    });
    const met = await meets(held, () =>
      toldOf(press(mine, setItemVendor, { vendorId, itemId, seen: shown })),
    );
    expect(met).toMatchObject({ waited: true, refused: undefined });
    expect(met.other).toMatchObject({
      changed: ['supplies', 'vendorItemCode', 'isPreferred'],
      now: { supplies: true, vendorItemCode: 'Q-7', isPreferred: true },
      by: { kind: 'person' },
    });
    const [link] = await asMigrator(
      (m) => m`select vendor_item_code, is_preferred from item_vendors
                where vendor_id = ${vendorId} and item_id = ${itemId}`,
    );
    expect(link).toEqual({ vendor_item_code: 'Q-7', is_preferred: true });
  });

  it('the facts are for whoever may change them', async () => {
    const teller = await createTestPrincipal('tele_caller_cc', [1]);
    await expect(facts(teller, own)).rejects.toMatchObject({ code: 'forbidden' });
    await press(theirs, archiveVendor, { vendorId: holder });
    expect(await facts(mine, holder)).toMatchObject({ supplies: true });
  });
});

describe('the rates of a draft whose writer may not read them', () => {
  const ratesOf = (id: string) =>
    asMigrator(
      (m) => m<
        { item: string; at: number; qty: string; rate: string | null; amount: string | null }[]
      >`
        select l.item_id as item, l.line_no as at, l.qty::text, r.unit_rate::text as rate,
               r.amount::text as amount
          from po_lines l left join po_line_rates r on r.po_line_id = l.id
         where l.po_id = ${id} order by l.line_no`,
    );
  const trailOf = (id: string) =>
    asMigrator(
      (m) => m<Record<string, unknown>[]>`
        select input_json, before_json, after_json from audit_logs
         where command = 'procurement.po.update' and outcome = 'ok'
           and actor_principal_id = ${withoutRates.id}
           and input_json ->> 'purchaseOrderId' = ${id} order by id`,
    );
  const save = async (id: string, lines: object[]) =>
    press(withoutRates, updatePurchaseOrder, {
      purchaseOrderId: id,
      lines,
      seen: await read(withoutRates, orderPage(id)),
    });

  it('keeps the rate of each line whose item stays, for its new quantity and place', async () => {
    const id = await draftOf(await vendor('kept rates'));
    const answer = await save(id, [
      { itemId: f.pump, qty: '1' },
      { itemId: meter, qty: '3' },
      { itemId: f.cable, qty: '10' },
    ]);
    expect(await ratesOf(id)).toEqual([
      { item: f.pump, at: 1, qty: '1.000', rate: null, amount: null },
      { item: meter, at: 2, qty: '3.000', rate: '900.5000', amount: '2701.50' },
      { item: f.cable, at: 3, qty: '10.000', rate: '100.0000', amount: '1000.00' },
    ]);
    // The trail says that rates were kept, not which nor how much; the writer is told nothing.
    const trail = await trailOf(id);
    expect(trail).toMatchObject([{ after_json: { poRatesKept: true, lineCount: 3 } }]);
    expect(JSON.stringify(trail)).not.toMatch(/900|unitRate|amount|poRatesChanged/);
    expect(Object.keys(answer).sort()).toEqual(['entityId', 'id', 'poNo', 'state']);
    expect(JSON.stringify(await read(withoutRates, orderPage(id)))).not.toMatch(/rate|amount/i);
  });

  it('a line taken out loses its rate for good, and a draft without rates says nothing', async () => {
    const id = await draftOf(await vendor('lost rates'));
    await save(id, [{ itemId: f.pump, qty: '1' }]);
    await save(id, [{ itemId: f.cable, qty: '10' }]);
    expect(await ratesOf(id)).toEqual([
      { item: f.cable, at: 1, qty: '10.000', rate: null, amount: null },
    ]);
    const trail = await trailOf(id);
    expect(trail).toHaveLength(2);
    for (const row of trail) expect(row.after_json).not.toHaveProperty('poRatesKept');
  });

  it('a rate for another pack is not kept', async () => {
    const id = await draftOf(await vendor('another pack'));
    await asMigrator((m) => m`update items set purchase_unit_factor = 200 where id = ${meter}`);
    try {
      await save(id, [
        { itemId: f.cable, qty: '10' },
        { itemId: meter, qty: '2' },
      ]);
    } finally {
      await asMigrator((m) => m`update items set purchase_unit_factor = 100 where id = ${meter}`);
    }
    expect((await ratesOf(id)).map((l) => l.rate)).toEqual(['100.0000', null]);
  });

  it('a rate a colleague gives meanwhile is kept as they gave it, and not told', async () => {
    const id = await draftOf(await vendor('new rate'));
    const seen = await read(withoutRates, orderPage(id));
    const held = await heldCommand(theirs, updatePurchaseOrder, {
      purchaseOrderId: id,
      lines: [
        { itemId: f.cable, qty: '10', rate: '77' },
        { itemId: meter, qty: '2', rate: '900.5' },
      ],
      seen: await read(theirs, orderPage(id)),
    });
    const met = await meets(held, () =>
      press(withoutRates, updatePurchaseOrder, {
        purchaseOrderId: id,
        lines: [
          { itemId: f.cable, qty: '12' },
          { itemId: meter, qty: '2' },
        ],
        seen,
      }),
    );
    expect(met).toMatchObject({ waited: true, refused: undefined });
    expect((await ratesOf(id)).map((l) => [l.rate, l.amount])).toEqual([
      ['77.0000', '924.00'],
      ['900.5000', '1801.00'],
    ]);
  });

  it('a rate typed by somebody who may not read rates is refused, and nothing changes', async () => {
    const id = await draftOf(await vendor('typed rate'));
    const stood = await everything([id]);
    await expect(save(id, [{ itemId: f.cable, qty: '10', rate: '1' }])).rejects.toMatchObject({
      details: { reason: 'procurement_rate_required' },
    });
    expect(await everything([id])).toEqual(stood);
  });
});
