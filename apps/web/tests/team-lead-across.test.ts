import { closeAuthDb } from '@shakti/db/auth';
import { newId, type Principal } from '@shakti/contracts';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  settleOutbox,
  teamLeadAcross,
  type TeamLeadAcross,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import en from '../messages/en.json';

// What the screens of a team lead of two companies ask with All companies chosen (AUDIT M24), at
// the server actions themselves: each picks the scope its query is read or its change is made in.
// The signed-in caller and the request's headers are stand-ins; the commands and the database are
// real. The queries' own rows, orders and pages are in the domain's `team-lead-across.test.ts`.
const request = vi.hoisted((): { principal: Principal | undefined } => ({ principal: undefined }));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));
vi.mock('../src/auth/current-principal', () => ({
  ACTIVE_ENTITY_COOKIE: 'entity',
  TWO_FACTOR_PENDING_COOKIE: 'shakti.two_factor',
  currentPrincipal: () => Promise.resolve(request.principal),
  currentPrincipalQuietly: () => Promise.resolve(request.principal),
  // The team lead's role in each company, which an empty notification centre goes by.
  currentSession: () => {
    const p = request.principal;
    return Promise.resolve(
      p && {
        principal: p,
        access: {
          entities: p.entityIds.map((entityId) => ({
            entityId,
            roleKey: p.roleKey,
            grants: p.permissions,
          })),
        },
      },
    );
  },
  forgetPrincipal: () => Promise.resolve(),
}));
vi.mock('../src/files/store', () => ({
  fileStore: () => ({
    bucket: 'local',
    presignGet: (key: string) => Promise.resolve({ url: `https://files.test/${key}` }),
  }),
}));

const { inboxCount, listInbox } = await import('../src/actions/agents');
const { readAskConversation } = await import('../src/actions/ask');
const { listCallQueue, listTeamQueues, loadCallingTeam, searchCallLeads } =
  await import('../src/actions/calling');
const { loadConvertingBoard, loadConvertingTeam } = await import('../src/actions/converting');
const { archiveTag, createTag, listCustomers, listMyTasks, loadAccount360 } =
  await import('../src/actions/crm');
const {
  dismissDuplicate,
  listAccountDuplicates,
  listDuplicates,
  mergeCustomers,
  mergeLeads,
  previewCustomerMerge,
  unmergeCustomers,
} = await import('../src/actions/duplicates');
const { openFile } = await import('../src/actions/files');
const { listChats } = await import('../src/actions/messaging');
const { listNotices } = await import('../src/actions/notifications');
const { askRouteDeps } = await import('../src/ask/route-deps');

let f: TeamLeadAcross;

beforeAll(async () => {
  await settleOutbox();
  f = await teamLeadAcross();
});

afterAll(async () => {
  await f.remove();
  await Promise.all([closeDb(), closeAuthDb(), closeOutboxDb()]);
});

function ok<T>(result: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!result.ok) throw new Error(`refused: ${result.error}`);
  return result.data;
}

/** The lead with a company chosen: that company alone, with their team in it. */
const inCompany = (entityId: number): Principal => {
  const teamId = f.teams.find((t) => t.entityId === entityId)?.teamId;
  return { ...f.lead, entityIds: [entityId], ...(teamId === undefined ? {} : { teamId }) };
};

/** What the lead reads with All companies chosen, with company 1 and with company 2. */
async function views<T>(read: () => Promise<T>): Promise<T[]> {
  const out: T[] = [];
  for (const who of [f.lead, inCompany(1), inCompany(2)]) {
    request.principal = who;
    out.push(await read());
  }
  request.principal = f.lead;
  return out;
}

describe('a team lead of two companies with All companies chosen', () => {
  it('lists the customers of both, and of neither another team’s', async () => {
    const names = Object.entries(f.rows);
    const list = async (input: object) =>
      ok(await listCustomers({ limit: 50, ...input })).items.map(
        (c) => names.find(([, id]) => id === c.id)?.[0],
      );
    for (const input of [{}, { q: f.tag }]) {
      expect(await views(() => list(input))).toEqual([
        ['A', 'A2', 'B', 'M', 'N', 'S1', 'S2'],
        ['A', 'A2', 'M', 'S1'],
        ['B', 'N', 'S2'],
      ]);
    }
    request.principal = await createTestPrincipal('general_manager', [1, 2]);
    expect(await list({ q: f.tag })).toEqual(['A', 'A2', 'B', 'M', 'N', 'S1', 'S2', 'X']);
  });

  it('reads the inbox and its count, the chats, the queues, the search and the tasks of both', async () => {
    const inbox = async () => ok(await listInbox({ limit: 20 })).items.map((i) => i.id);
    expect(await views(inbox)).toEqual([[f.inboxItem], [f.inboxItem], []]);
    const count = async () => ok(await inboxCount()).open;
    expect(await views(count)).toEqual([1, 1, 0]);
    const chats = async () => ok(await listChats({ view: 'waiting' })).items.map((t) => t.id);
    expect(await views(chats)).toEqual([[f.thread], [f.thread], []]);
    const queues = async () =>
      ok(await listTeamQueues({}))
        .map((q) => [q.entityId, q.waiting])
        .toSorted();
    expect(await views(queues)).toEqual([
      [
        [1, 4],
        [2, 2],
      ],
      [[1, 4]],
      [[2, 2]],
    ]);
    const team = async () =>
      ok(await loadCallingTeam({}))
        .people.map((q) => [q.entityId, q.waiting])
        .toSorted();
    expect(await views(team)).toEqual(await views(queues));
    const converters = async () =>
      ok(await loadConvertingTeam({}))
        .people.map((p) => `${String(p.entityId)} ${p.userId}`)
        .toSorted();
    const [every, first = [], second = []] = await views(converters);
    expect(every).toEqual([...first, ...second].toSorted());
    const nobody = async () =>
      ok(await loadCallingTeam({})).unowned.map((company) => company.entityId);
    expect(await views(nobody)).toEqual([[], [], []]);
    // One lead of each team is given to nobody, and back to its caller.
    const given = [
      { lead: f.leads.A2, caller: f.callers.one.id },
      { lead: f.leads.B, caller: f.callers.two.id },
    ];
    const giveTo = (owner: (g: (typeof given)[number]) => string | null) =>
      asMigrator(async (m) => {
        for (const g of given) {
          await m`update opportunities set owner_id = ${owner(g)} where id = ${g.lead}`;
        }
      });
    await giveTo(() => null);
    try {
      expect(await views(nobody)).toEqual([[1, 2], [1], [2]]);
    } finally {
      await giveTo((g) => g.caller);
    }
    const found = async () => ok(await searchCallLeads({ q: f.tag })).length;
    expect(await views(found)).toEqual([7, 5, 2]);
    const tasks = async () => ok(await listMyTasks({})).items.map((t) => t.id);
    expect(await views(tasks)).toEqual([[f.task], [f.task], []]);
  });

  it('opens a member’s queue and board in their company, and says where to open them otherwise', async () => {
    request.principal = f.lead;
    const callerId = f.callers.one.id;
    const [queue, board] = [
      async (input: object) => ok(await listCallQueue({ callerId, ...input })).items.length,
      async (input: object) =>
        ok(await loadConvertingBoard({ ownerId: callerId, ...input })).leads.length,
    ];
    expect([await queue({ entityId: 1 }), await board({ entityId: 1 })]).toEqual([4, 4]);
    const refused = { ok: false, error: 'member_needs_company' };
    expect(await listCallQueue({ callerId })).toMatchObject(refused);
    expect(await loadConvertingBoard({ ownerId: callerId })).toMatchObject(refused);
    // Their own, in all companies and in the one of their row of the team.
    expect(ok(await listCallQueue({})).items.map((l) => l.opportunityId)).toEqual([f.leads.M]);
    const row = { callerId: f.lead.id, entityId: 2 };
    expect(ok(await listCallQueue(row)).items).toEqual([]);
  });

  it('offers a group tag to take off the list as the command allows it', async () => {
    const everywhere = (await createTestPrincipal('executive')).entityIds;
    const canArchive = async (who: Principal) => {
      request.principal = who;
      const page = await loadAccount360({ accountId: f.customers.A, entityId: 1 });
      return ok(page).canArchiveGroupTags;
    };
    const ofAll = { ...f.lead, entityIds: everywhere };
    expect(await canArchive(ofAll)).toBe(true);
    const tag = ok(await createTag({ entityId: null, name: `T ${f.tag}` }, crypto.randomUUID()));
    // Some of the companies, or one, are not the group: neither offered nor allowed.
    for (const who of [f.lead, inCompany(1)]) {
      expect(await canArchive(who)).toBe(false);
      expect(await archiveTag({ tagId: tag.id }, crypto.randomUUID())).toMatchObject({ ok: false });
    }
    request.principal = ofAll;
    expect(ok(await archiveTag({ tagId: tag.id }, crypto.randomUUID())).archivedAt).not.toBeNull();
  });

  it('opens a teammate’s quote, and names the customer, the quote and the order in a notice', async () => {
    const opens = async () => {
      const result = await openFile(f.quotePdf);
      return result.ok ? 'opens' : result.error;
    };
    expect(await views(opens)).toEqual(['opens', 'opens', 'file_missing']);
    const notices = async () =>
      ok(await listNotices({ limit: 20 })).items.map((n) => [n.customerName, n.quoteNo, n.orderNo]);
    const [customer, quote, order] = [
      `de Souza ${f.tag}`,
      `ACROSS/Q/${f.tag}`,
      `ACROSS/SO/${f.tag}`,
    ];
    const named = [
      [customer, quote, null],
      [customer, null, order],
    ];
    expect(await views(notices)).toEqual([named, named, []]);
  });

  it('names the records an answer of Ask cites, as it is given and when it is opened again', async () => {
    const cited = [
      { kind: 'opportunity' as const, id: f.leads.A },
      { kind: 'opportunity' as const, id: f.leads.X },
    ];
    const named = [`de Souza ${f.tag}`, null];
    const { labels } = askRouteDeps();
    const about = (entityIds: number[]) =>
      ({ conversation: { entityIds }, message: { cited } }) as Parameters<typeof labels>[1];
    const all = await labels(f.lead, about([1, 2]), newId());
    expect(all.map((s) => s.label)).toEqual(named);
    // An answer about company 2 alone is read there alone, and never in a company not the person's.
    const second = await labels(f.lead, about([2]), newId());
    expect(second.map((s) => s.label)).toEqual([null, null]);
    await expect(labels(f.lead, about([1, 2, 3]), newId())).rejects.toMatchObject({
      code: 'forbidden',
    });
    const conversation = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into ask_conversations (id, user_id, entity_ids, title)
          values (${conversation}, ${f.lead.id}, '{1,2}', 'Leads this month')`;
        await tx`insert into ask_messages (id, conversation_id, user_id, entity_ids, question, answer, outcome, cited_json, returned_json)
          values (${newId()}, ${conversation}, ${f.lead.id}, '{1,2}', 'Which leads?', 'Two leads.', 'answered',
                  ${tx.json(cited)}, ${tx.json(cited)})`;
      }),
    );
    try {
      request.principal = f.lead;
      const opened = ok(await readAskConversation({ conversationId: conversation }));
      expect(opened.sources.map((s) => s.label)).toEqual(named);
    } finally {
      await asMigrator((m) => m`delete from ask_conversations where id = ${conversation}`);
    }
  });
});

describe('the duplicates of a team lead of two companies with All companies chosen', () => {
  type Key = keyof TeamLeadAcross['customers'];
  const pair = (kept: Key, merged: Key) => ({
    entityId: 1,
    keptAccountId: f.customers[kept],
    mergedAccountId: f.customers[merged],
  });
  const askManager = { ok: false, error: 'merge_ask_manager' };
  const accountOf = async (leadId: string) => {
    const [row] = await asMigrator(
      (m) => m<{ id: string }[]>`select account_id as id from opportunities where id = ${leadId}`,
    );
    return row?.id;
  };

  it('are listed, and shown on the customer’s page, as in each company', async () => {
    const names = Object.entries(f.cards);
    const nameOf = (id: string) => names.find(([, card]) => card === id)?.[0];
    const list = async () => ok(await listDuplicates({})).items.map((c) => nameOf(c.id));
    expect(await views(list)).toEqual([['aa2', 'as', 'mn', 'leads'], ['aa2', 'as', 'leads'], []]);
    request.principal = f.lead;
    const page = ok(await listAccountDuplicates({ entityId: 1, accountId: f.customers.A }));
    expect(page.candidates.map((c) => nameOf(c.id))).toEqual(['aa2', 'as', 'leads']);
  });

  it('say truly what a merge moves, merge the team’s own pair and undo it', async () => {
    const previews = await Promise.all(
      [f.lead, inCompany(1)].map(async (who) => {
        request.principal = who;
        return ok(await previewCustomerMerge(pair('A2', 'A')));
      }),
    );
    expect(previews[0]).toEqual(previews[1]);
    expect(previews[0]).toMatchObject({ contacts: 1, sites: 1, leads: 2, tasks: 1 });
    // Another team's customer is counted as nothing, as in the company.
    const unseen = await views(async () => ({
      ...(await previewCustomerMerge(pair('A', 'X'))),
      // Which companies were in view differs between them.
      inView: undefined,
    }));
    expect(unseen[0]).toEqual(unseen[1]);
    expect(JSON.stringify(unseen)).not.toContain('Zed');

    request.principal = f.lead;
    const merged = ok(
      await mergeCustomers({ ...pair('A2', 'A'), candidateId: f.cards.aa2 }, crypto.randomUUID()),
    );
    expect(merged.moved).toMatchObject({ contacts: 1, sites: 1, leads: 2, tasks: 1 });
    expect(await accountOf(f.leads.A)).toBe(f.customers.A2);
    ok(await unmergeCustomers({ entityId: 1, mergeId: merged.id }, crypto.randomUUID()));
    expect(await accountOf(f.leads.A)).toBe(f.customers.A);
  });

  it('leave a shared customer’s merge to a manager, in words, and another team’s customer alone', async () => {
    request.principal = f.lead;
    // Somebody of company 2 looks after S too; X is another team's, whom no scope may merge.
    expect(await previewCustomerMerge(pair('A', 'S'))).toMatchObject(askManager);
    for (const [kept, merged] of [
      ['A', 'S'],
      ['S', 'A'],
      ['A', 'X'],
      ['X', 'A'],
      ['M', 'X'],
      ['A', 'B'],
    ] as const) {
      const result = await mergeCustomers(pair(kept, merged), crypto.randomUUID());
      expect(result, `${kept} and ${merged}`).toMatchObject(askManager);
    }
    // From the card, as the screen sends it, which the whole request does not show the lead.
    const carded = { ...pair('A', 'S'), candidateId: f.cards.as };
    expect(await mergeCustomers(carded, crypto.randomUUID())).toMatchObject(askManager);
    // With company 1 chosen the shared pair is in another company too, which is what they read: all
    // companies help with a customer of their own there, and a manager with any other.
    request.principal = inCompany(1);
    expect(await mergeCustomers(pair('A', 'S'), crypto.randomUUID())).toMatchObject({
      error: 'merge_other_company_lead',
    });
    expect(en.errors.merge_other_company_lead).toMatch(/ask a General Manager or an Executive/);
    expect(await mergeCustomers(pair('A', 'X'), crypto.randomUUID())).toMatchObject(askManager);
    for (const [lead, customer] of [
      ['A', 'A'],
      ['X', 'X'],
      ['B', 'B'],
      ['S1', 'S'],
    ] as const) {
      expect(await accountOf(f.leads[lead])).toBe(f.customers[customer]);
    }
    // What the sentence says is true: a General Manager of both companies merges the pair.
    request.principal = await createTestPrincipal('general_manager', [1, 2]);
    const done = ok(await mergeCustomers(pair('A', 'S'), crypto.randomUUID()));
    expect(await accountOf(f.leads.S2)).toBe(f.customers.A);
    ok(await unmergeCustomers({ entityId: 1, mergeId: done.id }, crypto.randomUUID()));
    expect(await accountOf(f.leads.S2)).toBe(f.customers.S);
  });

  it('merge two leads, merge the lead’s own pair of two companies, and dismiss a pair', async () => {
    request.principal = f.lead;
    const leads = {
      entityId: 1,
      keptOpportunityId: f.leads.A,
      mergedOpportunityId: f.leads.again,
      candidateId: f.cards.leads,
    };
    expect(ok(await mergeLeads(leads, crypto.randomUUID()))).toMatchObject({
      keptOpportunityId: f.leads.A,
    });
    const own = ok(
      await mergeCustomers({ ...pair('M', 'N'), candidateId: f.cards.mn }, crypto.randomUUID()),
    );
    ok(await unmergeCustomers({ entityId: 1, mergeId: own.id }, crypto.randomUUID()));

    const dismiss = (candidateId: string) =>
      dismissDuplicate({ entityId: 1, candidateId }, crypto.randomUUID());
    expect(ok(await dismiss(f.cards.aa2)).state).toBe('dismissed');
    expect(ok(await dismiss(f.cards.as)).state).toBe('dismissed');
    // Cards they do not see: with another team's customer, and with the other company's.
    for (const unseen of [f.cards.xa, f.cards.ab]) {
      expect(await dismiss(unseen)).toMatchObject({ ok: false, error: 'duplicate_missing' });
    }
    const states = await asMigrator(
      (m) => m<{ id: string; state: string }[]>`
        select id, state from duplicate_candidates where id in (${f.cards.xa}, ${f.cards.ab})`,
    );
    expect(states.map((s) => s.state)).toEqual(['open', 'open']);
  });
});
