import { SYSTEM_WORKERS_PRINCIPAL_ID } from '@shakti/contracts';
import { asMigrator, asPrincipal, principalFor } from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { expect } from 'vitest';

/**
 * What the suites of the clean-up of old customers share: moving a customer's dates back, one
 * night's clean-up given the suite's own leads alone, and what the window says of a lead.
 */

export const MONTHS = 24;
export const LONG_AGO = '2001-06-01T00:00:00Z';

export const workers = principalFor('system:workers', [1], { id: SYSTEM_WORKERS_PRINCIPAL_ID });

/** A transaction of the tables' owner, as `asMigrator()` gives one. */
type Owner = Parameters<Parameters<typeof asMigrator>[0]>[0];
export type Tx = Parameters<Parameters<Owner['begin']>[1]>[0];

/** The customers' ids, and those of their people, leads, chats (whoever's, on their numbers), numbers and sites. */
interface Ids {
  customers: string[];
  people: string[];
  leads: string[];
  chats: string[];
  phones: string[];
  sites: string[];
}

type Move = (tx: Tx, at: string, ids: Ids) => Promise<unknown>;

/**
 * How each source of contact (`RETENTION_CONTACT`, in `@shakti/db`'s testing lists) is moved back:
 * every date the clean-up asks of, and the ones beside it.
 */
const MOVES: Record<string, Move> = {
  accounts: (tx, at, i) =>
    tx`update accounts set created_at = ${at}, updated_at = ${at} where id = any (${i.customers}::uuid[])`,
  contacts: (tx, at, i) =>
    tx`update contacts set created_at = ${at}, updated_at = ${at} where id = any (${i.people}::uuid[])`,
  contact_phones: (tx, at, i) =>
    tx`update contact_phones set created_at = ${at}, updated_at = ${at}
        where contact_id = any (${i.people}::uuid[])`,
  consents: (tx, at, i) =>
    tx`update consents set created_at = ${at}, updated_at = ${at}
        where contact_id = any (${i.people}::uuid[])`,
  account_entities: (tx, at, i) =>
    tx`update account_entities set created_at = ${at}, updated_at = ${at}
        where account_id = any (${i.customers}::uuid[])`,
  account_contacts: (tx, at, i) =>
    tx`update account_contacts set created_at = ${at}, updated_at = ${at}
        where account_id = any (${i.customers}::uuid[])`,
  customer_sites: (tx, at, i) =>
    tx`update customer_sites set created_at = ${at}, updated_at = ${at}
        where account_id = any (${i.customers}::uuid[])`,
  attendance_events: (tx, at, i) =>
    tx`update attendance_events set created_at = ${at}, occurred_at = ${at}
        where customer_site_id = any (${i.sites}::uuid[])`,
  opportunities: (tx, at, i) =>
    tx`update opportunities set created_at = ${at}, updated_at = ${at}, state_changed_at = ${at}
        where id = any (${i.leads}::uuid[])`,
  activities: (tx, at, i) =>
    tx`update activities set created_at = ${at} where account_id = any (${i.customers}::uuid[])`,
  tasks: (tx, at, i) =>
    tx`update tasks set created_at = ${at}, updated_at = ${at}, due_at = ${at}
        where opportunity_id = any (${i.leads}::uuid[])`,
  calls: (tx, at, i) =>
    tx`update calls set created_at = ${at}, started_at = ${at}
        where opportunity_id = any (${i.leads}::uuid[])`,
  provider_calls: (tx, at, i) =>
    tx`update provider_calls set created_at = ${at}, started_at = ${at}
        where opportunity_id = any (${i.leads}::uuid[]) or contact_phone_id = any (${i.phones}::uuid[])`,
  sizings: (tx, at, i) =>
    tx`update sizings set created_at = ${at} where opportunity_id = any (${i.leads}::uuid[])`,
  lead_qualifications: (tx, at, i) =>
    tx`update lead_qualifications set created_at = ${at}, updated_at = ${at}
        where opportunity_id = any (${i.leads}::uuid[])`,
  opportunity_tags: (tx, at, i) =>
    tx`update opportunity_tags set created_at = ${at} where opportunity_id = any (${i.leads}::uuid[])`,
  copilot_notes: (tx, at, i) =>
    tx`update copilot_notes set created_at = ${at} where opportunity_id = any (${i.leads}::uuid[])`,
  voice_commands: (tx, at, i) =>
    tx`update voice_commands set created_at = ${at}
        where input_json ->> 'opportunityId' = any (${i.leads}::text[])`,
  whatsapp_threads: (tx, at, i) =>
    tx`update whatsapp_threads set created_at = ${at}, updated_at = ${at},
                                   last_inbound_at = case when last_inbound_at is not null then ${at}::timestamptz end
        where id = any (${i.chats}::uuid[])`,
  whatsapp_messages: (tx, at, i) =>
    tx`update whatsapp_messages set created_at = ${at} where thread_id = any (${i.chats}::uuid[])`,
  files: (tx, at, i) =>
    tx`update files set created_at = ${at} where account_id = any (${i.customers}::uuid[])`,
  documents: (tx, at, i) =>
    tx`update documents set filed_at = ${at},
                            unfiled_at = case when unfiled_at is not null then ${at}::timestamptz end
        where account_id = any (${i.customers}::uuid[])`,
  document_intakes: (tx, at, i) =>
    tx`update document_intakes set created_at = ${at}, state_changed_at = ${at}
        where account_id = any (${i.customers}::uuid[])`,
  document_requests: (tx, at, i) =>
    tx`update document_requests set requested_at = ${at} where account_id = any (${i.customers}::uuid[])`,
  inbox_items: (tx, at, i) =>
    tx`update inbox_items set created_at = ${at}, updated_at = ${at}
        where subject_id = any (${[...i.customers, ...i.leads]}::uuid[])`,
  agent_actions: (tx, at, i) =>
    tx`update agent_actions set created_at = ${at},
                                decided_at = case when decided_at is not null then ${at}::timestamptz end
        where input_json ->> 'opportunityId' = any (${i.leads}::text[])
           or input_json ->> 'accountId' = any (${i.customers}::text[])
           or input_json ->> 'threadId' = any (${i.chats}::text[])`,
  duplicate_candidates: (tx, at, i) =>
    tx`update duplicate_candidates set decided_at = ${at}
        where decided_at is not null
          and (account_id = any (${i.customers}::uuid[]) or other_account_id = any (${i.customers}::uuid[])
               or opportunity_id = any (${i.leads}::uuid[])
               or other_opportunity_id = any (${i.leads}::uuid[]))`,
  privacy_requests: (tx, at, i) =>
    tx`update privacy_requests set created_at = ${at}
        where opportunity_id = any (${i.leads}::uuid[]) or contact_id = any (${i.people}::uuid[])`,
};

/** The sources of contact `age()` moves back. */
export const AGED_SOURCES = Object.keys(MOVES).sort();

/** Every date of these customers, their people, leads and records moved back to 2001. */
export const age = (...accountIds: string[]): Promise<void> => ageBut(undefined, ...accountIds);

/** The same, but for the dates of one source, which stay as they are. */
export async function ageBut(source: string | undefined, ...accountIds: string[]): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const [ids] = await tx<Ids[]>`
        select ${accountIds}::uuid[]::text[] as customers,
               array(select ac.contact_id::text from account_contacts ac
                      where ac.account_id = any (${accountIds}::uuid[])) as people,
               array(select o.id::text from opportunities o
                      where o.account_id = any (${accountIds}::uuid[])) as leads,
               array(select t.id::text from whatsapp_threads t
                      where t.account_id = any (${accountIds}::uuid[])
                         or '+' || t.wa_id in (
                              select p.e164 from contact_phones p
                                join account_contacts ac on ac.contact_id = p.contact_id
                               where ac.account_id = any (${accountIds}::uuid[]))) as chats,
               array(select p.id::text from contact_phones p
                       join account_contacts ac on ac.contact_id = p.contact_id
                      where ac.account_id = any (${accountIds}::uuid[])) as phones,
               array(select s.id::text from customer_sites s
                      where s.account_id = any (${accountIds}::uuid[])) as sites`;
      if (!ids) throw new Error('no ids');
      for (const [name, move] of Object.entries(MOVES)) {
        if (name !== source) await move(tx, LONG_AGO, ids);
      }
    }),
  );
}

export interface CleanUp {
  leads: { id: string; entityId: number }[];
  joined: string[];
  kept: number;
  failed: number;
  unsigned: number;
  error: string | null;
}

export const list = (ids: readonly string[]) => `{${ids.join(',')}}`;

/** One night's clean-up given these leads alone, each both to go and to be marked if kept. */
export const clean = (...leads: string[]): Promise<string[]> => cleanAndMark(leads, leads);

export const cleanAndMark = async (leads: string[], kept: string[]): Promise<string[]> =>
  (await answerOf(leads, kept)).leads.map((l) => l.id).sort();

/** The whole of what the clean-up answers. */
export async function answerOf(leads: string[], kept: string[] = []): Promise<CleanUp> {
  const [row] = (await asPrincipal(workers, ({ tx }) =>
    tx.execute(sql`select app.anonymise_stale_leads(1::smallint, ${MONTHS}, ${list(leads)}::uuid[],
                                                    ${list(kept)}::uuid[]) as result`),
  )) as unknown as { result: CleanUp }[];
  expect(row?.result).toMatchObject({ failed: 0, error: null });
  return (
    row?.result ?? { leads: [], joined: [], kept: 0, failed: 0, unsigned: 0, error: 'no answer' }
  );
}

/** What the window says of a lead (`app.stale_leads()`), or that it passes the lead by. */
export async function windowOf(lead: string): Promise<'stale' | 'kept' | 'neither' | 'passed by'> {
  let after: { at: string; id: string } | undefined;
  for (;;) {
    const page = (await asPrincipal(workers, ({ tx }) =>
      tx.execute(sql`select lead_id, changed_at, stale, kept
                       from app.stale_leads(1::smallint, ${MONTHS}, ${after?.at ?? null}::timestamptz,
                                            ${after?.id ?? null}::uuid, 500)`),
    )) as unknown as { lead_id: string; changed_at: string; stale: boolean; kept: boolean }[];
    const mine = page.find((r) => r.lead_id === lead);
    if (mine) return mine.stale ? 'stale' : mine.kept ? 'kept' : 'neither';
    const last = page.at(-1);
    if (page.length < 500 || last === undefined) return 'passed by';
    after = { at: last.changed_at, id: last.lead_id };
  }
}
