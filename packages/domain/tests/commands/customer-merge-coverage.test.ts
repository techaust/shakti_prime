import { newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  seedCustomerPair,
  testPhone,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { mergeCustomers, unmergeCustomers } from '../../src/commands/crm/merges';
import { routeEnquiry } from '../../src/commands/crm/route-enquiry';
import { beginUpload } from '../../src/commands/files/begin-upload';
import { identifyWarrantySerial } from '../../src/commands/inventory/warranty';
import { recordDealerOutstanding, setDealerTerms } from '../../src/commands/sales/dealer-credit';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { loadAccount360 } from '../../src/queries/crm/customers';
import { countMergeMoves } from '../../src/queries/crm/duplicates';
import { listAccountLoans } from '../../src/queries/crm/loans';
import { listCustomerDocuments } from '../../src/queries/documents/documents';
import { accountProjects } from '../../src/queries/projects/list-projects';
import { asShown } from '../as-shown';

/**
 * A joined customer keeps every paper and project (docs/runs/phase7/fu-joined-customers.md).
 *
 * `CUSTOMER_COLUMNS` decides, for every column of the database that names a customer, what a merge
 * does with it. The columns come from the catalogue: every foreign key that ends at a customer,
 * and every id kept with no key at all. A table added later fails here until it is decided: either
 * `app.merge_customers()` and `app.unmerge_customers()` move it, or a line here says why it stays.
 *
 * The merges run on two customers with a row in every customer-side table (`seedCustomerPair()`,
 * where a new table already gets a row for the privacy register), and `whereNamed()` then looks
 * for the merged customer's id in every id, text and json column of every table.
 */

afterAll(closeDb);
vi.setConfig({ testTimeout: 60_000 });

interface Decision {
  /**
   * `moves` to the kept customer; `movesUnlessOwn`: moves where the kept customer has no row of its
   * own that says the same; `stays`: a record of what was true when it was written.
   */
  fate: 'moves' | 'movesUnlessOwn' | 'stays';
  why: string;
}

const moves = (why: string): Decision => ({ fate: 'moves', why });
const movesUnlessOwn = (why: string): Decision => ({ fate: 'movesUnlessOwn', why });
const stays = (why: string): Decision => ({ fate: 'stays', why });

const PARTNER = 'a referral partner is never merged away, so none is left behind (merge_partner)';

/** Every column that ends at a customer through a foreign key. */
const CUSTOMER_COLUMNS: Record<string, Decision> = {
  'account_contacts.account_id': movesUnlessOwn('a person of both customers is the kept one’s'),
  'account_entities.account_id': movesUnlessOwn('the kept customer’s own holder looks after it'),
  'commission_accruals.partner_id': stays(PARTNER),
  'commission_rules.partner_id': stays(PARTNER),
  'customer_loans.account_id': moves('with its order'),
  'customer_merges.kept_account_id': stays('the merge’s own record, which undoes it'),
  'customer_merges.merged_account_id': stays('the merge’s own record, which undoes it'),
  'customer_sites.account_id': moves('where the customer’s work is'),
  'dealer_outstanding.account_id': movesUnlessOwn(
    'the kept dealer’s own figure is the current one',
  ),
  'dealer_terms.account_id': movesUnlessOwn('the kept dealer’s own terms are the current ones'),
  'document_intakes.account_id': moves('a paper the customer sent, still to be filed'),
  'document_requests.account_id': moves('what the customer sends next is matched to it'),
  'documents.account_id': moves('the customer’s papers'),
  'duplicate_candidates.account_id': stays('the pair as it was found and decided'),
  'duplicate_candidates.other_account_id': stays('the pair as it was found and decided'),
  'files.account_id': moves('the file of a paper names the paper’s customer'),
  'identity_documents.account_id': moves('with its paper'),
  'incentive_accruals.partner_id': stays(PARTNER),
  'opportunities.account_id': moves('the customer’s leads'),
  'opportunities.referral_partner_id': stays(PARTNER),
  'opportunity_tags.account_id': moves('with its lead'),
  'payment_reminders.account_id': movesUnlessOwn('one reminder a day, whichever customer had it'),
  'payments.account_id': moves('with its order'),
  'projects.account_id': moves('the customer’s installations'),
  'quotes.account_id': moves('with its lead'),
  'referral_partners.account_id': stays(PARTNER),
  'sales_orders.account_id': moves('with its lead, or a dealer’s own'),
  'serials.account_id': moves('the products the customer holds'),
  'tasks.account_id': moves('with its lead'),
  'warranty_claims.account_id': moves('the customer’s claims'),
  'whatsapp_threads.account_id': moves('the customer’s chats'),
};

/**
 * Every id kept without a foreign key: `null` when it never names a customer, else what a merge
 * does with it.
 */
const KEYLESS_IDS: Record<string, Decision | null> = {
  'activities.account_id': moves('the customer’s timeline'),
  'activities.opportunity_id': null,
  'agent_actions.result_id': null,
  'agent_run_traces.subject_id': stays('what an agent was shown on that day, kept 30 days'),
  'agent_run_traces.thread_id': null,
  'agent_runs.provider_call_id': null,
  'agent_runs.request_id': null,
  'agent_runs.thread_id': null,
  'audit_logs.aggregate_id': stays('the audit trail'),
  'audit_logs.request_id': null,
  'auth_accounts.account_id': null,
  'auth_accounts.provider_id': null,
  'dispatches.eway_alert_bill_id': null,
  'document_intakes.message_id': null,
  'document_requests.message_id': null,
  'entities.upi_id': null,
  'import_rows.created_id': stays('what the import made on that day'),
  'inbox_items.subject_id': moves('work routed to a colleague about the customer'),
  'incentive_accruals.released_on_event': null,
  'ingest_sources.external_id': null,
  'items.archived_by_import': null,
  'job_cost_entries.ref_id': null,
  'mobile_devices.device_id': null,
  'mobile_devices.refresh_family_id': null,
  'notifications.subject_id': null,
  'outbox_events.aggregate_id': stays('an event already sent'),
  'payment_reminders.message_id': null,
  'playbook_directives.conflicts_with': null,
  // An item names a record, or a customer by its name. A join changes neither's id, and the erasure
  // reads again what each is and asks about what is new: a choice about a record that is no longer
  // on the asker's customers does nothing (shared-erasure.test.ts, "a join while a request is open").
  'privacy_request_items.record_id': stays('the record or customer a choice was made about'),
  'privacy_requests.export_requested_file_id': null,
  'proforma_lines.composite_rule_id': null,
  'proforma_lines.item_id': null,
  'proforma_lines.kit_id': null,
  'proforma_lines.tax_rate_id': null,
  'provider_calls.summary_claim_id': null,
  'qc_inspections.photo_file_ids': null,
  'reconciliation_links.ref_id': null,
  'stock_counts.scope_bin_ids': null,
  'stock_counts.scope_item_ids': null,
  'stock_movements.batch_id': null,
  'stock_movements.ref_id': null,
  'stock_movements.request_id': null,
  'surplus_pool.source_id': null,
  'tally_snapshots.parts_of': null,
  'targets.subject_id': null,
  'vendors.archived_by_import': null,
  'visit_offers.batch_id': null,
  'voice_commands.group_id': null,
  'voice_commands.result_id': null,
  'webhook_inbox.provider_event_id': null,
  'whatsapp_message_keys.provider_message_id': null,
  'whatsapp_messages.drafted_by_agent_action_id': null,
  'whatsapp_messages.provider_message_id': null,
  'whatsapp_milestone_sends.message_id': null,
  'whatsapp_milestone_sends.subject_id': null,
  // The id of the secret that made a sign, the same for many numbers.
  'whatsapp_stops.key_id': null,
  'whatsapp_threads.wa_id': null,
};

/** The writers of these hold the customer themselves (`app.hold_customer()` and its like). */
const WRITERS_HOLD = new Set([
  'account_contacts',
  'account_entities',
  'customer_sites',
  // A person's new lead (`crm.lead.create`) and the platform's (`crm.lead.ingest`).
  'opportunities',
]);

/** The owner's connection, as `asMigrator()` hands it over. */
type Migrator = Parameters<Parameters<typeof asMigrator>[0]>[0];
type Pair = Awaited<ReturnType<typeof seedCustomerPair>>;

let exec: Principal;

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
});

function run<T = unknown>(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
  entityIds?: readonly number[],
): Promise<T> {
  const who = entityIds === undefined ? principal : { ...principal, entityIds: [...entityIds] };
  return asShown(who, command, input).then((shown) =>
    asPrincipal(who, (context) => runCommand(command, { context, audit, outbox }, shown)),
  ) as Promise<T>;
}

interface Answer {
  status: string;
  moved?: Record<string, unknown[]>;
}

async function merge(pair: Pair): Promise<string> {
  const done = await run<{ id: string }>(exec, mergeCustomers, {
    entityId: 1,
    keptAccountId: pair.kept.accountId,
    mergedAccountId: pair.merged.accountId,
  });
  return done.id;
}

async function undo(mergeId: string): Promise<void> {
  await run(exec, unmergeCustomers, { entityId: 1, mergeId });
}

/** Every table's columns that can hold an id: uuid, a list of them, text and json. */
async function idColumns(m: Migrator): Promise<Map<string, string[]>> {
  const rows = await m<{ table: string; columns: string[] }[]>`
    select c.relname as table, array_agg(a.attname::text order by a.attnum) as columns
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
     where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition
       and a.atttypid in ('uuid'::regtype, 'uuid[]'::regtype, 'text'::regtype, 'text[]'::regtype,
                          'jsonb'::regtype)
     group by c.relname order by c.relname`;
  return new Map(rows.map((r) => [r.table, r.columns]));
}

/** Where the database names the customer: each `table.column` and in how many rows. */
async function whereNamed(accountId: string): Promise<Record<string, number>> {
  return asMigrator(async (m) => {
    const found: Record<string, number> = {};
    for (const [table, columns] of await idColumns(m)) {
      const counts = columns
        .map((c) => `count(*) filter (where position($1 in x."${c}"::text) > 0)::int as "${c}"`)
        .join(', ');
      const [row] = await m.unsafe<Record<string, number>[]>(
        `select ${counts} from public."${table}" x`,
        [accountId],
      );
      for (const [column, n] of Object.entries(row ?? {})) {
        if (n > 0) found[`${table}.${column}`] = n;
      }
    }
    return found;
  });
}

/** Every row that names either customer in a decided column, and which one it names. */
async function owners(pair: Pair): Promise<Record<string, string>> {
  const both = [pair.kept.accountId, pair.merged.accountId];
  const columns = [
    ...Object.keys(CUSTOMER_COLUMNS),
    'activities.account_id',
    'inbox_items.subject_id',
  ].filter((c) => !c.startsWith('customer_merges.'));
  return asMigrator(async (m) => {
    const found: Record<string, string> = {};
    for (const name of columns) {
      const [table = '', column = ''] = name.split('.');
      const rows = await m.unsafe<{ row: Record<string, unknown> }[]>(
        `select to_jsonb(x) as row from public."${table}" x where x."${column}" = any ($1::uuid[])`,
        [both],
      );
      for (const { row } of rows) {
        // The two rows a merge and its undoing add to the timeline are theirs, not the customer's.
        if (row.type === 'customers_merged' || row.type === 'customer_unmerged') continue;
        const rest = Object.entries(row).filter(
          ([key]) => key !== column && key !== 'updated_at' && key !== 'updated_by',
        );
        found[`${name} ${JSON.stringify(rest)}`] =
          row[column] === pair.kept.accountId ? 'kept' : 'merged';
      }
    }
    return found;
  });
}

/**
 * The rows about the merged customer the pair's fixture has no line for: a tag on its lead, a card
 * naming it, work in the Agent Inbox, and the records of the past that keep its id.
 */
async function addPast(pair: Pair): Promise<void> {
  const { merged, owner } = pair;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const [tag] = await tx<{ id: string }[]>`
        insert into tags (id, entity_id, name, created_by)
        values (${newId()}, 1, ${`merge ${newId().slice(-12)}`}, ${owner}) returning id`;
      await tx`insert into opportunity_tags (opportunity_id, account_id, tag_id, entity_id, created_by)
        values (${merged.leadId}, ${merged.accountId}, ${tag?.id ?? ''}, 1, ${owner})`;
      const [low = '', high = ''] = [pair.kept.accountId, merged.accountId].sort();
      await tx`insert into duplicate_candidates (id, entity_id, kind, account_id, other_account_id,
                                                 reason, confidence, created_by)
        values (${newId()}, 1, 'customer', ${low}, ${high}, 'phone', 95, ${owner})`;
      await tx`insert into inbox_items (id, entity_id, kind, assignee_id, subject_type, subject_id,
                                        segment, note, created_by)
        values (${newId()}, 1, 'routed_work', ${owner}, 'account', ${merged.accountId},
                'farmer_pumps', 'merge test', ${owner})`;
      const [job] = await tx<{ id: string }[]>`
        select r.job_id as id from import_rows r where r.created_id = ${merged.leadId}`;
      await tx`insert into import_rows (job_id, entity_id, row_no, raw_json, state, created_type,
                                        created_id, created_by)
        values (${job?.id ?? ''}, 1, 2, '{}'::jsonb, 'committed', 'account', ${merged.accountId},
                ${owner})`;
      await tx`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id,
                                          payload_json, dedupe_key)
        values (${newId()}, ${owner}, 1, 'lead_assigned', 'opportunity', ${merged.leadId},
                ${tx.json({ accountId: merged.accountId, opportunityId: merged.leadId })},
                ${`merge:${newId()}`})`;
      await tx`insert into audit_logs (id, entity_id, actor_principal_id, actor_kind, command,
                                       aggregate_type, aggregate_id, outcome)
        values (${newId()}, 1, ${owner}, 'user', 'test.merge', 'customer', ${merged.accountId}, 'ok')`;
    }),
  );
}

/** Tables whose rows a request never changes: read as the owner, by id. */
async function accountOf(table: string, id: string): Promise<string | null> {
  const [row] = await asMigrator((m) =>
    m.unsafe<{ account_id: string | null }[]>(
      `select account_id from public."${table}" where id = $1`,
      [id],
    ),
  );
  return row?.account_id ?? null;
}

/** What the customer's page reads in one company, by id, or that the page is not there. */
async function page(accountId: string, entityId: number) {
  return asPrincipal(exec, async (ctx) => {
    const input = { entityId, accountId };
    try {
      const view = await loadAccount360(ctx, input);
      return {
        contacts: view.contacts.map((c) => c.id).sort(),
        sites: view.sites.map((s) => s.id).sort(),
        quotes: view.quotes.map((q) => q.id).sort(),
        orders: view.orders.map((o) => o.id).sort(),
        projects: (await accountProjects(ctx, input)).map((p) => p.id).sort(),
        loans: (await listAccountLoans(ctx, input)).map((l) => l.id).sort(),
        documents: (await listCustomerDocuments(ctx, input)).map((d) => d.id).sort(),
      };
    } catch (e) {
      return (e as { details?: { reason?: string } }).details?.reason ?? String(e);
    }
  });
}

const rowsOf = (pair: Pair, table: string) =>
  [...(pair.kept.rows[table] ?? []), ...(pair.merged.rows[table] ?? [])].sort();

describe('every column that names a customer is decided', () => {
  it('through a foreign key', async () => {
    const found = await asMigrator(
      (m) => m<{ name: string }[]>`
        with recursive keys as (
          select c.conrelid, c.confrelid, s.a as from_att, t.a as to_att
            from pg_constraint c
            cross join lateral unnest(c.conkey) with ordinality s(a, n)
            join lateral unnest(c.confkey) with ordinality t(a, n) on t.n = s.n
           where c.contype = 'f' and c.conparentid = 0),
        customer(rel, att) as (
          select a.attrelid, a.attnum from pg_attribute a
           where a.attrelid = 'public.accounts'::regclass and a.attname = 'id'
          union
          select k.conrelid, k.from_att from keys k
            join customer u on u.rel = k.confrelid and u.att = k.to_att)
        select c.relname || '.' || a.attname as name
          from customer u
          join pg_class c on c.oid = u.rel
          join pg_attribute a on a.attrelid = u.rel and a.attnum = u.att
         where not c.relispartition and u.rel <> 'public.accounts'::regclass
         order by 1`,
    );
    expect(
      found.map((r) => r.name).sort(),
      'a table names a customer: decide in CUSTOMER_COLUMNS what a merge does with it',
    ).toEqual(Object.keys(CUSTOMER_COLUMNS).sort());
  });

  it('and with no key at all', async () => {
    const found = await asMigrator(
      (m) => m<{ name: string }[]>`
        select c.relname || '.' || a.attname as name
          from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
          join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
         where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition
           and a.attname <> 'id'
           and (a.atttypid in ('uuid'::regtype, 'uuid[]'::regtype)
                or (a.atttypid = 'text'::regtype and a.attname ~ '_id$'))
           and not exists (select 1 from pg_constraint k
                            where k.conrelid = c.oid and k.contype = 'f' and a.attnum = any (k.conkey))
         order by 1`,
    );
    expect(
      found.map((r) => r.name).sort(),
      'an id is kept with no foreign key: say in KEYLESS_IDS whether it can name a customer',
    ).toEqual(Object.keys(KEYLESS_IDS).sort());
  });

  it('and a write that comes late follows the merge, wherever the row names the customer itself', async () => {
    const direct = await asMigrator(
      (m) => m<{ name: string; follows: boolean }[]>`
        select c.conrelid::regclass::text as name,
               exists (select 1 from pg_trigger g
                        where g.tgrelid = c.conrelid and g.tgname = 'customer_merge_follow'
                          and g.tgenabled = 'O') as follows
          from pg_constraint c
          join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
         where c.contype = 'f' and c.confrelid = 'public.accounts'::regclass
           and a.attname = 'account_id' order by 1`,
    );
    const moved = direct.filter(
      (r) =>
        CUSTOMER_COLUMNS[`${r.name}.account_id`]?.fate !== 'stays' && !WRITERS_HOLD.has(r.name),
    );
    expect(moved.filter((r) => !r.follows).map((r) => r.name)).toEqual([]);
  });
});

describe('two customers of two companies, each with one of everything', () => {
  let pair: Pair;
  let before: Record<string, string>;
  let namedBefore: Record<string, number>;
  let mergeId: string;

  beforeAll(async () => {
    pair = await seedCustomerPair();
    await addPast(pair);
    before = await owners(pair);
    namedBefore = await whereNamed(pair.merged.accountId);
  });

  it('starts with every decided column naming the merged customer', () => {
    const named = new Set(Object.keys(namedBefore));
    const absent = [...Object.entries(CUSTOMER_COLUMNS), ...Object.entries(KEYLESS_IDS)]
      .filter(([, d]) => d !== null && d.fate !== 'stays')
      .map(([name]) => name)
      .filter((name) => !named.has(name));
    expect(absent, 'give the pair a row of this table').toEqual([]);
  });

  it('is asked about with the numbers of what moves, as far as the reader sees it', async () => {
    const question = {
      entityId: 1,
      keptAccountId: pair.kept.accountId,
      mergedAccountId: pair.merged.accountId,
    };
    const counts = (who: Principal) => asPrincipal(who, (ctx) => countMergeMoves(ctx, question));
    const rows = (table: string) => pair.merged.rows[table]?.length ?? 0;
    expect(rows('documents')).toBeGreaterThan(0);
    expect(await counts(exec)).toMatchObject({
      leads: rows('opportunities'),
      quotes: rows('quotes'),
      orders: rows('sales_orders'),
      projects: rows('projects'),
      // The paper of company 2 with those of company 1.
      documents: rows('documents') + 1,
      products: rows('serials'),
      claims: rows('warranty_claims'),
    });
    // A team lead opens no project, paper or product: none is counted, and none is named.
    const lead = await createTestPrincipal('sales_team_lead', [1]);
    expect(await counts(lead)).toMatchObject({ projects: 0, documents: 0, products: 0, claims: 0 });
    // A General Manager of company 1 alone is not told of company 2's paper, which the same person
    // is told of with company 2 beside it. The customer's identity papers are not theirs to open.
    const gm = await createTestPrincipal('general_manager', [1, 2]);
    const inOne = await paper(pair.owner, { accountId: pair.merged.accountId });
    const [both, one] = [await counts(gm), await counts({ ...gm, entityIds: [1] })];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`delete from documents where id = ${inOne.documentId}`;
        await tx`delete from files where id = ${inOne.fileId}`;
      }),
    );
    expect(one.documents).toBe(1);
    expect(both.documents).toBe(2);
  });

  it('shows the kept customer everything of both, in each company', async () => {
    expect(await page(pair.merged.accountId, 1)).toMatchObject({
      projects: [pair.merged.projectId],
      orders: [pair.merged.orderId],
    });
    mergeId = await merge(pair);
    expect(await page(pair.kept.accountId, 1)).toEqual({
      contacts: rowsOf(pair, 'contacts'),
      sites: rowsOf(pair, 'customer_sites'),
      quotes: rowsOf(pair, 'quotes'),
      orders: rowsOf(pair, 'sales_orders'),
      projects: rowsOf(pair, 'projects'),
      loans: rowsOf(pair, 'customer_loans'),
      documents: rowsOf(pair, 'documents'),
    });
    expect(await page(pair.kept.accountId, 2)).toMatchObject({
      documents: [pair.kept.otherCompanyDocumentId, pair.merged.otherCompanyDocumentId].sort(),
    });
    expect(await page(pair.merged.accountId, 1)).toBe('account_missing');
  });

  it('leaves behind only what is decided to stay', async () => {
    const left = await whereNamed(pair.merged.accountId);
    expect(left).toEqual({
      'accounts.id': 1,
      // The kept customer has its own of each of these in the company.
      'account_entities.account_id': 2,
      'dealer_outstanding.account_id': 1,
      'dealer_terms.account_id': 1,
      // Both were reminded on the same day.
      'payment_reminders.account_id': 1,
      // Records of the past: the merge, the card, the trail, a notice sent, an import's result.
      'activities.payload_json': 1,
      'audit_logs.aggregate_id': 2,
      'audit_logs.after_json': 1,
      'audit_logs.input_json': 3,
      'customer_merges.merged_account_id': 1,
      [`duplicate_candidates.${pair.merged.accountId < pair.kept.accountId ? 'account_id' : 'other_account_id'}`]: 1,
      'import_rows.created_id': 1,
      'notifications.payload_json': 1,
    });
  });

  it('says in the audit trail how much of each kind moved', async () => {
    const [row] = await asMigrator(
      (m) => m<{ after: Record<string, unknown> }[]>`
        select after_json as after from audit_logs
         where command = 'crm.customer.merge' and aggregate_id = ${pair.kept.accountId}`,
    );
    const rows = (table: string) => pair.merged.rows[table]?.length ?? 0;
    const moved = {
      movedOrders: rows('sales_orders'),
      movedPayments: rows('payments'),
      movedLoans: rows('customer_loans'),
      movedProjects: rows('projects'),
      // The paper of company 2 with those of company 1.
      movedDocuments: rows('documents') + 1,
      movedIdentityDocuments: rows('identity_documents'),
      movedProducts: rows('serials'),
      movedClaims: rows('warranty_claims'),
    };
    expect(Object.values(moved).every((n) => n > 0)).toBe(true);
    expect(row?.after).toMatchObject(moved);
  });

  it('puts every row back when the merge is undone', async () => {
    await undo(mergeId);
    expect(await owners(pair)).toEqual(before);
    expect(await page(pair.kept.accountId, 1)).toMatchObject({
      projects: [pair.kept.projectId],
      documents: pair.kept.rows.documents,
    });
    expect(await page(pair.merged.accountId, 1)).toMatchObject({
      projects: [pair.merged.projectId],
      documents: pair.merged.rows.documents,
    });
    expect(await page(pair.merged.accountId, 2)).toMatchObject({
      documents: [pair.merged.otherCompanyDocumentId],
    });
  });
});

/** Takes company 2 from the kept customer, so only the merged one deals with it. */
async function onlyMergedInCompanyTwo(pair: Pair): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const { accountId } = pair.kept;
      await tx`delete from documents where account_id = ${accountId} and entity_id = 2`;
      await tx`delete from files where account_id = ${accountId} and entity_id = 2`;
      await tx`delete from account_entities where account_id = ${accountId} and entity_id = 2`;
    }),
  );
}

describe('a customer of two companies merged into a customer of one', () => {
  let pair: Pair;

  beforeAll(async () => {
    pair = await seedCustomerPair();
    await onlyMergedInCompanyTwo(pair);
  });

  it('is refused to a person of one company, who hears nothing of the other', async () => {
    const gm = await createTestPrincipal('general_manager', [1]);
    const input = {
      entityId: 1,
      keptAccountId: pair.kept.accountId,
      mergedAccountId: pair.merged.accountId,
    };
    const answer = await asPrincipal(gm, async (ctx) => {
      const [row] = (await ctx.tx.execute(
        sql`select app.merge_customers(${newId()}::uuid, ${input.keptAccountId}::uuid,
              ${input.mergedAccountId}::uuid, 1::smallint, null::uuid) as r`,
      )) as unknown as { r: Answer }[];
      return row?.r;
    });
    expect(answer).toEqual({ status: 'other_company' });
    const refused = await run(gm, mergeCustomers, input).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(refused).toMatchObject({ details: { reason: 'merge_other_company' } });
    expect(JSON.stringify(refused)).not.toContain(pair.merged.marker);
    expect(await accountOf('documents', pair.merged.otherCompanyDocumentId)).toBe(
      pair.merged.accountId,
    );
  });

  it('brings that company and its papers, and takes them back', async () => {
    expect(await page(pair.kept.accountId, 2)).toBe('account_missing');
    const mergeId = await merge(pair);
    expect(await page(pair.kept.accountId, 2)).toMatchObject({
      documents: [pair.merged.otherCompanyDocumentId],
    });
    await undo(mergeId);
    expect(await page(pair.kept.accountId, 2)).toBe('account_missing');
    expect(await page(pair.merged.accountId, 2)).toMatchObject({
      documents: [pair.merged.otherCompanyDocumentId],
    });
  });
});

/** A customer document of the company, filed or not, for a customer and perhaps a project. */
async function paper(
  owner: string,
  args: { accountId: string; entityId?: number; projectId?: string; fileId?: string },
): Promise<{ documentId: string; fileId: string }> {
  const documentId = newId();
  const fileId = args.fileId ?? newId();
  const entityId = args.entityId ?? 1;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      if (args.fileId === undefined) {
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                    sha256, status, created_by, account_id)
          values (${fileId}, ${entityId}, 'customer_document', 'memory', ${`merge/${fileId}`},
                  'merge test paper', 'image/jpeg', 10, ${'a'.repeat(64)}, 'ready', ${owner},
                  ${args.accountId})`;
      }
      await tx`insert into documents (id, entity_id, account_id, project_id, kind, file_id, sensitive,
                                      filed_by_kind, filed_by)
        values (${documentId}, ${entityId}, ${args.accountId}, ${args.projectId ?? null},
                'electricity_bill', ${fileId}, false, 'person', ${owner})`;
    }),
  );
  return { documentId, fileId };
}

describe('what never changes otherwise', () => {
  it('moves and comes back too: an unfiled paper, a closed claim, a paid order', async () => {
    const pair = await seedCustomerPair();
    const { merged, kept, owner } = pair;
    const loose = await paper(owner, { accountId: merged.accountId });
    const claim = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`update documents set unfiled_at = now(), unfiled_by = ${owner},
                        unfiled_reason = 'filed twice' where id = ${loose.documentId}`;
        await tx`insert into warranty_claims (id, entity_id, claim_no, account_id, reported_fault,
                                              state, rejected_reason, created_by)
          values (${claim}, 1, ${`MERGE/${claim}`}, ${merged.accountId}, 'No water flow', 'rejected',
                  'out of warranty', ${owner})`;
      }),
    );
    const [payment = ''] = merged.rows.payments ?? [];
    const held = async () => [
      await accountOf('documents', loose.documentId),
      await accountOf('warranty_claims', claim),
      await accountOf('payments', payment),
    ];
    const mergeId = await merge(pair);
    expect(await held()).toEqual(Array(3).fill(kept.accountId));
    await undo(mergeId);
    expect(await held()).toEqual(Array(3).fill(merged.accountId));
  });

  it('still refuses every other change, in a merge and outside one', async () => {
    const { merged } = await seedCustomerPair();
    const id = (table: string) => merged.rows[table]?.[0] ?? '';
    const change = (statement: string, inMerge: boolean) =>
      asMigrator((m) =>
        m.begin(async (tx) => {
          if (inMerge) await tx`select set_config('app.customer_merge', ${newId()}, true)`;
          await tx.unsafe(statement);
        }),
      ).then(
        () => 'changed',
        (e: unknown) => (e as { code?: string }).code,
      );
    const other = newId();
    // Outside a merge not even the customer changes.
    for (const [table, code] of [
      ['payments', '42501'],
      ['payment_reminders', '42501'],
      ['warranty_claims', '23514'],
    ] as const) {
      expect(
        await change(
          `update ${table} set account_id = '${other}' where id = '${id(table)}'`,
          false,
        ),
        table,
      ).toBe(code);
    }
    // In one, nothing but the customer.
    expect(
      await change(`update payments set amount = 2 where id = '${id('payments')}'`, true),
    ).toBe('42501');
    expect(
      await change(
        `update payment_reminders set amount_due = 2 where id = '${id('payment_reminders')}'`,
        true,
      ),
    ).toBe('42501');
    expect(await change(`delete from payments where id = '${id('payments')}'`, true)).toBe('42501');
    expect(
      await change(
        `update warranty_claims set reported_fault = 'x' where id = '${id('warranty_claims')}'`,
        true,
      ),
    ).toBe('23514');
  });
});

describe('work added between a merge and its undoing goes with its own customer', () => {
  it('follows the order, the project and the product it belongs to; the rest stays', async () => {
    const pair = await seedCustomerPair();
    const { merged, kept, owner } = pair;
    await onlyMergedInCompanyTwo(pair);
    const mergeId = await merge(pair);

    // On the merged customer's order and project, now under the kept customer.
    const onProject = await paper(owner, {
      accountId: kept.accountId,
      projectId: merged.projectId,
    });
    const [mergedPaperFile = ''] = (
      await asMigrator(
        (m) => m<{ id: string }[]>`
          select file_id as id from documents where id = ${merged.rows.documents?.[0] ?? ''}`,
      )
    ).map((r) => r.id);
    // The kept customer's own, in company 1 and in the company the merge brought it.
    const own = await paper(owner, { accountId: kept.accountId });
    const ownInTwo = await paper(owner, { accountId: kept.accountId, entityId: 2 });
    const added = {
      reminder: newId(),
      serialOnOrder: newId(),
      serialAtSite: newId(),
      ownSerial: newId(),
      claimOnSerial: newId(),
      ownClaim: newId(),
      leadNote: newId(),
      chat: newId(),
    };
    await asMigrator((m) =>
      m.begin(async (tx) => {
        const account = kept.accountId;
        await tx`insert into payment_reminders (id, entity_id, payment_milestone_id, sales_order_id,
                                                account_id, days_after_due, reminded_on, amount_due,
                                                with_upi, thread_id, message_id, created_by)
          values (${added.reminder}, 1, ${merged.rows.payment_milestones?.[0] ?? ''},
                  ${merged.orderId}, ${account}, 5, '2098-04-06', 99.00, false, ${merged.threadId},
                  ${newId()}, ${owner})`;
        const serial = (id: string, siteId: string | null) => tx`
          insert into serials (id, entity_id, item_id, serial_no, state, account_id, site_id, created_by)
          select ${id}, 1, s.item_id, ${`MERGE-${id}`}, 'with_customer', ${account}, ${siteId}, ${owner}
            from serials s where s.id = ${merged.rows.serials?.[0] ?? ''}`;
        await serial(added.serialAtSite, merged.rows.customer_sites?.[0] ?? '');
        await serial(added.ownSerial, kept.rows.customer_sites?.[0] ?? '');
        await tx`insert into warranty_claims (id, entity_id, claim_no, account_id, item_id, serial_id,
                                              reported_fault, state, created_by)
          select ${added.claimOnSerial}, 1, ${`MERGE/${added.claimOnSerial}`}, ${account}, s.item_id,
                 s.id, 'No water flow', 'serial_identified', ${owner}
            from serials s where s.id = ${added.serialAtSite}`;
        await tx`insert into warranty_claims (id, entity_id, claim_no, account_id, reported_fault,
                                              state, created_by)
          values (${added.ownClaim}, 1, ${`MERGE/${added.ownClaim}`}, ${account}, 'No water flow',
                  'raised', ${owner})`;
        await tx`insert into activities (id, entity_id, opportunity_id, account_id, type,
                                         actor_principal_id, body)
          values (${added.leadNote}, 1, ${merged.leadId}, ${account}, 'note', ${owner}, 'merge test')`;
        await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, created_by)
          select ${added.chat}, 1, t.channel_id, ${`91${testPhone()}`}, ${account}, ${owner}
            from whatsapp_threads t where t.id = ${merged.threadId}`;
      }),
    );

    await undo(mergeId);
    const at = async (table: string, id: string) =>
      (await accountOf(table, id)) === merged.accountId ? 'merged' : 'kept';
    expect({
      paperOnProject: await at('documents', onProject.documentId),
      itsFile: await at('files', onProject.fileId),
      movedPaperFile: await at('files', mergedPaperFile),
      reminder: await at('payment_reminders', added.reminder),
      serialAtSite: await at('serials', added.serialAtSite),
      claimOnSerial: await at('warranty_claims', added.claimOnSerial),
      leadNote: await at('activities', added.leadNote),
      ownPaper: await at('documents', own.documentId),
      ownPaperInTwo: await at('documents', ownInTwo.documentId),
      ownSerial: await at('serials', added.ownSerial),
      ownClaim: await at('warranty_claims', added.ownClaim),
      ownChat: await at('whatsapp_threads', added.chat),
    }).toEqual({
      paperOnProject: 'merged',
      itsFile: 'merged',
      movedPaperFile: 'merged',
      reminder: 'merged',
      serialAtSite: 'merged',
      claimOnSerial: 'merged',
      leadNote: 'merged',
      ownPaper: 'kept',
      ownPaperInTwo: 'kept',
      ownSerial: 'kept',
      ownClaim: 'kept',
      ownChat: 'kept',
    });
    // The company went back with the merged customer, and the kept one's own paper there is not lost.
    expect(await page(kept.accountId, 2)).toMatchObject({ documents: [ownInTwo.documentId] });
    expect(await page(merged.accountId, 2)).toMatchObject({
      documents: [merged.otherCompanyDocumentId],
    });
  });

  it('gives a project made since, and a product delivered since, to the customer of its order', async () => {
    const pair = await seedCustomerPair();
    const { merged, kept, owner } = pair;
    // The merged customer's product goes to the kept customer's own order after the merge, and the
    // merged customer's order gets another; a second project is drafted on that order.
    const mergeId = await merge(pair);
    const project = newId();
    const [mergedSerial = ''] = merged.rows.serials ?? [];
    const delivered = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`select set_config('app.permissions', 'projects.write:entity', true)`;
        await tx`update projects set state = 'cancelled', cancel_reason = 'merge test'
                  where id = ${merged.projectId}`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id,
                                       segment, scheme, flow, created_by)
          values (${project}, 1, ${`MERGE/${project}`}, '2098-99', ${merged.orderId},
                  ${kept.accountId}, 'commercial_epc', 'none', 'standard', ${owner})`;
        await tx`insert into serials (id, entity_id, item_id, serial_no, state, account_id, created_by,
                                      delivered_at)
          select ${delivered}, 1, s.item_id, ${`MERGE-${delivered}`}, 'with_customer', ${kept.accountId},
                 ${owner}, '2098-06-01T09:00:00Z'
            from serials s where s.id = ${mergedSerial}`;
        await tx`update serials set delivered_at = '2098-06-02T09:00:00Z', state = 'with_customer',
                                    bin_id = null
                  where id = ${mergedSerial}`;
        for (const [serial, from, at] of [
          [delivered, merged, '2098-06-01T09:00:00Z'],
          [mergedSerial, kept, '2098-06-02T09:00:00Z'],
        ] as const) {
          const dispatch = newId();
          const line = newId();
          await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id,
                                           from_warehouse_id, state, consignment_value, departed_at,
                                           delivered_at, arrival_photo_file_id, created_by)
            select ${dispatch}, 1, d.dispatch_no + 500000, 'delivery', ${from.orderId}, d.from_warehouse_id,
                   'delivered', 100.00, '2098-05-01T04:00:00Z', ${at},
                   d.arrival_photo_file_id, ${owner}
              from dispatches d where d.id = ${from.rows.dispatches?.[0] ?? ''}`;
          await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, item_id, qty, created_by)
            select ${line}, 1, ${dispatch}, 1, s.item_id, 1, ${owner}
              from serials s where s.id = ${serial}`;
          await tx`insert into dispatch_serials (id, entity_id, dispatch_id, dispatch_line_id, serial_id,
                                                 created_by)
            values (${newId()}, 1, ${dispatch}, ${line}, ${serial}, ${owner})`;
        }
      }),
    );
    await undo(mergeId);
    expect(await accountOf('projects', project)).toBe(merged.accountId);
    expect(await accountOf('serials', delivered)).toBe(merged.accountId);
    expect(await accountOf('serials', mergedSerial)).toBe(kept.accountId);
  });

  it('gives a claim back with the product it names, not with the site it was raised for', async () => {
    const pair = await seedCustomerPair();
    const { merged, kept, owner } = pair;
    const mergeId = await merge(pair);
    const [mergedSite = ''] = merged.rows.customer_sites ?? [];
    const made = {
      ownSerial: newId(),
      ownAtSite: newId(),
      replacement: newId(),
      theirSerial: newId(),
      found: newId(),
      straight: newId(),
      theirs: newId(),
      noProduct: newId(),
    };
    await asMigrator((m) =>
      m.begin(async (tx) => {
        // Three products of the kept customer's own, one standing at the site the merge brought,
        // and one more at that site that is nobody's by a delivery: the merged customer's.
        const orders = { own: kept, theirs: merged } as const;
        for (const [id, whose, site] of [
          [made.ownSerial, 'own', null],
          [made.ownAtSite, 'own', mergedSite],
          [made.replacement, 'own', null],
          [made.theirSerial, 'theirs', mergedSite],
        ] as const) {
          await tx`insert into serials (id, entity_id, item_id, serial_no, state, account_id, site_id,
                                        created_by, delivered_at, warranty_until)
            select ${id}, 1, s.item_id, ${`MERGE-${id}`}, 'with_customer', ${kept.accountId}, ${site},
                   ${owner}, '2098-06-01T09:00:00Z', '2099-06-01'
              from serials s where s.id = ${orders[whose].rows.serials?.[0] ?? ''}`;
          if (id === made.replacement) continue;
          const [dispatch, line] = [newId(), newId()];
          await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id,
                                           from_warehouse_id, state, consignment_value, departed_at,
                                           delivered_at, arrival_photo_file_id, created_by)
            select ${dispatch}, 1, (select max(x.dispatch_no) + 1 from dispatches x where x.entity_id = 1),
                   'delivery', ${orders[whose].orderId}, d.from_warehouse_id, 'delivered', 100.00,
                   '2098-05-01T04:00:00Z', '2098-06-01T09:00:00Z', d.arrival_photo_file_id, ${owner}
              from dispatches d where d.id = ${kept.rows.dispatches?.[0] ?? ''}`;
          await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, item_id, qty, created_by)
            select ${line}, 1, ${dispatch}, 1, s.item_id, 1, ${owner} from serials s where s.id = ${id}`;
          await tx`insert into dispatch_serials (id, entity_id, dispatch_id, dispatch_line_id, serial_id,
                                                 created_by)
            values (${newId()}, 1, ${dispatch}, ${line}, ${id}, ${owner})`;
        }
        const claim = (id: string, serial: string | null, replacement: string | null) => tx`
          insert into warranty_claims (id, entity_id, claim_no, account_id, site_id, item_id, serial_id,
                                       replacement_serial_id, reported_fault, state, created_by)
          values (${id}, 1, ${`MERGE/${id}`}, ${kept.accountId}, ${mergedSite},
                  (select s.item_id from serials s where s.id = ${serial}), ${serial}, ${replacement},
                  'No water flow', ${serial === null ? 'raised' : replacement === null ? 'serial_identified' : 'replacement_issued'},
                  ${owner})`;
        await claim(made.found, null, null);
        await claim(made.straight, made.ownAtSite, made.replacement);
        await claim(made.theirs, made.theirSerial, null);
        await claim(made.noProduct, null, null);
      }),
    );
    // The product is found after the claim, as the engineer does it.
    await run(exec, identifyWarrantySerial, {
      entityId: 1,
      claimId: made.found,
      serialId: made.ownSerial,
    });
    await undo(mergeId);
    const at = async (table: string, id: string) =>
      (await accountOf(table, id)) === merged.accountId ? 'merged' : 'kept';
    expect({
      claim: await at('warranty_claims', made.found),
      itsProduct: await at('serials', made.ownSerial),
      straight: await at('warranty_claims', made.straight),
      itsProductAtTheSite: await at('serials', made.ownAtSite),
      itsReplacement: await at('serials', made.replacement),
      theirClaim: await at('warranty_claims', made.theirs),
      theirProduct: await at('serials', made.theirSerial),
      claimWithNoProduct: await at('warranty_claims', made.noProduct),
    }).toEqual({
      claim: 'kept',
      itsProduct: 'kept',
      straight: 'kept',
      itsProductAtTheSite: 'kept',
      itsReplacement: 'kept',
      theirClaim: 'merged',
      theirProduct: 'merged',
      // By its site, the only thing that says whose it is.
      claimWithNoProduct: 'merged',
    });
  });

  it('says the same of a merge made in another company as of one that never was', async () => {
    const mergeId = await merge(await seedCustomerPair());
    const missing = { details: { reason: 'account_missing' } };
    const undoInTwo = (id: string) =>
      run(exec, unmergeCustomers, { entityId: 2, mergeId: id }, [2]);
    await expect(undoInTwo(mergeId)).rejects.toMatchObject(missing);
    await expect(undoInTwo(newId())).rejects.toMatchObject(missing);
    await undo(mergeId);
  });

  it('leaves no company behind that only the undone merges brought', async () => {
    const one = await seedCustomerPair();
    const two = await seedCustomerPair();
    const { accountId: kept } = one.kept;
    await onlyMergedInCompanyTwo(one);
    const mergeInto = async (mergedAccountId: string) =>
      (
        await run<{ id: string }>(exec, mergeCustomers, {
          entityId: 1,
          keptAccountId: kept,
          mergedAccountId,
        })
      ).id;
    const first = await mergeInto(one.merged.accountId);
    const second = await mergeInto(two.merged.accountId);
    await undo(first);
    // The second still has its papers there, so the kept customer is still seen there.
    expect(await page(kept, 2)).toMatchObject({ documents: [two.merged.otherCompanyDocumentId] });
    await undo(second);
    expect(await page(kept, 2)).toBe('account_missing');
    expect(
      await asMigrator(
        (m) => m<{ entity: number }[]>`
          select entity_id as entity from account_entities where account_id = ${kept}`,
      ),
    ).toEqual([{ entity: 1 }]);
    for (const merged of [one.merged, two.merged]) {
      expect(await page(merged.accountId, 2)).toMatchObject({
        documents: [merged.otherCompanyDocumentId],
      });
    }
  });

  it('undoes a merge recorded before papers and projects were moved', async () => {
    const pair = await seedCustomerPair();
    const mergeId = await merge(pair);
    await asMigrator(
      (m) => m`update customer_merges
                  set moved_json = moved_json - array['projects', 'documentRequests', 'documentIntakes',
                        'files', 'documents', 'identityDocuments', 'serials', 'warrantyClaims',
                        'paymentReminders', 'inboxItems']
                where id = ${mergeId}`,
    );
    await undo(mergeId);
    // Its projects follow their orders back; nothing else is recorded, so nothing else is guessed.
    expect(await accountOf('projects', pair.merged.projectId)).toBe(pair.merged.accountId);
    expect(await accountOf('documents', pair.merged.otherCompanyDocumentId)).toBe(
      pair.kept.accountId,
    );
  });
});

describe('a merge during another write', () => {
  /** Waits until a backend waits on a lock `holder` holds; fails after 10 seconds. */
  async function waitForLockWait(holder: number): Promise<void> {
    const deadline = Date.now() + 10_000;
    await asMigrator(async (m) => {
      for (;;) {
        const [row] = await m<{ waiting: number }[]>`
          select count(*)::int as waiting from pg_stat_activity
           where pid <> ${holder} and wait_event_type = 'Lock'
             and ${holder} = any (pg_blocking_pids(pid))`;
        if ((row?.waiting ?? 0) > 0) return;
        if (Date.now() > deadline) throw new Error('nothing waited within 10 seconds');
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    });
  }

  /** Runs `first` in a transaction held open until `second` waits on it, then commits both. */
  async function crossing<B>(
    first: (principal: Principal) => { command: AnyCommand; input: unknown },
    second: () => Promise<B>,
  ): Promise<{ first: unknown; second: B }> {
    let holding!: (pid: number) => void;
    let release!: () => void;
    const held = new Promise<number>((resolve) => (holding = resolve));
    const released = new Promise<void>((resolve) => (release = resolve));
    const { command, input } = first(exec);
    const one = asPrincipal(exec, async (context) => {
      const done: unknown = await runCommand(command, { context, audit, outbox }, input);
      const [me] = (await context.tx.execute(sql`select pg_backend_pid() as pid`)) as unknown as {
        pid: number;
      }[];
      holding(me?.pid ?? 0);
      await released;
      return done;
    });
    const pid = await Promise.race([held, one.then(() => 0)]);
    const two = second();
    // Handled below; a refusal must not surface as an unhandled rejection meanwhile.
    two.catch(() => undefined);
    try {
      await waitForLockWait(pid);
    } finally {
      release();
    }
    return { first: await one, second: await two };
  }

  const uploadFor = (accountId: string) => ({
    entityId: 1,
    purpose: 'customer_document',
    bucket: 'memory',
    name: 'bill.jpg',
    contentType: 'image/jpeg',
    size: 1000,
    sha256: 'b'.repeat(64),
    accountId,
  });

  const mergeOf = (pair: Pair) => ({
    entityId: 1,
    keptAccountId: pair.kept.accountId,
    mergedAccountId: pair.merged.accountId,
  });

  /**
   * A pair of dealers, each with terms and a figure of its own. Neither is in Tally's books, by
   * GSTIN or by name: once the company is synced, a figure is not entered by hand for one that is.
   */
  const dealers = async (): Promise<Pair> => {
    const pair = await seedCustomerPair();
    const both = [pair.kept.accountId, pair.merged.accountId];
    await asMigrator(
      (m) => m`update accounts set type = 'dealer', gstin = null, name = 'Merge dealer ' || id::text
                where id = any (${both}::uuid[])`,
    );
    return pair;
  };

  it('takes a paper that was being uploaded with it', async () => {
    const pair = await seedCustomerPair();
    const { first } = await crossing(
      () => ({ command: beginUpload, input: uploadFor(pair.merged.accountId) }),
      () => run(exec, mergeCustomers, mergeOf(pair)),
    );
    const { fileId } = first as { fileId: string };
    expect(await accountOf('files', fileId)).toBe(pair.kept.accountId);
  });

  it('gives a paper that comes just after it to the kept customer', async () => {
    const pair = await seedCustomerPair();
    const { second } = await crossing(
      () => ({ command: mergeCustomers, input: mergeOf(pair) }),
      () => run<{ fileId: string }>(exec, beginUpload, uploadFor(pair.merged.accountId)),
    );
    expect(await accountOf('files', second.fileId)).toBe(pair.kept.accountId);
  });

  it('leaves a dealer’s terms and figures that come just after it where the kept dealer has its own', async () => {
    const pair = await dealers();
    const newest = (accountId: string) =>
      asMigrator(async (m) => ({
        terms: (
          await m`select credit_limit::text, credit_days from dealer_terms
                   where account_id = ${accountId} order by created_at desc, id desc limit 1`
        )[0],
        owed: (
          await m`select outstanding::text, as_of::text from dealer_outstanding
                   where account_id = ${accountId} order by as_of desc, created_at desc, id desc limit 1`
        )[0],
      }));
    const before = await newest(pair.kept.accountId);
    const theirs = { entityId: 1, accountId: pair.merged.accountId };
    await crossing(
      () => ({ command: mergeCustomers, input: mergeOf(pair) }),
      () => run(exec, setDealerTerms, { ...theirs, creditLimit: '900000.00', creditDays: 45 }),
    );
    expect(await newest(pair.kept.accountId)).toEqual(before);
    expect((await newest(pair.merged.accountId)).terms).toEqual({
      credit_limit: '900000.00',
      credit_days: 45,
    });
    // The fixture's figures are dated far ahead; these are of yesterday, and the new one of today.
    const other = await dealers();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`alter table dealer_outstanding disable trigger dealer_outstanding_append_only`;
        await tx`update dealer_outstanding set as_of = current_date - 1
                  where account_id in (${other.kept.accountId}, ${other.merged.accountId})`;
        await tx`alter table dealer_outstanding enable trigger dealer_outstanding_append_only`;
      }),
    );
    const owedBefore = await newest(other.kept.accountId);
    await crossing(
      () => ({ command: mergeCustomers, input: mergeOf(other) }),
      () =>
        run(exec, recordDealerOutstanding, {
          entityId: 1,
          accountId: other.merged.accountId,
          outstanding: '7.00',
          oldestUnpaidInvoiceDate: null,
          oldestUnpaidInvoiceNo: null,
          asOf: istCalendarDate(new Date()),
        }),
    );
    expect(await newest(other.kept.accountId)).toEqual(owedBefore);
    expect((await newest(other.merged.accountId)).owed).toMatchObject({ outstanding: '7.00' });
  });

  it('brings them to a kept dealer that has none of its own', async () => {
    const pair = await dealers();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`select set_config('app.customer_merge', ${newId()}, true)`;
        await tx`alter table dealer_terms disable trigger user`;
        await tx`delete from dealer_terms where account_id = ${pair.kept.accountId}`;
        await tx`alter table dealer_terms enable trigger user`;
      }),
    );
    await crossing(
      () => ({ command: mergeCustomers, input: mergeOf(pair) }),
      () =>
        run(exec, setDealerTerms, {
          entityId: 1,
          accountId: pair.merged.accountId,
          creditLimit: '900000.00',
          creditDays: 45,
        }),
    );
    // Beside the merged dealer's earlier terms, which the merge brought: the newest counts.
    const terms = await asMigrator(
      (m) => m<{ limit: string }[]>`
        select credit_limit::text as limit from dealer_terms
         where account_id = ${pair.kept.accountId} order by created_at, id`,
    );
    expect(terms.map((t) => t.limit)).toEqual(['1.00', '900000.00']);
  });

  it('gives an enquiry passed on just after it to whoever looks after the kept customer', async () => {
    const pair = await seedCustomerPair();
    const [ofKept, ofMerged, caller] = [
      await createTestPrincipal('tele_caller_cc', [1]),
      await createTestPrincipal('tele_caller_cc', [1]),
      await createTestPrincipal('tele_caller_lc', [1]),
    ];
    const [phone] = await asMigrator((m) =>
      m.begin(async (tx) => {
        for (const [who, side] of [
          [ofKept, pair.kept],
          [ofMerged, pair.merged],
        ] as const) {
          await tx`update account_entities set owner_id = ${who.id}
                    where account_id = ${side.accountId} and entity_id = 1`;
        }
        return tx<{ e164: string }[]>`
          select e164 from contact_phones where id = ${pair.merged.phoneId}`;
      }),
    );
    const { second } = await crossing(
      () => ({ command: mergeCustomers, input: mergeOf(pair) }),
      () =>
        run<{ itemId: string }>(caller, routeEnquiry, {
          entityId: 1,
          pipelineKey: 'farmer_pumps',
          phone: phone?.e164,
        }),
    );
    const [item] = await asMigrator(
      (m) => m<{ customer: string; colleague: string }[]>`
        select subject_id as customer, assignee_id as colleague
          from inbox_items where id = ${second.itemId}`,
    );
    expect(item).toEqual({ customer: pair.kept.accountId, colleague: ofKept.id });
  });

  it('puts no work on the closed customer, whoever writes it', async () => {
    const pair = await seedCustomerPair();
    const caller = await createTestPrincipal('tele_caller_lc', [1]);
    await asMigrator(
      (m) => m`update account_entities set owner_id = ${pair.owner}
                where account_id = ${pair.merged.accountId} and entity_id = 1`,
    );
    // A customer picked from the list and merged away meanwhile is not found any more.
    const { second } = await crossing(
      () => ({ command: mergeCustomers, input: mergeOf(pair) }),
      () =>
        run(caller, routeEnquiry, {
          entityId: 1,
          pipelineKey: 'farmer_pumps',
          existingAccountId: pair.merged.accountId,
        }).then(
          () => 'passed on',
          (e: unknown) => (e as { details?: { reason?: string } }).details?.reason,
        ),
    );
    expect(second).toBe('enquiry_holder_missing');
    const [item] = await asMigrator(
      (m) => m<{ customer: string }[]>`
        insert into inbox_items (id, entity_id, kind, assignee_id, subject_type, subject_id, segment,
                                 note, created_by)
        values (${newId()}, 1, 'routed_work', ${pair.owner}, 'account', ${pair.merged.accountId},
                'farmer_pumps', 'merge test', ${pair.owner})
        returning subject_id as customer`,
    );
    expect(item?.customer).toBe(pair.kept.accountId);
  });

  it('follows two merges, and stops at the customer a merge was undone for', async () => {
    const one = await seedCustomerPair();
    const two = await seedCustomerPair();
    const first = await merge(one);
    const second = await run<{ id: string }>(exec, mergeCustomers, {
      entityId: 1,
      keptAccountId: two.kept.accountId,
      mergedAccountId: one.kept.accountId,
    });
    const upload = async () =>
      accountOf(
        'files',
        (await run<{ fileId: string }>(exec, beginUpload, uploadFor(one.merged.accountId))).fileId,
      );
    expect(await upload()).toBe(two.kept.accountId);
    await undo(second.id);
    expect(await upload()).toBe(one.kept.accountId);
    await undo(first);
    expect(await upload()).toBe(one.merged.accountId);
  });
});
