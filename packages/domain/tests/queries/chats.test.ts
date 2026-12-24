import {
  AGENT_PRINCIPAL_IDS,
  newId,
  type ChatPageDto,
  type ChatView,
  type Principal,
} from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  principalFor,
  testPhone,
  whatsappChannel,
  whatsappCustomer,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listChatsAcross } from '../../src/queries/messaging/chats';
import { readWhatsAppThread } from '../../src/queries/messaging/whatsapp';

// The three views of `/messages` (docs/runs/phase7/vs-leads.md, reads R5 and R6), by role and
// company. Each team is this run's own, so a team's chats are the ones made here; a manager's list
// also holds other files' chats and is read for these alone.

const NOW = new Date('2030-06-14T10:00:00.000Z'); // 15:30 on 14 June in India
const MINUTE = 60_000;
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * MINUTE);
/** 14 June begins at 18:30 on the 13th, UTC. */
const DAY_START = new Date('2030-06-13T18:30:00.000Z');

interface Chat {
  /** When the customer last wrote; null in a chat they have not written in. */
  wrote: Date | null;
  waits?: boolean;
  began?: Date;
}

let team2: string;
let team4: string;
let caller: Principal;
let colleague: Principal;
let abroad: Principal;
let leadOfTwo: Principal;
/** The chats by a name of their own. */
const chats: Record<string, string> = {};
const nameOf = (id: string) => Object.keys(chats).find((name) => chats[name] === id) ?? 'other';

async function chatOf(owner: Principal, name: string, chat: Chat): Promise<string> {
  const entityId = owner.entityIds[0] ?? 0;
  const { channelId } = await whatsappChannel(entityId);
  const customer = await whatsappCustomer(entityId);
  const id = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      for (const table of ['account_entities', 'opportunities']) {
        await tx`update ${tx(table)} set owner_id = ${owner.id}, team_id = ${owner.teamId ?? null}
                  where account_id = ${customer.accountId}`;
      }
      await tx`update accounts set name = ${`Chat ${name}`} where id = ${customer.accountId}`;
      await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, contact_phone_id,
                                             opportunity_id, last_inbound_at, needs_reply, created_at, created_by)
               values (${id}, ${entityId}, ${channelId}, ${customer.waId}, ${customer.accountId},
                       ${customer.phoneId}, ${customer.opportunityId}, ${chat.wrote}, ${chat.waits ?? false},
                       ${chat.began ?? new Date('2030-01-01T00:00:00Z')}, ${owner.id})`;
    }),
  );
  chats[name] = id;
  return id;
}

async function message(
  threadId: string,
  at: Date,
  row: { body?: string; file?: { type: string } | 'not received'; from?: 'us' },
): Promise<void> {
  const inbound = row.from === undefined;
  const file = typeof row.file === 'object' ? row.file : undefined;
  const fileId = file === undefined ? null : newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      if (file !== undefined) {
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                    status, created_by)
                 select ${fileId}, t.entity_id, 'whatsapp_media', 'memory', ${`whatsapp/${fileId ?? ''}`}, 'file',
                        ${file.type}, 10, ${'0'.repeat(64)}, 'ready', t.created_by
                   from whatsapp_threads t where t.id = ${threadId}`;
      }
      await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id,
                                              body_masked, file_id, status, sent_by, created_at)
               select ${newId()}, t.entity_id, t.id, ${inbound ? 'inbound' : 'outbound'},
                      ${row.file === undefined ? 'text' : 'media'}, ${inbound ? `wamid.${newId()}` : null},
                      ${row.body ?? null}, ${fileId}, ${inbound ? null : 'queued'},
                      ${inbound ? null : caller.id}, ${at}
                 from whatsapp_threads t where t.id = ${threadId}`;
    }),
  );
}

const load = (who: Principal, input: object = {}, now = NOW): Promise<ChatPageDto> =>
  listChatsAcross(who, (scope, fn) => withRequestContext(who, scope, fn), input, now);
const names = (page: ChatPageDto) => page.items.map((c) => nameOf(c.id));

/** Every chat of a view, a page of two at a time. */
async function everyPage(who: Principal, view: ChatView): Promise<string[]> {
  const out: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await load(who, { view, limit: 2, cursor });
    // The count comes with the first page alone.
    expect(page.waiting === null).toBe(cursor !== undefined);
    out.push(...names(page));
    cursor = page.nextCursor ?? undefined;
  } while (cursor !== undefined);
  return out;
}

beforeAll(async () => {
  team2 = await createTestTeam(2, 'chats view 2');
  team4 = await createTestTeam(4, 'chats view 4');
  caller = await createTestPrincipal('tele_caller_cc', [2], { teamId: team2 });
  colleague = await createTestPrincipal('tele_caller_lc', [2], { teamId: team2 });
  abroad = await createTestPrincipal('tele_caller_cc', [4], { teamId: team4 });
  leadOfTwo = await createTestPrincipal('sales_team_lead', [2, 4], {
    entityTeams: [
      { entityId: 2, teamId: team2 },
      { entityId: 4, teamId: team4 },
    ],
  });

  await chatOf(caller, 'waits an hour', { wrote: ago(60), waits: true });
  await chatOf(caller, 'waits a week', { wrote: ago(7 * 24 * 60), waits: true });
  await chatOf(colleague, 'waits a day', { wrote: ago(24 * 60), waits: true });
  await chatOf(abroad, 'waits two hours, abroad', { wrote: ago(120), waits: true });
  // Two chats of one moment: the id decides their order, on every page.
  const moment = ago(30);
  await chatOf(caller, 'answered, 1', { wrote: moment });
  await chatOf(caller, 'answered, 2', { wrote: moment });
  await chatOf(colleague, 'answered as the day began', { wrote: DAY_START });
  await chatOf(caller, 'answered yesterday', { wrote: new Date(DAY_START.getTime() - 1) });
  await chatOf(abroad, 'answered abroad', { wrote: ago(45) });
  // Chats we began: one today, one long ago.
  await chatOf(caller, 'begun today', { wrote: null, began: ago(40) });
  await chatOf(caller, 'begun before', { wrote: null });
});

afterAll(closeDb);

const MINE = {
  waiting: ['waits a week', 'waits an hour'],
  answered: ['answered, 2', 'answered, 1'],
  all: [
    'answered, 2',
    'answered, 1',
    'begun today',
    'waits an hour',
    'answered yesterday',
    'waits a week',
    'begun before',
  ],
};
const TEAMS = {
  waiting: ['waits a week', 'waits a day', 'waits two hours, abroad', 'waits an hour'],
  answered: ['answered, 2', 'answered, 1', 'answered abroad', 'answered as the day began'],
  all: [
    'answered, 2',
    'answered, 1',
    'begun today',
    'answered abroad',
    'waits an hour',
    'waits two hours, abroad',
    'answered as the day began',
    'answered yesterday',
    'waits a day',
    'waits a week',
    'begun before',
  ],
};

describe('listChatsAcross', () => {
  it.each(['waiting', 'answered', 'all'] as const)(
    'shows a caller their own chats, and a lead both their teams’: %s',
    async (view) => {
      expect(await everyPage(caller, view)).toEqual(MINE[view]);
      expect(await everyPage(leadOfTwo, view)).toEqual(TEAMS[view]);
      const one = await load(leadOfTwo, { view, entityId: 2 });
      expect(names(one)).toEqual(TEAMS[view].filter((name) => !name.includes('abroad')));
      // How many wait does not depend on the view that is open.
      expect(one.waiting).toBe(3);
      expect((await load(leadOfTwo, { view })).waiting).toBe(4);
      expect((await load(caller, { view })).waiting).toBe(2);
    },
  );

  it('opens on the chats that wait, and says of each what the list shows', async () => {
    const page = await load(caller);
    expect(page.items[0]).toMatchObject({
      id: chats['waits a week'],
      entityId: 2,
      customerName: 'Chat waits a week',
      needsReply: true,
      lastInboundAt: ago(7 * 24 * 60).toISOString(),
      lastWords: null,
    });
    // The next day nothing of today is answered today.
    const tomorrow = new Date(NOW.getTime() + 24 * 60 * MINUTE);
    expect(names(await load(caller, { view: 'answered' }, tomorrow))).toEqual([]);
  });

  it('carries the customer’s last words, never ours, and a word for what they sent', async () => {
    const thread = chats['waits an hour'] ?? '';
    const words = async () =>
      (await load(caller)).items.find((c) => c.id === thread)?.lastWords ?? null;
    await message(thread, ago(90), { body: 'Hello' });
    await message(thread, ago(60), { body: `  Is the\n\npump   here? ${'x'.repeat(300)}` });
    await message(thread, ago(50), { body: 'We will call you', from: 'us' });
    const last = await words();
    expect(last?.text).toMatch(/^Is the pump here\? x+$/);
    expect(last).toMatchObject({ hasFile: false, fileKind: null });
    expect(last?.text).toHaveLength(200);

    await message(thread, ago(40), { file: { type: 'image/jpeg' } });
    expect(await words()).toEqual({ text: null, hasFile: true, fileKind: 'photo' });
    await message(thread, ago(39), { body: 'My roof', file: { type: 'video/mp4' } });
    expect(await words()).toEqual({ text: 'My roof', hasFile: true, fileKind: 'video' });

    // A file that never reached us: the message says that one was sent, and no more.
    await message(thread, ago(38), { file: 'not received' });
    expect(await words()).toEqual({ text: null, hasFile: true, fileKind: null });
  });

  it('shows a manager the whole company, with the chats matched to no customer', async () => {
    const { channelId } = await whatsappChannel(2);
    const unmatched = newId();
    await asMigrator(
      (m) => m`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, last_inbound_at,
                                             needs_reply, created_by)
               values (${unmatched}, 2, ${channelId}, ${`91${testPhone()}`}, ${NOW}, false, ${caller.id})`,
    );
    const answered = async (who: Principal) =>
      (await load(who, { view: 'answered', limit: 50 })).items.map((c) => c.id);
    for (const role of ['general_manager', 'executive'] as const) {
      const ids = await answered(await createTestPrincipal(role, [2]));
      expect(ids).toEqual(expect.arrayContaining([unmatched, chats['answered, 1']]));
      expect(ids).not.toContain(chats['answered abroad']);
    }
    expect(await answered(caller)).not.toContain(unmatched);
    expect(await answered(leadOfTwo)).not.toContain(unmatched);
  });

  it('leaves out a chat the person may read and not answer, in every view and in the count', async () => {
    const reader: Principal = {
      ...caller,
      permissions: caller.permissions.map((grant) =>
        grant.key === 'crm.account.read' || grant.key === 'crm.lead.read'
          ? { ...grant, scope: 'team' }
          : grant,
      ),
    };
    // The colleague's chat opens for them, with no way to answer it.
    const { thread, canSend } = await withRequestContext(reader, { entityIds: [2] }, (ctx) =>
      readWhatsAppThread(ctx, { entityId: 2, threadId: chats['waits a day'] ?? '' }),
    );
    expect(thread.needsReply).toBe(true);
    expect(canSend).toBe(false);
    for (const view of ['waiting', 'answered', 'all'] as const) {
      expect(await everyPage(reader, view)).toEqual(MINE[view]);
    }
    expect((await load(reader)).waiting).toBe(2);
  });

  it('shows a store manager the chats of their own customers alone', async () => {
    const store = await createTestPrincipal('store_manager', [2], { teamId: team2 });
    expect(await load(store)).toEqual({ items: [], nextCursor: null, waiting: 0 });
    await chatOf(store, 'the store’s', { wrote: ago(5), waits: true });
    const page = await load(store);
    expect(names(page)).toEqual(['the store’s']);
    expect(page.waiting).toBe(1);
  });

  it.each([
    'accounts',
    'project_manager',
    'inventory_manager',
    'field_engineer',
    'hr_admin',
  ] as const)('is refused to %s, who answers no customer', async (role) => {
    const who = await createTestPrincipal(role, [2]);
    await expect(load(who)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('is refused to an assistant, and outside the request’s companies', async () => {
    const agent = principalFor('agent:concierge', [2], {
      id: AGENT_PRINCIPAL_IDS['agent:concierge'],
      permissions: caller.permissions,
    });
    await expect(load(agent)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(load(caller, { entityId: 4 })).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('refuses a cursor of another view', async () => {
    const { nextCursor } = await load(caller, { view: 'all', limit: 1 });
    await expect(load(caller, { view: 'waiting', cursor: nextCursor })).rejects.toMatchObject({
      code: 'validation_failed',
    });
  });
});
