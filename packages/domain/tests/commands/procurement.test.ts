// U1 vendors and supplier quotes (docs/03-roadmap-appendix/phase3.md §6.3): the seven procurement
// commands and the three reads on real Postgres. Vendors are shared by the group and the suites
// never clean them, so every name and GSTIN this file writes carries the run's tag.
import { newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  testGstin,
  testTag,
  withoutIds,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit, memoryAuditSink } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand } from '../../src/command/execute';
import { runCommand } from '../../src/command/run-command';
import { setItemVendor, setVendorContacts } from '../../src/commands/procurement/vendor-links';
import { recordVendorQuote, withdrawVendorQuote } from '../../src/commands/procurement/quotes';
import { archiveVendor, createVendor, updateVendor } from '../../src/commands/procurement/vendors';
import { databaseOutboxSink as outbox, memoryOutboxSink } from '../../src/outbox/sink';
import {
  findVendorsNamed,
  readQuoteComparison,
  getVendor,
  listVendors,
} from '../../src/queries/procurement/vendor-queries';
import { expectHeldToPage } from '../held-to-page';

const tag = testTag(6).toUpperCase();
let seq = 0;
const vendorName = (what: string) => `Procurement test ${tag} ${what} ${String((seq += 1))}`;
/** A GSTIN of state 08 and its PAN, never one another test or an earlier run holds. */
const gstin = () => testGstin('08');

let manager: Principal; // Inventory Manager acting in every company
let managerOne: Principal; // Inventory Manager of company 1 only
let executive: Principal;
let itemA: string;
let itemB: string;
let archivedItem: string;

const day = (offset: number) => {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000 + offset * 86400 * 1000);
  return d.toISOString().slice(0, 10);
};

beforeAll(async () => {
  manager = await createTestPrincipal('inventory_manager');
  managerOne = await createTestPrincipal('inventory_manager', [1]);
  executive = await createTestPrincipal('executive');
  itemA = newId();
  itemB = newId();
  archivedItem = newId();
  await asMigrator(
    (m) => m`insert into items (id, sku, name, category, hsn, unit, archived_at, is_active) values
      (${itemA}, ${`T-${tag}-CBL-A`}, ${`Procurement cable A ${tag}`}, 'cable', '8544', 'metre', null, true),
      (${itemB}, ${`T-${tag}-CBL-B`}, ${`Procurement cable B ${tag}`}, 'cable', '8544', 'metre', null, true),
      (${archivedItem}, ${`T-${tag}-CBL-X`}, ${`Procurement cable X ${tag}`}, 'cable', '8544', 'metre', now(), false)`,
  );
});
afterAll(async () => {
  // The suites never delete items, and lists of the whole catalogue read a page of them: this
  // file's items leave the catalogue when it ends, so they never crowd another suite's page.
  await asMigrator(
    (m) => m`update items set archived_at = coalesce(archived_at, now()), is_active = false
               where id in (${itemA}, ${itemB})`,
  );
  await closeDb();
});

function run<T = Record<string, unknown>>(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

interface VendorOut {
  id: string;
  name: string;
  gstin: string | null;
  stateCode: string | null;
  pan: string | null;
  isActive: boolean;
}
interface QuoteOut {
  id: string;
  rate: string;
  status: string;
  entityId: number | null;
  withdrawnAt: string | null;
}

const NO_PO_WRITE = [
  'general_manager',
  'store_manager',
  'accounts',
  'tele_caller_cc',
  'tele_caller_lc',
  'project_manager',
  'agent:sizing',
  'agent:chief',
] as const;

describe('findVendorsNamed', () => {
  const named = (who: Principal, name: string) =>
    asPrincipal(who, (context) => findVendorsNamed(context, { name }));

  it('answers the active vendors of a name however it is typed, with what tells them apart', async () => {
    const name = vendorName('Twin');
    const ids = gstin();
    const registered = await run<VendorOut>(manager, createVendor, {
      name,
      gstin: ids.gstin,
      address: { city: 'Sikar' },
    });
    const plain = await run<VendorOut>(manager, createVendor, { name: `${name.toUpperCase()}.` });
    const archived = await run<VendorOut>(manager, createVendor, { name });
    await run(manager, archiveVendor, { vendorId: archived.id });
    await run(manager, createVendor, { name: `${name} and Sons` });

    // The list is the group's, so a person of one company is told of the same vendors.
    for (const who of [manager, managerOne]) {
      const found = await named(who, ` ${name.toLowerCase().replaceAll(' ', '-')} `);
      expect(found.vendors).toHaveLength(2);
      expect(found.vendors).toEqual(
        expect.arrayContaining([
          { id: registered.id, name, gstin: ids.gstin, city: 'Sikar', archived: false },
          {
            id: plain.id,
            name: `${name.toUpperCase()}.`,
            gstin: null,
            city: null,
            archived: false,
          },
        ]),
      );
    }
    expect(await named(manager, vendorName('nobody'))).toEqual({ vendors: [] });
    // A name with no letter or digit to compare matches nothing, never every such name.
    expect(await named(manager, '...')).toEqual({ vendors: [] });
  });

  it('puts five forward at most', async () => {
    const name = vendorName('Many');
    for (let i = 0; i < 6; i += 1) await run(manager, createVendor, { name });
    expect((await named(manager, name)).vendors).toHaveLength(5);
  });

  it('is refused to whoever reads no vendor', async () => {
    for (const role of ['tele_caller_cc', 'hr_admin'] as const) {
      await expect(named(principalFor(role, [1]), 'Anyone')).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
  });
});

describe('procurement.vendor.create / update / archive', () => {
  it('is denied to every role without procurement.po.write and to every agent', async () => {
    const v = await run<VendorOut>(manager, createVendor, { name: vendorName('denied') });
    for (const role of NO_PO_WRITE) {
      const who = principalFor(role, [1]);
      await expect(run(who, createVendor, { name: vendorName('x') })).rejects.toMatchObject({
        code: 'forbidden',
      });
      await expect(
        run(who, updateVendor, { vendorId: v.id, name: vendorName('x') }),
      ).rejects.toMatchObject({ code: 'forbidden' });
      await expect(run(who, archiveVendor, { vendorId: v.id })).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
  });

  it('adds a vendor for the whole group, audited for no one company, with the state and PAN from its GSTIN', async () => {
    const recorded = memoryAuditSink();
    const emitted = memoryOutboxSink();
    const ids = gstin();
    const v = await asPrincipal(managerOne, (context) =>
      runCommand(
        createVendor,
        { context, audit: recorded, outbox: emitted },
        {
          name: vendorName('new'),
          gstin: ids.gstin.toLowerCase(),
          address: { city: 'Jaipur', pin: '302001' },
          paymentTermsDays: 30,
          leadTimeDays: 7,
        },
      ),
    );
    expect(v).toMatchObject({
      gstin: ids.gstin,
      stateCode: '08',
      pan: ids.pan,
      address: { city: 'Jaipur', pin: '302001' },
      isActive: true,
    });
    expect(recorded.records).toEqual([
      expect.objectContaining({
        command: 'procurement.vendor.create',
        aggregateType: 'vendor',
        aggregateId: v.id,
        entityId: null,
      }),
    ]);
    expect(emitted.records).toEqual([
      expect.objectContaining({
        type: 'procurement.vendor.created',
        entityId: 1,
        aggregateId: v.id,
        payload: { v: 1 },
      }),
    ]);
    // Shared: a store manager acting for another company reads it.
    const seen = await asPrincipal(principalFor('store_manager', [4]), (context) =>
      listVendors(context, { q: v.name }),
    );
    expect(seen.items.map((r) => r.id)).toEqual([v.id]);
  });

  it('refuses a GSTIN already on another vendor, and a PAN or state that is not the GSTIN’s', async () => {
    const ids = gstin();
    await run(manager, createVendor, { name: vendorName('first'), gstin: ids.gstin });
    await expect(
      run(manager, createVendor, { name: vendorName('second'), gstin: ids.gstin }),
    ).rejects.toMatchObject({ code: 'conflict', details: { reason: 'vendor_gstin_taken' } });
    await expect(
      run(manager, createVendor, {
        name: vendorName('bad'),
        gstin: gstin().gstin,
        pan: 'ZZZZZ9999Z',
      }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    await expect(
      run(manager, createVendor, {
        name: vendorName('bad'),
        gstin: gstin().gstin,
        stateCode: '27',
      }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });

  it('edits and archives a vendor; an archived vendor stays readable and takes no change', async () => {
    const v = await run<VendorOut>(manager, createVendor, { name: vendorName('edit') });
    const edited = await run<VendorOut>(manager, updateVendor, {
      vendorId: v.id,
      name: `${v.name} edited`,
      leadTimeDays: 10,
      notes: 'Delivers on Mondays',
    });
    expect(edited).toMatchObject({ name: `${v.name} edited` });
    const archived = await run<VendorOut>(manager, archiveVendor, { vendorId: v.id });
    expect(archived.isActive).toBe(false);
    await expect(run(manager, archiveVendor, { vendorId: v.id })).rejects.toMatchObject({
      details: { reason: 'vendor_archived' },
    });
    await expect(
      run(manager, updateVendor, { vendorId: v.id, name: v.name }),
    ).rejects.toMatchObject({ details: { reason: 'vendor_archived' } });
    const sheet = await asPrincipal(principalFor('general_manager', [2]), (context) =>
      getVendor(context, { vendorId: v.id }),
    );
    expect(sheet.vendor.isActive).toBe(false);
  });

  it('keeps a GSTIN that is left out, an older mistyped one too, and checks one that is given', async () => {
    const good = gstin();
    const mistyped = `${good.gstin.slice(0, 14)}${good.gstin.endsWith('A') ? 'B' : 'A'}`;
    const v = await run<VendorOut>(manager, createVendor, {
      name: vendorName('older'),
      gstin: good.gstin,
    });
    // As recorded before the last character of a GSTIN was checked.
    await asMigrator((m) => m`update vendors set gstin = ${mistyped} where id = ${v.id}`);
    const edited = await run<VendorOut>(manager, updateVendor, {
      vendorId: v.id,
      name: `${v.name} renamed`,
    });
    expect(edited).toMatchObject({
      name: `${v.name} renamed`,
      gstin: mistyped,
      stateCode: '08',
      pan: good.pan,
    });
    await expect(
      run(manager, updateVendor, { vendorId: v.id, name: v.name, gstin: mistyped }),
    ).rejects.toMatchObject({
      code: 'validation_failed',
      details: { issues: [{ path: 'gstin', message: 'gstin_invalid' }] },
    });
    const changed = { vendorId: v.id, name: v.name, gstin: good.gstin };
    expect(await run(manager, updateVendor, changed)).toMatchObject({ gstin: good.gstin });
    // Taken away, it takes its state and its PAN with it.
    expect(await run(manager, updateVendor, { ...changed, gstin: null })).toMatchObject({
      gstin: null,
      stateCode: null,
      pan: null,
    });
  });

  it('answers vendor_missing for a vendor that does not exist', async () => {
    await expect(run(manager, archiveVendor, { vendorId: newId() })).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'vendor_missing' },
    });
  });
});

describe('procurement.vendor.contact.set', () => {
  it('replaces the people as a set, in order, and audits names and roles but no number or email', async () => {
    const v = await run<VendorOut>(manager, createVendor, { name: vendorName('people') });
    await run(manager, setVendorContacts, {
      vendorId: v.id,
      contacts: [{ name: 'Ravi Sharma', phone: '98290 11223', email: 'Ravi@Example.com' }],
    });
    const recorded = memoryAuditSink();
    const out = await asPrincipal(manager, (context) =>
      runCommand(
        setVendorContacts,
        { context, audit: recorded, outbox: memoryOutboxSink() },
        {
          vendorId: v.id,
          contacts: [
            { name: 'Meena Joshi', role: 'Sales', phone: '+91 98290 44556' },
            { name: 'Ravi Sharma', email: 'ravi@example.com' },
          ],
        },
      ),
    );
    expect(out.contacts.map((c) => [c.position, c.name, c.phone, c.email])).toEqual([
      [1, 'Meena Joshi', '+919829044556', null],
      [2, 'Ravi Sharma', null, 'ravi@example.com'],
    ]);
    // Ravi keeps his id with his address, so an order's page that listed him can still send to him.
    const [meena, ravi] = out.contacts;
    const again = await run<typeof out>(manager, setVendorContacts, {
      vendorId: v.id,
      contacts: [
        { name: 'Ravi Sharma', phone: '+919829011223', email: 'ravi@example.com' },
        { name: 'Meena Joshi', role: 'Sales', email: 'meena@example.com' },
      ],
    });
    expect(again.contacts[0]?.id).toBe(ravi?.id);
    expect(again.contacts[1]?.id).not.toBe(meena?.id);
    const [row] = recorded.records;
    expect(row?.before).toEqual({ vendorContacts: ['Ravi Sharma'] });
    expect(row?.after).toEqual({ vendorContacts: ['Meena Joshi (Sales)', 'Ravi Sharma'] });
    const cleared = await run<{ contacts: unknown[] }>(manager, setVendorContacts, {
      vendorId: v.id,
      contacts: [],
    });
    expect(cleared.contacts).toEqual([]);
  });

  it('is denied without procurement.po.write', async () => {
    const v = await run<VendorOut>(manager, createVendor, { name: vendorName('people denied') });
    await expect(
      run(principalFor('general_manager', [1]), setVendorContacts, {
        vendorId: v.id,
        contacts: [],
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('procurement.item_vendor.set', () => {
  it('links an item, keeps one preferred vendor per item, and removes a link', async () => {
    const first = await run<VendorOut>(manager, createVendor, { name: vendorName('supplier one') });
    const second = await run<VendorOut>(manager, createVendor, {
      name: vendorName('supplier two'),
    });
    const one = await run<{ link: { isPreferred: boolean; vendorItemCode: string | null } }>(
      manager,
      setItemVendor,
      { vendorId: first.id, itemId: itemA, vendorItemCode: 'C-4SQ', isPreferred: true },
    );
    expect(one.link).toMatchObject({ isPreferred: true, vendorItemCode: 'C-4SQ' });
    await run(manager, setItemVendor, { vendorId: second.id, itemId: itemA, isPreferred: true });
    const preferred = await asMigrator(
      (m) => m<{ vendor_id: string }[]>`
        select vendor_id from item_vendors where item_id = ${itemA} and is_preferred`,
    );
    expect(preferred.map((r) => r.vendor_id)).toEqual([second.id]);
    const removed = await run<{ link: unknown }>(manager, setItemVendor, {
      vendorId: first.id,
      itemId: itemA,
      supplies: false,
    });
    expect(removed.link).toBeNull();
    await expect(
      run(manager, setItemVendor, { vendorId: first.id, itemId: archivedItem }),
    ).rejects.toMatchObject({ details: { reason: 'catalogue_item_missing' } });
  });

  it('is denied without procurement.po.write', async () => {
    const v = await run<VendorOut>(manager, createVendor, { name: vendorName('link denied') });
    await expect(
      run(principalFor('store_manager', [1]), setItemVendor, { vendorId: v.id, itemId: itemA }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('procurement.quote.record / withdraw', () => {
  let vendor: VendorOut;
  const quote = (over: Record<string, unknown> = {}) => ({
    vendorId: vendor.id,
    itemId: itemA,
    entityId: 1,
    rate: '41.5',
    moq: '500',
    leadTimeDays: 5,
    validFrom: day(-1),
    validUntil: day(30),
    ...over,
  });

  beforeAll(async () => {
    vendor = await run<VendorOut>(manager, createVendor, { name: vendorName('quotes') });
  });

  it('is denied to a reader of rates who writes no purchase order, and to every other role without both', async () => {
    for (const role of [...NO_PO_WRITE]) {
      await expect(run(principalFor(role, [1]), recordVendorQuote, quote())).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
  });

  it('refuses a company outside the request, and a group quote unless the request covers every company', async () => {
    await expect(run(managerOne, recordVendorQuote, quote({ entityId: 2 }))).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      run(managerOne, recordVendorQuote, quote({ entityId: null })),
    ).rejects.toMatchObject({
      code: 'forbidden',
      details: { reason: 'vendor_quote_needs_all_companies' },
    });
  });

  it('records a quote: the rate in the quote only, never in the audit row or the event', async () => {
    const recorded = memoryAuditSink();
    const emitted = memoryOutboxSink();
    const out = await asPrincipal(managerOne, (context) =>
      runCommand(
        recordVendorQuote,
        { context, audit: recorded, outbox: emitted },
        quote({ rate: '1234.5678' }),
      ),
    );
    expect(out).toMatchObject({ rate: '1234.5678', moq: '500.000', status: 'live', entityId: 1 });
    const trail = withoutIds([recorded.records, emitted.records]);
    expect(trail).not.toContain('1234');
    expect(recorded.records).toEqual([
      expect.objectContaining({
        command: 'procurement.quote.record',
        aggregateType: 'vendor_quote',
        entityId: 1,
        after: {
          vendorId: vendor.id,
          itemId: itemA,
          quoteValidFrom: day(-1),
          quoteValidUntil: day(30),
        },
      }),
    ]);
    expect(emitted.records).toEqual([
      expect.objectContaining({
        type: 'procurement.quote.recorded',
        entityId: 1,
        payload: { vendorId: vendor.id, itemId: itemA, forGroup: false, v: 1 },
      }),
    ]);
  });

  it('a refused or failed record keeps no rate in its audit row', async () => {
    const accounts = await createTestPrincipal('accounts', [1]);
    const requestId = newId();
    await expect(
      executeCommand(accounts, { requestId }, recordVendorQuote, quote({ rate: '9876.5432' })),
    ).rejects.toMatchObject({ code: 'forbidden' });
    const failedId = newId();
    await expect(
      executeCommand(
        managerOne,
        { requestId: failedId },
        recordVendorQuote,
        quote({ rate: '9876.5432', validFrom: day(-30), validUntil: day(-1) }),
      ),
    ).rejects.toMatchObject({ details: { reason: 'vendor_quote_ended' } });
    const rows = await asMigrator(
      (m) => m<{ outcome: string; input: unknown }[]>`
        select outcome, input_json as input from audit_logs
         where request_id in (${requestId}, ${failedId}) order by outcome`,
    );
    expect(rows.map((r) => r.outcome)).toEqual(['denied', 'failed']);
    expect(withoutIds(rows)).not.toContain('9876');
  });

  it('records a group quote acting for every company', async () => {
    for (const who of [manager, executive]) {
      const out = await run<QuoteOut>(who, recordVendorQuote, quote({ entityId: null }));
      expect(out.entityId).toBeNull();
    }
  });

  it('refuses a quote that has already ended, an archived item and a missing quote document', async () => {
    await expect(
      run(managerOne, recordVendorQuote, quote({ validFrom: day(-30), validUntil: day(-1) })),
    ).rejects.toMatchObject({ details: { reason: 'vendor_quote_ended' } });
    await expect(
      run(managerOne, recordVendorQuote, quote({ itemId: archivedItem })),
    ).rejects.toMatchObject({ details: { reason: 'catalogue_item_missing' } });
    await expect(
      run(managerOne, recordVendorQuote, quote({ fileId: newId() })),
    ).rejects.toMatchObject({ details: { reason: 'vendor_quote_file_missing' } });
  });

  it('takes a ready quote document of the company, and refuses another purpose or company', async () => {
    const file = (purpose: string, entityId: number) => {
      const id = newId();
      return asMigrator(
        (
          m,
        ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
          values (${id}, ${entityId}, ${purpose}, 'test', ${`test/${id}`}, 'quote.pdf', 'application/pdf', 1, ${'a'.repeat(64)}, 'ready', ${managerOne.id})`,
      ).then(() => id);
    };
    const good = await file('vendor_quote', 1);
    const out = await run<QuoteOut & { fileId: string }>(
      managerOne,
      recordVendorQuote,
      quote({ fileId: good }),
    );
    expect(out.fileId).toBe(good);
    const otherCompany = await file('vendor_quote', 2);
    await expect(
      run(manager, recordVendorQuote, quote({ fileId: otherCompany })),
    ).rejects.toMatchObject({ details: { reason: 'vendor_quote_file_missing' } });
    const import_ = await file('import', 1);
    await expect(
      run(managerOne, recordVendorQuote, quote({ fileId: import_ })),
    ).rejects.toMatchObject({ details: { reason: 'vendor_quote_file_missing' } });
    // Review L8: a document another quote names, or another person uploaded, is refused.
    await expect(run(managerOne, recordVendorQuote, quote({ fileId: good }))).rejects.toMatchObject(
      { details: { reason: 'vendor_quote_file_missing' } },
    );
    const someoneElses = await file('vendor_quote', 1);
    await asMigrator(
      (m) => m`update files set created_by = ${executive.id} where id = ${someoneElses}`,
    );
    await expect(
      run(managerOne, recordVendorQuote, quote({ fileId: someoneElses })),
    ).rejects.toMatchObject({ details: { reason: 'vendor_quote_file_missing' } });
  });

  it('a replayed answer of a company the person has lost since is not given back (review L10)', async () => {
    const both = await createTestPrincipal('inventory_manager', [1, 2]);
    const key = newId();
    const input = quote({ rate: '77.7' });
    const first = await asPrincipal(both, (context) =>
      runCommand(recordVendorQuote, { context, audit, outbox, idempotencyKey: key }, input),
    );
    expect(first.rate).toBe('77.7000');
    // The same person, same key and same input, now acting only in company 2.
    await expect(
      asPrincipal({ ...both, entityIds: [2] }, (context) =>
        runCommand(recordVendorQuote, { context, audit, outbox, idempotencyKey: key }, input),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
    // In company 1 the replay answers as before.
    const again = await asPrincipal(both, (context) =>
      runCommand(recordVendorQuote, { context, audit, outbox, idempotencyKey: key }, input),
    );
    expect(again.id).toBe(first.id);
  });

  it('withdraws a quote once; another company’s holder cannot reach it', async () => {
    const q = await run<QuoteOut>(managerOne, recordVendorQuote, quote());
    const other = await createTestPrincipal('inventory_manager', [2]);
    await expect(run(other, withdrawVendorQuote, { quoteId: q.id })).rejects.toMatchObject({
      details: { reason: 'vendor_quote_missing' },
    });
    await expect(
      run(principalFor('accounts', [1]), withdrawVendorQuote, { quoteId: q.id }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    const done = await run<QuoteOut>(managerOne, withdrawVendorQuote, { quoteId: q.id });
    expect(done).toMatchObject({ status: 'withdrawn' });
    expect(done.withdrawnAt).not.toBeNull();
    await expect(run(managerOne, withdrawVendorQuote, { quoteId: q.id })).rejects.toMatchObject({
      details: { reason: 'vendor_quote_withdrawn' },
    });
  });

  it('archiving a vendor withdraws none of its quotes', async () => {
    const v = await run<VendorOut>(manager, createVendor, { name: vendorName('archived quotes') });
    const q = await run<QuoteOut>(managerOne, recordVendorQuote, quote({ vendorId: v.id }));
    await run(manager, archiveVendor, { vendorId: v.id });
    const sheet = await asPrincipal(managerOne, (context) =>
      getVendor(context, { vendorId: v.id }),
    );
    expect('quotes' in sheet && sheet.quotes.map((x) => [x.id, x.status])).toEqual([
      [q.id, 'live'],
    ]);
    await expect(
      run(managerOne, recordVendorQuote, quote({ vendorId: v.id })),
    ).rejects.toMatchObject({ details: { reason: 'vendor_archived' } });
  });
});

describe('the vendor sheet and the comparison', () => {
  let cheap: VendorOut;
  let dear: VendorOut;
  let lapsed: VendorOut;

  beforeAll(async () => {
    cheap = await run<VendorOut>(manager, createVendor, { name: vendorName('cheap') });
    dear = await run<VendorOut>(manager, createVendor, { name: vendorName('dear') });
    lapsed = await run<VendorOut>(manager, createVendor, { name: vendorName('lapsed') });
    await run(manager, setItemVendor, { vendorId: cheap.id, itemId: itemB });
    await run(managerOne, recordVendorQuote, {
      vendorId: cheap.id,
      itemId: itemB,
      entityId: 1,
      rate: '20',
      validFrom: day(-1),
      validUntil: day(10),
    });
    await run(manager, recordVendorQuote, {
      vendorId: dear.id,
      itemId: itemB,
      entityId: null,
      rate: '25',
      validFrom: day(-1),
      validUntil: day(10),
    });
    // A company 2 quote, cheaper than all, never seen when comparing for company 1.
    await run(manager, recordVendorQuote, {
      vendorId: dear.id,
      itemId: itemB,
      entityId: 2,
      rate: '5',
      validFrom: day(-1),
      validUntil: day(10),
    });
    // The cheapest of all, but ended: recorded live, then its end moved into the past as time
    // would move it.
    const old = await run<QuoteOut>(managerOne, recordVendorQuote, {
      vendorId: lapsed.id,
      itemId: itemB,
      entityId: 1,
      rate: '10',
      validFrom: day(-1),
      validUntil: day(0),
    });
    await asMigrator(
      (m) =>
        m`update vendor_quotes set valid_from = ${day(-20)}, valid_until = ${day(-2)} where id = ${old.id}`,
    );
  });

  it('a General Manager and a Store Manager read the sheet without any quote or rate', async () => {
    for (const role of ['general_manager', 'store_manager'] as const) {
      const sheet = await asPrincipal(principalFor(role, [1]), (context) =>
        getVendor(context, { vendorId: cheap.id }),
      );
      expect(Object.keys(sheet).sort()).toEqual(['contacts', 'items', 'takenOffByUndo', 'vendor']);
      expect(JSON.stringify(sheet)).not.toContain('20.0000');
      expect(sheet.items.map((i) => i.itemId)).toEqual([itemB]);
    }
  });

  it('a holder of procurement.rate.read reads the quotes of their company and the group', async () => {
    const sheet = await asPrincipal(principalFor('accounts', [2]), (context) =>
      getVendor(context, { vendorId: dear.id }),
    );
    expect('quotes' in sheet && sheet.quotes.map((q) => [q.entityId, q.rate]).sort()).toEqual(
      [
        [2, '5.0000'],
        [null, '25.0000'],
      ].sort(),
    );
    const inOne = await asPrincipal(principalFor('accounts', [1]), (context) =>
      getVendor(context, { vendorId: dear.id }),
    );
    expect('quotes' in inOne && inOne.quotes.map((q) => q.entityId)).toEqual([null]);
  });

  /** The comparison's row for an item, paging through the items as the screen does. */
  async function compareRow(itemId: string, entityId = 1) {
    let cursor: string | undefined;
    for (let page = 0; page < 50; page += 1) {
      const out = await asPrincipal(principalFor('inventory_manager', [entityId]), (context) =>
        readQuoteComparison(context, {
          entityId,
          category: 'cable',
          ...(cursor ? { cursor } : {}),
        }),
      );
      const row = out.rows.find((r) => r.itemId === itemId);
      if (row !== undefined || out.nextCursor === null) return { out, row };
      cursor = out.nextCursor;
    }
    throw new Error('the item was not found in 50 pages');
  }

  it('compares for one company: the lowest live rate marked, the expired one shown but never marked', async () => {
    const { out, row } = await compareRow(itemB);
    const cells = Object.fromEntries((row?.cells ?? []).map((c) => [c.vendorId, c]));
    expect(cells[cheap.id]).toMatchObject({ rate: '20.0000', status: 'live', isLowest: true });
    expect(cells[dear.id]).toMatchObject({ rate: '25.0000', status: 'live', isLowest: false });
    expect(cells[lapsed.id]).toMatchObject({ rate: '10.0000', status: 'expired', isLowest: false });
    expect(row?.unit).toBe('metre');
    expect(JSON.stringify(out)).not.toContain('"5.0000"');
  });

  it('names the unit an item is bought in, which its rate is for, on the page and in the comparison', async () => {
    const bought = newId();
    await asMigrator(
      (m) => m`insert into items
          (id, sku, name, category, hsn, unit, purchase_unit, purchase_unit_factor)
        values (${bought}, ${`T-${tag}-CBL-U`}, ${`Procurement cable U ${tag}`}, 'cable', '8544',
          'metre', 'kg', 4)`,
    );
    const v = await run<VendorOut>(manager, createVendor, { name: vendorName('bought unit') });
    await run(manager, setItemVendor, { vendorId: v.id, itemId: bought });
    await run(managerOne, recordVendorQuote, {
      vendorId: v.id,
      itemId: bought,
      entityId: 1,
      rate: '41.5',
      validFrom: day(-1),
      validUntil: day(30),
    });
    const sheet = await asPrincipal(managerOne, (context) =>
      getVendor(context, { vendorId: v.id }),
    );
    expect(sheet.items.map((i) => i.unit)).toEqual(['kg']);
    expect('quotes' in sheet && sheet.quotes.map((q) => q.unit)).toEqual(['kg']);
    expect((await compareRow(bought)).row?.unit).toBe('kg');
    await asMigrator(
      (m) => m`update items set archived_at = now(), is_active = false where id = ${bought}`,
    );
  });

  it('leaves out an archived vendor\u2019s quotes and a quote that ended over a year ago (review L1, M6)', async () => {
    const gone = await run<VendorOut>(manager, createVendor, { name: vendorName('gone') });
    await run(managerOne, recordVendorQuote, {
      vendorId: gone.id,
      itemId: itemB,
      entityId: 1,
      rate: '1',
      validFrom: day(-1),
      validUntil: day(10),
    });
    await run(manager, archiveVendor, { vendorId: gone.id });
    const old = await run<VendorOut>(manager, createVendor, { name: vendorName('old') });
    const ancient = await run<QuoteOut>(managerOne, recordVendorQuote, {
      vendorId: old.id,
      itemId: itemB,
      entityId: 1,
      rate: '2',
      validFrom: day(-1),
      validUntil: day(0),
    });
    await asMigrator(
      (m) => m`update vendor_quotes set valid_from = ${day(-500)}, valid_until = ${day(-366)}
                 where id = ${ancient.id}`,
    );
    const { row } = await compareRow(itemB);
    const vendorsShown = (row?.cells ?? []).map((c) => c.vendorId);
    expect(vendorsShown).toContain(cheap.id);
    expect(vendorsShown).not.toContain(gone.id);
    expect(vendorsShown).not.toContain(old.id);
  });

  it('pages by item, a page at a time by name', async () => {
    const reader = principalFor('inventory_manager', [1]);
    const first = await asPrincipal(reader, (context) =>
      readQuoteComparison(context, { entityId: 1, category: 'cable', limit: 1 }),
    );
    expect(first.rows).toHaveLength(1);
    expect(first.nextCursor).not.toBeNull();
    const second = await asPrincipal(reader, (context) =>
      readQuoteComparison(context, {
        entityId: 1,
        category: 'cable',
        limit: 1,
        cursor: first.nextCursor ?? undefined,
      }),
    );
    expect(second.rows).toHaveLength(1);
    const firstName = first.rows[0]?.itemName ?? '';
    const secondName = second.rows[0]?.itemName ?? '';
    expect(firstName <= secondName).toBe(true);
    expect(second.rows[0]?.itemId).not.toBe(first.rows[0]?.itemId);
  });

  it('refuses the comparison and the vendor list to whoever may not read them', async () => {
    await expect(
      asPrincipal(principalFor('general_manager', [1]), (context) =>
        readQuoteComparison(context, { entityId: 1 }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(principalFor('inventory_manager', [1]), (context) =>
        readQuoteComparison(context, { entityId: 2 }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(principalFor('tele_caller_cc', [1]), (context) => listVendors(context, {})),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('pages the vendor list by name', async () => {
    const reader = principalFor('store_manager', [1]);
    const q = `Procurement test ${tag}`;
    const first = await asPrincipal(reader, (context) => listVendors(context, { q, limit: 2 }));
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    const second = await asPrincipal(reader, (context) =>
      listVendors(context, { q, limit: 2, cursor: first.nextCursor ?? undefined }),
    );
    const names = [...first.items, ...second.items].map((r) => r.name);
    expect(names).toEqual([...names].sort());
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('what the forms of a vendor showed (AGENTS.md §5)', () => {
  let other: Principal;
  beforeAll(async () => {
    other = await createTestPrincipal('inventory_manager');
  });

  it('a field a colleague changed is not put back by the save of another', async () => {
    const v = await run<VendorOut>(manager, createVendor, {
      name: vendorName('edited by two'),
      address: { line1: 'Plot 1', city: 'Jaipur' },
      paymentTermsDays: 30,
    });
    const page = async (ctx: Parameters<typeof getVendor>[0]) => {
      const shown = (await getVendor(ctx, { vendorId: v.id })).vendor;
      return {
        name: shown.name,
        gstin: shown.gstin,
        stateCode: shown.stateCode,
        pan: shown.pan,
        address: shown.address,
        paymentTermsDays: shown.paymentTermsDays,
        leadTimeDays: shown.leadTimeDays,
        kind: shown.kind,
        notes: shown.notes,
      };
    };
    const shown = await asPrincipal(manager, page);
    const save = (change: object) => ({
      by: other,
      command: updateVendor,
      input: { vendorId: v.id, ...shown, ...change },
    });
    const { told, answer } = await expectHeldToPage({
      reader: manager,
      page,
      first: save({ paymentTermsDays: 45 }),
      second: save({ paymentTermsDays: 60, address: { line1: 'Plot 2', city: 'Jaipur' } }),
      press: (seen) =>
        executeCommand(manager, {}, updateVendor, {
          vendorId: v.id,
          ...seen,
          notes: 'Delivers on Mondays',
          seen,
        }),
      record: () => asMigrator((m) => m`select * from vendors where id = ${v.id}`),
    });
    expect(told).toMatchObject({
      changed: ['paymentTermsDays'],
      now: { paymentTermsDays: 45 },
      by: { kind: 'person' },
    });
    expect(answer).toMatchObject({
      paymentTermsDays: 60,
      address: { line1: 'Plot 2' },
      notes: 'Delivers on Mondays',
    });
    // The note and the address that the form opened with are people's own words.
    const kept = await asMigrator(
      (m) => m<{ withSeen: boolean }[]>`
        select input_json ? 'seen' as "withSeen" from audit_logs
         where command = 'procurement.vendor.update' and outcome = 'ok'
           and actor_principal_id = ${manager.id} and input_json ->> 'vendorId' = ${v.id}`,
    );
    expect(kept).toEqual([{ withSeen: false }]);
  });

  it('a person a colleague added is not taken off by the save of the list', async () => {
    const v = await run<VendorOut>(manager, createVendor, { name: vendorName('people by two') });
    const ravi = { name: 'Ravi Sharma', role: 'Sales', phone: null, email: 'ravi@example.com' };
    const meena = { name: 'Meena Joshi', role: null, phone: '+919829044556', email: null };
    const people = (...contacts: object[]) => ({
      by: other,
      command: setVendorContacts,
      input: { vendorId: v.id, contacts },
    });
    const { seen, told, answer } = await expectHeldToPage({
      reader: manager,
      page: async (ctx) => {
        const { contacts } = await getVendor(ctx, { vendorId: v.id });
        return {
          contacts: contacts.map(({ name, role, phone, email }) => ({ name, role, phone, email })),
        };
      },
      first: people(ravi),
      second: people(meena, ravi),
      press: (shown) =>
        executeCommand(manager, {}, setVendorContacts, {
          vendorId: v.id,
          contacts: [...shown.contacts, { name: 'Anil Verma' }],
          seen: shown,
        }),
      record: () => asMigrator((m) => m`select * from vendor_contacts where vendor_id = ${v.id}`),
    });
    expect(seen).toEqual({ contacts: [] });
    expect(told).toMatchObject({ now: { contacts: [ravi] }, by: { kind: 'person' } });
    expect(answer.contacts.map((c) => c.name)).toEqual([
      'Meena Joshi',
      'Ravi Sharma',
      'Anil Verma',
    ]);
  });

  it('a preferred mark another vendor took is not taken back unread', async () => {
    const [mine, theirs] = [
      await run<VendorOut>(manager, createVendor, { name: vendorName('preferred mine') }),
      await run<VendorOut>(manager, createVendor, { name: vendorName('preferred theirs') }),
    ];
    const link = (vendorId: string, isPreferred: boolean, vendorItemCode: string) => ({
      by: other,
      command: setItemVendor,
      input: { vendorId, itemId: itemB, isPreferred, vendorItemCode },
    });
    const start = link(mine.id, true, 'M-1');
    await run(manager, start.command, start.input);
    const { told, answer } = await expectHeldToPage({
      reader: manager,
      page: async (ctx) => {
        const { items } = await getVendor(ctx, { vendorId: mine.id });
        const shown = items.find((i) => i.itemId === itemB);
        return {
          supplies: shown !== undefined,
          vendorItemCode: shown?.vendorItemCode ?? null,
          isPreferred: shown?.isPreferred ?? false,
        };
      },
      first: link(mine.id, true, 'M-2'),
      // Saved on the other vendor's sheet, which takes the mark from this one.
      second: link(theirs.id, true, 'T-1'),
      press: (seen) =>
        executeCommand(manager, {}, setItemVendor, {
          vendorId: mine.id,
          itemId: itemB,
          vendorItemCode: 'M-3',
          isPreferred: seen.isPreferred,
          seen,
        }),
      record: () => asMigrator((m) => m`select * from item_vendors where item_id = ${itemB}`),
    });
    expect(told).toMatchObject({
      changed: ['vendorItemCode'],
      now: { supplies: true, vendorItemCode: 'M-2', isPreferred: true },
      by: { kind: 'person' },
    });
    expect(answer.link).toMatchObject({ vendorItemCode: 'M-3', isPreferred: false });
  });
});
