import { readFileSync } from 'node:fs';
import {
  AGENT_ROLE_KEYS,
  newId,
  STAFF_ROLE_KEYS,
  SYSTEM_ROLE_KEYS,
  type PermissionGrant,
  type Principal,
  type RoleKey,
  type StaffRoleKey,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import type postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  PIPELINE_SEED,
  principalFor,
  stageId,
  testPhone,
  testTag,
  whatsappChannel,
  withoutContext,
} from '../../src/testing/index';

// Who reads a customer's WhatsApp chat (`whatsapp_threads_read`), and who is told only the times of
// it (`app.whatsapp_customer_facts()`). The table of docs/07-security.md §3.2 is the oracle: each
// of its cells is asked of the database in every company, for the chat, its message and the file in
// it, so neither can change without the other. Every row here is this run's own.

afterAll(closeDb);

/** What a person has of a chat: the chat itself, the times of it, or nothing. */
type Told = 'chat' | 'times' | '–';

const HEADERS: Readonly<Record<string, StaffRoleKey>> = {
  Executive: 'executive',
  GM: 'general_manager',
  'Sales Lead': 'sales_team_lead',
  CC: 'tele_caller_cc',
  LC: 'tele_caller_lc',
  Store: 'store_manager',
  Inventory: 'inventory_manager',
  'Project Mgr': 'project_manager',
  Field: 'field_engineer',
  Accounts: 'accounts',
  HR: 'hr_admin',
};

/** Whose customer a row of the table is about, by its first cell. */
const KINDS = [
  'their own, with a lead',
  'their own, no lead',
  "their team's, with a lead",
  "their team's, no lead",
  "another's, with a lead",
  "another's, no lead",
  'no customer',
] as const;
type Kind = (typeof KINDS)[number];

const cellsOf = (line: string): string[] =>
  line
    .trim()
    .split('|')
    .slice(1, -1)
    .map((c) => c.trim());

/** The table of the document: for each role, what it has of each kind of customer's chat. */
function documentTable(): Map<StaffRoleKey, Map<string, string>> {
  const lines = readFileSync(
    new URL('../../../../docs/07-security.md', import.meta.url),
    'utf8',
  ).split('\n');
  const start = lines.findIndex((l) => l.trim().startsWith('| Whose customer |'));
  if (start === -1) throw new Error('SECURITY §3.2 has no table of who reads a chat');
  const roles = cellsOf(lines[start] ?? '')
    .slice(1)
    .map((h) => {
      const role = HEADERS[h];
      if (role === undefined) throw new Error(`the table names an unknown role: ${h}`);
      return role;
    });
  const table = new Map(roles.map((r) => [r, new Map<string, string>()]));
  for (const line of lines.slice(start + 2)) {
    if (!line.trim().startsWith('|')) break;
    const [kind = '', ...cells] = cellsOf(line);
    roles.forEach((role, i) => table.get(role)?.set(kind, cells[i] ?? ''));
  }
  return table;
}

const TABLE = documentTable();

interface Chat {
  /** What the customer is, for a failure's words. */
  what: string;
  kind: Kind;
  accountId: string | null;
  contactId: string | null;
  leadId: string | null;
  threadId: string;
  messageId: string;
  fileId: string;
}

interface Company {
  /** The person every role acts as here, and the team they are in. */
  me: string;
  teamId: string;
  chats: Chat[];
}

/** A lead of the customer: open, put away, or none. */
type Lead = 'open' | 'put away' | 'none';

/** A chat of a customer `owner` looks after in `teamId`, with a message and a photo in it. */
async function addChat(
  tx: postgres.TransactionSql,
  entityId: number,
  channelId: string,
  of: {
    what: string;
    kind: Kind;
    owner: string;
    teamId: string | null;
    lead: Lead;
    /** False for a chat of a number no customer holds. */
    customer?: boolean;
  },
): Promise<Chat> {
  const { owner, teamId } = of;
  const [accountId, contactId, leadId, threadId, messageId, fileId] = Array.from(
    { length: 6 },
    () => newId(),
  ) as [string, string, string, string, string, string];
  const customer = of.customer !== false;
  if (customer) {
    await tx`insert into contacts (id, name, created_by) values (${contactId}, 'reader contact', ${owner})`;
    await tx`insert into accounts (id, type, name, created_by) values (${accountId}, 'farm', 'reader account', ${owner})`;
    await tx`insert into account_contacts (account_id, contact_id, role, created_by)
      values (${accountId}, ${contactId}, 'owner', ${owner})`;
    await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
      values (${newId()}, ${accountId}, ${entityId}, ${owner}, ${teamId}, ${owner})`;
    if (of.lead !== 'none') await addLead(tx, entityId, { leadId, accountId, owner, teamId });
    if (of.lead === 'put away') {
      await tx`update opportunities set archived_at = now() where id = ${leadId}`;
    }
  }
  await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, last_inbound_at, created_by)
    values (${threadId}, ${entityId}, ${channelId}, ${`91${testPhone()}`}, ${customer ? accountId : null},
            now() - interval '1 hour', ${owner})`;
  await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
    values (${fileId}, ${entityId}, 'whatsapp_media', 'test', ${`test/${fileId}`}, 'photo', 'image/jpeg', 1,
            ${'0'.repeat(64)}, 'ready', ${owner})`;
  await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id, body_masked, file_id)
    values (${messageId}, ${entityId}, ${threadId}, 'inbound', 'media', ${`wamid.reader.${messageId}`},
            'words of the customer', ${fileId})`;
  return {
    what: `${of.what} (${of.lead} lead)`,
    kind: of.kind,
    accountId: customer ? accountId : null,
    contactId: customer ? contactId : null,
    leadId: customer && of.lead !== 'none' ? leadId : null,
    threadId,
    messageId,
    fileId,
  };
}

async function addLead(
  tx: postgres.TransactionSql,
  entityId: number,
  of: { leadId: string; accountId: string; owner: string; teamId: string | null },
): Promise<void> {
  const pipeline = PIPELINE_SEED[0];
  if (!pipeline) throw new Error('pipeline seed missing');
  await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id, created_by)
    values (${of.leadId}, ${entityId}, ${of.accountId}, ${pipeline.id}, ${stageId(1, 1)}, ${of.owner}, ${of.teamId}, ${of.owner})`;
}

/** One chat of every kind of customer in a company, for the person every role acts as there. */
async function company(entityId: number): Promise<Company> {
  const { channelId } = await whatsappChannel(entityId);
  const [me, mate, other] = await Promise.all(
    ['tele_caller_cc', 'tele_caller_cc', 'tele_caller_cc'].map(
      async (role) => (await createTestPrincipal(role as RoleKey, [entityId])).id,
    ),
  );
  const teamId = newId();
  const otherTeam = newId();
  if (me === undefined || mate === undefined || other === undefined) throw new Error('no people');
  const chats = await asMigrator((m) =>
    m.begin(async (tx) => {
      for (const id of [teamId, otherTeam]) {
        await tx`insert into teams (id, entity_id, name) values (${id}, ${entityId}, ${`readers ${testTag(8)}`})`;
      }
      const out: Chat[] = [];
      const add = async (kind: Kind, owner: string, team: string, lead: Lead) => {
        out.push(
          await addChat(tx, entityId, channelId, { what: kind, kind, owner, teamId: team, lead }),
        );
      };
      await add('their own, with a lead', me, teamId, 'open');
      await add("their team's, with a lead", mate, teamId, 'open');
      await add("another's, with a lead", other, otherTeam, 'open');
      for (const lead of ['none', 'put away'] as const) {
        await add('their own, no lead', me, teamId, lead);
        await add("their team's, no lead", mate, teamId, lead);
        await add("another's, no lead", other, otherTeam, lead);
      }
      out.push(
        await addChat(tx, entityId, channelId, {
          what: 'no customer',
          kind: 'no customer',
          owner: other,
          teamId: otherTeam,
          lead: 'none',
          customer: false,
        }),
      );
      return out;
    }),
  );
  return { me, teamId, chats };
}

async function rows<T>(principal: Principal, query: SQL, agentThreadId?: string): Promise<T[]> {
  return asPrincipalOn(
    principal,
    'app_user',
    async ({ tx }) => (await tx.execute(query)) as unknown as T[],
    agentThreadId,
  );
}

interface Facts {
  customer_wrote_at: Date | string | null;
  we_wrote_at: Date | string | null;
  status: string | null;
}

const factsOf = (principal: Principal, entityId: number, accountId: string | null) =>
  rows<Facts>(
    principal,
    sql`select * from app.whatsapp_customer_facts(${entityId}::smallint, ${accountId}::uuid)`,
  );

/** The chats, messages and files of `chats` the principal reads: the ids of the chats of each. */
async function reads(principal: Principal, chats: readonly Chat[], agentThreadId?: string) {
  const list = (pick: (c: Chat) => string) =>
    sql`string_to_array(${chats.map(pick).join(',')}, ',')::uuid[]`;
  const [row] = await rows<Record<'threads' | 'messages' | 'files', string[]>>(
    principal,
    sql`select
      array(select id::text from whatsapp_threads where id = any(${list((c) => c.threadId)})) as threads,
      array(select id::text from whatsapp_messages where id = any(${list((c) => c.messageId)})) as messages,
      array(select id::text from files where id = any(${list((c) => c.fileId)})) as files`,
    agentThreadId,
  );
  if (!row) throw new Error('no answer');
  return {
    chat: chats.map((c) => row.threads.includes(c.threadId)),
    message: chats.map((c) => row.messages.includes(c.messageId)),
    file: chats.map((c) => row.files.includes(c.fileId)),
  };
}

/** What the principal has of each chat, and whether its message and file go with it. */
async function told(principal: Principal, entityId: number, chats: readonly Chat[]) {
  const seen = await reads(principal, chats);
  const out: { what: string; told: Told; withIt: boolean }[] = [];
  for (const [i, chat] of chats.entries()) {
    const read = seen.chat[i] === true;
    let times = false;
    if (!read && chat.accountId !== null) {
      // A role that opens no customer at all is refused the question.
      times = await factsOf(principal, entityId, chat.accountId).then(
        (r) => r.length === 1,
        () => false,
      );
    }
    out.push({
      what: chat.what,
      told: read ? 'chat' : times ? 'times' : '–',
      withIt: seen.message[i] === read && seen.file[i] === read,
    });
  }
  return out;
}

const companies = new Map<number, Company>();
const at = (entityId: number): Company => {
  const found = companies.get(entityId);
  if (!found) throw new Error(`no fixture for company ${entityId.toString()}`);
  return found;
};
const acting = (role: RoleKey, entityId: number, extra: Partial<Principal> = {}): Principal =>
  principalFor(role, [entityId], { id: at(entityId).me, teamId: at(entityId).teamId, ...extra });
const chatOf = (entityId: number, kind: Kind): Chat & { accountId: string } => {
  const chat = at(entityId).chats.find((c) => c.kind === kind);
  if (!chat || chat.accountId === null) throw new Error(`no chat of ${kind}`);
  return { ...chat, accountId: chat.accountId };
};

beforeAll(async () => {
  for (const e of ALL_ENTITY_IDS) companies.set(e, await company(e));
});

describe('who reads a customer’s chat (SECURITY §3.2)', () => {
  it('has a row for every kind of customer and a cell for every role of a person', () => {
    expect([...TABLE.keys()].sort()).toEqual([...STAFF_ROLE_KEYS].sort());
    for (const [role, cells] of TABLE) {
      expect({ role, kinds: [...cells.keys()] }).toEqual({ role, kinds: [...KINDS] });
      for (const cell of cells.values()) expect(['chat', 'times', '–']).toContain(cell);
    }
  });

  describe.each([...STAFF_ROLE_KEYS])('%s', (role) => {
    it.each([...ALL_ENTITY_IDS])('acting in company %i has what the table says', async (e) => {
      const { chats } = at(e);
      expect(await told(acting(role, e), e, chats)).toEqual(
        chats.map((c) => ({ what: c.what, told: TABLE.get(role)?.get(c.kind), withIt: true })),
      );
    });

    it('has nothing of a chat of a company outside the request', async () => {
      const seen = await reads(acting(role, 2), at(1).chats);
      expect(Object.values(seen).flat().some(Boolean)).toBe(false);
      await expect(
        factsOf(acting(role, 2), 1, chatOf(1, 'their own, with a lead').accountId),
      ).rejects.toThrow();
    });
  });

  it.each([...AGENT_ROLE_KEYS])('%s reads a chat only in a run bound to it', async (role) => {
    const agent = await createTestPrincipal(role, [1]);
    const { chats } = at(1);
    const unbound = await reads(agent, chats);
    expect(Object.values(unbound).flat().some(Boolean)).toBe(false);
    // Bound to a customer's chat it reads that one at most, and only where its own grants open the
    // customer, as before.
    const mine = chatOf(1, "another's, with a lead");
    const bound = await reads(agent, chats, mine.threadId);
    const opensCustomers = agent.permissions.some((g) => g.key === 'crm.account.read');
    for (const seen of Object.values(bound)) {
      expect(seen).toEqual(chats.map((c) => opensCustomers && c.threadId === mine.threadId));
    }
    // An agent is never told the times either: its facts are those of its own rules.
    await expect(factsOf(agent, 1, mine.accountId)).rejects.toThrow();
  });

  it.each([...SYSTEM_ROLE_KEYS])('%s reads no chat and is told nothing of one', async (role) => {
    const system = principalFor(role, [1]);
    // The workers do read a file, to check it (`files.process`): of a chat, the photo alone.
    const { chat, message } = await reads(system, at(1).chats);
    expect([...chat, ...message].some(Boolean)).toBe(false);
    await expect(factsOf(system, 1, chatOf(1, 'their own, no lead').accountId)).rejects.toThrow();
  });

  it('nobody reads one with no context, and the times are refused', async () => {
    const { threadId, messageId, accountId } = chatOf(1, 'their own, with a lead');
    expect(
      await withoutContext(sql`select 1 from whatsapp_threads where id = ${threadId}`),
    ).toEqual([]);
    expect(
      await withoutContext(sql`select 1 from whatsapp_messages where id = ${messageId}`),
    ).toEqual([]);
    await expect(
      withoutContext(
        sql`select * from app.whatsapp_customer_facts(1::smallint, ${accountId}::uuid)`,
      ),
    ).rejects.toThrow();
    const [answer] = await withoutContext<{ ok: boolean }>(
      sql`select app.privacy_case_customer(${accountId}::uuid, 1::smallint) as ok`,
    );
    expect(answer?.ok).toBe(false);
  });

  it('a lead in one company opens the chat of that company alone', async () => {
    const other = at(1).chats.find((c) => c.what === "another's, no lead (none lead)");
    if (other?.accountId == null) throw new Error('no customer');
    const accountId = other.accountId;
    const { channelId } = await whatsappChannel(2);
    const { me } = at(2);
    const threadInTwo = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${accountId}, 2, ${me}, ${me})`;
        await addLead(tx, 2, { leadId: newId(), accountId, owner: me, teamId: null });
        await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, created_by)
          values (${threadInTwo}, 2, ${channelId}, ${`91${testPhone()}`}, ${accountId}, ${me})`;
      }),
    );
    const manager = await createTestPrincipal('project_manager', [1, 2]);
    const seen = await rows<{ id: string }>(
      manager,
      sql`select id::text from whatsapp_threads where account_id = ${accountId}`,
    );
    expect(seen).toEqual([{ id: threadInTwo }]);
    expect(await factsOf(manager, 1, accountId)).toHaveLength(1);
  });
});

describe('whoever handles a privacy case', () => {
  const PRIVACY_ONLY: PermissionGrant[] = [
    { key: 'privacy.read', scope: 'all' },
    { key: 'privacy.write', scope: 'all' },
  ];
  /** A person who handles the cases and neither reads customers nor sends messages. */
  const handler = (entityId: number, permissions = PRIVACY_ONLY) =>
    acting('executive', entityId, { permissions });

  async function openCase(
    entityId: number,
    about: { contactId?: string | null; leadId?: string | null },
  ) {
    const id = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, opportunity_id, details, received_on, due_on, state, created_by)
        values (${id}, ${entityId}, 'access', ${about.leadId == null ? 'contact' : 'lead'}, ${about.contactId ?? null},
                ${about.leadId ?? null}, 'asked for a copy', current_date, current_date + 30, 'received', ${at(entityId).me})`,
    );
    return id;
  }
  const read = async (principal: Principal, chat: Chat) =>
    (await reads(principal, [chat])).chat[0] === true;

  it('reads the chats of that person’s customer while the case is open, and no other', async () => {
    const chat = chatOf(3, "another's, no lead");
    const other = chatOf(3, "another's, with a lead");
    expect(await read(handler(3), chat)).toBe(false);
    const id = await openCase(3, { contactId: chat.contactId });
    expect((await reads(handler(3), [chat, other])).message).toEqual([true, false]);
    // The case is the company's: neither another company nor another permission opens the chat.
    expect(await read(handler(4), chat)).toBe(false);
    expect(await read(handler(3, [{ key: 'privacy.read', scope: 'all' }]), chat)).toBe(false);
    const step = (change: SQL) =>
      rows(
        handler(3),
        sql`update privacy_requests set ${change}, updated_by = ${at(3).me} where id = ${id} returning id`,
      );
    expect(await step(sql`state = 'in_progress', handled_by = ${at(3).me}`)).toHaveLength(1);
    expect(await read(handler(3), chat)).toBe(true);
    await step(sql`state = 'answered', answer = 'All done', closed_at = now()`);
    expect(await read(handler(3), chat)).toBe(false);
  });

  it('reads them by the lead the case names', async () => {
    const chat = chatOf(4, "another's, with a lead");
    expect(await read(handler(4), chat)).toBe(false);
    await openCase(4, { leadId: chat.leadId });
    expect(await read(handler(4), chat)).toBe(true);
  });
});

describe('the times of a chat (app.whatsapp_customer_facts)', () => {
  it('are when each side last wrote and how far our last message got, and nothing else', async () => {
    const chat = chatOf(2, "another's, no lead");
    const manager = acting('inventory_manager', 2);
    const [before, ...more] = await factsOf(manager, 2, chat.accountId);
    expect(more).toEqual([]);
    expect(Object.keys(before ?? {}).sort()).toEqual([
      'customer_wrote_at',
      'status',
      'we_wrote_at',
    ]);
    expect(before?.customer_wrote_at).not.toBeNull();
    expect(before).toMatchObject({ we_wrote_at: null, status: null });

    const ours = async (ago: string, ...statuses: string[]) => {
      const id = newId();
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, body_masked, status, sent_by, created_at)
            values (${id}, 2, ${chat.threadId}, 'outbound', 'text', 'our words', 'queued', ${at(2).me}, now() - ${ago}::interval)`;
          for (const status of statuses) {
            await tx`update whatsapp_messages set status = ${status} where id = ${id}`;
          }
        }),
      );
      return id;
    };
    await ours('20 minutes', 'sent', 'read');
    await ours('10 minutes', 'sent', 'delivered');
    const [after] = await factsOf(manager, 2, chat.accountId);
    expect(after).toMatchObject({ status: 'delivered' });
    expect(JSON.stringify(after)).not.toContain('words');

    // Given to WhatsApp and never answered for: shown as the chat shows it, not as still waiting.
    const waiting = await ours('5 minutes');
    expect(await factsOf(manager, 2, chat.accountId)).toMatchObject([{ status: 'queued' }]);
    await asMigrator(
      (m) =>
        m`update whatsapp_messages set send_attempted_at = now() - interval '5 minutes' where id = ${waiting}`,
    );
    expect(await factsOf(manager, 2, chat.accountId)).toMatchObject([{ status: 'failed' }]);
  });

  it('are nothing for a customer with no chat', async () => {
    const { me } = at(1);
    const accountId = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into accounts (id, type, name, created_by) values (${accountId}, 'farm', 'quiet account', ${me})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${accountId}, 1, ${me}, ${me})`;
      }),
    );
    expect(await factsOf(acting('inventory_manager', 1), 1, accountId)).toEqual([]);
  });
});
