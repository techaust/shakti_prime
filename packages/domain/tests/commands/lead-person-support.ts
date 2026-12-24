import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type LeadIngestResultDto,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  createTestPrincipal,
  principalFor,
  testPhone,
  testTag,
} from '@shakti/db/testing';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { ingestLead } from '../../src/commands/crm/ingest-lead';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';

/**
 * What the suites of the person a lead names build and read back (docs/runs/phase7/fu-lead-asker.md,
 * points 2 and 4: `lead-makers.test.ts`, `lead-person.test.ts`, `lead-person-moves.test.ts`): made-up
 * customers with the people a case needs, and the two commands that make their leads.
 */

export const ENTITY = 1;

export function run<T = unknown>(who: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(who, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

export async function reasonOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (e) {
    return (e as { details?: { reason?: string } }).details?.reason ?? e;
  }
  return undefined;
}

let maker: Principal | undefined;
/** The General Manager of the company, who types leads and customers in. */
export async function gm(): Promise<Principal> {
  maker ??= await createTestPrincipal('general_manager', [ENTITY]);
  return maker;
}

export const workers = (entityIds: readonly number[] = [ENTITY]): Principal => ({
  ...principalFor('system:workers', entityIds),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
  kind: 'system',
});

/** A name of this run only, of letters: `Ramesh qwertyui`. */
export const nameOf = (first: string) => `${first} ${testTag(8)}`;
export const number = () => `+91${testPhone()}`;

export interface PersonArgs {
  name: string;
  phone: string;
  role?: string;
}

export interface Known {
  account: string;
  /** In the order they were given. */
  people: string[];
}

/** A customer of the company with these people; the first is the Owner unless a role is given. */
export async function known(
  people: readonly PersonArgs[],
  options: { entityId?: number; name?: string } = {},
): Promise<Known> {
  const by = (await gm()).id;
  const k: Known = { account: newId(), people: people.map(() => newId()) };
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${k.account}, 'farm', ${options.name ?? people[0]?.name ?? 'Farm'}, ${by})`;
      await tx`insert into account_entities (id, account_id, entity_id, created_by)
        values (${newId()}, ${k.account}, ${options.entityId ?? ENTITY}, ${by})`;
      for (const [i, p] of people.entries()) {
        const id = k.people[i] ?? '';
        await tx`insert into contacts (id, name, created_by) values (${id}, ${p.name}, ${by})`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${k.account}, ${id}, ${p.role ?? (i === 0 ? 'owner' : 'family')}, ${by})`;
        await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
          values (${newId()}, ${id}, ${p.phone}, true, ${by})`;
      }
    }),
  );
  return k;
}

/** A person already there is put on another customer as well. */
export async function alsoOn(account: string, person: string, role = 'family'): Promise<void> {
  const by = (await gm()).id;
  await asMigrator(
    (m) => m`insert into account_contacts (account_id, contact_id, role, created_by)
      values (${account}, ${person}, ${role}, ${by})`,
  );
}

export interface Made {
  id: string;
  outcome: 'created' | 'attached';
  account: { id: string; name: string };
  contact: { id: string; name: string; phone: string } | null;
}

/** A lead typed in for a customer the group knows. */
export async function forKnown(
  account: string,
  more: Record<string, unknown> = {},
  who?: Principal,
): Promise<Made> {
  return run<Made>(who ?? (await gm()), createLead, {
    entityId: ENTITY,
    pipelineKey: 'farmer_pumps',
    existingAccountId: account,
    ...more,
  });
}

/** A lead typed in with a name and a number. */
export async function typed(
  person: { name: string; phone: string },
  more: Record<string, unknown> = {},
): Promise<Made> {
  return run<Made>(await gm(), createLead, {
    entityId: ENTITY,
    pipelineKey: 'farmer_pumps',
    contact: person,
    account: { type: 'farm' },
    ...more,
  });
}

/** A lead that arrives from an integration. */
export function arrives(
  channel: string,
  contact: { name?: string; phone: string },
  more: Record<string, unknown> = {},
): Promise<LeadIngestResultDto> {
  return run<LeadIngestResultDto>(workers(), ingestLead, {
    entityId: ENTITY,
    channel,
    pipelineKey: 'farmer_pumps',
    externalId: newId(),
    contact,
    ...more,
  });
}

/** The person the lead names, and the customer it is of. */
export async function leadRow(id: string): Promise<{ person: string | null; account: string }> {
  const [row] = await asMigrator(
    (m) => m<{ person: string | null; account: string }[]>`
      select contact_id as person, account_id as account from opportunities where id = ${id}`,
  );
  if (row === undefined) throw new Error('no such lead');
  return row;
}
export const personOf = async (id: string) => (await leadRow(id)).person;

/** What the lead's own timeline says of one kind of entry, oldest first. */
export async function said(lead: string, type: string): Promise<Record<string, unknown>[]> {
  const rows = await asMigrator(
    (m) => m<{ payload: Record<string, unknown> }[]>`
      select payload_json as payload from activities
       where opportunity_id = ${lead} and type = ${type} order by created_at, id`,
  );
  return rows.map((r) => r.payload);
}

/** The names kept on the lead of people who asked and are nobody's of the customer, oldest first. */
export async function namesGiven(lead: string): Promise<string[]> {
  const rows = await asMigrator(
    (m) => m<{ body: string }[]>`
      select body from activities
       where opportunity_id = ${lead} and type = 'note' and payload_json @> '{"nameGiven": true}'
       order by created_at, id`,
  );
  return rows.map((r) => r.body);
}

/** What the audit trail keeps of the last command run on the lead. */
export async function auditOf(
  lead: string,
  command: string,
): Promise<{ input: Record<string, unknown>; after: Record<string, unknown> }> {
  const [row] = await asMigrator(
    (m) => m<{ input: Record<string, unknown>; after: Record<string, unknown> }[]>`
      select input_json as input, after_json as after from audit_logs
       where aggregate_id = ${lead} and command = ${command} order by created_at desc limit 1`,
  );
  if (row === undefined) throw new Error('no audit row');
  return row;
}
