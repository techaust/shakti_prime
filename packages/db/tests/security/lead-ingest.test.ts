import { createHash } from 'node:crypto';
import {
  newId,
  PLATFORM_ONLY_PERMISSIONS,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PIPELINE_SEED } from '../../seeds/pipelines';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  testPhone,
  withoutContext,
} from '../../src/testing/index';
import { crmFixture, type CrmFixture } from '../fixtures/crm';

// I1 Lead Ads, lead forms and website ingest (docs/03-roadmap-appendix/phase2.md §6.2): a
// company's connected forms and its website keys are an Executive's (crm.sources.write:all) in
// that company; a sealed Page token and a key's hash are never read back by a request role; a
// lead's qualification facts are read and written with the lead; and the ingest definers answer
// the platform's `crm.ingest.run` alone, in a company of the request. The role × company read of
// the three tables is in role-entity-matrix.test.ts. The suites never clean these tables, so every
// row here is found by this run's own ids.

afterAll(closeDb);

const PUMPS = PIPELINE_SEED[0];
if (!PUMPS) throw new Error('the seeded pipelines are missing');

/** The database's message for a refused statement (drizzle wraps it as the cause). */
async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return cause instanceof Error ? cause.message : String(cause);
  }
  throw new Error('expected the statement to fail');
}

async function rows<T = Record<string, unknown>>(principal: Principal, query: SQL): Promise<T[]> {
  return asPrincipal(principal, async ({ tx }) => (await tx.execute(query)) as unknown as T[]);
}

const workers = (entityIds: readonly number[]): Principal => ({
  ...principalFor('system:workers', entityIds),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
  kind: 'system',
});

let fx: CrmFixture;
let exec1: Principal;
let exec2: Principal;
const source = { id: newId(), external: `form${Date.now().toString()}` };
const key = { id: newId(), hash: `${'e'.repeat(48)}${Date.now().toString(16).padStart(16, '0')}` };

beforeAll(async () => {
  fx = await crmFixture();
  exec1 = await createTestPrincipal('executive', [1]);
  exec2 = await createTestPrincipal('executive', [2]);
  await asMigrator(async (m) => {
    await m`insert into ingest_sources (id, entity_id, provider, external_id, name, pipeline_id,
                                        page_token_sealed, created_by)
            values (${source.id}, 1, 'meta_leadgen', ${source.external}, 'Security form',
                    ${PUMPS.id}, ${m.json({ v: 1, sealed: 'not a real envelope' })}, ${exec1.id})`;
    await m`insert into ingest_keys (id, entity_id, label, key_hash, key_hint, created_by)
            values (${key.id}, 1, 'Security key', ${key.hash}, 'abcd', ${exec1.id})`;
  });
});

describe('ingest_sources and ingest_keys', () => {
  it('are read only by an Executive acting in their company', async () => {
    const read = (who: Principal) =>
      rows<{ n: number }>(
        who,
        sql`select (select count(*)::int from ingest_sources where id = ${source.id})
                 + (select count(*)::int from ingest_keys where id = ${key.id}) as n`,
      );
    expect(await read(exec1)).toEqual([{ n: 2 }]);
    expect(await read(exec2)).toEqual([{ n: 0 }]);
    expect(await read(fx.principals.gm)).toEqual([{ n: 0 }]);
    expect(await read(fx.principals.a)).toEqual([{ n: 0 }]);
    expect(await read(workers([1]))).toEqual([{ n: 0 }]);
    expect(
      await withoutContext<{ n: number }>(
        sql`select count(*)::int as n from ingest_sources where id = ${source.id}`,
      ).catch(() => [{ n: -1 }]),
    ).not.toEqual([{ n: 1 }]);
  });

  it('never let a request role read the sealed Page token or a key hash', async () => {
    expect(
      await failure(
        rows(exec1, sql`select page_token_sealed from ingest_sources where id = ${source.id}`),
      ),
    ).toMatch(/permission denied/);
    expect(
      await failure(rows(exec1, sql`select key_hash from ingest_keys where id = ${key.id}`)),
    ).toMatch(/permission denied/);
    const [grants] = await withoutContext<Record<string, boolean>>(sql`
      select has_column_privilege('app_user', 'ingest_sources', 'page_token_sealed', 'SELECT') as "appToken",
             has_column_privilege('app_reader', 'ingest_sources', 'page_token_sealed', 'SELECT') as "readerToken",
             has_column_privilege('readonly_reporter', 'ingest_sources', 'page_token_sealed', 'SELECT') as "reporterToken",
             has_column_privilege('app_user', 'ingest_keys', 'key_hash', 'SELECT') as "appHash",
             has_column_privilege('app_reader', 'ingest_keys', 'key_hash', 'SELECT') as "readerHash",
             has_column_privilege('app_user', 'ingest_sources', 'page_token_set', 'SELECT') as "tokenSet"`);
    expect(grants).toEqual({
      appToken: false,
      readerToken: false,
      reporterToken: false,
      appHash: false,
      readerHash: false,
      tokenSet: true,
    });
  });

  it('refuse a write by another company, a General Manager, and a key made revoked or used', async () => {
    const insertSource = (who: Principal, entityId: number) =>
      rows(
        who,
        sql`insert into ingest_sources (id, entity_id, provider, external_id, name, pipeline_id, created_by)
            values (${newId()}, ${entityId}, 'website', ${`site-${newId()}`}, 'Site', ${PUMPS.id}, ${who.id})`,
      );
    expect(await failure(insertSource(exec2, 1))).toMatch(/row-level security/);
    expect(await failure(insertSource(fx.principals.gm, 1))).toMatch(/row-level security/);
    expect(
      await failure(
        rows(
          exec1,
          sql`insert into ingest_keys (id, entity_id, label, key_hash, key_hint, revoked_at, revoked_by, created_by)
              values (${newId()}, 1, 'Born revoked', ${'f'.repeat(64)}, 'ffff', now(), ${exec1.id}, ${exec1.id})`,
        ),
      ),
    ).toMatch(/row-level security/);
    expect(
      await failure(
        rows(
          exec1,
          sql`insert into ingest_sources (id, entity_id, provider, external_id, name, pipeline_id, last_lead_at, created_by)
              values (${newId()}, 1, 'website', ${`site-${newId()}`}, 'Site', ${PUMPS.id}, now(), ${exec1.id})`,
        ),
      ),
    ).toMatch(/row-level security/);
    // Only the revoke changes a key, and a revoked key stays revoked.
    expect(
      await failure(
        rows(exec1, sql`update ingest_keys set label = 'Renamed' where id = ${key.id}`),
      ),
    ).toMatch(/permission denied/);
    const other = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into ingest_keys (id, entity_id, label, key_hash, key_hint, revoked_at, revoked_by, created_by)
               values (${other}, 1, 'Revoked', ${`${'d'.repeat(48)}${Date.now().toString(16).padStart(16, '0')}`}, 'dddd', now(), ${exec1.id}, ${exec1.id})`,
    );
    expect(
      await failure(
        rows(
          exec1,
          sql`update ingest_keys set revoked_at = now(), revoked_by = ${exec1.id} where id = ${other}`,
        ),
      ),
    ).toMatch(/stays revoked/);
  });

  // I1 re-check N2: the insert policy on its own, with no command before it.
  it("take a key only for a live website of the key's own company, by the policy alone", async () => {
    const both = await createTestPrincipal('executive', [1, 2]);
    const site = async (entityId: number, archived: boolean) => {
      const id = newId();
      await asMigrator(
        (
          m,
        ) => m`insert into ingest_sources (id, entity_id, provider, external_id, name, pipeline_id, archived_at, created_by)
                 values (${id}, ${entityId}, 'website', ${`site-${id}`}, 'Site', ${PUMPS.id},
                         ${archived ? new Date() : null}, ${exec1.id})`,
      );
      return id;
    };
    const insertKey = (sourceId: string) =>
      rows(
        both,
        sql`insert into ingest_keys (id, entity_id, label, key_hash, key_hint, source_id, created_by)
            values (${newId()}, 1, 'Site key', ${`${'c'.repeat(32)}${newId().replace(/-/g, '')}`}, 'cccc',
                    ${sourceId}, ${both.id}) returning id`,
      );
    expect(await insertKey(await site(1, false))).toHaveLength(1);
    for (const sourceId of [await site(2, false), await site(1, true), source.id]) {
      expect(await failure(insertKey(sourceId))).toMatch(/row-level security/);
    }
  });

  it('keep an archived source archived', async () => {
    const archived = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into ingest_sources (id, entity_id, provider, external_id, name, pipeline_id, archived_at, created_by)
               values (${archived}, 1, 'website', ${`site-${archived}`}, 'Old site', ${PUMPS.id}, now(), ${exec1.id})`,
    );
    expect(
      await failure(
        rows(
          exec1,
          sql`update ingest_sources set archived_at = null, updated_by = ${exec1.id} where id = ${archived}`,
        ),
      ),
    ).toMatch(/archived lead source/);
  });
});

describe('lead_qualifications', () => {
  it("are read with the lead, and written only by whoever may write it, never in another company's lead", async () => {
    const leadA = fx.leads.a[0] ?? '';
    await asMigrator(
      (
        m,
      ) => m`insert into lead_qualifications (opportunity_id, entity_id, roof_area_sq_ft, updated_by)
               values (${leadA}, 1, 600, ${fx.principals.a.id})
               on conflict (opportunity_id) do update set roof_area_sq_ft = 600`,
    );
    const read = (who: Principal) =>
      rows<{ n: number }>(
        who,
        sql`select count(*)::int as n from lead_qualifications where opportunity_id = ${leadA}`,
      );
    expect(await read(fx.principals.a)).toEqual([{ n: 1 }]);
    expect(await read(fx.principals.c)).toEqual([{ n: 0 }]);
    expect(await read(fx.principals.d)).toEqual([{ n: 0 }]);
    expect(await read(fx.principals.gm)).toEqual([{ n: 1 }]);

    const write = (who: Principal) =>
      rows(
        who,
        sql`update lead_qualifications set roof_area_sq_ft = 700, updated_by = ${who.id}
             where opportunity_id = ${leadA} returning opportunity_id`,
      );
    expect(await write(fx.principals.a)).toHaveLength(1);
    // Another caller of the company reads nothing to change; a reader of the lead without its
    // write scope is refused.
    expect(await write(fx.principals.c)).toHaveLength(0);
    // A row naming another company than its lead's is refused by the composite key.
    expect(
      await failure(
        asMigrator(
          (m) => m`insert into lead_qualifications (opportunity_id, entity_id, updated_by)
                   values (${fx.leads.d[0] ?? ''}, 1, ${fx.principals.a.id})`,
        ),
      ),
    ).toMatch(/foreign key/);
  });
});

describe('the ingest definers', () => {
  const ALL = [
    sql`select * from app.ingest_source('meta_leadgen', ${source.external})`,
    sql`select app.ingest_source_token(${source.id}::uuid)`,
    sql`select * from app.ingest_key_find(${key.hash})`,
    sql`select app.ingest_record_questions(${source.id}::uuid, '[]'::jsonb)`,
    sql`select * from app.ingest_customer(1::smallint, '+919800000000', 'farmer_pumps', now())`,
    sql`select * from app.ingest_candidates(1::smallint)`,
    sql`select * from app.ingest_team_lead(1::smallint)`,
    sql`select * from app.ingest_pipeline(1::smallint, null, 'farmer_pumps')`,
    sql`select * from app.ingest_lead_write(1::smallint, '{"mode":"create","channel":"website","pipelineKey":"farmer_pumps"}'::jsonb)`,
  ];

  it('answer only crm.ingest.run: every person, an agent and a request with no context are refused', async () => {
    for (const query of ALL) {
      for (const who of [exec1, fx.principals.gm, principalFor('agent:concierge', [1])]) {
        expect(await failure(rows(who, query))).toMatch(/crm\.ingest\.run is required/);
      }
      expect(await failure(withoutContext(query))).toMatch(/crm\.ingest\.run is required|denied/);
    }
  });

  it('refuse a company outside the request', async () => {
    for (const query of ALL.slice(3)) {
      expect(await failure(rows(workers([2]), query))).toMatch(/outside the request/);
    }
    // The token of another company's form is not given.
    expect(
      await rows(workers([2]), sql`select app.ingest_source_token(${source.id}::uuid) as t`),
    ).toEqual([{ t: null }]);
    // A delivery and a website request name no company until their form or key is found: those
    // two lookups answer the platform with none in the request, and say which company it is.
    expect(
      await rows(
        workers([]),
        sql`select entity_id from app.ingest_source('meta_leadgen', ${source.external})`,
      ),
    ).toEqual([{ entity_id: 1 }]);
    expect(
      await rows(workers([]), sql`select key_id, entity_id from app.ingest_key_find(${key.hash})`),
    ).toEqual([{ key_id: key.id, entity_id: 1 }]);
  });

  it('find the form, the token and the key for the platform, and the customer of a number, by ids only', async () => {
    const [found] = await rows(
      workers([1]),
      sql`select source_id, entity_id, pipeline_key, segment, has_page_token
            from app.ingest_source('meta_leadgen', ${source.external})`,
    );
    expect(found).toEqual({
      source_id: source.id,
      entity_id: 1,
      pipeline_key: PUMPS.key,
      segment: PUMPS.segment,
      has_page_token: true,
    });
    expect(
      await rows(workers([1]), sql`select app.ingest_source_token(${source.id}::uuid) as t`),
    ).toEqual([{ t: { v: 1, sealed: 'not a real envelope' } }]);
    const [entity] = await asMigrator(
      (m) => m<{ code: string }[]>`select code from entities where id = 1`,
    );
    expect(await rows(workers([1]), sql`select * from app.ingest_key_find(${key.hash})`)).toEqual([
      {
        key_id: key.id,
        entity_id: 1,
        entity_code: entity?.code,
        source_id: null,
        consent_channels: null,
        consent_purpose: null,
        consent_text_version: null,
      },
    ]);
    expect(
      await rows(
        workers([1]),
        sql`select app.ingest_record_questions(${source.id}::uuid,
              '[{"key":"full_name","label":null}]'::jsonb) as recorded`,
      ),
    ).toEqual([{ recorded: true }]);
    const contact = fx.contacts.a[0] ?? '';
    const [phone] = await asMigrator(
      (m) =>
        m<
          { e164: string }[]
        >`select e164 from contact_phones where contact_id = ${contact} limit 1`,
    );
    const [customer] = await rows(
      workers([1]),
      sql`select * from app.ingest_customer(1::smallint, ${phone?.e164 ?? ''}, 'farmer_pumps',
                                           now() - interval '30 days')`,
    );
    expect(Object.keys(customer ?? {}).sort()).toEqual(
      [
        'account_id',
        'contact_id',
        'contact_phone_id',
        'holder_id',
        'holder_team_id',
        'holder_works',
        'lead_id',
        'lead_owner_id',
        'lead_state',
        'language',
      ].sort(),
    );
    expect(
      await rows(
        workers([1]),
        sql`select * from app.ingest_customer(1::smallint, ${`+91${testPhone()}`}, 'farmer_pumps', now())`,
      ),
    ).toEqual([]);
  });

  it("refuse in app.ingest_lead_write() another company's customer or lead, a contact outside the lead's customer, an owner who does not work on leads in the company, and a channel no integration has", async () => {
    const phoneOf = async (contact: string) => {
      const [row] = await asMigrator(
        (m) =>
          m<{ id: string }[]>`select id from contact_phones where contact_id = ${contact} limit 1`,
      );
      return row?.id ?? '';
    };
    const write = (args: Record<string, unknown>) =>
      failure(
        rows(
          workers([1]),
          sql`select * from app.ingest_lead_write(1::smallint, ${JSON.stringify({
            channel: 'website',
            pipelineKey: PUMPS.key,
            accountType: 'farm',
            contact: { name: 'Refused', phone: '+919800000001', preferredLanguage: 'hinglish' },
            ...args,
          })}::jsonb)`,
        ),
      );
    const contactD = fx.contacts.d[0] ?? '';
    const contactA = fx.contacts.a[0] ?? '';
    const contactB = fx.contacts.b[0] ?? '';
    // Another company's customer, made a lead of company 1.
    expect(
      await write({
        mode: 'create',
        accountId: fx.accounts.d[0],
        contactId: contactD,
        contactPhoneId: await phoneOf(contactD),
        ownerId: null,
      }),
    ).toMatch(/not the company's/);
    // Another company's lead, attached to.
    expect(
      await write({
        mode: 'attach',
        leadId: fx.leads.d[0],
        accountId: fx.accounts.d[0],
        contactId: contactD,
        contactPhoneId: await phoneOf(contactD),
      }),
    ).toMatch(/not open in the company/);
    // A contact of another customer, on company 1's lead.
    expect(
      await write({
        mode: 'attach',
        leadId: fx.leads.a[0],
        contactId: contactB,
        contactPhoneId: await phoneOf(contactB),
      }),
    ).toMatch(/not the lead's customer's/);
    // A lead closed meanwhile is not attached to.
    await asMigrator(
      (m) => m`update opportunities set state = 'lost' where id = ${fx.leads.a[0] ?? ''}`,
    );
    try {
      expect(
        await write({
          mode: 'attach',
          leadId: fx.leads.a[0],
          contactId: contactA,
          contactPhoneId: await phoneOf(contactA),
        }),
      ).toMatch(/not open in the company/);
    } finally {
      await asMigrator(
        (m) => m`update opportunities set state = 'open' where id = ${fx.leads.a[0] ?? ''}`,
      );
    }
    // An owner who works on leads only in company 2.
    expect(await write({ mode: 'create', ownerId: fx.principals.d.id })).toMatch(
      /does not work on leads in the company/,
    );
    // A person's channels are refused.
    for (const channel of ['walk_in', 'referral', 'import', 'manual']) {
      expect(await write({ mode: 'create', channel, ownerId: fx.principals.a.id })).toMatch(
        /not an integration's/,
      );
    }
  });

  it('keep crm.ingest.run off every role but the platform, and in the database list', async () => {
    const [list] = await withoutContext<{ keys: string[] }>(
      sql`select app.platform_only_permissions() as keys`,
    );
    expect(list?.keys).toContain('crm.ingest.run');
    expect(list?.keys).toHaveLength(PLATFORM_ONLY_PERMISSIONS.length);
    const [held] = await asMigrator(
      (m) => m<{ roles: string[] }[]>`
        select coalesce(array_agg(r.key order by r.key), '{}') as roles
          from role_permissions rp join roles r on r.id = rp.role_id
         where rp.permission_key = 'crm.ingest.run'`,
    );
    expect(held?.roles).toEqual(['system:workers']);
    const [may] = await withoutContext<{ exec: boolean }>(
      sql`select app.role_may_hold('executive', 'crm.ingest.run') as exec`,
    );
    expect(may?.exec).toBe(false);
  });
});

describe('the messages that wait for a form (crm.sources.write:all)', () => {
  const RUN = Date.now().toString().slice(-9);
  const form = { mine: `7${RUN}1`, other: `7${RUN}2`, nobody: `7${RUN}3` };
  const mine = newId();
  const all = principalFor('executive');

  /** A message of Facebook's with a lead of each form, failed as its handler leaves it. */
  async function failed(forms: string[], code: string, entityId: number | null = null) {
    const id = newId();
    await asMigrator(async (m) => {
      const payload = {
        object: 'page',
        entry: [{ changes: forms.map((f) => ({ value: { form_id: f, leadgen_id: newId() } })) }],
      };
      await m`insert into webhook_inbox (id, provider, provider_event_id, payload_json,
                                         payload_sha256, signature_ok, attempts, failed_at,
                                         error_code, entity_id)
              values (${id}, 'meta_leadgen', ${id}, ${m.json(payload)},
                      ${createHash('sha256').update(id).digest('hex')}, true, 1, now(), ${code},
                      ${entityId})`;
    });
    return id;
  }
  const release = (who: Principal, id: string, causes: string[]) =>
    rows<{ inbox_id: string }>(
      who,
      sql`select inbox_id from app.ingest_source_release(${id}::uuid, ${`{${causes.join(',')}}`}::text[])`,
    ).then((r) => r.map((x) => x.inbox_id));
  const outcomes = (who: Principal, id: string, ids: string[]) =>
    rows(
      who,
      sql`select * from app.ingest_source_outcomes(${id}::uuid, ${`{${ids.join(',')}}`}::uuid[])`,
    ).then((r) => r[0]);
  const NOTHING = { came_in: 0, tests: 0, set_aside: 0, causes: [], waiting: 0 };

  beforeAll(async () => {
    await asMigrator(async (m) => {
      await m`insert into ingest_sources (id, entity_id, provider, external_id, name, pipeline_id, created_by)
              values (${mine}, 1, 'meta_leadgen', ${form.mine}, 'Waiting form', ${PUMPS.id}, ${exec1.id}),
                     (${newId()}, 2, 'meta_leadgen', ${form.other}, 'Another form', ${PUMPS.id}, ${exec2.id})`;
    });
  });

  it('refuses everyone but an Executive, and puts nothing back for another company’s request', async () => {
    const id = await failed([form.mine], 'form_unmapped');
    for (const who of [fx.principals.gm, fx.principals.a, workers([1])]) {
      expect(await failure(release(who, mine, ['form_unmapped']))).toMatch(/crm\.sources\.write/);
      expect(await failure(outcomes(who, mine, [id]))).toMatch(/crm\.sources\.write/);
    }
    const none = sql`select * from app.ingest_source_release(${mine}::uuid, '{form_unmapped}')`;
    expect(await failure(withoutContext(none))).toMatch(/crm\.sources\.write|denied/);
    expect(await release(exec2, mine, ['form_unmapped'])).toEqual([]);
    expect(await outcomes(exec2, mine, [id])).toEqual(NOTHING);
    // Its own company's request puts it back, once.
    expect(await release(exec1, mine, ['form_unmapped'])).toEqual([id]);
    expect(await release(exec1, mine, ['form_unmapped'])).toEqual([]);
    expect(await outcomes(exec1, mine, [id])).toEqual({ ...NOTHING, waiting: 1 });
  });

  it('puts back only what names this form, for the causes asked and a form’s own causes', async () => {
    const here = await failed([form.mine], 'form_map_incomplete');
    const kept = [
      await failed([form.nobody], 'form_map_incomplete'),
      // Read already for another company, though it names this form.
      await failed([form.mine], 'form_map_incomplete', 2),
      await failed([form.mine], 'payload_unreadable'),
      await failed([form.mine], 'page_token_refused'),
    ];
    expect(await release(exec1, mine, ['form_map_incomplete', 'payload_unreadable'])).toEqual([
      here,
    ]);
    expect(
      await asMigrator(
        (m) => m<{ n: number }[]>`select count(*)::int as n from webhook_inbox
                                   where id = any (${kept}) and failed_at is not null`,
      ),
    ).toEqual([{ n: 4 }]);
    // Only this form's messages are counted, whatever ids are sent.
    expect(await outcomes(exec1, mine, [here, kept[0] ?? ''])).toEqual({ ...NOTHING, waiting: 1 });
  });

  it('are counted lead by lead, and a form connected since is no longer unconnected', async () => {
    const read = async () => {
      const [r] = await rows<{
        h: {
          providers: {
            provider: string;
            forms: number | null;
            failures: { cause: string; count: number; again: string[] }[];
          }[];
        };
      }>(all, sql`select app.webhook_health(50) as h`);
      const found = r?.h.providers.find((p) => p.provider === 'meta_leadgen');
      const of = (cause: string) => found?.failures.find((f) => f.cause === cause);
      return {
        forms: found?.forms ?? 0,
        unconnected: of('form_not_connected')?.count ?? 0,
        unmatched: of('form_not_matched')?.count ?? 0,
        again: of('form_not_connected')?.again ?? [],
      };
    };
    const before = await read();
    const id = await failed([form.nobody, form.nobody, form.mine], 'form_unmapped');
    await failed([form.mine, form.mine], 'form_map_incomplete');
    const now = await read();
    expect(now.unconnected - before.unconnected).toBe(2);
    expect(now.unmatched - before.unmatched).toBe(2);
    expect(now.again).toContain(id);
    await asMigrator(
      (
        m,
      ) => m`insert into ingest_sources (id, entity_id, provider, external_id, name, pipeline_id, created_by)
               values (${newId()}, 1, 'meta_leadgen', ${form.nobody}, 'Connected since', ${PUMPS.id}, ${exec1.id})`,
    );
    const since = await read();
    expect(since.forms).toBe(now.forms + 1);
    expect(since.unconnected).toBe(before.unconnected);
    expect(since.again).not.toContain(id);
  });
});

describe('the messages of a form that changes hands (crm.sources.write:all)', () => {
  const formId = () =>
    `6${Date.now().toString().slice(-8)}${String(Math.floor(Math.random() * 1e6))}`;

  async function waiting(form: string, entityId: number | null = null, others: string[] = []) {
    const id = newId();
    await asMigrator(async (m) => {
      const payload = {
        entry: [form, ...others].map((f) => ({ changes: [{ value: { form_id: f } }] })),
      };
      await m`insert into webhook_inbox (id, provider, provider_event_id, payload_json, payload_sha256,
                                         entity_id)
              values (${id}, 'meta_leadgen', ${id}, ${m.json(payload)},
                      ${createHash('sha256').update(id).digest('hex')}, ${entityId})`;
    });
    return id;
  }
  const standing = async (id: string) => {
    const [r] = await asMigrator(
      (m) => m<{ entity_id: number | null; error_code: string | null; failed: boolean }[]>`
        select entity_id, error_code, failed_at is not null as failed
          from webhook_inbox where id = ${id}`,
    );
    return r;
  };
  const NOBODYS = { entity_id: null, error_code: 'form_unmapped', failed: true };
  const TO_READ = { entity_id: null, error_code: null, failed: false };

  const claim = async (id: string) => {
    const [r] = await rows<{ lease: string }>(
      workers([]),
      sql`select lease from app.webhook_claim(${id}::uuid, 60)`,
    );
    return r?.lease ?? '';
  };
  const mark = (id: string, lease: string, code: string, entityId: number | null) =>
    sql`select app.webhook_mark(${id}::uuid, ${lease}, 'failed', ${code}, ${entityId}::smallint)`;
  /** A message read and set aside, as the worker leaves it. */
  async function setAside(form: string, code: string, entityId: number | null, others?: string[]) {
    const id = await waiting(form, null, others);
    await rows(workers([]), mark(id, await claim(id), code, entityId));
    return id;
  }
  const connectAs = (by: Principal, entityId: number, form: string, id: string) =>
    sql`insert into ingest_sources (id, entity_id, provider, external_id, name, pipeline_id, created_by)
        values (${id}, ${entityId}, 'meta_leadgen', ${form}, 'Changing form', ${PUMPS.id}, ${by.id})`;
  const connect = async (by: Principal, entityId: number, form: string) => {
    const id = newId();
    await rows(by, connectAs(by, entityId, form, id));
    return id;
  };
  const archive = (id: string) =>
    sql`update ingest_sources set archived_at = now(), updated_by = ${exec1.id} where id = ${id}`;
  const letGo = (id: string) => sql`select app.ingest_source_let_go(${id}::uuid) as n`;
  const release = (id: string) =>
    sql`select inbox_id from app.ingest_source_release(${id}::uuid, '{form_unmapped}'::text[])`;

  /** Holds a transaction of one principal open after its work, until `commit()`. */
  async function held(who: Principal, work: (run: (q: SQL) => Promise<unknown>) => Promise<void>) {
    const open: { commit?: () => void; worked?: () => void } = {};
    const gate = new Promise<void>((resolve) => {
      open.commit = resolve;
    });
    const worked = new Promise<void>((resolve) => {
      open.worked = resolve;
    });
    const done = asPrincipal(who, async ({ tx }) => {
      await work((q) => tx.execute(q));
      open.worked?.();
      await gate;
    });
    await Promise.race([worked, done]);
    return {
      commit: () => {
        open.commit?.();
        return done;
      },
    };
  }
  /** Whether a promise is still waiting a moment later: for the lock the other one holds. */
  const waits = async (p: Promise<unknown>) =>
    (await Promise.race([
      p.then(() => 'done'),
      new Promise((resolve) => setTimeout(resolve, 400, 'waits')),
    ])) === 'waits';

  it('go back to nobody when it is disconnected, and to whoever connects it next', async () => {
    const form = formId();
    const first = await connect(exec1, 1, form);
    // Two leads came while nothing was matched: the reviewer's case.
    const [one, two] = [
      await setAside(form, 'form_map_incomplete', 1),
      await setAside(form, 'page_token_refused', 1),
    ];
    // Put back a moment ago and not read yet: filed under the company all the same.
    const again = await waiting(form, 1);
    expect(await standing(one)).toMatchObject({ entity_id: 1, error_code: 'form_map_incomplete' });
    await rows(exec1, archive(first));
    expect(await rows(exec1, letGo(first))).toEqual([{ n: 3 }]);
    for (const id of [one, two]) expect(await standing(id)).toEqual(NOBODYS);
    expect(await standing(again)).toEqual(TO_READ);
    // The company that let it go puts none back; the one that has it now takes both.
    expect(await rows(exec1, release(first))).toEqual([]);
    const second = await connect(exec2, 2, form);
    const taken = await rows<{ inbox_id: string }>(exec2, release(second));
    expect(taken.map((r) => r.inbox_id).sort()).toEqual([one, two].sort());
    expect(await standing(one)).toEqual(TO_READ);
  });

  it('are let go only by the form’s own company, once it is disconnected, and only its own', async () => {
    const form = formId();
    const mine = await connect(exec1, 1, form);
    const kept = formId();
    await connect(exec1, 1, kept);
    const own = await setAside(form, 'form_map_incomplete', 1);
    // Read already for another company, though it names this form.
    const theirs = await setAside(form, 'form_unmapped', null, [formId()]);
    await asMigrator((m) => m`update webhook_inbox set entity_id = 2 where id = ${theirs}`);
    // It also names a form the company keeps, so it stays its own.
    const both = await setAside(form, 'form_map_incomplete', 1, [kept]);
    // While it is connected nothing is let go, by anybody.
    expect(await rows(exec1, letGo(mine))).toEqual([{ n: 0 }]);
    await rows(exec1, archive(mine));
    for (const who of [fx.principals.gm, fx.principals.a, workers([1])]) {
      expect(await failure(rows(who, letGo(mine)))).toMatch(/crm\.sources\.write/);
    }
    expect(await failure(withoutContext(letGo(mine)))).toMatch(/crm\.sources\.write|denied/);
    expect(await rows(exec2, letGo(mine))).toEqual([{ n: 0 }]);
    expect(await standing(own)).toMatchObject({ entity_id: 1, error_code: 'form_map_incomplete' });
    expect(await rows(exec1, letGo(mine))).toEqual([{ n: 1 }]);
    expect(await standing(own)).toEqual(NOBODYS);
    expect(await standing(theirs)).toMatchObject({ entity_id: 2 });
    expect(await standing(both)).toMatchObject({ entity_id: 1, error_code: 'form_map_incomplete' });
    // Nothing else takes a message's company from it, not even its owner by hand.
    expect(
      await failure(
        asMigrator((m) => m`update webhook_inbox set entity_id = null where id = ${both}`),
      ),
    ).toMatch(/keeps the company/);
    const [grant] = await withoutContext<Record<string, boolean>>(sql`
      select has_function_privilege('public', 'app.ingest_source_let_go(uuid)', 'execute') as pub,
             has_function_privilege('app_reader', 'app.ingest_source_let_go(uuid)', 'execute') as reader,
             has_function_privilege('readonly_reporter', 'app.ingest_source_let_go(uuid)', 'execute') as reporter,
             has_function_privilege('app_user', 'app.webhook_form_lock(text,text[])', 'execute') as lock`);
    expect(grant).toEqual({ pub: false, reader: false, reporter: false, lock: false });
  });

  it('read as nobody’s while the form is being connected, are read again and not set aside', async () => {
    const form = formId();
    const id = await waiting(form);
    const lease = await claim(id);
    const source = newId();
    // The reader found no form; the form is connected, and not committed yet.
    const connecting = await held(exec1, async (run) => {
      await run(connectAs(exec1, 1, form, source));
      await run(release(source));
    });
    const marking = rows(workers([]), mark(id, lease, 'form_unmapped', null));
    expect(await waits(marking)).toBe(true);
    await connecting.commit();
    await marking;
    expect(await standing(id)).toEqual(TO_READ);
    // It may be read at once, by the worker or the sweep.
    expect(await claim(id)).not.toBe('');
  });

  it('set aside just before the form is connected, are found by the one that connects it', async () => {
    const form = formId();
    const id = await waiting(form);
    const lease = await claim(id);
    const marking = await held(workers([]), async (run) => {
      await run(mark(id, lease, 'form_unmapped', null));
    });
    const source = newId();
    const connecting = asPrincipal(exec1, async ({ tx }) => {
      await tx.execute(connectAs(exec1, 1, form, source));
      return (await tx.execute(release(source))) as unknown as { inbox_id: string }[];
    });
    expect(await waits(connecting)).toBe(true);
    await marking.commit();
    expect((await connecting).map((r) => r.inbox_id)).toEqual([id]);
    expect(await standing(id)).toEqual(TO_READ);
  });

  it('read for a company that lets the form go meanwhile, are nobody’s, or the next one’s', async () => {
    const form = formId();
    const first = await connect(exec1, 1, form);
    const [id, later] = [await waiting(form), await waiting(form)];
    const [lease, second] = [await claim(id), await claim(later)];
    const disconnecting = await held(exec1, async (run) => {
      await run(archive(first));
      await run(letGo(first));
    });
    // Its handler read it for company 1, before the form was let go.
    const marking = rows(workers([]), mark(id, lease, 'form_map_incomplete', 1));
    expect(await waits(marking)).toBe(true);
    await disconnecting.commit();
    await marking;
    expect(await standing(id)).toEqual(NOBODYS);
    // Another company has it by the time the second one is marked: it is read again, for that one.
    const next = await connect(exec2, 2, form);
    expect((await rows<{ inbox_id: string }>(exec2, release(next))).length).toBe(1);
    await rows(workers([]), mark(later, second, 'form_map_incomplete', 1));
    expect(await standing(later)).toEqual(TO_READ);
  });
});
