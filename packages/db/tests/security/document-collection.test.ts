import { newId, type Principal } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  tierId,
  withoutContext,
} from '../../src/testing/index';

/*
 * J7 document collection on WhatsApp (docs/03-roadmap-appendix/phase4.md §7.5, SECURITY §11 item
 * 7): a project's asks for documents, made by a person who writes the project for its own customer
 * and closed only as replaced; the documents taken in, written by the platform's definers alone;
 * the masked copy of one waiting for a person, read by whoever writes its project, an identity
 * paper only with documents.sensitive.read; the companies' trial, an Executive's; and every
 * definer refusing a caller without its grant. Every value here is made up.
 */

afterAll(closeDb);

const SHA = 'c'.repeat(64);
const E = 1;

/** The database's own message, whether the driver error is thrown bare or wrapped by Drizzle. */
async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return cause instanceof Error ? cause.message : String(cause);
  }
  throw new Error('expected the statement to fail');
}

let manager: Principal; // Project Manager of company 1: projects.write for the company
let engineer: Principal; // Field Engineer of company 1: projects.write for their own projects
let executive: Principal;
let accountant: Principal; // Accounts of company 1: projects.read for the company, no projects.write
let account: string;
let otherAccount: string;
let project: string;
let otherCompanyProject: string;

/** A confirmed order of `accountId` in company `entityId` with its project, owned by `ownerId`. */
async function projectOf(accountId: string, entityId: number, ownerId: string): Promise<string> {
  const order = newId();
  const id = newId();
  await asMigrator(async (m) => {
    await m`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
               place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
               round_off, grand_total, confirmed_at, confirmed_by, created_by)
      values (${order}, ${entityId}, ${`J7S/SO/2098-99/${order.slice(-8)}`}, '2098-99', ${accountId},
              'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
              ${ownerId}, ${ownerId})`;
    await m`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
               scheme, flow, owner_id, created_by)
      values (${id}, ${entityId}, ${`J7S/PRJ/2098-99/${id.slice(-8)}`}, '2098-99', ${order}, ${accountId},
              'farmer_pumps', 'none', 'standard', ${ownerId}, ${ownerId})`;
  });
  return id;
}

/** An ask for the survey's bill, written as the person through the insert policy. */
const ask = (who: Principal, values: { project: string; account: string; entityId?: number }) =>
  asPrincipal(who, ({ tx }) =>
    tx.execute(sql`
      insert into document_requests (id, entity_id, project_id, account_id, step_key,
                                     requirement_keys, requested_on, requested_by)
      values (${newId()}, ${values.entityId ?? E}, ${values.project}, ${values.account}, 'survey',
              array['electricity_bill'], '2098-01-01', ${who.id})`),
  );

/**
 * A document taken in for `project`, waiting for a person with its masked copy, written as the
 * table owner; `sensitive` marks an identity paper.
 */
let askedDays = 0;
async function waitingIntake(sensitive: boolean): Promise<{ intake: string; copy: string }> {
  askedDays += 1;
  const askedOn = `2097-01-${String(askedDays).padStart(2, '0')}`;
  const request = newId();
  const thread = newId();
  const source = newId();
  const copy = newId();
  const intake = newId();
  await asMigrator(async (m) => {
    const [channel] = await m<{ id: string }[]>`
      insert into entity_channels (id, entity_id, channel, number_e164, is_active, created_by)
      values (${newId()}, ${E}, 'missed_call', ${`+9180${String(Date.now()).slice(-8)}`}, false, ${manager.id})
      returning id`;
    await m`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, created_by)
      values (${thread}, ${E}, ${channel?.id ?? ''}, ${`9197${String(Date.now()).slice(-8)}`}, ${account}, ${manager.id})`;
    await m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, account_id, created_by) values
      (${source}, ${E}, 'whatsapp_media', 'test', ${`test/${source}`}, 'photo.jpg', 'image/jpeg', 1, ${SHA}, 'ready', null, ${executive.id}),
      (${copy}, ${E}, 'customer_document', 'test', ${`test/${copy}`}, 'photo.jpg', 'image/jpeg', 1, ${SHA}, 'ready', ${account}, ${executive.id})`;
    await m`insert into document_requests (id, entity_id, project_id, account_id, step_key, requirement_keys,
               requested_on, requested_by)
      values (${request}, ${E}, ${project}, ${account}, 'survey', array['electricity_bill'], ${askedOn},
              ${manager.id})`;
    await m`insert into document_intakes (id, entity_id, request_id, project_id, account_id, thread_id, message_id,
               source_file_id, state, sender_is_customer, scan_clean, masked_file_id, sensitive,
               classified_at, review_reason, created_by)
      values (${intake}, ${E}, ${request}, ${project}, ${account}, ${thread}, ${newId()}, ${source}, 'masked',
              true, true, ${copy}, ${sensitive}, now(), 'trial', ${manager.id})`;
  });
  return { intake, copy };
}

const readsFile = (who: Principal, file: string) =>
  asPrincipal(who, async ({ tx }) => {
    const rows = (await tx.execute(
      sql`select id from files where id = ${file}`,
    )) as unknown as unknown[];
    return rows.length === 1;
  });

beforeAll(async () => {
  manager = await createTestPrincipal('project_manager', [E]);
  engineer = await createTestPrincipal('field_engineer', [E]);
  executive = await createTestPrincipal('executive', [E, 2]);
  accountant = await createTestPrincipal('accounts', [E]);
  account = newId();
  otherAccount = newId();
  await asMigrator(async (m) => {
    await m`insert into accounts (id, type, name, created_by) values
      (${account}, 'farm', 'document collection customer', ${manager.id}),
      (${otherAccount}, 'farm', 'document collection other customer', ${manager.id})`;
    await m`insert into account_entities (id, account_id, entity_id, owner_id, created_by) values
      (${newId()}, ${account}, ${E}, ${manager.id}, ${manager.id}),
      (${newId()}, ${account}, 2, ${manager.id}, ${manager.id}),
      (${newId()}, ${otherAccount}, ${E}, ${manager.id}, ${manager.id})`;
  });
  project = await projectOf(account, E, manager.id);
  otherCompanyProject = await projectOf(account, 2, executive.id);
});

describe('document_requests', () => {
  it('are made by a person who writes the project, for its own customer, as themselves', async () => {
    await ask(manager, { project, account });
    // Another customer than the project's.
    expect(await failure(ask(manager, { project, account: otherAccount }))).toContain(
      'row-level security',
    );
    // A project the engineer is not on, and a project of another company.
    expect(await failure(ask(engineer, { project, account }))).toContain('row-level security');
    expect(
      await failure(ask(manager, { project: otherCompanyProject, account, entityId: 2 })),
    ).toContain('row-level security');
    // Without projects.write.
    expect(await failure(ask(accountant, { project, account }))).toContain('row-level security');
  });

  it('are made unsent and open, and close only as replaced, once', async () => {
    const id = newId();
    const insert = (columns: string) =>
      asPrincipal(manager, ({ tx }) =>
        tx.execute(sql`
          insert into document_requests (id, entity_id, project_id, account_id, step_key,
                                         requirement_keys, requested_on, requested_by, ${sql.raw(columns)})
          values (${id}, ${E}, ${project}, ${account}, 'survey', array['electricity_bill'],
                  '2096-01-02', ${manager.id}, ${sql.raw(columns === 'send_outcome' ? "'no_chat'" : 'now()')})`),
      );
    expect(await failure(insert('send_outcome'))).toContain('row-level security');
    expect(await failure(insert('closed_at'))).toContain('row-level security');
    await asPrincipal(manager, ({ tx }) =>
      tx.execute(sql`
        insert into document_requests (id, entity_id, project_id, account_id, step_key,
                                       requirement_keys, requested_on, requested_by)
        values (${id}, ${E}, ${project}, ${account}, 'survey', array['electricity_bill'],
                '2096-01-02', ${manager.id})`),
    );
    const close = (reason: string) =>
      asPrincipal(manager, ({ tx }) =>
        tx.execute(sql`update document_requests set closed_at = now(), close_reason = ${reason}
                        where id = ${id}`),
      );
    expect(await failure(close('fulfilled'))).toContain('row-level security');
    await close('replaced');
    // A closed ask is no longer the person's to change.
    const again = (await asPrincipal(manager, ({ tx }) =>
      tx.execute(sql`update document_requests set close_reason = 'replaced' where id = ${id}
                     returning id`),
    )) as unknown as unknown[];
    expect(again).toHaveLength(0);
    // What came of sending it is the platform's.
    expect(
      await failure(
        asPrincipal(manager, ({ tx }) =>
          tx.execute(sql`update document_requests set send_outcome = 'queued' where id = ${id}`),
        ),
      ),
    ).toContain('permission denied');
  });
});

describe('document_intakes', () => {
  it('are written by no request, read with the project', async () => {
    const { intake } = await waitingIntake(false);
    expect(
      await failure(
        asPrincipal(manager, ({ tx }) =>
          tx.execute(sql`update document_intakes set state = 'ready' where id = ${intake}`),
        ),
      ),
    ).toContain('permission denied');
    const seen = (who: Principal) =>
      asPrincipal(who, async ({ tx }) => {
        const rows = (await tx.execute(
          sql`select id from document_intakes where id = ${intake}`,
        )) as unknown as unknown[];
        return rows.length;
      });
    expect(await seen(manager)).toBe(1);
    expect(await seen(accountant)).toBe(1);
    expect(await seen(engineer)).toBe(0);
    expect(await seen(principalFor('inventory_manager', [E]))).toBe(0);
    expect(await seen(principalFor('project_manager', [2]))).toBe(0);
  });

  it('show their masked copy to whoever writes the project, an identity paper only with documents.sensitive.read', async () => {
    const plain = await waitingIntake(false);
    const paper = await waitingIntake(true);
    expect(await readsFile(manager, plain.copy)).toBe(true);
    expect(await readsFile(manager, paper.copy)).toBe(true);
    expect(await readsFile(engineer, plain.copy)).toBe(false);
    expect(await readsFile(accountant, plain.copy)).toBe(false);
    const gm = await createTestPrincipal('general_manager', [E]);
    // A General Manager writes the company's projects but reads no identity paper.
    expect(await readsFile(gm, plain.copy)).toBe(true);
    expect(await readsFile(gm, paper.copy)).toBe(false);
    // Once it no longer waits, the copy is read only with a document that names it.
    await asMigrator(
      (m) => m`update document_intakes set state = 'rejected', reject_reason = 'not a bill'
                where masked_file_id = ${plain.copy}`,
    );
    expect(await readsFile(manager, plain.copy)).toBe(false);
  });
});

describe('document_settings', () => {
  it('are read in the company, written only by an Executive as themselves', async () => {
    await asMigrator((m) => m`delete from document_settings where entity_id = 2`);
    const write = (who: Principal, trial: boolean) =>
      asPrincipal(who, ({ tx }) =>
        tx.execute(sql`insert into document_settings (entity_id, trial, updated_by)
                       values (2, ${trial}, ${who.id})
                       on conflict (entity_id) do update set trial = excluded.trial,
                                                         updated_by = excluded.updated_by`),
      );
    const gm = await createTestPrincipal('general_manager', [2]);
    expect(await failure(write(gm, false))).toContain('row-level security');
    await write(principalFor('executive', [2], { id: executive.id }), false);
    const read = (who: Principal) =>
      asPrincipal(
        who,
        async ({ tx }) =>
          (await tx.execute(
            sql`select trial from document_settings where entity_id = 2`,
          )) as unknown as { trial: boolean }[],
      );
    expect(await read(gm)).toEqual([{ trial: false }]);
    expect(await read(principalFor('field_engineer', [E]))).toEqual([]);
    expect(
      await failure(
        asMigrator((m) => m`update document_settings set entity_id = 3 where entity_id = 2`),
      ),
    ).toContain('stays its company');
    const [row] = await withoutContext<{ n: number }>(
      sql`select count(*)::int as n from document_settings`,
    );
    expect(row?.n).toBe(0);
  });
});

describe('the J7 definers', () => {
  it('refuse a caller without their grant', async () => {
    const calls = [
      sql`select * from app.document_intake_receive(${newId()}::uuid)`,
      sql`select * from app.document_intake_facts(${newId()}::uuid)`,
      sql`select app.document_intake_scanned(${newId()}::uuid, true)`,
      sql`select app.document_intake_masked(${newId()}::uuid, ${newId()}::uuid, 'b', 'k', 'image/jpeg', 1, ${SHA})`,
      sql`select app.document_intake_classified(${newId()}::uuid, null, null, 'trial', null, null, 0.85)`,
      sql`select * from app.documents_request_deliver(${newId()}::uuid, '["words"]'::jsonb)`,
    ];
    // A Project Manager and an Executive hold neither documents.classify nor messaging.process.
    for (const who of [manager, principalFor('executive', [E], { id: executive.id })]) {
      for (const call of calls) {
        expect(await failure(asPrincipal(who, ({ tx }) => tx.execute(call)))).toMatch(
          /is required/,
        );
      }
    }
    // The check before an ask needs projects.write over the project.
    expect(
      await failure(
        asPrincipal(accountant, ({ tx }) =>
          tx.execute(sql`select app.documents_request_check(${project}::uuid)`),
        ),
      ),
    ).toContain('projects.write is required');
    expect(
      await failure(
        asPrincipal(engineer, ({ tx }) =>
          tx.execute(sql`select app.documents_request_check(${project}::uuid)`),
        ),
      ),
    ).toContain('project not found');
  });

  it('keep the route helper away from every request role', async () => {
    const [row] = await withoutContext<{ granted: boolean }>(sql`
      select has_function_privilege('app_user', 'app.documents_request_route(smallint, uuid)',
                                    'execute') as granted`);
    expect(row?.granted).toBe(false);
  });

  it('count documents.classify among the platform-only permissions', async () => {
    const [row] = await withoutContext<{ held: boolean }>(
      sql`select 'documents.classify' = any (app.platform_only_permissions()) as held`,
    );
    expect(row?.held).toBe(true);
  });
});

describe('the queue’s definers', () => {
  it('file and reject only for a person who writes the project', async () => {
    const { intake } = await waitingIntake(false);
    const file = (who: Principal) =>
      asPrincipal(who, ({ tx }) =>
        tx.execute(sql`select app.document_intake_file_by_person(${intake}::uuid,
                         'electricity_bill', null, ${newId()}::uuid)`),
      );
    const reject = (who: Principal) =>
      asPrincipal(who, ({ tx }) =>
        tx.execute(sql`select app.document_intake_reject(${intake}::uuid, 'Not a bill')`),
      );
    expect(await failure(file(accountant))).toContain('are required');
    expect(await failure(reject(accountant))).toContain('is required');
    expect(await failure(file(engineer))).toContain('document not found');
    // An engineer on the project who does not own its customer files nothing (review M1).
    await asMigrator(
      (m) => m`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${newId()}, ${E}, ${project}, ${engineer.id}, ${manager.id})
        on conflict do nothing`,
    );
    expect(await failure(file(engineer))).toContain('documents.write over the customer');
    expect(await failure(reject(engineer))).toContain('document not found');
    const workers = principalFor('system:workers', [E]);
    expect(await failure(reject(workers))).toContain('is required');
  });

  it('keep an identity paper to holders of documents.sensitive.read', async () => {
    const { intake } = await waitingIntake(true);
    const gm = await createTestPrincipal('general_manager', [E]);
    expect(
      await failure(
        asPrincipal(gm, ({ tx }) =>
          tx.execute(sql`select app.document_intake_reject(${intake}::uuid, 'Not a bill')`),
        ),
      ),
    ).toContain('documents.sensitive.read');
  });
});
