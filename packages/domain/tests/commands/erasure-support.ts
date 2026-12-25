import {
  newId,
  type Principal,
  type PrivacyErasure,
  type PrivacyItemChoice,
  type PrivacyItemDto,
  type PrivacyItemsDto,
  type PrivacySeen,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  createTestPrincipal,
  PIPELINE_SEED,
  stageId,
  testGstin,
  testPhone,
  testTag,
} from '@shakti/db/testing';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { mergeCustomers, unmergeCustomers } from '../../src/commands/crm/merges';
import {
  choosePrivacyItem,
  erasePrivacyRequest,
  logPrivacyRequest,
  startPrivacyRequest,
} from '../../src/commands/privacy/requests';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { listPrivacyItems } from '../../src/queries/privacy/items';
import { asJustRead } from '../as-just-read';
import { storeHolding } from '../fixtures/stored-bytes';

/**
 * What the suites of an erasure on customers joined or shared build and read back
 * (`joined-erasure.test.ts`, `shared-erasure.test.ts`): made-up customers whose every value is
 * found nowhere else, the request run as the Executive, and `placesOf()`, which reads the whole
 * database for a value.
 */

let exec: Principal;

/** The Executive every step of these suites runs as; made once, before the first test. */
export async function erasureExecutive(): Promise<Principal> {
  exec = await createTestPrincipal('executive');
  return exec;
}

export function run<T = { id: string }>(
  who: Principal,
  command: AnyCommand,
  input: unknown,
): Promise<T> {
  return asPrincipal(who, async (context): Promise<unknown> =>
    runCommand(
      command,
      { context, audit, outbox, fileStore: storeHolding(input) },
      await asJustRead(command.name, input),
    ),
  ) as Promise<T>;
}

export async function reasonOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (e) {
    return (e as { details?: { reason?: string } }).details?.reason ?? String(e);
  }
  return undefined;
}

export const join = (kept: string, merged: string) =>
  run(exec, mergeCustomers, { entityId: 1, keptAccountId: kept, mergedAccountId: merged });
export const undo = (mergeId: string) => run(exec, unmergeCustomers, { entityId: 1, mergeId });

export async function inHand(kind: string, subject: { kind: string; id: string }): Promise<string> {
  const made = await run(exec, logPrivacyRequest, {
    entityId: 1,
    kind,
    subject,
    receivedOn: '2026-11-25',
    details: 'Asked by letter',
  });
  await run(exec, startPrivacyRequest, { entityId: 1, requestId: made.id });
  return made.id;
}

/** What the case shows before it can be done. */
export const pageOf = (requestId: string, who: Principal = exec): Promise<PrivacyItemsDto> =>
  asPrincipal(who, (ctx) => listPrivacyItems(ctx, { entityId: 1, requestId }));

/** What the request asks about. */
export const itemsOf = async (requestId: string): Promise<PrivacyItemDto[]> =>
  (await pageOf(requestId)).items;

/** What the last question sends with the confirmation, from what the page showed. */
export const seenOf = (page: PrivacyItemsDto): PrivacySeen => ({
  version: page.version,
  choices: page.items.flatMap((i) =>
    i.choice === null ? [] : [{ kind: i.kind, recordId: i.recordId, choice: i.choice }],
  ),
});

/** The question of a request, read as the page reads it just before it is asked. */
export const seenNow = async (requestId: string, who?: Principal): Promise<PrivacySeen> =>
  seenOf(await pageOf(requestId, who));

export const choose = (requestId: string, item: PrivacyItemDto, choice: PrivacyItemChoice) =>
  run<{ left: number }>(exec, choosePrivacyItem, {
    entityId: 1,
    requestId,
    kind: item.kind,
    recordIds: [item.recordId],
    choice,
  });

export const eraseSeen = (requestId: string, seen: PrivacySeen | null) =>
  run<{ erasure: PrivacyErasure }>(exec, erasePrivacyRequest, {
    entityId: 1,
    requestId,
    confirm: true,
    seen,
  });

export const eraseNow = async (requestId: string) => eraseSeen(requestId, await seenNow(requestId));

/**
 * The person erased. With `unclear`, every record the request asks about first gets that choice;
 * without it, one that asks about anything fails as it does for the Executive.
 */
export async function erase(
  subject: { kind: string; id: string },
  unclear?: PrivacyItemChoice | ((item: PrivacyItemDto) => PrivacyItemChoice),
): Promise<PrivacyErasure & { id: string; asked: PrivacyItemDto[] }> {
  const requestId = await inHand('erasure', subject);
  const asked = unclear === undefined ? [] : await itemsOf(requestId);
  for (const item of asked) {
    await choose(
      requestId,
      item,
      typeof unclear === 'function' ? unclear(item) : (unclear ?? 'keep'),
    );
  }
  const done = await eraseNow(requestId);
  return { id: requestId, asked, ...done.erasure };
}

export interface Customer {
  account: string;
  person: string;
  phone: string;
  gstin: string;
  lead: string;
  site: string;
  /** What the customer's own record is called, and its person: found by `placesOf()`. */
  name: string;
  personName: string;
}

/**
 * A customer with one person, a phone, a site and a lead, each value found nowhere else. One with
 * no GSTIN on it (`gstin: false`) raises no question about itself when several people share it.
 */
export async function customer(
  options: { personName?: string; phone?: string; entityId?: number; gstin?: false } = {},
): Promise<Customer> {
  const mark = testTag(10);
  const c: Customer = {
    account: newId(),
    person: newId(),
    phone: options.phone ?? `+91${testPhone()}`,
    gstin: testGstin('08').gstin,
    lead: newId(),
    site: newId(),
    name: `Farm ${mark}`,
    // No part of it stands in the customer’s name: that alone raises a question.
    personName: options.personName ?? `Person ${testTag(10)}`,
  };
  const entityId = options.entityId ?? 1;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, gstin, created_by)
        values (${c.account}, 'farm', ${c.name}, ${options.gstin === false ? null : c.gstin}, ${exec.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, created_by)
        values (${newId()}, ${c.account}, ${entityId}, ${exec.id})`;
      await tx`insert into contacts (id, name, created_by) values (${c.person}, ${c.personName}, ${exec.id})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
        values (${c.account}, ${c.person}, 'owner', ${exec.id})`;
      await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
        values (${newId()}, ${c.person}, ${c.phone}, true, ${exec.id})`;
      await tx`insert into customer_sites (id, account_id, type, address, village, created_by)
        values (${c.site}, ${c.account}, 'borewell', ${`${c.name} road`}, ${`Village ${mark}`}, ${exec.id})`;
      await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id, created_by)
        values (${c.lead}, ${entityId}, ${c.account}, ${c.site}, ${PIPELINE_SEED[0]?.id ?? ''},
                ${stageId(1, 1)}, ${exec.id})`;
      await tx`insert into audit_logs (id, entity_id, actor_principal_id, actor_kind, command,
                                       aggregate_type, aggregate_id, outcome, input_json)
        values (${newId()}, ${entityId}, ${exec.id}, 'user', 'test.joined_erasure', 'customer', ${c.account}, 'ok',
                ${tx.json({ accountId: c.account, name: c.name, person: c.personName, phone: c.phone })})`;
    }),
  );
  return c;
}

/**
 * These people made one person typed in again and again: the first one's name and number on each.
 * A lead's customer with one person is erased by its lead, whichever joins brought its records.
 */
export async function onePerson(first: string, ...again: string[]): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`update contacts set name = (select name from contacts where id = ${first})
                where id = any (${again}::uuid[])`;
      await tx`update contact_phones set e164 = (select e164 from contact_phones
                                                  where contact_id = ${first}
                                                  order by is_primary desc, created_at limit 1)
                where contact_id = any (${again}::uuid[])`;
    }),
  );
}

/** A warranty claim: a record the law keeps, in the customer's own name. */
export async function claimOf(accountId: string): Promise<string> {
  const id = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into warranty_claims (id, entity_id, claim_no, account_id, reported_fault, state, created_by)
      values (${id}, 1, ${`JE/${id}`}, ${accountId}, 'No water flow', 'raised', ${exec.id})`,
  );
  return id;
}

/**
 * Every place the database still holds a value, read as its owner: each text, list and json
 * column, generated ones too, of every table of every schema of ours, as `table.column`.
 */
export async function placesOf(values: readonly string[]): Promise<string[]> {
  return asMigrator(async (m) => {
    const columns = await m<{ schema: string; table: string; columns: string[] }[]>`
      select n.nspname as schema, c.relname as table,
             array_agg(a.attname::text order by a.attnum) as columns
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
       where n.nspname in ('public', 'app') and c.relkind in ('r', 'p') and not c.relispartition
         and a.atttypid in ('text'::regtype, 'text[]'::regtype, 'varchar'::regtype,
                            'json'::regtype, 'jsonb'::regtype)
       group by n.nspname, c.relname`;
    const found: string[] = [];
    for (const t of columns) {
      // The rows that hold a value anywhere, then which of their columns do.
      const texts = t.columns.map((c) => `x."${c}"::text`);
      const counts = t.columns
        .map(
          (c, i) => `count(*) filter (where lower(${texts[i] ?? ''}) like any ($1))::int as "${c}"`,
        )
        .join(', ');
      const [row] = await m.unsafe<Record<string, number>[]>(
        `select ${counts} from ${t.schema}."${t.table}" x
          where lower(concat_ws(' ', ${texts.join(', ')})) like any ($1)`,
        [values.map((v) => `%${v.toLowerCase()}%`)],
      );
      for (const [column, n] of Object.entries(row ?? {})) {
        if (n > 0) found.push(`${t.table}.${column}`);
      }
    }
    return found.sort();
  });
}

/** Every value that names the customer or its person: names, number, number backwards, GSTIN. */
export const valuesOf = (c: Customer) => [
  c.name,
  c.personName,
  c.personName.toLowerCase().replace(/[^a-z0-9]+/g, ''),
  c.phone.slice(-10),
  Array.from(c.phone.slice(-10)).reverse().join(''),
  c.gstin,
];

export interface AccountRow {
  name: string;
  gstin: string | null;
  anonymised: boolean;
  archived: boolean;
  reached: boolean;
}

export async function accounts(...ids: string[]): Promise<AccountRow[]> {
  return asMigrator(
    (m) => m<AccountRow[]>`
      select a.name, a.gstin, a.anonymised_at is not null as anonymised,
             a.archived_at is not null as archived,
             a.erasure_reached_at is not null as reached
        from accounts a where a.id = any (${ids}::uuid[])
       order by array_position(${ids}::uuid[], a.id)`,
  );
}

export const BLANK = { name: '', gstin: null, archived: true, reached: true };
export const named = (c: Customer) => ({ name: c.name, gstin: c.gstin, reached: true });

/** Rows as they are, to show an erasure left them alone. */
export async function rowsOf(table: string, column: string, id: string): Promise<unknown[]> {
  return asMigrator((m) =>
    m.unsafe(
      `select to_jsonb(x) as row from public."${table}" x where x."${column}" = $1
               order by to_jsonb(x)`,
      [id],
    ),
  );
}
