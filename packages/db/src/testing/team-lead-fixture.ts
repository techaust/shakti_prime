// A Sales Team Lead of two companies with a team in each, and everything the screens read for them,
// for the suites on real Postgres of what they see with All companies chosen (AUDIT M24). Written
// with the migrator connection past the triggers, so a quote and an order need no price list or tax
// of their own; `remove()` takes away what another suite counts or sweeps. Every person, customer
// and number is new on each call. Values are test data, never copy.
import { newId, type Principal } from '@shakti/contracts';
import type postgres from 'postgres';
import { stageId } from '../../seeds/pipelines';
import { tierId } from '../../seeds/price-tiers';
import {
  asMigrator,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  principalFor,
} from './index';
import { testPhone } from './phone';
import { testTag } from './tag';
import { whatsappChannel } from './whatsapp-fixture';

/**
 * The customers, by the names the tests read, each named in letters so that plain JavaScript would
 * order them another way than the database does. `S` is with both companies.
 */
const CUSTOMERS = {
  A: 'de Souza',
  A2: 'Desai',
  B: 'elan',
  M: 'Élan',
  N: 'O Brien',
  S: 'obrien',
  X: 'Zed',
} as const;

export type AcrossCustomer = keyof typeof CUSTOMERS;

/** A row of the customers list: a customer's relationship with one company. */
export type AcrossRow = 'A' | 'A2' | 'B' | 'M' | 'N' | 'S1' | 'S2' | 'X';

/** The rows by name, as the database orders them. */
export const ACROSS_ORDER: readonly AcrossRow[] = ['A', 'A2', 'B', 'M', 'N', 'S1', 'S2', 'X'];

export interface TeamLeadAcross {
  /** What every customer's name ends with, so a search finds these alone. */
  tag: string;
  /** Holds the seeded role in companies 1 and 2 and views both: no team, one in each company. */
  lead: Principal;
  teams: { entityId: number; teamId: string }[];
  /** The callers of the lead's teams, and one of another team of company 1. */
  callers: { one: Principal; two: Principal; other: Principal };
  customers: Record<AcrossCustomer, string>;
  /** The relationships, by the list's row. */
  rows: Record<AcrossRow, string>;
  leads: Record<'A' | 'again' | 'A2' | 'B' | 'M' | 'S1' | 'S2' | 'X', string>;
  /** Of `A`: a sent quote with its PDF, an order confirmed this month, a chat, and more. */
  quote: string;
  quotePdf: string;
  order: string;
  thread: string;
  inboxItem: string;
  /** The lead's own task on their teammate's lead, and what the bell tells them of it. */
  task: string;
  notices: { quote: string; order: string };
  /**
   * The open cards, surest first: another team's customer with `A`; `A` with `A2`; `A` with the
   * shared `S`; `A` with `B` of the other company; the lead's own `M` and `N`, one in each company;
   * and two leads of `A`.
   */
  cards: Record<'xa' | 'aa2' | 'as' | 'ab' | 'mn' | 'leads', string>;
  remove: () => Promise<void>;
}

type Tx = postgres.TransactionSql;

const pair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

export async function teamLeadAcross(): Promise<TeamLeadAcross> {
  const tag = testTag(12);
  const [one, two, elsewhere] = [
    await createTestTeam(1, `across ${tag} 1`),
    await createTestTeam(2, `across ${tag} 2`),
    await createTestTeam(1, `across ${tag} other`),
  ];
  const callerOf = async (entityId: number, teamId: string) => {
    const { id } = await createTestUser([{ entityId, roleKey: 'tele_caller_cc', teamId }]);
    return principalFor('tele_caller_cc', [entityId], { id, teamId });
  };
  const callers = {
    one: await callerOf(1, one),
    two: await callerOf(2, two),
    other: await callerOf(1, elsewhere),
  };
  const teams = [
    { entityId: 1, teamId: one },
    { entityId: 2, teamId: two },
  ];
  const lead = await createTestPrincipal('sales_team_lead', [1, 2], { entityTeams: teams });
  const { channelId } = await whatsappChannel(1);

  const ids = <K extends string>(keys: readonly K[]) =>
    Object.fromEntries(keys.map((k) => [k, newId()])) as Record<K, string>;
  const customers = ids(Object.keys(CUSTOMERS) as AcrossCustomer[]);
  const rows = ids(ACROSS_ORDER);
  // The shared customer's two rows have one name, so their ids put them in order.
  [rows.S1, rows.S2] = pair(rows.S1, rows.S2);
  const leads = ids(['A', 'again', 'A2', 'B', 'M', 'S1', 'S2', 'X']);
  const notices = ids(['quote', 'order']);
  const cards = ids(['xa', 'aa2', 'as', 'ab', 'mn', 'leads']);
  const { quote, quotePdf, order, thread, inboxItem, task } = ids([
    'quote',
    'quotePdf',
    'order',
    'thread',
    'inboxItem',
    'task',
  ]);

  const customer = async (tx: Tx, key: AcrossCustomer, by: Principal) => {
    const contact = newId();
    const phone = newId();
    const e164 = `+91${testPhone()}`;
    const name = `${CUSTOMERS[key]} ${tag}`;
    await tx`insert into accounts (id, type, name, created_by)
      values (${customers[key]}, 'farm', ${name}, ${by.id})`;
    await tx`insert into contacts (id, name, created_by) values (${contact}, ${name}, ${by.id})`;
    await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
      values (${phone}, ${contact}, ${e164}, true, ${by.id})`;
    await tx`insert into account_contacts (account_id, contact_id, role, created_by)
      values (${customers[key]}, ${contact}, 'owner', ${by.id})`;
    await tx`insert into customer_sites (id, account_id, type, village, created_by)
      values (${newId()}, ${customers[key]}, 'borewell', ${`Bagru ${tag}`}, ${by.id})`;
    return { phone, waId: e164.slice(1) };
  };
  const related = (
    tx: Tx,
    row: AcrossRow,
    account: string,
    entityId: number,
    owner: Principal,
    teamId: string,
  ) =>
    tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
      values (${rows[row]}, ${account}, ${entityId}, ${owner.id}, ${teamId}, ${owner.id})`;
  const enquiry = (
    tx: Tx,
    id: string,
    account: string,
    entityId: number,
    owner: Principal,
    teamId: string,
  ) =>
    tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id, created_by)
      select ${id}, ${entityId}, ${account}, p.id, ${stageId(1, 1)}, ${owner.id}, ${teamId}, ${owner.id}
        from pipelines p where p.key = 'farmer_pumps' and p.entity_id is null`;

  await asMigrator((m) =>
    m.begin(async (tx) => {
      const chat = await customer(tx, 'A', callers.one);
      await customer(tx, 'A2', callers.one);
      await customer(tx, 'B', callers.two);
      await customer(tx, 'M', lead);
      await customer(tx, 'N', lead);
      await customer(tx, 'S', callers.one);
      await customer(tx, 'X', callers.other);
      await related(tx, 'A', customers.A, 1, callers.one, one);
      await related(tx, 'A2', customers.A2, 1, callers.one, one);
      await related(tx, 'B', customers.B, 2, callers.two, two);
      await related(tx, 'M', customers.M, 1, lead, one);
      await related(tx, 'N', customers.N, 2, lead, two);
      await related(tx, 'S1', customers.S, 1, callers.one, one);
      await related(tx, 'S2', customers.S, 2, callers.two, two);
      await related(tx, 'X', customers.X, 1, callers.other, elsewhere);
      await enquiry(tx, leads.A, customers.A, 1, callers.one, one);
      await enquiry(tx, leads.again, customers.A, 1, callers.one, one);
      await enquiry(tx, leads.A2, customers.A2, 1, callers.one, one);
      await enquiry(tx, leads.B, customers.B, 2, callers.two, two);
      await enquiry(tx, leads.M, customers.M, 1, lead, one);
      await enquiry(tx, leads.S1, customers.S, 1, callers.one, one);
      await enquiry(tx, leads.S2, customers.S, 2, callers.two, two);
      await enquiry(tx, leads.X, customers.X, 1, callers.other, elsewhere);

      await tx`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, kind, due_at, created_by)
        values (${task}, 1, ${leads.A}, ${customers.A}, ${lead.id}, 'review', now() + interval '1 day', ${callers.one.id})`;
      await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id,
                 contact_phone_id, opportunity_id, last_inbound_at, needs_reply, created_by)
        values (${thread}, 1, ${channelId}, ${chat.waId}, ${customers.A}, ${chat.phone}, ${leads.A},
                now(), true, ${callers.one.id})`;
      await tx`insert into inbox_items (id, entity_id, kind, subject_type, subject_id, assignee_id, team_id, segment, created_by)
        values (${inboxItem}, 1, 'routed_work', 'opportunity', ${leads.A}, ${callers.one.id}, ${one},
                'farmer_pumps', ${callers.one.id})`;

      const [quoteNo, soNo] = [`ACROSS/Q/${tag}`, `ACROSS/SO/${tag}`];
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
        values (${quotePdf}, 1, 'quote_pdf', 'local', ${`across/${quotePdf}.pdf`}, 'quote.pdf',
                'application/pdf', 10, ${'0'.repeat(64)}, 'ready', ${callers.one.id})`;
      await tx`set local session_replication_role = replica`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id, price_list_id,
                 scheme, place_of_supply_state, supply_kind, valid_until, state, sent_at, pdf_file_id,
                 subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
        values (${quote}, 1, ${quoteNo}, '2096-97', ${leads.A}, ${customers.A}, ${tierId('retail')}, ${newId()},
                'none', '08', 'intra', now() + interval '9 days', 'sent', now(), ${quotePdf},
                100, 0, 0, 0, 0, 0, 100, ${callers.one.id})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type,
                 tier_id, place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by,
                 subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
        values (${order}, 1, ${soNo}, '2096-97', ${quote}, ${leads.A}, ${customers.A}, 'farm',
                ${tierId('retail')}, '08', 'intra', 'confirmed', now(), ${callers.one.id},
                100, 0, 0, 0, 0, 0, 100, ${callers.one.id})`;
      await tx`set local session_replication_role = origin`;

      await tx`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id, payload_json, dedupe_key, created_at)
        values (${notices.quote}, ${lead.id}, 1, 'quote_expiring', 'quote', ${quote},
                ${tx.json({ accountId: customers.A, opportunityId: leads.A, quoteId: quote })}, ${`across-q-${tag}`}, now()),
               (${notices.order}, ${lead.id}, 1, 'order_credit_held', 'sales_order', ${order},
                ${tx.json({ accountId: customers.A })}, ${`across-o-${tag}`}, now() - interval '1 minute')`;

      const card = (key: keyof typeof cards, confidence: number, a: string, b: string) => {
        const [low, high] = pair(a, b);
        return key === 'leads'
          ? tx`insert into duplicate_candidates (id, entity_id, kind, opportunity_id, other_opportunity_id, reason, confidence, created_by)
              values (${cards[key]}, 1, 'lead', ${low}, ${high}, 'phone', ${confidence}, ${callers.one.id})`
          : tx`insert into duplicate_candidates (id, entity_id, kind, account_id, other_account_id, reason, confidence, created_by)
              values (${cards[key]}, 1, 'customer', ${low}, ${high}, 'phone', ${confidence}, ${callers.one.id})`;
      };
      await card('xa', 95, customers.X, customers.A);
      await card('aa2', 90, customers.A, customers.A2);
      await card('as', 80, customers.A, customers.S);
      await card('ab', 70, customers.A, customers.B);
      await card('mn', 60, customers.M, customers.N);
      await card('leads', 50, leads.A, leads.again);
    }),
  );

  const remove = () =>
    asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from sales_orders where id = ${order}`;
        await tx`delete from quotes where id = ${quote}`;
        await tx`delete from files where id = ${quotePdf}`;
        await tx`delete from notifications where user_id = ${lead.id}`;
        await tx`delete from inbox_items where id = ${inboxItem}`;
        await tx`delete from whatsapp_threads where id = ${thread}`;
        await tx`delete from tasks where id = ${task}`;
        await tx`delete from duplicate_candidates where id = any(${Object.values(cards)}::uuid[])`;
        await tx`update opportunities set archived_at = now()
                  where id = any(${Object.values(leads)}::uuid[]) and archived_at is null`;
      }),
    );
  return {
    tag,
    lead,
    teams,
    callers,
    customers,
    rows,
    leads,
    quote,
    quotePdf,
    order,
    thread,
    inboxItem,
    task,
    notices,
    cards,
    remove,
  };
}
