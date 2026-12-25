import { isDeepStrictEqual } from 'node:util';
import {
  AGENT_FORBIDDEN_PERMISSIONS,
  hasGrant,
  newId,
  STAFF_ROLE_KEYS,
  type Principal,
  type StaffRoleKey,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  AGENT_MATRIX,
  asMigrator,
  asPrincipal,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  principalFor,
  SWEEP_POOLS,
  tierId,
  withoutContext,
  withoutContextOn,
  type SweepPool,
} from '../../src/testing/index';

/*
 * J3 customer documents (docs/03-roadmap-appendix/phase4.md §6.3, SECURITY §5, §11 items 7 and 8):
 * documents and their files by documents.read per scope, a sensitive one only with
 * documents.sensitive.read, an identity document's last four digits likewise and only while its
 * document stays filed, uploads only for a customer the uploader may file for, and the
 * completeness definer, asked for a customer and for a project. Every number here is made up.
 */

afterAll(closeDb);

const SHA = 'd'.repeat(64);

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

/** A customer of `entityIds`, owned in each by `ownerId`. */
async function customer(ownerId: string, entityIds: readonly number[] = [1]): Promise<string> {
  const account = newId();
  await asMigrator(async (m) => {
    await m`insert into accounts (id, type, name, created_by)
      values (${account}, 'household', 'documents test customer', ${ownerId})`;
    for (const e of entityIds) {
      await m`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${account}, ${e}, ${ownerId}, ${ownerId})`;
    }
  });
  return account;
}

/** A checked customer document of `account` in company `entityId`, uploaded by `uploadedBy`. */
async function documentFile(
  entityId: number,
  account: string,
  uploadedBy: string,
): Promise<string> {
  const id = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                status, scan_result, account_id, created_by)
      values (${id}, ${entityId}, 'customer_document', 'test', ${`files/${id}.jpg`}, 'photo.jpg',
              'image/jpeg', 10, ${SHA}, 'ready',
              ${JSON.stringify({ sanitising: 'masked', verdict: 'not_scanned' })}::jsonb, ${account}, ${uploadedBy})`,
  );
  return id;
}

/** A filed document, written as the table owner, under the requirement of its kind unless said. */
async function fileDirectly(
  entityId: number,
  account: string,
  file: string,
  kind: 'electricity_bill' | 'identity_proof',
  filedBy: string,
  requirement: string | null = kind,
): Promise<string> {
  const id = newId();
  const sensitive = kind === 'identity_proof';
  await asMigrator(async (m) => {
    await m`insert into documents (id, entity_id, account_id, requirement_key, kind, file_id,
                                   sensitive, filed_by_kind, filed_by)
      values (${id}, ${entityId}, ${account}, ${requirement}, ${kind}, ${file}, ${sensitive}, 'person',
              ${filedBy})`;
    if (sensitive) {
      await m`insert into identity_documents (id, entity_id, account_id, document_id, kind, last4,
                                              masked_file_id, created_by)
        values (${newId()}, ${entityId}, ${account}, ${id}, 'aadhaar', '0123', ${file}, ${filedBy})`;
    }
  });
  return id;
}

async function ids(
  principal: Principal,
  table: string,
  wanted: readonly string[],
): Promise<string[]> {
  const rows = await asPrincipal(
    principal,
    ({ tx }) =>
      tx.execute(
        sql`select id::text from ${sql.identifier(table)}
             where id = any(${`{${wanted.join(',')}}`}::uuid[])`,
      ) as unknown as Promise<{ id: string }[]>,
  );
  return rows.map((r) => r.id).sort();
}

async function lastFours(principal: Principal, documentId: string): Promise<string[]> {
  const rows = await asPrincipal(
    principal,
    ({ tx }) =>
      tx.execute(
        sql`select last4 from identity_documents where document_id = ${documentId}`,
      ) as unknown as Promise<{ last4: string }[]>,
  );
  return rows.map((r) => r.last4);
}

describe('documents and their files by documents.read, a sensitive one only with documents.sensitive.read', () => {
  let owner: Principal;
  let account: string;
  let billFile: string;
  let idFile: string;
  let bill: string;
  let idDoc: string;

  beforeAll(async () => {
    owner = await createTestPrincipal('field_engineer', [1]);
    account = await customer(owner.id);
    billFile = await documentFile(1, account, owner.id);
    idFile = await documentFile(1, account, owner.id);
    bill = await fileDirectly(1, account, billFile, 'electricity_bill', owner.id);
    idDoc = await fileDirectly(1, account, idFile, 'identity_proof', owner.id);
  });

  it.each(STAFF_ROLE_KEYS)(
    '%s acting in company 1, not the customer’s owner, reads what its grants say',
    async (role: StaffRoleKey) => {
      const principal = principalFor(role, [1]);
      const reads = hasGrant(principal.permissions, 'documents.read', 'entity');
      const sensitive =
        reads && hasGrant(principal.permissions, 'documents.sensitive.read', 'entity');
      const documents = [...(reads ? [bill] : []), ...(sensitive ? [idDoc] : [])].sort();
      const files = [...(reads ? [billFile] : []), ...(sensitive ? [idFile] : [])].sort();
      expect(await ids(principal, 'documents', [bill, idDoc])).toEqual(documents);
      expect(await ids(principal, 'files', [billFile, idFile])).toEqual(files);
      expect(await lastFours(principal, idDoc)).toEqual(sensitive ? ['0123'] : []);
    },
  );

  it.each(['field_engineer', 'tele_caller_lc', 'store_manager'] as const)(
    'a %s who owns the customer reads the bill, never the identity paper or its last four digits',
    async (role) => {
      const principal = principalFor(role, [1], { id: owner.id });
      expect(await ids(principal, 'documents', [bill, idDoc])).toEqual([bill]);
      // Their own upload, once filed as sensitive, is read only through the document's rule.
      expect(await ids(principal, 'files', [billFile, idFile])).toEqual([billFile]);
      expect(await lastFours(principal, idDoc)).toEqual([]);
    },
  );

  it('shows none of it acting in another company, or without a context', async () => {
    const executive = principalFor('executive', [2]);
    expect(await ids(executive, 'documents', [bill, idDoc])).toEqual([]);
    expect(await ids(executive, 'files', [billFile, idFile])).toEqual([]);
    for (const table of ['documents', 'identity_documents', 'document_requirements']) {
      const [row] = await withoutContext<{ n: number }>(
        sql`select count(*)::int as n from ${sql.identifier(table)}`,
      );
      expect({ table, n: row?.n }).toEqual({ table, n: 0 });
    }
  });

  it('no agent principal holds documents.sensitive.read, so none reads a sensitive row', async () => {
    expect(AGENT_FORBIDDEN_PERMISSIONS).toContain('documents.sensitive.read');
    for (const role of Object.keys(AGENT_MATRIX) as (keyof typeof AGENT_MATRIX)[]) {
      const agent = principalFor(role, [1]);
      expect(hasGrant(agent.permissions, 'documents.sensitive.read', 'own')).toBe(false);
      expect(await ids(agent, 'documents', [idDoc])).toEqual([]);
      expect(await ids(agent, 'files', [idFile])).toEqual([]);
      expect(await lastFours(agent, idDoc)).toEqual([]);
    }
  });

  it('keeps no column that could hold more of a number than its last four digits', async () => {
    const columns = await withoutContext<{ column_name: string }>(sql`
      select column_name from information_schema.columns
       where table_schema = 'public' and table_name = 'identity_documents' order by 1`);
    expect(columns.map((c) => c.column_name)).toEqual([
      'account_id',
      'created_at',
      'created_by',
      'document_id',
      'entity_id',
      'id',
      'kind',
      'last4',
      'masked_file_id',
    ]);
    for (const last4 of ['01234', '234567890123', '12a4']) {
      expect(
        await failure(
          asMigrator(
            (m) => m`insert into identity_documents (id, entity_id, account_id, document_id, kind,
                                                     last4, masked_file_id, created_by)
              values (${newId()}, 1, ${account}, ${idDoc}, 'aadhaar', ${last4}, ${idFile}, ${owner.id})`,
          ),
        ),
      ).toContain('identity_documents_last4_check');
    }
  });

  it('keeps identity and bank papers sensitive, whoever writes them', async () => {
    const file = await documentFile(1, account, owner.id);
    expect(
      await failure(
        asMigrator(
          (m) => m`insert into documents (id, entity_id, account_id, kind, file_id, sensitive,
                                          filed_by_kind, filed_by)
            values (${newId()}, 1, ${account}, 'bank_proof', ${file}, false, 'person', ${owner.id})`,
        ),
      ),
    ).toContain('documents_sensitive_check');
  });
});

describe('an upload of a customer document names a customer the uploader may file for', () => {
  const tryUpload = (principal: Principal, account: string | null, entityId = 1) =>
    asPrincipal(principal, ({ tx }) => {
      const id = newId();
      return tx.execute(sql`insert into files (id, entity_id, purpose, bucket, key, name,
                                               content_type, size, sha256, status, account_id,
                                               created_by)
        values (${id}, ${entityId}, 'customer_document', 'test', ${`files/${id}.jpg`}, 'p.jpg',
                'image/jpeg', 1, ${SHA}, 'pending', ${account}, ${principal.id})`);
    }).then(
      () => true,
      () => false,
    );

  it.each(STAFF_ROLE_KEYS)(
    '%s uploads for a customer as its documents.write scope allows',
    async (role) => {
      const principal = await createTestPrincipal(role, [1]);
      const theirs = await customer(principal.id);
      const someoneElse = await createTestPrincipal('tele_caller_cc', [1]);
      const others = await customer(someoneElse.id);
      const own = hasGrant(principal.permissions, 'documents.write', 'own');
      const entity = hasGrant(principal.permissions, 'documents.write', 'entity');
      expect({ role, theirs: await tryUpload(principal, theirs) }).toEqual({ role, theirs: own });
      expect({ role, others: await tryUpload(principal, others) }).toEqual({
        role,
        others: entity,
      });
    },
  );

  it('refuses one naming no customer, or a customer the company does not know', async () => {
    const manager = await createTestPrincipal('project_manager', [1, 2]);
    const onlyIn2 = await customer(manager.id, [2]);
    expect(await tryUpload(manager, null)).toBe(false);
    expect(await tryUpload(manager, onlyIn2, 1)).toBe(false);
    expect(await tryUpload(manager, onlyIn2, 2)).toBe(true);
  });

  it('lets no other purpose name a customer', async () => {
    const executive = await createTestPrincipal('executive', [1]);
    const account = await customer(executive.id);
    expect(
      await failure(
        asMigrator(
          (m) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                      sha256, status, account_id, created_by)
            values (${newId()}, 1, 'consent_evidence', 'test', ${`files/${newId()}.jpg`}, 'p.jpg',
                    'image/jpeg', 1, ${SHA}, 'pending', ${account}, ${executive.id})`,
        ),
      ),
    ).toContain('files_account_check');
  });

  it('shows the uploader their upload until it is filed, then only through its document', async () => {
    const engineer = await createTestPrincipal('field_engineer', [1]);
    const account = await customer(engineer.id);
    const file = await documentFile(1, account, engineer.id);
    expect(await ids(engineer, 'files', [file])).toEqual([file]);
    // Filed as an identity paper by someone who may, the engineer no longer reads it.
    const manager = await createTestPrincipal('project_manager', [1]);
    await fileDirectly(1, account, file, 'identity_proof', manager.id);
    expect(await ids(engineer, 'files', [file])).toEqual([]);
    expect(await ids(principalFor('project_manager', [1]), 'files', [file])).toEqual([file]);
  });
});

describe('filing and unfiling under row security', () => {
  const insertDocument = (
    principal: Principal,
    values: { account: string; file: string; kind: string; sensitive: boolean; filedBy?: string },
  ) =>
    asPrincipal(principal, ({ tx }) =>
      tx.execute(sql`insert into documents (id, entity_id, account_id, kind, file_id, sensitive,
                                            filed_by_kind, filed_by)
        values (${newId()}, 1, ${values.account}, ${values.kind}, ${values.file}, ${values.sensitive},
                'person', ${values.filedBy ?? principal.id})`),
    ).then(
      () => true,
      () => false,
    );

  it('files a sensitive document only with documents.sensitive.read, and only as oneself', async () => {
    const gm = await createTestPrincipal('general_manager', [1]);
    const manager = await createTestPrincipal('project_manager', [1]);
    const account = await customer(gm.id);
    const file = await documentFile(1, account, gm.id);
    expect(
      await insertDocument(gm, { account, file, kind: 'identity_proof', sensitive: true }),
    ).toBe(false);
    expect(
      await insertDocument(manager, {
        account,
        file,
        kind: 'electricity_bill',
        sensitive: false,
        filedBy: gm.id,
      }),
    ).toBe(false);
    expect(
      await insertDocument(manager, { account, file, kind: 'identity_proof', sensitive: true }),
    ).toBe(true);
  });

  it('unfiles once, hides the identity document, and lets the file be filed again', async () => {
    const manager = await createTestPrincipal('project_manager', [1]);
    const account = await customer(manager.id);
    const file = await documentFile(1, account, manager.id);
    const document = await fileDirectly(1, account, file, 'identity_proof', manager.id);
    expect(await lastFours(manager, document)).toEqual(['0123']);
    const unfile = () =>
      asPrincipal(manager, ({ tx }) =>
        tx.execute(sql`update documents set unfiled_at = now(), unfiled_by = ${manager.id},
                                            unfiled_reason = 'filed against the wrong step'
                        where id = ${document}`),
      );
    await unfile();
    expect(await lastFours(manager, document)).toEqual([]);
    // Already unfiled: the policy no longer finds it, and the owner's guard refuses it too.
    await unfile();
    expect(
      await failure(
        asMigrator(
          (m) =>
            m`update documents set unfiled_reason = 'changed afterwards' where id = ${document}`,
        ),
      ),
    ).toContain('an unfiled document stays unfiled');
    expect(
      await insertDocument(manager, { account, file, kind: 'identity_proof', sensitive: true }),
    ).toBe(true);
  });
});

describe('requirements and the completeness check (PRJ-03)', () => {
  it('lets only an Executive add or change a requirement; every principal of the company reads them', async () => {
    const executive = await createTestPrincipal('executive', [1]);
    const gm = await createTestPrincipal('general_manager', [1]);
    const write = (principal: Principal) =>
      asPrincipal(principal, ({ tx }) =>
        tx.execute(sql`update document_requirements set position = position, updated_by = ${principal.id}
                        where entity_id = 1 returning id`),
      ).then((rows) => (rows as unknown as unknown[]).length);
    expect(await write(gm)).toBe(0);
    expect(await write(executive)).toBeGreaterThan(0);
    const [seen] = (await asPrincipal(principalFor('field_engineer', [1]), ({ tx }) =>
      tx.execute(sql`select count(*)::int as n from document_requirements where entity_id = 1`),
    )) as unknown as { n: number }[];
    expect(seen?.n).toBeGreaterThan(0);
  });

  it('answers the mandatory keys not yet filed, counting a sensitive document its caller cannot read', async () => {
    const manager = await createTestPrincipal('project_manager', [1]);
    const account = await customer(manager.id);
    const missing = (principal: Principal) =>
      asPrincipal(principal, ({ tx }) =>
        tx.execute(sql`select app.documents_missing(1::smallint, ${account}::uuid, null::uuid,
                                                    'standard', 'survey') as keys`),
      ).then((rows) => (rows as unknown as { keys: string[] }[])[0]?.keys);
    expect(await missing(manager)).toEqual(['electricity_bill', 'identity_proof', 'site_photos']);
    await fileDirectly(
      1,
      account,
      await documentFile(1, account, manager.id),
      'identity_proof',
      manager.id,
    );
    await fileDirectly(
      1,
      account,
      await documentFile(1, account, manager.id),
      'electricity_bill',
      manager.id,
    );
    // The General Manager reads no identity paper, yet it counts as filed.
    expect(await missing(principalFor('general_manager', [1]))).toEqual(['site_photos']);
  });

  describe('counts a filed paper only where it belongs', () => {
    const SURVEY = ['electricity_bill', 'identity_proof', 'site_photos'];
    let manager: Principal;
    let account: string;

    beforeAll(async () => {
      manager = await createTestPrincipal('project_manager', [1, 2]);
    });

    // A customer the two companies share, with nothing filed.
    beforeEach(async () => {
      account = await customer(manager.id, [1, 2]);
    });

    const missingIn = (entityId: number) =>
      asPrincipal(manager, ({ tx }) =>
        tx.execute(sql`select app.documents_missing(${entityId}::smallint, ${account}::uuid,
                                                    null::uuid, 'standard', 'survey') as keys`),
      ).then((rows) => (rows as unknown as { keys: string[] }[])[0]?.keys);

    /** Files a bill in the company, under its own requirement unless said. */
    const fileBill = async (entityId: number, requirement?: string | null) =>
      fileDirectly(
        entityId,
        account,
        await documentFile(entityId, account, manager.id),
        'electricity_bill',
        manager.id,
        requirement,
      );

    it('in the company it was given to, not in another that shares the customer', async () => {
      await fileBill(2);
      expect(await missingIn(1)).toEqual(SURVEY);
      expect(await missingIn(2)).toEqual(['identity_proof', 'site_photos']);
    });

    it.each([
      ['another requirement', 'property_papers'],
      ['no requirement', null],
    ])('not when a paper of the right kind is filed under %s', async (_what, requirement) => {
      await fileBill(1, requirement);
      expect(await missingIn(1)).toEqual(SURVEY);
      await fileBill(1);
      expect(await missingIn(1)).toEqual(['identity_proof', 'site_photos']);
    });

    it('not when the requirement does not accept a paper of its kind', async () => {
      await fileBill(1, 'identity_proof');
      expect(await missingIn(1)).toEqual(SURVEY);
    });
  });

  it('refuses the check to a caller with neither documents.read nor projects.read, or in another company', async () => {
    const account = newId();
    const call = (principal: Principal) =>
      asPrincipal(principal, ({ tx }) =>
        tx.execute(sql`select app.documents_missing(1::smallint, ${account}::uuid, null::uuid,
                                                    'standard', 'survey')`),
      );
    expect(await failure(call(principalFor('inventory_manager', [1])))).toContain(
      'documents_missing needs',
    );
    expect(await failure(call(principalFor('project_manager', [2])))).toContain(
      'documents_missing needs',
    );
  });
});

describe('the completeness check asked with a project answers only for that customer’s project', () => {
  /** The one refusal, whichever condition failed: it tells no project that exists from one that does not. */
  const REFUSAL = {
    code: '42501',
    message: 'documents_missing needs documents.read over the customer, or a project',
  };
  /** What the seeded survey asks for, none of it filed for either customer. */
  const SURVEY = ['electricity_bill', 'identity_proof', 'site_photos'];

  type Answer = string[] | { code: string | undefined; message: string };
  interface Ask {
    account: string | null;
    project: string | null;
    entityId?: number | null;
  }

  /** The person who owns both customers and no project, and is asked nothing. */
  let seller: Principal;
  let engineer: Principal;
  let colleague: Principal;
  let account: string;
  let otherAccount: string;
  /** Projects of company 1: the engineer's and the colleague's of `account`, one of the other customer. */
  let theirs: string;
  let colleagues: string;
  let otherCustomers: string;
  /** The same customer's project in company 2. */
  let elsewhere: string;
  const projects: string[] = [];
  const orders: string[] = [];

  /** A project of `accountId` in `entityId`, with the people assigned to it. */
  async function project(
    entityId: number,
    accountId: string,
    ownerId: string,
    assigned: readonly string[] = [],
  ): Promise<string> {
    const order = newId();
    const id = newId();
    orders.push(order);
    projects.push(id);
    await asMigrator(async (m) => {
      await m`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${entityId}, ${`DMS/SO/2098-99/${order.slice(-8)}`}, '2098-99', ${accountId},
                'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
                ${ownerId}, ${ownerId})`;
      await m`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                 scheme, flow, owner_id, created_by)
        values (${id}, ${entityId}, ${`DMS/PRJ/2098-99/${id.slice(-8)}`}, '2098-99', ${order},
                ${accountId}, 'farmer_pumps', 'none', 'standard', ${ownerId}, ${ownerId})`;
      for (const person of assigned) {
        await m`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
          values (${newId()}, ${entityId}, ${id}, ${person}, ${ownerId})`;
      }
    });
    return id;
  }

  beforeAll(async () => {
    seller = await createTestPrincipal('tele_caller_cc', [1]);
    engineer = await createTestPrincipal('field_engineer', [1]);
    colleague = await createTestPrincipal('field_engineer', [1]);
    account = await customer(seller.id, [1, 2]);
    otherAccount = await customer(seller.id);
    theirs = await project(1, account, seller.id, [engineer.id]);
    colleagues = await project(1, account, seller.id, [colleague.id]);
    otherCustomers = await project(1, otherAccount, seller.id, [engineer.id]);
    elsewhere = await project(2, account, seller.id, [engineer.id]);
  });

  afterAll(async () => {
    await asMigrator(async (m) => {
      await m`delete from project_assignments where project_id::text = any(${projects})`;
      await m`delete from projects where id::text = any(${projects})`;
      await m`delete from sales_orders where id::text = any(${orders})`;
    });
  });

  const check = ({ account: a, project: p, entityId = 1 }: Ask) =>
    sql`select app.documents_missing(${entityId}::smallint, ${a}::uuid, ${p}::uuid,
                                     'standard', 'survey') as keys`;

  /** The keys answered, or the refusal as the database worded it. */
  async function answerOf(rows: Promise<unknown>): Promise<Answer> {
    try {
      return ((await rows) as { keys: string[] }[])[0]?.keys ?? [];
    } catch (e) {
      const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
      if (!(cause instanceof Error)) throw e;
      return { code: (cause as { code?: string }).code, message: cause.message };
    }
  }

  /** What `principal` is answered, which both request pools must give alike. */
  async function ask(principal: Principal, asked: Ask): Promise<Answer> {
    const on = (pool: SweepPool) =>
      answerOf(asPrincipalOn(principal, pool, ({ tx }) => tx.execute(check(asked))));
    const [first, second] = [await on('app_user'), await on('app_reader')];
    expect(second).toEqual(first);
    return first;
  }

  /** What a step's guard is answered of the same project, by app.project_missing_documents(). */
  const askStep = (principal: Principal, projectId: string): Promise<Answer> =>
    answerOf(
      asPrincipal(principal, ({ tx }) =>
        tx.execute(sql`select array(select app.project_missing_documents(${projectId}::uuid,
                                                                         'survey')) as keys`),
      ),
    );

  /** A person of company 1 holding these grants alone. */
  const holding = (
    permissions: Principal['permissions'],
    overrides: Partial<Principal> = {},
  ): Principal => principalFor('field_engineer', [1], { permissions, ...overrides });

  it('answers a Field Engineer on the project they are assigned to, as its step’s guard does', async () => {
    expect(await ask(engineer, { account, project: theirs })).toEqual(SURVEY);
    expect(await askStep(engineer, theirs)).toEqual(SURVEY);
  });

  it('answers the project’s owner at own scope', async () => {
    const converter = await createTestPrincipal('tele_caller_lc', [1]);
    const own = await project(1, account, converter.id);
    expect(await ask(converter, { account, project: own })).toEqual(SURVEY);
    expect(await askStep(converter, own)).toEqual(SURVEY);
  });

  it('refuses a Field Engineer a colleague’s project, though it is the customer’s', async () => {
    expect(await ask(engineer, { account, project: colleagues })).toEqual(REFUSAL);
    expect(await askStep(engineer, colleagues)).toMatchObject({ code: '42501' });
    expect(await ask(colleague, { account, project: colleagues })).toEqual(SURVEY);
  });

  it('refuses a Field Engineer their own project with another customer’s id', async () => {
    expect(await ask(engineer, { account: otherAccount, project: theirs })).toEqual(REFUSAL);
    expect(await ask(engineer, { account, project: otherCustomers })).toEqual(REFUSAL);
  });

  it('refuses in the same words a project not theirs, one of another customer, one that does not exist and none', async () => {
    const refusals = [
      await ask(engineer, { account, project: colleagues }),
      await ask(engineer, { account, project: otherCustomers }),
      await ask(engineer, { account, project: newId() }),
      await ask(engineer, { account, project: null }),
    ];
    expect(refusals).toEqual([REFUSAL, REFUSAL, REFUSAL, REFUSAL]);
  });

  it('is not opened by projects.write, even on the person’s own project', async () => {
    for (const scope of ['own', 'entity'] as const) {
      const writer = holding([{ key: 'projects.write', scope }], { id: engineer.id });
      expect(await ask(writer, { account, project: theirs })).toEqual(REFUSAL);
    }
  });

  it('answers projects.read of the whole company for any project of the customer, never without one', async () => {
    const reader = holding([{ key: 'projects.read', scope: 'entity' }]);
    expect(await ask(reader, { account, project: theirs })).toEqual(SURVEY);
    expect(await ask(reader, { account, project: colleagues })).toEqual(SURVEY);
    expect(await askStep(reader, colleagues)).toEqual(SURVEY);
    expect(await ask(reader, { account, project: null })).toEqual(REFUSAL);
    expect(await ask(reader, { account, project: otherCustomers })).toEqual(REFUSAL);
  });

  it.each(['project_manager', 'general_manager'] as const)(
    'answers a %s of the company, and refuses them a project of another customer or none that exists',
    async (role) => {
      const manager = principalFor(role, [1]);
      expect(await ask(manager, { account, project: theirs })).toEqual(SURVEY);
      expect(await askStep(manager, theirs)).toEqual(SURVEY);
      expect(await ask(manager, { account, project: null })).toEqual(SURVEY);
      expect(await ask(manager, { account, project: otherCustomers })).toEqual(REFUSAL);
      expect(await ask(manager, { account, project: newId() })).toEqual(REFUSAL);
    },
  );

  it('holds a reader of the customer’s documents to the customer’s projects too', async () => {
    // By the whole company's documents alone, and as the customer's owner alone.
    const readers = [
      holding([{ key: 'documents.read', scope: 'entity' }]),
      holding([{ key: 'documents.read', scope: 'own' }], { id: seller.id }),
    ];
    for (const reader of readers) {
      expect(await ask(reader, { account, project: null })).toEqual(SURVEY);
      expect(await ask(reader, { account, project: theirs })).toEqual(SURVEY);
      expect(await ask(reader, { account, project: otherCustomers })).toEqual(REFUSAL);
      expect(await ask(reader, { account, project: newId() })).toEqual(REFUSAL);
    }
    // Documents at own scope open nothing of a customer someone else owns, whatever other customer
    // is theirs, and owning the customer opens nothing without them.
    await customer(colleague.id);
    const stranger = holding([{ key: 'documents.read', scope: 'own' }], { id: colleague.id });
    expect(await ask(stranger, { account, project: theirs })).toEqual(REFUSAL);
    expect(await ask(holding([], { id: seller.id }), { account, project: theirs })).toEqual(
      REFUSAL,
    );
    // Owned by the engineer in company 2 alone, the customer is not theirs in company 1.
    const shared = await customer(seller.id, [1]);
    await asMigrator(
      (m) => m`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${shared}, 2, ${engineer.id}, ${seller.id})`,
    );
    const ownerInTwo = holding([{ key: 'documents.read', scope: 'own' }], {
      id: engineer.id,
      entityIds: [1, 2],
    });
    expect(await ask(ownerInTwo, { account: shared, project: null, entityId: 2 })).toEqual(SURVEY);
    expect(await ask(ownerInTwo, { account: shared, project: null, entityId: 1 })).toEqual(REFUSAL);
  });

  it.each(STAFF_ROLE_KEYS)(
    '%s, on neither the customer nor the project, is answered as their company-wide reads say',
    async (role: StaffRoleKey) => {
      const principal = principalFor(role, [1]);
      const reads =
        hasGrant(principal.permissions, 'documents.read', 'entity') ||
        hasGrant(principal.permissions, 'projects.read', 'entity');
      expect(await ask(principal, { account, project: theirs })).toEqual(reads ? SURVEY : REFUSAL);
    },
  );

  it('takes the project of the company it is asked in, and no company outside the request', async () => {
    const both = principalFor('project_manager', [1, 2]);
    expect(await ask(both, { account, project: elsewhere, entityId: 2 })).toEqual(SURVEY);
    // The same customer's project, of the other company the person also acts in.
    expect(await ask(both, { account, project: elsewhere, entityId: 1 })).toEqual(REFUSAL);
    expect(await ask(both, { account, project: theirs, entityId: 2 })).toEqual(REFUSAL);
    const inTwo = principalFor('project_manager', [2]);
    expect(await ask(inTwo, { account, project: theirs })).toEqual(REFUSAL);
    expect(await askStep(inTwo, theirs)).toMatchObject({ code: '42501' });
  });

  it('refuses a call that names no company, whatever else it names and whoever asks', async () => {
    const askers = {
      documents: principalFor('project_manager', [1]),
      projects: holding([{ key: 'projects.read', scope: 'entity' }]),
      engineer,
      seller: holding([{ key: 'documents.read', scope: 'own' }], { id: seller.id }),
    };
    const answers: unknown[] = [];
    for (const [who, principal] of Object.entries(askers)) {
      for (const a of [account, null]) {
        for (const p of [theirs, null]) {
          const answer = await ask(principal, { account: a, project: p, entityId: null });
          if (!isDeepStrictEqual(answer, REFUSAL)) {
            answers.push({ who, customer: a !== null, project: p !== null, answer });
          }
        }
      }
    }
    expect(answers).toEqual([]);
  });

  it('refuses a project with no customer named, and own scope with neither', async () => {
    const manager = principalFor('project_manager', [1]);
    expect(await ask(manager, { account: null, project: theirs })).toEqual(REFUSAL);
    expect(await ask(engineer, { account: null, project: theirs })).toEqual(REFUSAL);
    expect(await ask(engineer, { account: null, project: null })).toEqual(REFUSAL);
    // A reader of the whole company's documents may ask: of no customer, no paper is filed.
    expect(await ask(manager, { account: null, project: null })).toEqual(SURVEY);
  });

  it('answers an agent only for a project it reads, with that project’s customer', async () => {
    for (const role of Object.keys(AGENT_MATRIX) as (keyof typeof AGENT_MATRIX)[]) {
      const agent = principalFor(role, [1]);
      const reads =
        hasGrant(agent.permissions, 'projects.read', 'entity') ||
        hasGrant(agent.permissions, 'documents.read', 'entity');
      const expected = reads ? SURVEY : REFUSAL;
      expect({ role, answer: await ask(agent, { account, project: theirs }) }).toEqual({
        role,
        answer: expected,
      });
      expect({ role, answer: await ask(agent, { account, project: otherCustomers }) }).toEqual({
        role,
        answer: REFUSAL,
      });
    }
  });

  it('answers nobody with no context, on either pool', async () => {
    for (const pool of SWEEP_POOLS) {
      for (const asked of [theirs, newId(), null]) {
        expect(await answerOf(withoutContextOn(pool, check({ account, project: asked })))).toEqual(
          REFUSAL,
        );
      }
    }
  });
});
