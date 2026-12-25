import {
  AGENT_PRINCIPAL_IDS,
  type InboxItemDto,
  type InboxPageDto,
  newId,
  ORCHESTRATOR_ACTION_TYPES,
  type PermissionKey,
  type Principal,
  type RoleKey,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  principalFor,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AGENT_ACTION_TYPES } from '../../src/ai/action-types';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { checkedInput, runCommand } from '../../src/command/run-command';
import {
  approveInboxItem,
  completeInboxItem,
  dismissInboxItem,
  rejectInboxItem,
} from '../../src/commands/agents/inbox';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { countInbox, listInbox } from '../../src/queries/agents/inbox';

// Who an Agent Inbox item is offered to: a person who may act on the item and do its work, by the
// requirements the approval's guard checks. The suite works in an archived company of its own, so
// nobody another suite made can decide what this one files, and removes everything it wrote.

const COMPANY = 47;
/** Another company, for a chat a draft of this one may not show. */
const OTHER_COMPANY = 1;

const TASK = 'crm.task.create';
const FACTS = 'crm.lead.qualification.set';
const TEMPLATE = 'messaging.template.request';
const ASSIGN = 'crm.opportunity.assign';
const DUPLICATE = 'crm.duplicate.suggest';
const REPLY = 'messaging.reply.send';
const QUOTE = 'sales.quote.create';
const { visit: VISIT, documents: DOCUMENTS, sla: LATE } = ORCHESTRATOR_ACTION_TYPES;
/** Every kind a person decides, in one place, so a new one fails this suite until it is added. */
const KINDS = [
  TASK,
  FACTS,
  TEMPLATE,
  ASSIGN,
  DUPLICATE,
  REPLY,
  QUOTE,
  VISIT,
  DOCUMENTS,
  LATE,
].sort();

let author: Principal;
let team: string;
let otherTeam: string;

/** Writes rows of this suite's company as the owner, with no foreign key asked of them. */
const write = (
  work: (tx: Parameters<Parameters<typeof asMigrator>[0]>[0]) => Promise<unknown>,
): Promise<unknown> =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await work(tx as unknown as typeof m);
    }),
  );

const clear = () =>
  write(async (tx) => {
    await tx`delete from inbox_items where entity_id = ${COMPANY}`;
    await tx`delete from agent_actions where entity_id = ${COMPANY}`;
    await tx`delete from agent_runs where entity_id = ${COMPANY}`;
    await tx`delete from opportunities where entity_id = ${COMPANY}`;
    await tx`delete from projects where entity_id = ${COMPANY}`;
    await tx`delete from whatsapp_threads where entity_id = ${COMPANY}`;
    await tx`delete from user_entity_roles where entity_id = ${COMPANY}`;
    await tx`delete from team_membership_changes where entity_id = ${COMPANY}`;
  });

/** A person of the company with the seeded role, as the identity tables and a request hold them. */
async function person(roleKey: RoleKey, teamId?: string): Promise<Principal> {
  const user = await createTestUser([
    { entityId: COMPANY, roleKey, ...(teamId === undefined ? {} : { teamId }) },
  ]);
  return principalFor(roleKey, [COMPANY], {
    id: user.id,
    ...(teamId === undefined ? {} : { teamId }),
  });
}

async function lead(owner: Principal): Promise<string> {
  const id = newId();
  await write(
    (
      tx,
    ) => tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id, created_by)
      values (${id}, ${COMPANY}, ${newId()}, ${newId()}, ${newId()}, ${owner.id}, ${owner.teamId ?? null}, ${author.id})`,
  );
  return id;
}

async function project(ownerId: string | null): Promise<string> {
  const id = newId();
  await write(
    (
      tx,
    ) => tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme, flow, owner_id, created_by)
      values (${id}, ${COMPANY}, ${`IR/${id.slice(-8)}`}, '2098-99', ${newId()}, ${newId()}, 'farmer_pumps', 'none', 'standard', ${ownerId}, ${author.id})`,
  );
  return id;
}

/** Files one suggestion of the kind as an agent's run would leave it; answers its inbox item. */
async function suggestion(
  actionType: string,
  over: { subjectId?: string; assignee?: Principal; autonomy?: string; input?: object } = {},
): Promise<string> {
  const known = Object.hasOwn(AGENT_ACTION_TYPES, actionType)
    ? AGENT_ACTION_TYPES[actionType]
    : undefined;
  const subjectId = over.subjectId ?? newId();
  const [run, action, item] = [newId(), newId(), newId()];
  const agent = known?.agents[0] ?? 'agent:copilot';
  const agentId = AGENT_PRINCIPAL_IDS[agent];
  const input = {
    entityId: COMPANY,
    [known?.subjectKey ?? 'opportunityId']: subjectId,
    ...over.input,
  };
  await write(async (tx) => {
    await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, duration_ms, request_id)
      values (${run}, ${COMPANY}, ${agent}, ${agentId}, 'inbox_rights', ${actionType}, 'proposed', 1, ${newId()})`;
    await tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, created_by)
      values (${action}, ${COMPANY}, ${run}, ${agent}, ${actionType}, ${JSON.stringify(input)}::text::jsonb,
              ${over.autonomy ?? 'needs_approval'}, 'proposed', ${agentId})`;
    await tx`insert into inbox_items (id, entity_id, kind, assignee_id, team_id, subject_type, subject_id, agent_action_id, created_by)
      values (${item}, ${COMPANY}, 'agent_suggestion', ${over.assignee?.id ?? null}, ${over.assignee?.teamId ?? null},
              ${known?.subjectType ?? 'opportunity'}, ${subjectId}, ${action}, ${agentId})`;
  });
  return item;
}

const listed = async (who: Principal): Promise<string[]> => {
  const page = await asPrincipal(who, (ctx) => listInbox(ctx, { limit: 100 }));
  const { open } = await asPrincipal(who, (ctx) => countInbox(ctx));
  // The count in the top bar is of the same cards, always.
  expect(open).toBe(page.items.length);
  return page.items.map((i) => i.id);
};

const run = (who: Principal, command: AnyCommand, itemId: string) =>
  asPrincipal(who, (context) =>
    runCommand(command, { context, audit, outbox }, { entityId: COMPANY, itemId }),
  );

const without = (who: Principal, ...keys: PermissionKey[]): Principal => ({
  ...who,
  permissions: who.permissions.filter((p) => !keys.includes(p.key)),
});

const stateOf = async (itemId: string) =>
  (
    await asMigrator(
      (m) => m<{ state: string }[]>`select state from inbox_items where id = ${itemId}`,
    )
  )[0]?.state;

beforeAll(async () => {
  await asMigrator(
    (m) => m`insert into entities (id, code, legal_name, brand_name, state_code, archived_at)
      values (${COMPANY}, 'INBOX47', 'Inbox Rights Private Limited', 'Inbox Rights', '08', now())
      on conflict (id) do nothing`,
  );
  await clear();
  author = await createTestPrincipal('general_manager', [COMPANY]);
  team = await createTestTeam(null, 'inbox rights team');
  otherTeam = await createTestTeam(null, 'inbox rights other team');
});

beforeEach(clear);

afterAll(async () => {
  await clear();
  await write((tx) => tx`delete from entities where id = ${COMPANY}`);
  await closeDb();
});

describe('what each role is offered', () => {
  it('knows every kind a person decides', () => {
    const decided = Object.values(AGENT_ACTION_TYPES).filter((t) => t.command !== undefined);
    expect(decided.map((t) => t.name).sort()).toEqual(KINDS);
    // The approval's guard asks exactly the requirements read here: none is named by the input.
    for (const type of decided) {
      expect(type.command?.alsoRequiresByInput).toBeUndefined();
      expect(type.requirements).toEqual([
        { permission: type.command?.permission, minScope: type.command?.minScope ?? 'own' },
        ...(type.command?.alsoRequires ?? []),
      ]);
    }
  });

  it.each<[RoleKey, string[]]>([
    ['accounts', []],
    ['inventory_manager', []],
    ['project_manager', [VISIT, DOCUMENTS, LATE]],
    ['general_manager', KINDS],
    ['executive', KINDS],
  ])(
    'offers %s, who acts on the company’s inbox, only the work the role does',
    async (role, kinds) => {
      // Somebody who could decide each kind, so nothing falls to the Executive for want of one.
      await person('general_manager');
      const who = await person(role);
      const filed = new Map<string, string>();
      for (const kind of KINDS) filed.set(await suggestion(kind), kind);
      const offered = (await listed(who)).map((id) => filed.get(id) ?? id).sort();
      expect(offered).toEqual([...kinds].sort());
      // What is offered is what the approval's own guard lets through, kind by kind.
      for (const kind of KINDS) {
        const command = AGENT_ACTION_TYPES[kind]?.command;
        if (command === undefined) throw new Error(`no command for ${kind}`);
        let refused = false;
        try {
          checkedInput(
            {
              ...command,
              input: { safeParse: () => ({ success: true, data: {} }) },
            } as unknown as AnyCommand,
            who,
            {},
          );
        } catch {
          refused = true;
        }
        expect({ kind, offered: !refused }).toEqual({ kind, offered: offered.includes(kind) });
      }
    },
  );

  it('leaves work passed on to a person with whoever acts on that inbox', async () => {
    const accounts = await person('accounts');
    const item = newId();
    await write(
      (
        tx,
      ) => tx`insert into inbox_items (id, entity_id, kind, assignee_id, subject_type, subject_id, segment, created_by)
        values (${item}, ${COMPANY}, 'routed_work', ${accounts.id}, 'account', ${newId()}, 'farmer_pumps', ${author.id})`,
    );
    expect(await listed(accounts)).toEqual([item]);
    await expect(run(accounts, completeInboxItem, item)).resolves.toMatchObject({ state: 'done' });
    expect(await listed(accounts)).toEqual([]);
  });

  it('a draft quote for a caller who makes no quotes is their team lead’s to decide', async () => {
    const caller = await person('tele_caller_cc', team);
    const converter = await person('tele_caller_lc', team);
    const teamLead = await person('sales_team_lead', team);
    const callers = await suggestion(QUOTE, { subjectId: await lead(caller), assignee: caller });
    const converters = await suggestion(QUOTE, {
      subjectId: await lead(converter),
      assignee: converter,
    });
    expect(await listed(caller)).toEqual([]);
    expect(await listed(converter)).toEqual([converters]);
    expect((await listed(teamLead)).sort()).toEqual([callers, converters].sort());
  });

  it('a suggestion about a lead that has moved on leaves its old owner, and stays with the company', async () => {
    const caller = await person('tele_caller_cc', team);
    const next = await person('tele_caller_cc', otherTeam);
    const teamLead = await person('sales_team_lead', team);
    const gm = await person('general_manager');
    const opportunityId = await lead(caller);
    const item = await suggestion(TASK, { subjectId: opportunityId, assignee: caller });
    expect(await listed(caller)).toEqual([item]);
    expect(await listed(teamLead)).toEqual([item]);
    await write(
      (tx) =>
        tx`update opportunities set owner_id = ${next.id}, team_id = ${otherTeam} where id = ${opportunityId}`,
    );
    expect(await listed(caller)).toEqual([]);
    expect(await listed(teamLead)).toEqual([]);
    expect(await listed(gm)).toEqual([item]);
  });

  it('a reply is offered to a caller through the lead the chat is about, as the sending allows', async () => {
    const caller = await person('tele_caller_cc', team);
    const opportunityId = await lead(caller);
    const [threadId, accountId] = [newId(), newId()];
    await write(async (tx) => {
      await tx`insert into whatsapp_threads (id, entity_id, channel_id, account_id, opportunity_id, created_by)
        values (${threadId}, ${COMPANY}, ${newId()}, ${accountId}, ${opportunityId}, ${author.id})`;
      await tx`update opportunities set account_id = ${accountId} where id = ${opportunityId}`;
      await tx`insert into account_entities (id, account_id, entity_id, created_by)
        values (${newId()}, ${accountId}, ${COMPANY}, ${author.id})`;
    });
    const item = await suggestion(REPLY, {
      subjectId: accountId,
      assignee: caller,
      input: { threadId, body: 'We will call you today.' },
    });
    expect(await listed(caller)).toEqual([item]);
    await write(
      (tx) => tx`update opportunities set owner_id = ${author.id} where id = ${opportunityId}`,
    );
    expect(await listed(caller)).toEqual([]);
    await write((tx) => tx`delete from account_entities where entity_id = ${COMPANY}`);
  });

  it('a drafted reply shows the message it answers, to whoever reads the chat', async () => {
    const caller = await person('tele_caller_cc', team);
    const opportunityId = await lead(caller);
    const [threadId, accountId] = [newId(), newId()];
    const message = (direction: string, body: string | null, at: string) =>
      write(
        (
          tx,
        ) => tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, body_masked, provider_message_id, status, sent_by, created_at)
          values (${newId()}, ${COMPANY}, ${threadId}, ${direction}, ${body === null ? 'media' : 'text'}, ${body},
                  ${`inbox-rights-${newId()}`}, ${direction === 'outbound' ? 'sent' : null},
                  ${direction === 'outbound' ? caller.id : null}, now() + ${at}::interval)`,
      );
    await write(async (tx) => {
      await tx`insert into whatsapp_threads (id, entity_id, channel_id, account_id, opportunity_id, created_by)
        values (${threadId}, ${COMPANY}, ${newId()}, ${accountId}, ${opportunityId}, ${author.id})`;
      await tx`update opportunities set account_id = ${accountId} where id = ${opportunityId}`;
      await tx`insert into account_entities (id, account_id, entity_id, created_by)
        values (${newId()}, ${accountId}, ${COMPANY}, ${author.id})`;
    });
    try {
      await message('inbound', 'Is the pump in stock?', '-3 hours');
      await message('inbound', 'And <b>what</b> does it cost?', '-2 hours');
      await message('outbound', 'Let me check.', '-1 hour');
      const item = await suggestion(REPLY, {
        subjectId: accountId,
        assignee: caller,
        input: { threadId, body: 'It is in stock.' },
      });
      // Written after the draft, so it is not what the draft answers.
      await message('inbound', 'Hello?', '1 hour');
      const task = await suggestion(TASK, { subjectId: opportunityId, assignee: caller });
      const answers = async () => {
        const page = await asPrincipal(caller, (ctx) => listInbox(ctx, { limit: 100 }));
        return new Map(page.items.map((i) => [i.id, i.answers]));
      };
      const shown = await answers();
      expect(shown.get(item)?.body).toBe('And <b>what</b> does it cost?');
      // Another kind of suggestion answers no message.
      expect(shown.get(task)).toBeNull();

      // A picture without words is still a message.
      await message('inbound', null, '-1 minute');
      expect((await answers()).get(item)).toMatchObject({ body: null });

      // A chat whose messages the person may not read shows none of its words.
      await write(
        (tx) => tx`update whatsapp_messages set entity_id = 1 where thread_id = ${threadId}`,
      );
      expect((await answers()).get(item)).toBeNull();
    } finally {
      await write((tx) => tx`delete from whatsapp_messages where thread_id = ${threadId}`);
      await write((tx) => tx`delete from account_entities where entity_id = ${COMPANY}`);
    }
  });
});

describe('a customer who writes again while a drafted reply waits', () => {
  /** When the draft was filed; each message is so many minutes before or after it. */
  const FILED = new Date('2026-11-30T05:00:00.000Z');
  const at = (minutes: number) => new Date(FILED.getTime() + minutes * 60_000);

  let caller: Principal;
  let accountId: string;
  let opportunityId: string;
  let chat: string;

  /** A chat of the customer, about the caller's lead; in the other company, of its own number. */
  async function openChat(company = COMPANY): Promise<string> {
    const id = newId();
    await write(
      (
        tx,
      ) => tx`insert into whatsapp_threads (id, entity_id, channel_id, account_id, opportunity_id, created_by)
        values (${id}, ${company}, ${newId()}, ${accountId}, ${opportunityId}, ${author.id})`,
    );
    return id;
  }

  async function message(
    threadId: string,
    from: 'customer' | 'us',
    minutes: number,
    company = COMPANY,
  ): Promise<string> {
    const id = newId();
    await write(
      (
        tx,
      ) => tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, body_masked, provider_message_id, status, sent_by, created_at)
        values (${id}, ${company}, ${threadId}, ${from === 'customer' ? 'inbound' : 'outbound'}, 'text',
                ${`${from} ${String(minutes)}`}, ${`inbox-rights-${newId()}`}, ${from === 'us' ? 'sent' : null},
                ${from === 'us' ? caller.id : null}, ${at(minutes)})`,
    );
    return id;
  }

  /**
   * A reply drafted on the chat, filed so many minutes after `FILED`; `readMessageId` is the newest
   * message the assistant had read, which a reply filed before it was kept does not name.
   */
  async function draft(threadId: string, minutes = 0, readMessageId?: unknown): Promise<string> {
    const item = await suggestion(REPLY, {
      subjectId: accountId,
      assignee: caller,
      input: {
        threadId,
        body: 'It is in stock.',
        ...(readMessageId === undefined ? {} : { readMessageId }),
      },
    });
    await write((tx) => tx`update inbox_items set created_at = ${at(minutes)} where id = ${item}`);
    return item;
  }

  /** The whole inbox, to its last page: the drafts are of November, under every other suite's. */
  const page = async (who: Principal): Promise<InboxItemDto[]> => {
    const items: InboxItemDto[] = [];
    let cursor: string | undefined;
    do {
      const next: InboxPageDto = await asPrincipal(who, (ctx) =>
        listInbox(ctx, { limit: 100, ...(cursor === undefined ? {} : { cursor }) }),
      );
      items.push(...next.items);
      cursor = next.nextCursor ?? undefined;
    } while (cursor !== undefined);
    return items;
  };
  const answers = async (item: string, who = caller) => {
    const found = (await page(who)).find((i) => i.id === item);
    if (found === undefined) throw new Error('the draft is not on the page');
    return found.answers;
  };

  beforeEach(async () => {
    caller = await person('tele_caller_cc', team);
    accountId = newId();
    opportunityId = await lead(caller);
    await write(async (tx) => {
      await tx`update opportunities set account_id = ${accountId} where id = ${opportunityId}`;
      await tx`insert into account_entities (id, account_id, entity_id, created_by)
        values (${newId()}, ${accountId}, ${COMPANY}, ${author.id})`;
    });
    chat = await openChat();
    await message(chat, 'customer', -30);
  });

  afterEach(() =>
    write(async (tx) => {
      await tx`delete from whatsapp_messages where entity_id = ${COMPANY}`;
      await tx`delete from account_entities where entity_id = ${COMPANY}`;
    }),
  );

  it('says nothing while every message is from before the draft, or of its own moment', async () => {
    await message(chat, 'customer', -10);
    const item = await draft(chat);
    expect(await answers(item)).toEqual({
      threadId: chat,
      body: 'customer -10',
      sentAt: at(-10).toISOString(),
      wroteAgainAt: null,
    });
    await message(chat, 'customer', 0);
    expect(await answers(item)).toEqual({
      threadId: chat,
      body: 'customer 0',
      sentAt: at(0).toISOString(),
      wroteAgainAt: null,
    });
  });

  it('gives the time of the newest message since, and none of its words', async () => {
    const item = await draft(chat);
    await message(chat, 'customer', 5);
    expect(await answers(item)).toEqual({
      threadId: chat,
      body: 'customer -30',
      sentAt: at(-30).toISOString(),
      wroteAgainAt: at(5).toISOString(),
    });
    await message(chat, 'customer', 20);
    expect((await answers(item))?.wroteAgainAt).toBe(at(20).toISOString());
    expect(JSON.stringify(await page(caller))).not.toMatch(/customer (5|20)/);
  });

  it('does not count a message of ours, nor one in another chat of the customer', async () => {
    const item = await draft(chat);
    await message(chat, 'us', 5);
    await message(await openChat(), 'customer', 10);
    expect((await answers(item))?.wroteAgainAt).toBeNull();
    // Ours after the customer's leaves the customer's time.
    await message(chat, 'customer', 15);
    await message(chat, 'us', 25);
    expect((await answers(item))?.wroteAgainAt).toBe(at(15).toISOString());
  });

  it('marks the older of two drafts on one chat, and not the newer', async () => {
    const older = await draft(chat);
    await message(chat, 'customer', 5);
    const newer = await draft(chat, 6);
    expect(await answers(older)).toMatchObject({
      body: 'customer -30',
      wroteAgainAt: at(5).toISOString(),
    });
    expect(await answers(newer)).toMatchObject({ body: 'customer 5', wroteAgainAt: null });
  });

  it('goes by the newest message the assistant had read, whatever moment the draft was filed', async () => {
    const read = await message(chat, 'customer', -10);
    const item = await draft(chat, 0, read);
    expect(await answers(item)).toMatchObject({ body: 'customer -10', wroteAgainAt: null });
    // It came while the assistant wrote, before the draft was filed.
    await message(chat, 'customer', -1);
    expect(await answers(item)).toEqual({
      threadId: chat,
      body: 'customer -10',
      sentAt: at(-10).toISOString(),
      wroteAgainAt: at(-1).toISOString(),
    });
  });

  it('counts a message delivered after the draft with the moment it was sent, days before', async () => {
    const read = await message(chat, 'customer', -10);
    const item = await draft(chat, 0, read);
    const sent = -10 - 6 * 24 * 60;
    await message(chat, 'customer', sent);
    expect(await answers(item)).toMatchObject({
      body: 'customer -10',
      wroteAgainAt: at(sent).toISOString(),
    });
  });

  it('goes by the moment it was filed when the draft names no message it can read', async () => {
    const item = await draft(chat, 0, 'not an id');
    expect(await answers(item)).toMatchObject({ body: 'customer -30', wroteAgainAt: null });
    await message(chat, 'customer', 5);
    expect((await answers(item))?.wroteAgainAt).toBe(at(5).toISOString());
  });

  it('gives nothing of a chat of another company, to a person who reads both', async () => {
    const both = async (threadId: string, entityId: number) => {
      const item = await draft(threadId);
      const gm = await person('general_manager');
      const reader = principalFor('general_manager', [COMPANY, OTHER_COMPANY], { id: gm.id });
      // The reader does read the chat itself.
      const [read] = await asPrincipal(reader, (ctx) =>
        ctx.tx.execute(sql`select entity_id from whatsapp_threads where id = ${threadId}`),
      );
      expect(read).toMatchObject({ entity_id: entityId });
      return answers(item, reader);
    };
    const theirs = await openChat(OTHER_COMPANY);
    try {
      await write(
        (tx) => tx`insert into account_entities (id, account_id, entity_id, created_by)
          values (${newId()}, ${accountId}, ${OTHER_COMPANY}, ${author.id})`,
      );
      await message(theirs, 'customer', -20, OTHER_COMPANY);
      await message(theirs, 'customer', 5, OTHER_COMPANY);
      expect(await both(chat, COMPANY)).toMatchObject({ body: 'customer -30' });
      expect(await both(theirs, OTHER_COMPANY)).toBeNull();
    } finally {
      await write(async (tx) => {
        await tx`delete from whatsapp_messages where thread_id = ${theirs}`;
        await tx`delete from whatsapp_threads where id = ${theirs}`;
        await tx`delete from account_entities where account_id = ${accountId}`;
      });
    }
  });

  it('gives neither the message nor a time to a person who may not read the chat', async () => {
    const gm = await person('general_manager');
    const item = await draft(chat);
    await message(chat, 'customer', 5);
    expect((await answers(item, gm))?.wroteAgainAt).toBe(at(5).toISOString());
    // The customer is no longer the company's, so the chat is nobody's here to read.
    await write((tx) => tx`delete from account_entities where entity_id = ${COMPANY}`);
    expect(await answers(item, gm)).toBeNull();
    const shown = JSON.stringify(await page(gm));
    for (const hidden of [at(-30).toISOString(), at(5).toISOString(), chat]) {
      expect(shown).not.toContain(hidden);
    }
  });
});

describe('deciding what is not offered', () => {
  it('refuses to reject or dismiss a suggestion whose work the person may not do', async () => {
    await person('general_manager');
    const accounts = await person('accounts');
    const asked = await suggestion(TASK, {
      input: { kind: 'follow_up', dueAt: new Date(Date.now() + 86_400_000).toISOString() },
    });
    const suggested = await suggestion(QUOTE, { autonomy: 'suggest' });
    for (const [command, item] of [
      [approveInboxItem, asked],
      [rejectInboxItem, asked],
      [dismissInboxItem, suggested],
    ] as const) {
      await expect(run(accounts, command, item)).rejects.toMatchObject({ code: 'forbidden' });
      expect(await stateOf(item)).toBe('open');
    }
    const gm = await person('general_manager');
    await expect(run(gm, rejectInboxItem, asked)).resolves.toMatchObject({ state: 'rejected' });
    await expect(run(gm, dismissInboxItem, suggested)).resolves.toMatchObject({
      state: 'dismissed',
    });
  });
});

describe('a suggestion nobody in the company could decide', () => {
  it('is an Executive’s when their role lacks the work too, and theirs to reject', async () => {
    const executive = without(await person('executive'), 'messaging.send');
    // Their role as the company holds it: the seeded Executive role holds it, so the person who
    // could decide is taken out of the company here.
    await write((tx) => tx`delete from user_entity_roles where entity_id = ${COMPANY}`);
    const item = await suggestion(REPLY, { input: { threadId: newId(), body: 'Hello' } });
    expect(await listed(executive)).toEqual([item]);
    // People who act on the inbox and not on the work, or on the work of others, change nothing.
    await person('accounts');
    await person('tele_caller_cc', team);
    await person('field_engineer');
    expect(await listed(executive)).toEqual([item]);

    const gm = await person('general_manager');
    expect(await listed(executive)).toEqual([]);
    expect(await listed(gm)).toEqual([item]);
    await expect(run(executive, rejectInboxItem, item)).rejects.toMatchObject({
      code: 'forbidden',
    });

    // The one person who could has left: it is the Executive's again, and nobody else's.
    await write((tx) => tx`update users set status = 'suspended' where id = ${gm.id}`);
    expect(await listed(executive)).toEqual([item]);
    expect(await listed(await person('accounts'))).toEqual([]);
    // No permission changes: sending it still asks for the right to send.
    await expect(run(executive, approveInboxItem, item)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(run(executive, rejectInboxItem, item)).resolves.toMatchObject({
      state: 'rejected',
    });
  });

  it('counts the person it is for as someone who could, while the lead is still theirs', async () => {
    const executive = without(await person('executive'), 'crm.lead.write');
    await write((tx) => tx`delete from user_entity_roles where entity_id = ${COMPANY}`);
    const caller = await person('tele_caller_cc', team);
    const opportunityId = await lead(caller);
    const item = await suggestion(TASK, { subjectId: opportunityId, assignee: caller });
    expect(await listed(caller)).toEqual([item]);
    expect(await listed(executive)).toEqual([]);
    await write(
      (tx) =>
        tx`update opportunities set owner_id = ${author.id}, team_id = null where id = ${opportunityId}`,
    );
    expect(await listed(caller)).toEqual([]);
    expect(await listed(executive)).toEqual([item]);
  });

  it('is an Executive’s when the work is no longer known, and never anyone else’s', async () => {
    const gm = await person('general_manager');
    const executive = await person('executive');
    const item = await suggestion('crm.work.retired');
    expect(await listed(gm)).toEqual([]);
    expect(await listed(executive)).toEqual([item]);
    await expect(run(gm, rejectInboxItem, item)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(run(executive, rejectInboxItem, item)).resolves.toMatchObject({
      state: 'rejected',
    });
  });

  it('includes the alert of a late step of their own project, while nobody else could decide it', async () => {
    const executive = await person('executive');
    const projectId = await project(executive.id);
    const item = await suggestion(LATE, { subjectId: projectId, input: { milestoneId: newId() } });
    expect(await listed(executive)).toEqual([item]);
    // The rule about one's own late step stands: somebody else decides, once there is somebody.
    await expect(run(executive, rejectInboxItem, item)).rejects.toMatchObject({
      details: { reason: 'sla_alert_own_project' },
    });
    const manager = await person('project_manager');
    expect(await listed(executive)).toEqual([]);
    expect(await listed(manager)).toEqual([item]);
  });
});
