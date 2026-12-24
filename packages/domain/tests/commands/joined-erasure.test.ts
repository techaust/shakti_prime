import {
  newId,
  type Principal,
  type PrivacyErasure,
  type PrivacyRequestDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  seedCustomerPair,
  testPhone,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { unmergeCustomers } from '../../src/commands/crm/merges';
import { beginUpload } from '../../src/commands/files/begin-upload';
import { privacyExportRecords } from '../../src/commands/privacy/export';
import { erasePrivacyRequest, exportPrivacyRequest } from '../../src/commands/privacy/requests';
import { listAccountDuplicates } from '../../src/queries/crm/duplicates';
import { getPrivacyRequest } from '../../src/queries/privacy/privacy';
import {
  seenNow,
  accounts,
  BLANK,
  claimOf,
  customer,
  erase,
  erasureExecutive,
  inHand,
  join,
  named,
  onePerson,
  placesOf,
  reasonOf,
  rowsOf,
  run,
  undo,
  valuesOf,
} from './erasure-support';

/**
 * An erasure of customers that were joined (docs/runs/phase7/fu-joined-customers.md, SECURITY §5):
 * whom it reaches, whose name the law keeps, which papers go, and that nothing it reached comes
 * back. Each case is proved by reading the database back as its owner, every text, list and json
 * column of every table (`placesOf()`), never by the command's answer alone.
 */

afterAll(closeDb);
vi.setConfig({ testTimeout: 60_000 });

let exec: Principal;
let workers: Principal;

beforeAll(async () => {
  exec = await erasureExecutive();
  workers = await createTestPrincipal('system:workers', [1]);
});

describe('a customer an erasure reached never comes back', () => {
  it('not when both were kept for their own orders', async () => {
    const pair = await seedCustomerPair();
    await onePerson(pair.kept.contactId, pair.merged.contactId);
    const merge = await join(pair.kept.accountId, pair.merged.accountId);
    await erase({ kind: 'lead', id: pair.kept.leadId });
    const both = [pair.kept.accountId, pair.merged.accountId] as const;
    const after = await accounts(...both);
    // The law keeps both names: nothing but the mark says an erasure was here.
    expect(after.map((a) => [a.name, a.anonymised, a.reached])).toEqual([
      [pair.kept.marker, false, true],
      [pair.merged.marker, false, true],
    ]);
    expect(await reasonOf(undo(merge.id))).toBe('merge_undo_erased');
    expect(await accounts(...both)).toEqual(after);
    // Neither is merged again, with either side kept.
    const other = await customer();
    expect(await reasonOf(join(pair.kept.accountId, other.account))).toBe('merge_customer_erased');
    expect(await reasonOf(join(other.account, pair.kept.accountId))).toBe('merge_customer_erased');
  });

  it('not when one person left a customer that has others', async () => {
    const [stays, asks] = [await customer(), await customer()];
    const merge = await join(stays.account, asks.account);
    await erase({ kind: 'contact', id: asks.person });
    expect((await accounts(stays.account, asks.account)).map((a) => a.reached)).toEqual([
      true,
      true,
    ]);
    expect(await reasonOf(undo(merge.id))).toBe('merge_undo_erased');
    expect((await accounts(asks.account))[0]).toMatchObject({ archived: true });
    const other = await customer();
    expect(await reasonOf(join(stays.account, other.account))).toBe('merge_customer_erased');
  });

  it('nor for a person who may merge but not erase, and the card offers no undoing', async () => {
    const pair = await seedCustomerPair();
    await onePerson(pair.kept.contactId, pair.merged.contactId);
    const merge = await join(pair.kept.accountId, pair.merged.accountId);
    const gm = await createTestPrincipal('general_manager');
    const card = () =>
      asPrincipal(gm, (ctx) =>
        listAccountDuplicates(ctx, { entityId: 1, accountId: pair.kept.accountId }),
      );
    expect((await card()).merges).toMatchObject([{ id: merge.id, undoable: true }]);
    await erase({ kind: 'lead', id: pair.kept.leadId });
    expect(await reasonOf(run(gm, unmergeCustomers, { entityId: 1, mergeId: merge.id }))).toBe(
      'merge_undo_erased',
    );
    expect((await card()).merges).toMatchObject([{ id: merge.id, undoable: false }]);
  });

  it('and the card of a merge names no one once the name is gone', async () => {
    const [kept, merged] = [await customer(), await customer()];
    await onePerson(kept.person, merged.person);
    await claimOf(kept.account);
    await join(kept.account, merged.account);
    await erase({ kind: 'lead', id: kept.lead });
    const card = await asPrincipal(exec, (ctx) =>
      listAccountDuplicates(ctx, { entityId: 1, accountId: kept.account }),
    );
    expect(card.merges).toMatchObject([{ mergedAccountName: null, undoable: false }]);
  });

  it('and no one makes, changes or takes back the mark but an erasure', async () => {
    const c = await customer();
    const change = (value: string) =>
      asPrincipal(exec, async (ctx) => {
        const { sql } = await import('drizzle-orm');
        await ctx.tx.execute(
          sql`update accounts set erasure_reached_at = ${sql.raw(value)} where id = ${c.account}::uuid`,
        );
      }).then(
        () => 'changed',
        (e: unknown) => {
          const cause = (e as { cause?: { code?: string } }).cause;
          return cause?.code ?? (e as { code?: string }).code;
        },
      );
    expect(await change('now()')).toBe('42501');
    await erase({ kind: 'lead', id: c.lead });
    const asOwner = await asMigrator(
      (m) => m`update accounts set erasure_reached_at = null where id = ${c.account}`,
    ).then(
      () => 'changed',
      (e: unknown) => (e as { code?: string }).code,
    );
    expect(asOwner).toBe('42501');
    expect((await accounts(c.account))[0]?.reached).toBe(true);
  });
});

describe('one person typed in twice and then joined', () => {
  it('is erased by asking once: every record of theirs, and both customers', async () => {
    const mark = testTag(10);
    const first = await customer({ personName: `Ram Lal ${mark}` });
    const again = await customer({
      personName: `ram-lal  ${mark.toUpperCase()}`,
      phone: first.phone,
    });
    await join(first.account, again.account);
    const values = [...valuesOf(first), ...valuesOf(again)];
    expect((await placesOf(values)).length).toBeGreaterThan(5);
    const answer = await erase({ kind: 'contact', id: first.person });
    expect(answer.erased).toMatchObject({ people: 2, phones: 2, customers: 2, leads: 2, sites: 2 });
    expect(await accounts(first.account, again.account)).toMatchObject([BLANK, BLANK]);
    expect(await placesOf(values)).toEqual([]);
  });

  it('leaves the family that shares the number: another name is another person', async () => {
    const mark = testTag(10);
    const first = await customer({ personName: `Ram Lal ${mark}` });
    const again = await customer({ personName: `Ram Lal ${mark}`, phone: first.phone });
    const wife = await customer({ personName: `Sita Devi ${mark}`, phone: first.phone });
    await join(first.account, again.account);
    await join(first.account, wife.account);
    const hers = async () => [
      await rowsOf('contacts', 'id', wife.person),
      await rowsOf('contact_phones', 'contact_id', wife.person),
      await rowsOf('account_contacts', 'contact_id', wife.person),
      await rowsOf('opportunities', 'id', wife.lead),
      await rowsOf('customer_sites', 'id', wife.site),
    ];
    const before = await hers();
    const answer = await erase({ kind: 'contact', id: again.person }, 'keep');
    // What was made for either of their own customers goes with them (fu-erase-own). The customer
    // that stays was theirs alone before hers was joined into it, so its name is asked about.
    expect(answer.erased).toMatchObject({ people: 2, phones: 2, leads: 2, sites: 2, customers: 1 });
    expect(answer.asked).toMatchObject([{ kind: 'customer', recordId: first.account }]);
    expect(answer.kept).toContainEqual({ record: 'customer', count: 1, reason: 'may_be_others' });
    expect(await hers()).toEqual(before);
    // Both records of the person are gone, by whichever the case named; the customer is hers now.
    expect(await placesOf([first.personName, first.personName.toLowerCase()])).toEqual([]);
    expect(
      await asMigrator(
        (m) => m<{ id: string }[]>`
          select contact_id as id from account_contacts where account_id = ${first.account}`,
      ),
    ).toEqual([{ id: wife.person }]);
    expect(await accounts(first.account, wife.account)).toMatchObject([named(first), named(wife)]);
    // The answer says why the customer stays: with the one joined into it that is hers.
    expect(answer.kept).toContainEqual({
      record: 'shared_customer',
      count: 2,
      reason: 'other_people',
    });
  });

  it('never takes two names in Hindi for one: the import’s key would drop both', async () => {
    const phone = `+91${testPhone()}`;
    const asks = await customer({ personName: 'राम लाल', phone });
    const other = await customer({ personName: 'सीता देवी', phone });
    const same = await customer({ personName: 'राम  लाल', phone });
    await join(asks.account, other.account);
    await join(asks.account, same.account);
    const before = [
      await rowsOf('contacts', 'id', other.person),
      await rowsOf('contact_phones', 'contact_id', other.person),
    ];
    const answer = await erase({ kind: 'contact', id: asks.person }, 'keep');
    expect(answer.erased).toMatchObject({ people: 2, phones: 2 });
    expect([
      await rowsOf('contacts', 'id', other.person),
      await rowsOf('contact_phones', 'contact_id', other.person),
    ]).toEqual(before);
    expect(await rowsOf('contact_phones', 'contact_id', same.person)).toEqual([]);
  });

  it('never takes two people of two customers for one, or two with the name and no number in common', async () => {
    const mark = testTag(10);
    const asks = await customer({ personName: `Ram Lal ${mark}` });
    const elsewhere = await customer({ personName: `Ram Lal ${mark}`, phone: asks.phone });
    const namesake = await customer({ personName: `Ram Lal ${mark}` });
    await join(asks.account, namesake.account);
    const theirs = async () => [
      await rowsOf('contacts', 'id', elsewhere.person),
      await rowsOf('accounts', 'id', elsewhere.account),
      await rowsOf('contacts', 'id', namesake.person),
      await rowsOf('contact_phones', 'contact_id', namesake.person),
    ];
    const before = await theirs();
    await erase({ kind: 'contact', id: asks.person }, 'keep');
    expect(await theirs()).toEqual(before);
  });
});

describe('a joined customer whose only person asks, on a customer with others', () => {
  it('loses its own name and GSTIN, which were theirs; the others lose nothing', async () => {
    const [stays, asks] = [await customer(), await customer()];
    await join(stays.account, asks.account);
    const theirs = async () => [
      await rowsOf('contacts', 'id', stays.person),
      await rowsOf('contact_phones', 'contact_id', stays.person),
      await rowsOf('customer_sites', 'id', stays.site),
      await rowsOf('opportunities', 'id', stays.lead),
    ];
    const before = await theirs();
    const answer = await erase({ kind: 'contact', id: asks.person });
    expect(await theirs()).toEqual(before);
    expect(await accounts(stays.account, asks.account)).toMatchObject([
      { ...named(stays), archived: false },
      BLANK,
    ]);
    // Its site and its enquiry were made for the customer that was theirs alone, so they go too
    // (fu-erase-own).
    expect(await placesOf(valuesOf(asks))).toEqual([]);
    expect(answer.erased).toMatchObject({ people: 1, phones: 1, customers: 1, leads: 1, sites: 1 });
    expect(answer.kept).toContainEqual({
      record: 'shared_customer',
      count: 1,
      reason: 'other_people',
    });
  });

  it('names the customer that stays, and a paper of it nothing shows to be theirs, joined or not', async () => {
    const [stays, asks, shared] = [await customer(), await customer(), await customer()];
    const second = newId();
    const notes: string[] = [];
    const papers: string[] = [];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        // A customer of two people that was never joined.
        await tx`insert into contacts (id, name, created_by) values (${second}, 'Second person', ${exec.id})`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${shared.account}, ${second}, 'family', ${exec.id})`;
        for (const c of [asks, shared]) {
          const note = newId();
          notes.push(note);
          await tx`insert into activities (id, entity_id, opportunity_id, account_id, type, body,
                                           actor_principal_id)
            values (${note}, 1, ${c.lead}, ${c.account}, 'note',
                    'Asked for a later visit', ${exec.id})`;
        }
      }),
    );
    for (const c of [asks, shared]) {
      papers.push(await paper(c.account, { name: 'Light bill.jpg', filed: true }));
    }
    await join(stays.account, asks.account);
    for (const [i, c] of [asks, shared].entries()) {
      const answer = await erase({ kind: 'contact', id: c.person }, 'keep');
      // The note hangs on their own lead, and goes with it (fu-erase-own). So does the paper of the
      // customer that was theirs alone; one of a customer of two people is asked about, and kept.
      expect(await rowsOf('activities', 'id', notes[i] ?? '')).toEqual([]);
      const joined = c === asks;
      expect(await fileRows([papers[i] ?? ''])).toEqual([
        joined
          ? { name: 'Erased file', deleted: true, pending: true }
          : { name: 'Light bill.jpg', deleted: false, pending: false },
      ]);
      expect(answer.asked.map((item) => item.kind)).toEqual(joined ? [] : ['customer', 'document']);
      const kept = { record: 'documents', count: 1, reason: 'may_be_others' };
      if (joined) expect(answer.kept).not.toContainEqual(kept);
      else expect(answer.kept).toContainEqual(kept);
      // The line of the answer that stands for what is the others'; its words are the catalogue's
      // (`privacy.kept.shared_customer`, apps/web's erasure-answer.test.tsx).
      expect(answer.kept).toContainEqual({
        record: 'shared_customer',
        count: 1,
        reason: 'other_people',
      });
    }
  });

  it('keeps them for a tax record of its own', async () => {
    const [stays, asks] = [await customer(), await customer()];
    await claimOf(asks.account);
    await join(stays.account, asks.account);
    const answer = await erase({ kind: 'contact', id: asks.person });
    expect(await accounts(stays.account, asks.account)).toMatchObject([named(stays), named(asks)]);
    expect(answer.kept).toContainEqual({ record: 'customer', count: 1, reason: 'tax_records' });
  });

  it('keeps those of one that had two people', async () => {
    const [stays, asks] = [await customer(), await customer()];
    const second = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into contacts (id, name, created_by) values (${second}, 'Second person', ${exec.id})`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${asks.account}, ${second}, 'family', ${exec.id})`;
      }),
    );
    await join(stays.account, asks.account);
    await erase({ kind: 'contact', id: asks.person }, 'keep');
    expect(await accounts(asks.account)).toMatchObject([named(asks)]);
  });
});

describe('a name is kept for the customer’s own tax record, whichever merge brought it', () => {
  it('and for no other customer’s, up a chain of merges', async () => {
    const { merged: last } = await seedCustomerPair();
    const [top, middle] = [await customer(), await customer()];
    await onePerson(top.person, middle.person, last.contactId);
    await join(middle.account, last.accountId);
    await join(top.account, middle.account);
    const answer = await erase({ kind: 'lead', id: top.lead });
    expect(await accounts(top.account, middle.account, last.accountId)).toMatchObject([
      BLANK,
      BLANK,
      { name: last.marker, anonymised: false, reached: true },
    ]);
    expect(answer.kept).toContainEqual({ record: 'customer', count: 1, reason: 'tax_records' });
    expect(await placesOf([...valuesOf(top), ...valuesOf(middle)])).toEqual([]);
    // Its order, project and claim are kept all the same, and their site.
    const kept = async (table: string) => (await rowsOf(table, 'account_id', top.account)).length;
    expect(await kept('sales_orders')).toBe(1);
    expect(await kept('projects')).toBe(1);
    expect(await kept('warranty_claims')).toBe(1);
    expect(answer.kept).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ record: 'orders', count: 1 }),
        expect.objectContaining({ record: 'projects', count: 1 }),
        expect.objectContaining({ record: 'warranty_claims', count: 1 }),
        expect.objectContaining({ record: 'serials' }),
      ]),
    );
    // An order under way goes on under the nameless customer: its next step may be recorded.
    await asMigrator(
      (
        m,
      ) => m`insert into activities (id, entity_id, opportunity_id, account_id, type, actor_principal_id)
        values (${newId()}, 1, ${last.leadId}, ${top.account}, 'stage_moved', ${exec.id})`,
    );
  });

  it('and the customer kept has its own from the merge on: a proforma made for it', async () => {
    const { merged: last } = await seedCustomerPair();
    const top = await customer();
    await onePerson(top.person, last.contactId);
    await join(top.account, last.accountId);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`update proformas set state = 'cancelled', cancel_reason = 'Name changed',
                   cancelled_at = now(), cancelled_by = ${exec.id} where sales_order_id = ${last.orderId}`;
        await tx`insert into proformas select (jsonb_populate_record(p,
                   jsonb_build_object('id', ${newId()}::text, 'proforma_no', p.proforma_no || '/2',
                     'state', 'issued', 'cancel_reason', null, 'cancelled_at', null, 'cancelled_by', null,
                     'created_at', now()))).*
                   from proformas p where p.sales_order_id = ${last.orderId}`;
      }),
    );
    await erase({ kind: 'lead', id: top.lead });
    expect(await accounts(top.account, last.accountId)).toMatchObject([
      named(top),
      { name: last.marker, reached: true },
    ]);
  });
});

/** A paper of the customer: an upload, filed when asked, for a project when given. */
async function paper(
  accountId: string,
  options: { name: string; filed: boolean; projectId?: string },
): Promise<string> {
  const begun = await run<{ fileId: string }>(exec, beginUpload, {
    entityId: 1,
    purpose: 'customer_document',
    bucket: 'memory',
    name: options.name,
    contentType: 'image/jpeg',
    size: 120,
    sha256: 'b'.repeat(64),
    accountId,
  });
  if (options.filed) {
    await asMigrator(
      (
        m,
      ) => m`insert into documents (id, entity_id, account_id, project_id, kind, file_id, sensitive,
                                      filed_by_kind, filed_by)
        values (${newId()}, 1, ${accountId}, ${options.projectId ?? null}, 'electricity_bill',
                ${begun.fileId}, false, 'person', ${exec.id})`,
    );
  }
  return begun.fileId;
}

async function fileRows(ids: string[]) {
  return asMigrator(
    (m) => m<{ name: string; deleted: boolean; pending: boolean }[]>`
      select f.name, f.deleted_at is not null as deleted, f.bytes_pending as pending
        from files f where f.id = any (${ids}::uuid[]) order by array_position(${ids}::uuid[], f.id)`,
  );
}

async function sentToWorker(requestId: string): Promise<string[]> {
  const events = await asMigrator(
    (m) => m<{ payload: { files: { id: string }[] } }[]>`
      select payload_json as payload from outbox_events
       where aggregate_id = ${requestId} and type = 'privacy.files.erased'`,
  );
  return events.flatMap((e) => e.payload.files.map((f) => f.id)).sort();
}

const GONE_FILE = { name: 'Erased file', deleted: true, pending: true };

describe('the papers of joined customers', () => {
  it('go with the customer they were of, and an upload never filed goes with anyone’s', async () => {
    const [kept, joined] = [await customer(), await customer()];
    await onePerson(kept.person, joined.person);
    await claimOf(kept.account);
    const filedKept = await paper(kept.account, { name: `Bill ${kept.name}.jpg`, filed: true });
    const looseKept = await paper(kept.account, { name: `Loose ${kept.name}.jpg`, filed: false });
    const filed = await paper(joined.account, { name: `Bill ${joined.name}.jpg`, filed: true });
    const loose = await paper(joined.account, { name: `Loose ${joined.name}.jpg`, filed: false });
    await join(kept.account, joined.account);
    const answer = await erase({ kind: 'lead', id: kept.lead });
    expect(await fileRows([filedKept, looseKept, filed, loose])).toEqual([
      { name: `Bill ${kept.name}.jpg`, deleted: false, pending: false },
      GONE_FILE,
      GONE_FILE,
      GONE_FILE,
    ]);
    // Counted, and each named to the worker, which takes its bytes out of the store.
    expect(answer.erased).toMatchObject({ files: 3, documents: 1 });
    expect(await sentToWorker(answer.id)).toEqual([looseKept, filed, loose].sort());
    // What stays for the tax records is in the answer.
    expect(answer.kept).toContainEqual({ record: 'documents', count: 1, reason: 'tax_records' });
    expect(await placesOf(valuesOf(joined))).toEqual([]);
  });

  it('stay with a kept project, though the customer they are on now loses its name', async () => {
    const { merged: last } = await seedCustomerPair();
    const top = await customer();
    await onePerson(top.person, last.contactId);
    const onProject = await paper(last.accountId, {
      name: 'Net metering.jpg',
      filed: true,
      projectId: last.projectId,
    });
    const ofTop = await paper(top.account, { name: `Bill ${top.name}.jpg`, filed: true });
    await join(top.account, last.accountId);
    const papers = () => rowsOf('documents', 'project_id', last.projectId);
    const before = await papers();
    expect(before.length).toBeGreaterThan(1);
    await erase({ kind: 'lead', id: top.lead });
    expect(await papers()).toEqual(before);
    expect(await fileRows([onProject, ofTop])).toEqual([
      { name: 'Net metering.jpg', deleted: false, pending: false },
      GONE_FILE,
    ]);
  });

  it('lose their name with a file deleted before the erasure too', async () => {
    const c = await customer();
    const file = await paper(c.account, { name: `${c.personName} light bill.jpg`, filed: false });
    await asMigrator((m) => m`update files set deleted_at = now() where id = ${file}`);
    await erase({ kind: 'contact', id: c.person });
    expect((await fileRows([file]))[0]?.name).toBe('Erased file');
    expect(await placesOf(valuesOf(c))).toEqual([]);
  });
});

describe('the question before an erasure', () => {
  const caseOf = (who: Principal, requestId: string): Promise<PrivacyRequestDto> =>
    asPrincipal(who, (ctx) => getPrivacyRequest(ctx, { entityId: 1, requestId }));

  it('counts the merged customers erased too, as the erasure then does', async () => {
    const [top, middle, last, alone] = [
      await customer(),
      await customer(),
      await customer(),
      await customer(),
    ];
    await onePerson(top.person, middle.person, last.person);
    await join(middle.account, last.account);
    await join(top.account, middle.account);
    const requestId = await inHand('erasure', { kind: 'lead', id: top.lead });
    expect((await caseOf(exec, requestId)).joinedCustomers).toEqual({ erased: 2, reached: 2 });
    // One who only reads the case is asked nothing.
    const gm = await createTestPrincipal('general_manager', [1]);
    expect((await caseOf(gm, requestId)).joinedCustomers).toBeNull();
    const done = await run<{ erasure: PrivacyErasure }>(exec, erasePrivacyRequest, {
      entityId: 1,
      requestId,
      confirm: true,
      seen: await seenNow(requestId, exec),
    });
    expect(done.erasure.erased.customers).toBe(3);
    expect((await caseOf(exec, requestId)).joinedCustomers).toBeNull();
    const single = await inHand('erasure', { kind: 'lead', id: alone.lead });
    expect((await caseOf(exec, single)).joinedCustomers).toEqual({ erased: 0, reached: 0 });
  });

  it('counts apart those a person only leaves', async () => {
    const [stays, asks, others] = [await customer(), await customer(), await customer()];
    await join(stays.account, asks.account);
    await join(stays.account, others.account);
    const requestId = await inHand('erasure', { kind: 'contact', id: asks.person });
    expect((await caseOf(exec, requestId)).joinedCustomers).toEqual({ erased: 1, reached: 2 });
  });

  it('is answered to no one who may not erase', async () => {
    const c = await customer();
    const requestId = await inHand('erasure', { kind: 'lead', id: c.lead });
    const gm = await createTestPrincipal('general_manager', [1]);
    const { sql } = await import('drizzle-orm');
    const ask = (who: Principal) =>
      asPrincipal(who, (ctx) =>
        ctx.tx.execute(sql`select app.privacy_erasure_joined(1::smallint, ${requestId}::uuid)`),
      ).then(
        () => 'answered',
        (e: unknown) => (e as { cause?: { code?: string } }).cause?.code,
      );
    expect(await ask(gm)).toBe('42501');
    expect(await ask({ ...exec, entityIds: [2] })).toBe('42501');
  });
});

describe('a joined person’s own copy', () => {
  async function copyOf(subject: { kind: string; id: string }) {
    const requestId = await inHand('access', subject);
    const asked = await run<{ fileId: string }>(exec, exportPrivacyRequest, {
      entityId: 1,
      requestId,
    });
    const records = await asPrincipal(workers, ({ tx }) =>
      privacyExportRecords({ tx }, 1, requestId, asked.fileId),
    );
    return records ?? {};
  }
  const names = (rows: Record<string, unknown>[] | undefined) =>
    (rows ?? []).map((r) => r.name).sort();

  it('holds the records of both customers they were typed in as', async () => {
    const mark = testTag(10);
    const first = await customer({ personName: `Ram Lal ${mark}` });
    const again = await customer({ personName: `RAM LAL ${mark}`, phone: first.phone });
    await join(first.account, again.account);
    for (const subject of [
      { kind: 'contact', id: again.person },
      { kind: 'lead', id: first.lead },
    ]) {
      const copy = await copyOf(subject);
      expect(names(copy.customers), subject.kind).toEqual([first.name, again.name].sort());
      expect((copy.customers ?? []).map((c) => c.gstin).sort()).toEqual(
        [first.gstin, again.gstin].sort(),
      );
      expect(names(copy.people)).toEqual([first.personName, again.personName].sort());
      expect(copy.phones).toHaveLength(2);
      if (subject.kind === 'contact') {
        expect(copy.leads).toHaveLength(2);
        expect(copy.sites).toHaveLength(2);
      }
    }
  });

  it('holds nothing of the family on the same number, only what was their own', async () => {
    const mark = testTag(10);
    const wife = await customer({ personName: `Sita Devi ${mark}` });
    const asks = await customer({ personName: `Ram Lal ${mark}`, phone: wife.phone });
    await join(wife.account, asks.account);
    const copy = await copyOf({ kind: 'contact', id: asks.person });
    expect(names(copy.people)).toEqual([asks.personName]);
    expect(copy.phones).toHaveLength(1);
    // The customer they were before the merge, and not the one they share now.
    expect(names(copy.customers)).toEqual([asks.name]);
    expect(JSON.stringify(copy)).not.toContain(wife.personName);
    expect(JSON.stringify(copy)).not.toContain(wife.gstin);
    // By a lead that names neither of them there is no copy: the case names the person.
    expect(await reasonOf(copyOf({ kind: 'lead', id: wife.lead }))).toBe(
      'privacy_lead_several_people',
    );
  });

  it('never lists a joined customer that was someone else’s, kept for tax when they were erased', async () => {
    const mark = testTag(10);
    const hers = await customer({ personName: `Sita Devi ${mark}` });
    const again = await customer({ personName: `SITA DEVI ${mark}`, phone: hers.phone });
    const his = await customer({ personName: `Ram Lal ${mark}` });
    await claimOf(his.account);
    await join(hers.account, his.account);
    await join(hers.account, again.account);
    await erase({ kind: 'contact', id: his.person });
    // His name and GSTIN stay for the claim, and she is now the customer's only person.
    expect(await accounts(his.account)).toMatchObject([named(his)]);
    for (const subject of [
      { kind: 'contact', id: hers.person },
      { kind: 'lead', id: hers.lead },
    ]) {
      const copy = await copyOf(subject);
      expect(names(copy.customers), subject.kind).toEqual([hers.name, again.name].sort());
      expect(JSON.stringify(copy), subject.kind).not.toContain(his.gstin);
    }
  });

  it('names no customer another company alone dealt with', async () => {
    const mark = testTag(10);
    const here = await customer({ personName: `Ram Lal ${mark}` });
    const there = await customer({
      personName: `Ram Lal ${mark}`,
      phone: here.phone,
      entityId: 2,
    });
    await join(here.account, there.account);
    const copy = await copyOf({ kind: 'contact', id: here.person });
    expect(names(copy.customers)).toEqual([here.name]);
  });
});
