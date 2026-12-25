import {
  AGENT_PRINCIPAL_IDS,
  INBOX_COUNT_LIMIT,
  newId,
  type PermissionKey,
  type Principal,
  type Scope,
} from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  ACROSS_ORDER,
  asMigrator,
  closeDb,
  createTestPrincipal,
  principalFor,
  ROLE_SEED,
  teamLeadAcross,
  type AcrossRow,
  type TeamLeadAcross,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ASK_TOOLS, type AskToolContext } from '../../src/ai/ask/tools';
import type { CompanyRead } from '../../src/queries/across-companies';
import {
  countInbox,
  countInboxAcross,
  listInbox,
  listInboxAcross,
} from '../../src/queries/agents/inbox';
import { listInboxDecidedAcross } from '../../src/queries/agents/inbox-decided';
import { countInboxWaitingAcross } from '../../src/queries/agents/inbox-waiting';
import {
  listCallQueue,
  listTeamQueues,
  listTeamQueuesAcross,
} from '../../src/queries/calls/call-queue';
import { loadConvertingBoard } from '../../src/queries/crm/converting-board';
import {
  listCustomers,
  listCustomersAcross,
  listMyTasks,
  listMyTasksAcross,
} from '../../src/queries/crm/customers';
import {
  countMergeMoves,
  customerPairScope,
  dismissScope,
  leadPairScope,
  listAccountDuplicates,
  listAccountDuplicatesAcross,
  listDuplicates,
  listDuplicatesAcross,
} from '../../src/queries/crm/duplicates';
import { searchLeads, searchLeadsAcross } from '../../src/queries/crm/search-leads';
import { getStoredFile, getStoredFileAcross } from '../../src/queries/files/file-queries';
import {
  askSourceLabels,
  askSourceLabelsAcross,
  readAskConversationAcross,
} from '../../src/queries/knowledge/ask';
import { listChatsAcross } from '../../src/queries/messaging/chats';
import { listNotices, listNoticesAcross } from '../../src/queries/notifications/notices';

// What a team lead of two companies reads with All companies chosen (AUDIT M24): each list holds
// what the companies' own lists show them, put together, and nothing of another team or of a
// company outside the request; everyone else's stays the one read it was.

let f: TeamLeadAcross;

beforeAll(async () => {
  f = await teamLeadAcross();
});

afterAll(async () => {
  await f.remove();
  await closeDb();
});

/** The person's reads, and how many each call makes. */
function reading(who: Principal): { read: CompanyRead; scopes: (readonly number[] | undefined)[] } {
  const scopes: (readonly number[] | undefined)[] = [];
  return {
    scopes,
    read: (scope, fn) => {
      scopes.push(scope.entityIds);
      return withRequestContext(who, scope, fn);
    },
  };
}
const readOf = (who: Principal): CompanyRead => reading(who).read;

/** The person with one of their companies chosen: that company alone, and their team in it. */
const inCompany = (who: Principal, entityId: number): Principal => {
  const teamId = who.entityTeams?.find((t) => t.entityId === entityId)?.teamId;
  return { ...who, entityIds: [entityId], ...(teamId === undefined ? {} : { teamId }) };
};

/** What a person reads with All companies chosen, and with each company alone. */
async function views<T>(who: Principal, list: (who: Principal) => Promise<T>): Promise<T[]> {
  return [await list(who), await list(inCompany(who, 1)), await list(inCompany(who, 2))];
}

const rowNames = (ids: readonly string[]): AcrossRow[] =>
  ids.map((id) => {
    const name = ACROSS_ORDER.find((n) => f.rows[n] === id);
    if (name === undefined) throw new Error(`a row that is not of this test: ${id}`);
    return name;
  });

/** Every page of the customers list, by the names of this test's rows. */
async function customers(who: Principal, input: object = {}): Promise<AcrossRow[]> {
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await listCustomersAcross(who, readOf(who), {
      ...input,
      ...(cursor === undefined ? {} : { cursor }),
    });
    ids.push(...page.items.map((r) => r.id));
    cursor = page.nextCursor ?? undefined;
  } while (cursor !== undefined);
  return rowNames(ids);
}

const manager = () => createTestPrincipal('general_manager', [1, 2], { entityTeams: f.teams });

describe('the customers list (All companies)', () => {
  it('holds a team lead’s teams’ customers of both companies, as each company’s own list does', async () => {
    expect(await views(f.lead, customers)).toEqual([
      ['A', 'A2', 'B', 'M', 'N', 'S1', 'S2'],
      ['A', 'A2', 'M', 'S1'],
      ['B', 'N', 'S2'],
    ]);
    expect(await views(f.lead, (who) => customers(who, { q: f.tag }))).toEqual([
      ['A', 'A2', 'B', 'M', 'N', 'S1', 'S2'],
      ['A', 'A2', 'M', 'S1'],
      ['B', 'N', 'S2'],
    ]);
  });

  it('is in the database’s order at every page size, up and down, a shared customer once for each company', async () => {
    // What one read gives a General Manager is the order of names, less another team's customer.
    const order = await customers(await manager(), { q: f.tag, limit: 100 });
    expect(order).toEqual(ACROSS_ORDER);
    const plain = [...order].sort((a, b) => (nameOf(a) < nameOf(b) ? -1 : 1));
    expect(plain).not.toEqual(order);
    const theirs = order.filter((n) => n !== 'X');
    for (const limit of [1, 2, 3, 6, 50]) {
      expect(await customers(f.lead, { limit }), `pages of ${String(limit)}`).toEqual(theirs);
      expect(await customers(f.lead, { limit, q: f.tag })).toEqual(theirs);
      const down = { limit, sort: { column: 'name', direction: 'desc' } };
      expect(await customers(f.lead, down)).toEqual([...theirs].reverse());
    }
  });

  it('widens nothing for anyone else, each by one read', async () => {
    const everyone: [Principal, AcrossRow[]][] = [
      [await manager(), [...ACROSS_ORDER]],
      [await createTestPrincipal('executive', [1, 2], { entityTeams: f.teams }), [...ACROSS_ORDER]],
      // Own scope stays one's own, whatever teams the person is in.
      [callerOfBoth(f.callers.one), ['A', 'A2', 'S1']],
      [await createTestPrincipal('tele_caller_lc', [1, 2], { entityTeams: f.teams }), []],
      // A team lead of one company, and one who chose it.
      [inCompany(f.lead, 1), ['A', 'A2', 'M', 'S1']],
    ];
    for (const [who, rows] of everyone) {
      const { read, scopes } = reading(who);
      const page = await listCustomersAcross(who, read, { q: f.tag, limit: 100 });
      expect(rowNames(page.items.map((r) => r.id)), who.roleKey).toEqual(rows);
      expect(scopes, who.roleKey).toEqual([undefined]);
    }
    // A role with no customer or lead read is refused as before.
    const hr = await createTestPrincipal('hr_admin', [1, 2], { entityTeams: f.teams });
    await expect(customers(hr)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('gives a team lead with a team in one company its rows, and their own in the other', async () => {
    const who = { ...f.lead, entityTeams: f.teams.filter((t) => t.entityId === 1) };
    expect(await customers(who)).toEqual(['A', 'A2', 'M', 'N', 'S1']);
    // Two companies' teams give nothing of a third, and no team at all only one's own.
    const wide = { ...f.lead, entityIds: [1, 2, 3] };
    expect(await customers(wide)).toEqual(['A', 'A2', 'B', 'M', 'N', 'S1', 'S2']);
    expect(await customers({ ...f.lead, entityTeams: [] })).toEqual(['M', 'N']);
    // A team lead of the same companies with other teams sees none of it.
    const stranger = await createTestPrincipal('sales_team_lead', [1, 2], {
      entityTeams: [{ entityId: 1, teamId: f.callers.other.teamId ?? '' }],
    });
    expect(await customers(stranger)).toEqual(['X']);
  });

  it('keeps the narrowest role: a team lead in one company who calls in the other reads their own', async () => {
    const narrowest = {
      ...f.lead,
      permissions: principalFor('tele_caller_cc').permissions,
    };
    const { read, scopes } = reading(narrowest);
    const page = await listCustomersAcross(narrowest, read, {});
    expect(rowNames(page.items.map((r) => r.id))).toEqual(['M', 'N']);
    expect(scopes).toEqual([undefined]);
  });

  it('says the search was cut when one company’s was', async () => {
    const input = { q: f.tag, limit: 2 };
    expect((await listCustomersAcross(f.lead, readOf(f.lead), input)).truncated).toBe(false);
    const { read } = reading(f.lead);
    // The second company's part answers as one that found more than it shows.
    const cut: CompanyRead = async (scope, fn) => {
      const part = await read(scope, fn);
      return scope.entityIds?.[0] === 2 ? { ...part, truncated: true } : part;
    };
    expect((await listCustomersAcross(f.lead, cut, input)).truncated).toBe(true);
  });
});

function nameOf(row: AcrossRow): string {
  const names: Record<AcrossRow, string> = {
    A: 'de Souza',
    A2: 'Desai',
    B: 'elan',
    M: 'Élan',
    N: 'O Brien',
    S1: 'obrien',
    S2: 'obrien',
    X: 'Zed',
  };
  return names[row];
}

/** A caller who works in both companies, with a team in each. */
const callerOfBoth = (caller: Principal): Principal =>
  principalFor('tele_caller_cc', [1, 2], { id: caller.id, entityTeams: f.teams });

describe('duplicate cards (All companies)', () => {
  type CardName = keyof TeamLeadAcross['cards'];
  const cardNames = (ids: readonly string[]): CardName[] =>
    ids.map((id) => {
      const found = Object.entries(f.cards).find(([, card]) => card === id);
      if (found === undefined) throw new Error(`a card that is not of this test: ${id}`);
      return found[0] as CardName;
    });
  const cards = async (who: Principal, limit = 50): Promise<CardName[]> => {
    const ids: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await listDuplicatesAcross(who, readOf(who), {
        limit,
        ...(cursor === undefined ? {} : { cursor }),
      });
      ids.push(...page.items.map((c) => c.id));
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);
    return cardNames(ids);
  };

  it('are the companies’ own and the lead’s own pair across them, each once, in order', async () => {
    expect(await views(f.lead, cards)).toEqual([
      ['aa2', 'as', 'mn', 'leads'],
      ['aa2', 'as', 'leads'],
      [],
    ]);
    // The pair with the other company's customer, and one with another team's, stay unseen.
    for (const limit of [1, 2, 3]) {
      expect(await cards(f.lead, limit)).toEqual(['aa2', 'as', 'mn', 'leads']);
    }
  });

  it('page through cards of one confidence and one moment without missing or repeating one', async () => {
    const at = '2026-11-02T06:00:00.123456Z';
    const change = (confidence: number | null) =>
      asMigrator(async (m) => {
        const order: [CardName, number][] = [
          ['aa2', 90],
          ['as', 80],
          ['mn', 60],
          ['leads', 50],
        ];
        for (const [name, own] of order) {
          await m`update duplicate_candidates
                     set confidence = ${confidence ?? own}, created_at = ${confidence === null ? new Date() : at}::timestamptz
                   where id = ${f.cards[name]}`;
        }
      });
    await change(77);
    try {
      const byId = (['aa2', 'as', 'mn', 'leads'] as const).toSorted((a, b) =>
        f.cards[a] < f.cards[b] ? 1 : -1,
      );
      for (const limit of [1, 2, 3, 50]) expect(await cards(f.lead, limit)).toEqual(byId);
    } finally {
      await change(null);
    }
  });

  it('say of each side what the companies say of it, and leave a shared pair’s merge to a manager', async () => {
    const page = await listDuplicatesAcross(f.lead, readOf(f.lead), {});
    const card = (name: CardName) => {
      const found = page.items.find((c) => c.id === f.cards[name]);
      if (found === undefined) throw new Error(`no card ${name}`);
      const sideOf = (key: 'A' | 'A2' | 'S' | 'M' | 'N') =>
        [found.first, found.second].find((s) => s.accountId === f.customers[key]);
      return { found, sideOf };
    };
    expect(card('aa2').found.mergeByManager).toBe(false);
    expect(card('aa2').sideOf('A')).toMatchObject({
      entityIds: [1],
      holds: { leads: 2, quotes: 1, orders: 1 },
      village: `Bagru ${f.tag}`,
    });
    // Shared: both companies named, and its lead of each counted.
    expect(card('as').found.mergeByManager).toBe(true);
    expect(card('as').sideOf('S')).toMatchObject({
      entityIds: [1, 2],
      holds: { leads: 2, quotes: 0, orders: 0 },
    });
    // The lead's own, one in each company: theirs to merge, as before.
    expect(card('mn').found.mergeByManager).toBe(false);
    expect(card('mn').sideOf('N')).toMatchObject({ entityIds: [2] });
    expect(card('leads').found).toMatchObject({ kind: 'lead', mergeByManager: false });
    expect(card('leads').found.first.opportunityId).not.toBeNull();
    // Nothing of another team in any of it.
    const said = JSON.stringify(page);
    expect(said).not.toContain(f.customers.X);
    expect(said).not.toContain(f.customers.B);
    expect(said).not.toContain('Zed');
  });

  it('stay one read for everyone else', async () => {
    const gm = await manager();
    const { read, scopes } = reading(gm);
    const page = await listDuplicatesAcross(gm, read, { limit: 100 });
    expect(scopes).toEqual([undefined]);
    const alone = await withRequestContext(gm, {}, (ctx) => listDuplicates(ctx, { limit: 100 }));
    expect(page).toEqual(alone);
    expect(page.items.every((c) => !c.mergeByManager)).toBe(true);
    const caller = callerOfBoth(f.callers.one);
    await expect(listDuplicatesAcross(caller, readOf(caller), {})).rejects.toMatchObject({
      code: 'forbidden',
    });
    const triage = principalFor('agent:triage', [1, 2]);
    await expect(listDuplicatesAcross(triage, readOf(triage), {})).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('show on the customer’s page as in its company', async () => {
    const onPage = async (who: Principal, key: 'A' | 'M', entityId = 1) => {
      const view = await listAccountDuplicatesAcross(who, readOf(who), {
        entityId,
        accountId: f.customers[key],
      });
      expect(view.canMerge).toBe(true);
      return cardNames(view.candidates.map((c) => c.id));
    };
    expect(await onPage(f.lead, 'A')).toEqual(['aa2', 'as', 'leads']);
    expect(await onPage(inCompany(f.lead, 1), 'A')).toEqual(['aa2', 'as', 'leads']);
    // The lead's own pair across the companies shows on its customer's page still.
    expect(await onPage(f.lead, 'M')).toEqual(['mn']);
    // Another team's customer has no card for them, and a company outside the request is refused.
    const none = await listAccountDuplicatesAcross(f.lead, readOf(f.lead), {
      entityId: 1,
      accountId: f.customers.X,
    });
    expect(none).toMatchObject({ candidates: [], merges: [] });
    await expect(
      listAccountDuplicatesAcross(f.lead, readOf(f.lead), {
        entityId: 3,
        accountId: f.customers.A,
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    const gm = await manager();
    const { read, scopes } = reading(gm);
    await listAccountDuplicatesAcross(gm, read, { entityId: 1, accountId: f.customers.A });
    expect(scopes).toEqual([undefined]);
  });

  it('are merged and dismissed in the scope the pair asks for, which only a team lead of several has', async () => {
    type Key = keyof TeamLeadAcross['customers'];
    const scopeOf = (who: Principal, a: Key, b: Key, entityId = 1) =>
      customerPairScope(who, readOf(who), {
        entityId,
        accountIds: [f.customers[a], f.customers[b]],
      });
    const narrowed = { scope: { entityIds: [1] }, apart: true, byManager: false };
    expect(await scopeOf(f.lead, 'A', 'A2')).toEqual(narrowed);
    expect(await scopeOf(f.lead, 'A', 'S')).toEqual({ scope: {}, apart: true, byManager: true });
    expect(await scopeOf(f.lead, 'M', 'N')).toEqual({ scope: {}, apart: true, byManager: false });
    // What the reader does not see tells them nothing of it: the definer refuses in either scope.
    expect(await scopeOf(f.lead, 'M', 'X')).toEqual(narrowed);
    const wide = { scope: {}, apart: false, byManager: false };
    expect(await scopeOf(f.lead, 'A', 'A2', 3)).toEqual(wide);
    for (const who of [await manager(), callerOfBoth(f.callers.one), inCompany(f.lead, 1)]) {
      const { read, scopes } = reading(who);
      expect(
        await customerPairScope(who, read, {
          entityId: 1,
          accountIds: [f.customers.A, f.customers.A2],
        }),
        who.roleKey,
      ).toEqual(wide);
      expect(scopes, who.roleKey).toEqual([]);
      expect(leadPairScope(who, 1), who.roleKey).toEqual({});
    }
    expect(leadPairScope(f.lead, 1)).toEqual({ entityIds: [1] });
    expect(leadPairScope(f.lead, 3)).toEqual({});

    const dismissed = (name: CardName) =>
      dismissScope(f.lead, readOf(f.lead), { entityId: 1, candidateId: f.cards[name] });
    expect(await dismissed('aa2')).toEqual({ entityIds: [1] });
    expect(await dismissed('as')).toEqual({ entityIds: [1] });
    expect(await dismissed('mn')).toEqual({});
    expect(await dismissed('xa')).toEqual({});
  });

  it('count what a merge moves as the company does', async () => {
    const input = {
      entityId: 1,
      keptAccountId: f.customers.A2,
      mergedAccountId: f.customers.A,
    };
    const { scope } = await customerPairScope(f.lead, readOf(f.lead), {
      entityId: 1,
      accountIds: [input.keptAccountId, input.mergedAccountId],
    });
    const across = await withRequestContext(f.lead, scope, (ctx) => countMergeMoves(ctx, input));
    const alone = inCompany(f.lead, 1);
    expect(across).toEqual(
      await withRequestContext(alone, {}, (ctx) => countMergeMoves(ctx, input)),
    );
    expect(across).toMatchObject({ contacts: 1, sites: 1, leads: 2, tasks: 1 });
  });
});

describe('the other reads of a team lead of two companies (All companies)', () => {
  it('the inbox holds the teams’ items, and the count agrees', async () => {
    const items = async (who: Principal) =>
      (await listInboxAcross(who, readOf(who), { limit: 20 })).items.map((i) => i.id);
    expect(await views(f.lead, items)).toEqual([[f.inboxItem], [f.inboxItem], []]);
    const [item] = (await listInboxAcross(f.lead, readOf(f.lead), { limit: 20 })).items;
    expect(item).toMatchObject({ subjectName: `de Souza ${f.tag}` });
    const open = async (who: Principal) => (await countInboxAcross(who, readOf(who))).open;
    expect(await views(f.lead, open)).toEqual([1, 1, 0]);

    const gm = await manager();
    const { read, scopes } = reading(gm);
    expect(await listInboxAcross(gm, read, { limit: 100 })).toEqual(
      await withRequestContext(gm, {}, (ctx) => listInbox(ctx, { limit: 100 })),
    );
    expect(await countInboxAcross(gm, read)).toEqual(await withRequestContext(gm, {}, countInbox));
    expect(scopes).toEqual([undefined, undefined]);
    expect(await items(callerOfBoth(f.callers.one))).toEqual([f.inboxItem]);
    expect(await items(callerOfBoth(f.callers.two))).toEqual([]);
  });

  it('pages of the inbox miss and repeat nothing over the companies, with equal times', async () => {
    const at = '2026-11-02T06:00:00.123456Z';
    const made: string[] = [];
    await asMigrator(async (m) => {
      for (const n of [0, 1, 2, 3, 4]) {
        const [entityId, lead, team] =
          n % 2 === 0
            ? [1, f.leads.A, f.teams[0]?.teamId ?? '']
            : [2, f.leads.B, f.teams[1]?.teamId ?? ''];
        const id = newId();
        made.push(id);
        await m`insert into inbox_items (id, entity_id, kind, subject_type, subject_id, team_id, segment, created_by, created_at)
          values (${id}, ${entityId}, 'routed_work', 'opportunity', ${lead}, ${team}, 'farmer_pumps', ${f.lead.id}, ${at}::timestamptz)`;
      }
    });
    try {
      const expected = [f.inboxItem, ...made.toSorted().reverse()];
      for (const limit of [1, 2, 3, 50]) {
        const ids: string[] = [];
        let cursor: string | undefined;
        do {
          const page = await listInboxAcross(f.lead, readOf(f.lead), {
            limit,
            ...(cursor === undefined ? {} : { cursor }),
          });
          ids.push(...page.items.map((i) => i.id));
          cursor = page.nextCursor ?? undefined;
        } while (cursor !== undefined);
        expect(ids, `pages of ${String(limit)}`).toEqual(expected);
      }
      expect((await countInboxAcross(f.lead, readOf(f.lead))).open).toBe(6);
    } finally {
      await asMigrator((m) => m`delete from inbox_items where id = any(${made}::uuid[])`);
    }
  });

  it('the groups of the inbox and what was decided hold the teams’ items of each company', async () => {
    const now = new Date('2026-11-20T06:00:00.000Z');
    const at = '2026-11-18T06:00:00.123456Z';
    const teamOf = (n: number) => f.teams[n]?.teamId ?? '';
    const made: string[] = [];
    await asMigrator(async (m) => {
      for (const n of [0, 1, 2, 3]) {
        const [entityId, lead, team] =
          n % 2 === 0 ? [1, f.leads.A, teamOf(0)] : [2, f.leads.B, teamOf(1)];
        const id = newId();
        made.push(id);
        await m`insert into inbox_items (id, entity_id, kind, subject_type, subject_id, team_id, segment, created_by, created_at, state, done_by, done_at)
          values (${id}, ${entityId}, 'routed_work', 'opportunity', ${lead}, ${team}, 'farmer_pumps', ${f.lead.id}, ${at}::timestamptz, 'done', ${f.callers.one.id}, ${at}::timestamptz)`;
      }
    });
    try {
      const groups = async (who: Principal) =>
        (await countInboxWaitingAcross(who, readOf(who))).groups;
      const one = { entityId: 1, group: 'routed_work', open: 1 };
      expect(await views(f.lead, groups)).toEqual([[one], [one], []]);

      const expected = made.toSorted().reverse();
      for (const limit of [1, 3, 50]) {
        const ids: string[] = [];
        let cursor: string | undefined;
        do {
          const page = await listInboxDecidedAcross(
            f.lead,
            readOf(f.lead),
            { limit, ...(cursor === undefined ? {} : { cursor }) },
            now,
          );
          ids.push(...page.items.map((i) => i.id));
          cursor = page.nextCursor ?? undefined;
        } while (cursor !== undefined);
        expect(ids, `pages of ${String(limit)}`).toEqual(expected);
      }
      const alone = inCompany(f.lead, 1);
      const inOne = await listInboxDecidedAcross(alone, readOf(alone), { limit: 50 }, now);
      expect(inOne.items.map((i) => i.id)).toEqual(expected.filter((_, n) => n % 2 === 1));
      expect(inOne.items[0]).toMatchObject({ outcome: 'completed', edited: false, entityId: 1 });
    } finally {
      await asMigrator((m) => m`delete from inbox_items where id = any(${made}::uuid[])`);
    }
  });

  it('the inbox and its count hold the suggestions whose work the person does for a team', async () => {
    // An inbox of the whole company, and the work of a suggestion only for a team's leads.
    const gm = await manager();
    const edited = withScope(gm, 'crm.lead.write', 'team');
    const [run, action, item] = [newId(), newId(), newId()];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        const by = AGENT_PRINCIPAL_IDS['agent:copilot'];
        await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, duration_ms, request_id)
          values (${run}, 1, 'agent:copilot', ${by}, 'team_lead_across', 'crm.task.create', 'proposed', 1, ${newId()})`;
        await tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, created_by)
          values (${action}, 1, ${run}, 'agent:copilot', 'crm.task.create',
                  ${tx.json({ entityId: 1, opportunityId: f.leads.A })}, 'needs_approval', 'proposed', ${by})`;
        await tx`insert into inbox_items (id, entity_id, kind, subject_type, subject_id, agent_action_id, created_by)
          values (${item}, 1, 'agent_suggestion', 'opportunity', ${f.leads.A}, ${action}, ${by})`;
      }),
    );
    try {
      const holds = async (who: Principal) =>
        (await listInboxAcross(who, readOf(who), { limit: 100 })).items.some((i) => i.id === item);
      expect([await holds(gm), await holds(inCompany(edited, 1)), await holds(edited)]).toEqual([
        true,
        true,
        true,
      ]);
      // The number in the top bar is the list's, and each stops at the limit.
      const open = async (who: Principal) => (await countInboxAcross(who, readOf(who))).open;
      const [both, one, two] = await views(edited, open);
      expect(both).toBe(Math.min((one ?? 0) + (two ?? 0), INBOX_COUNT_LIMIT));
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`delete from inbox_items where id = ${item}`;
          await tx`delete from agent_actions where id = ${action}`;
          await tx`delete from agent_runs where id = ${run}`;
        }),
      );
    }
  });

  it('the chats waiting for a reply are the teams’', async () => {
    const chats = async (who: Principal, input: object = {}) =>
      (await listChatsAcross(who, readOf(who), { view: 'waiting', ...input })).items.map(
        (t) => t.id,
      );
    expect(await views(f.lead, chats)).toEqual([[f.thread], [f.thread], []]);
    expect(await chats(f.lead, { entityId: 1 })).toEqual([f.thread]);
    expect(await chats(f.lead, { entityId: 2 })).toEqual([]);
    const stranger = await createTestPrincipal('sales_team_lead', [1, 2], {
      entityTeams: [{ entityId: 1, teamId: f.callers.other.teamId ?? '' }],
    });
    expect(await chats(stranger)).toEqual([]);
    const gm = await manager();
    const { read, scopes } = reading(gm);
    // The longest wait comes first, so the chats of the tests before stand ahead of this one: the
    // pages are read to the end, each once for both companies.
    const seen: string[] = [];
    let pages = 0;
    let cursor: string | undefined;
    do {
      const page = await listChatsAcross(gm, read, { view: 'waiting', limit: 50, cursor });
      seen.push(...page.items.map((t) => t.id));
      cursor = page.nextCursor ?? undefined;
      pages += 1;
    } while (cursor !== undefined);
    expect(seen).toContain(f.thread);
    expect(scopes).toEqual(Array.from({ length: pages }, () => undefined));
  });

  it('each caller’s queue is counted in its company', async () => {
    const queues = async (who: Principal) =>
      (await listTeamQueuesAcross(who, readOf(who))).map((q) => [
        q.callerId === f.callers.one.id ? 'one' : 'two',
        q.entityId,
        q.waiting,
      ]);
    const [all, first, second] = await views(f.lead, queues);
    expect(first).toEqual([['one', 1, 4]]);
    expect(second).toEqual([['two', 2, 2]]);
    expect(all?.toSorted()).toEqual([...(first ?? []), ...(second ?? [])]);
    const named = await listTeamQueuesAcross(f.lead, readOf(f.lead), { entityId: 2 });
    expect(named.map((q) => q.waiting)).toEqual([2]);
    const gm = await manager();
    const { read, scopes } = reading(gm);
    const now = new Date();
    expect(await listTeamQueuesAcross(gm, read, {}, now)).toEqual(
      await withRequestContext(gm, {}, (ctx) => listTeamQueues(ctx, {}, now)),
    );
    expect(scopes).toEqual([undefined]);
    const caller = callerOfBoth(f.callers.one);
    await expect(listTeamQueuesAcross(caller, readOf(caller))).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('a member’s queue and board are read in one company, and refused in several at once', async () => {
    const theirs = f.callers.one.id;
    const queue = (who: Principal, scope: object, callerId?: string) =>
      withRequestContext(who, scope, async (ctx) => {
        const asked = callerId === undefined ? {} : { callerId };
        return (await listCallQueue(ctx, { limit: 50, ...asked })).items.length;
      });
    const board = (who: Principal, scope: object, ownerId?: string) =>
      withRequestContext(who, scope, async (ctx) => {
        const asked = ownerId === undefined ? {} : { ownerId };
        return (await loadConvertingBoard(ctx, asked)).leads.length;
      });
    const refused = { code: 'validation_failed', details: { reason: 'member_needs_company' } };
    for (const read of [queue, board]) {
      expect(await read(f.lead, { entityIds: [1] }, theirs)).toBe(4);
      await expect(read(f.lead, {}, theirs)).rejects.toMatchObject(refused);
      // One's own leads need no team, a company-wide reader none, and one company is one company.
      expect(await read(f.lead, {})).toBe(1);
      expect(await read(await manager(), {}, theirs)).toBe(4);
      expect(await read(inCompany(f.lead, 1), {}, theirs)).toBe(4);
      const caller = callerOfBoth(f.callers.two);
      await expect(read(caller, {}, theirs)).rejects.toMatchObject({ code: 'forbidden' });
    }
  });

  it('the calling workspace finds the teams’ leads', async () => {
    const found = async (who: Principal) =>
      (await searchLeadsAcross(who, readOf(who), { q: f.tag, limit: 20 }))
        .map((h) => Object.entries(f.leads).find(([, id]) => id === h.id)?.[0])
        .toSorted();
    expect(await views(f.lead, found)).toEqual([
      ['A', 'A2', 'B', 'M', 'S1', 'S2', 'again'],
      ['A', 'A2', 'M', 'S1', 'again'],
      ['B', 'S2'],
    ]);
    expect(await found(callerOfBoth(f.callers.one))).toEqual(['A', 'A2', 'S1', 'again']);
    const { read, scopes } = reading(await manager());
    expect(await searchLeadsAcross(await manager(), read, { q: f.tag, limit: 3 })).toHaveLength(3);
    expect(scopes).toEqual([undefined]);
    // The limit is the whole answer's, not each company's.
    const three = await searchLeadsAcross(f.lead, readOf(f.lead), { q: f.tag, limit: 3 });
    expect(three).toHaveLength(3);
  });

  it('a teammate’s quote opens as a file, another team’s does not', async () => {
    const opens = async (who: Principal) =>
      (await getStoredFileAcross(who, readOf(who), f.quotePdf))?.id;
    expect(await views(f.lead, opens)).toEqual([f.quotePdf, f.quotePdf, undefined]);
    const stranger = await createTestPrincipal('sales_team_lead', [1, 2], {
      entityTeams: [{ entityId: 1, teamId: f.callers.other.teamId ?? '' }],
    });
    expect(await opens(stranger)).toBeUndefined();
    expect(await opens(callerOfBoth(f.callers.two))).toBeUndefined();
    const gm = await manager();
    const { read, scopes } = reading(gm);
    expect((await getStoredFileAcross(gm, read, f.quotePdf))?.id).toBe(f.quotePdf);
    expect(scopes).toEqual([undefined]);
  });

  it('a notice names the teammate’s customer, quote and order', async () => {
    const notices = async (who: Principal) =>
      (await listNoticesAcross(who, readOf(who), { limit: 20 })).items.map((n) => ({
        id: n.id,
        customer: n.customerName,
        quote: n.quoteNo,
        order: n.orderNo,
      }));
    const named = [
      {
        id: f.notices.quote,
        customer: `de Souza ${f.tag}`,
        quote: `ACROSS/Q/${f.tag}`,
        order: null,
      },
      {
        id: f.notices.order,
        customer: `de Souza ${f.tag}`,
        quote: null,
        order: `ACROSS/SO/${f.tag}`,
      },
    ];
    expect(await views(f.lead, notices)).toEqual([named, named, []]);
    // The person's own notices still, with no name, where another team holds the customer.
    const moved = {
      ...f.lead,
      entityTeams: [{ entityId: 1, teamId: f.callers.other.teamId ?? '' }],
    };
    expect((await notices(moved)).map((n) => [n.id, n.customer, n.quote, n.order])).toEqual([
      [f.notices.quote, null, null, null],
      [f.notices.order, null, null, null],
    ]);
  });

  it('a notice of one company names a customer who is the lead’s own in the other', async () => {
    // N is the lead's in company 2, X another team's of company 1: neither is read in company 2's
    // or company 1's place of the other, and only the lead's own is named by the whole request.
    const [own, foreign] = [newId(), newId()];
    await asMigrator(async (m) => {
      for (const [id, account] of [
        [own, f.customers.N],
        [foreign, f.customers.X],
      ] as const) {
        await m`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id, payload_json, dedupe_key, created_at)
          values (${id}, ${f.lead.id}, 1, 'order_credit_held', 'sales_order', ${newId()},
                  ${m.json({ accountId: account })}, ${`across-${id}`}, now() - interval '1 hour')`;
      }
    });
    try {
      const { read, scopes } = reading(f.lead);
      const { items } = await listNoticesAcross(f.lead, read, { limit: 20 });
      const nameIn = (id: string) => items.find((n) => n.id === id)?.customerName;
      expect(nameIn(own)).toBe(`O Brien ${f.tag}`);
      expect(nameIn(foreign)).toBeNull();
      expect(nameIn(f.notices.quote)).toBe(`de Souza ${f.tag}`);
      // One read more, and only while a name is missing.
      expect(scopes).toEqual([[1], [2], undefined]);
      const named = reading(f.lead);
      await listNoticesAcross(f.lead, named.read, { limit: 2 });
      expect(named.scopes).toEqual([[1], [2]]);
    } finally {
      await asMigrator((m) => m`delete from notifications where id in (${own}, ${foreign})`);
    }
  });

  it('the person’s own task on a teammate’s lead is among their tasks', async () => {
    const tasks = async (who: Principal) =>
      (await listMyTasksAcross(who, readOf(who), {})).items.map((t) => t.id);
    expect(await views(f.lead, tasks)).toEqual([[f.task], [f.task], []]);
    expect(await tasks(await manager())).toEqual([]);
  });

  it('the records an answer cites are named', async () => {
    const cited = [
      { kind: 'opportunity' as const, id: f.leads.A },
      { kind: 'quote' as const, id: f.quote },
      { kind: 'opportunity' as const, id: f.leads.B },
      { kind: 'opportunity' as const, id: f.leads.X },
    ];
    const labels = async (who: Principal) =>
      (await askSourceLabelsAcross(who, readOf(who), cited)).map((s) => s.label);
    const [a, b, q] = [`de Souza ${f.tag}`, `elan ${f.tag}`, `ACROSS/Q/${f.tag}`];
    expect(await views(f.lead, labels)).toEqual([
      [a, q, b, null],
      [a, q, null, null],
      [null, null, b, null],
    ]);
    expect(await labels(await manager())).toEqual([a, q, b, `Zed ${f.tag}`]);

    const [conversation, message] = [newId(), newId()];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into ask_conversations (id, user_id, entity_ids, title)
          values (${conversation}, ${f.lead.id}, '{1,2}', 'Quotes this month')`;
        await tx`insert into ask_messages (id, conversation_id, user_id, entity_ids, question, answer, outcome, cited_json, returned_json)
          values (${message}, ${conversation}, ${f.lead.id}, '{1,2}', 'Which quotes are out?', 'One quote.', 'answered',
                  ${tx.json(cited)}, ${tx.json(cited)})`;
      }),
    );
    try {
      const open = (who: Principal) =>
        readAskConversationAcross(who, readOf(who), { conversationId: conversation });
      expect((await open(f.lead)).sources.map((s) => s.label)).toEqual([a, q, b, null]);
      expect((await open(f.lead)).messages).toHaveLength(1);
      // Nobody else opens it, whatever they may read.
      await expect(open(await manager())).rejects.toMatchObject({ code: 'not_found' });
      const stranger = { ...f.lead, id: newId() };
      await expect(open(stranger)).rejects.toMatchObject({ code: 'not_found' });
    } finally {
      await asMigrator((m) => m`delete from ask_conversations where id = ${conversation}`);
    }
  });
});

describe('the lookups of Ask the Business (All companies)', () => {
  const ask = async (
    who: Principal,
    name: string,
    input: object = {},
    entityIds = who.entityIds,
  ) => {
    const tool = ASK_TOOLS.find((t) => t.name === name);
    if (tool === undefined) throw new Error(`no lookup ${name}`);
    const ctx: AskToolContext = {
      principal: who,
      entityIds,
      requestId: newId(),
      // None of these lookups asks a model.
      provider: undefined as never,
      now: new Date(),
      companies: new Map([
        [1, 'One'],
        [2, 'Two'],
      ]),
    };
    return tool.run(ctx, input);
  };
  const refs = (data: Record<string, unknown>, list: string) =>
    (data[list] as { ref: string }[]).map((r) => r.ref).toSorted();

  it('count and list the companies’ rows, each once', async () => {
    const { A, again, A2, B, M, S1, S2 } = f.leads;
    const leads = async (who: Principal) =>
      refs((await ask(who, 'list_leads', { order: 'recent' })).data, 'leads');
    expect(await views(f.lead, leads)).toEqual([
      [A, again, A2, B, M, S1, S2].toSorted(),
      [A, again, A2, M, S1].toSorted(),
      [B, S2].toSorted(),
    ]);
    // Each lead's stage has its name still, read beside the leads.
    const { data } = await ask(f.lead, 'list_leads', { order: 'score' });
    expect((data.leads as { stage: string | null }[]).every((l) => l.stage !== null)).toBe(true);

    const pipeline = async (who: Principal) =>
      (
        (await ask(who, 'pipeline_by_stage')).data.stages as {
          company: string;
          openLeads: number;
        }[]
      )
        .filter((s) => s.openLeads > 0)
        .map((s) => [s.company, s.openLeads]);
    expect(await views(f.lead, pipeline)).toEqual([
      [
        ['One', 5],
        ['Two', 2],
      ],
      [['One', 5]],
      [['Two', 2]],
    ]);
    const quotes = async (who: Principal) =>
      refs((await ask(who, 'list_quotes', { state: null })).data, 'quotes');
    expect(await views(f.lead, quotes)).toEqual([[f.quote], [f.quote], []]);
    const orders = async (who: Principal) =>
      refs((await ask(who, 'list_orders', { state: null })).data, 'orders');
    expect(await views(f.lead, orders)).toEqual([[f.order], [f.order], []]);
    const sales = async (who: Principal) =>
      (
        (await ask(who, 'sales_this_month')).data.companies as {
          company: string;
          quotesSentWaiting: number;
          ordersConfirmedThisMonth: number;
          ordersConfirmedValue: string;
        }[]
      ).map((c) => [
        c.company,
        c.quotesSentWaiting,
        c.ordersConfirmedThisMonth,
        c.ordersConfirmedValue,
      ]);
    expect(await views(f.lead, sales)).toEqual([
      [
        ['One', 1, 1, '₹100.00'],
        ['Two', 0, 0, '₹0.00'],
      ],
      [['One', 1, 1, '₹100.00']],
      [['Two', 0, 0, '₹0.00']],
    ]);
  });

  it('answer the targets of each team, and of the companies of the conversation alone', async () => {
    const targets = async (who: Principal, entityIds = who.entityIds) => {
      const { data } = await ask(who, 'targets_progress', {}, entityIds);
      return {
        mine: (data.mine as { company: string }[]).map((m) => m.company),
        teams: (data.teams as { company: string; callers: number }[]).map((t) => [
          t.company,
          t.callers,
        ]),
      };
    };
    expect(await targets(f.lead)).toEqual({
      mine: ['One', 'Two'],
      teams: [
        ['One', 1],
        ['Two', 1],
      ],
    });
    // A conversation about one company asks that one, with the lead's team there.
    expect(await targets(f.lead, [2])).toEqual({ mine: ['Two'], teams: [['Two', 1]] });
    const leads = await ask(f.lead, 'list_leads', { order: 'recent' }, [2]);
    expect(refs(leads.data, 'leads')).toEqual([f.leads.B, f.leads.S2].toSorted());
    // A company that is not the person's is refused, however the conversation came by it.
    await expect(targets(f.lead, [2, 3])).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('keep the narrowest right for everyone else', async () => {
    const narrowest = { ...f.lead, permissions: principalFor('tele_caller_cc').permissions };
    const { data } = await ask(narrowest, 'list_leads', { order: 'recent' });
    expect(refs(data, 'leads')).toEqual([f.leads.M]);
  });
});

/** The person with one permission at another scope, as an Executive edits a role. */
const withScope = (who: Principal, key: PermissionKey, scope: Scope): Principal => ({
  ...who,
  permissions: who.permissions.map((g) => (g.key === key ? { ...g, scope } : g)),
});

describe('every role but the team lead’s', () => {
  type Pair = [
    name: string,
    across: (who: Principal, read: CompanyRead) => Promise<unknown>,
    one: (ctx: Ctx) => Promise<unknown>,
  ];
  type Ctx = Parameters<Parameters<CompanyRead>[1]>[0];
  const now = new Date();
  const account = () => ({ entityId: 1, accountId: f.customers.A });
  const cited = () => [{ kind: 'opportunity' as const, id: f.leads.A }];
  const PAIRS: Pair[] = [
    [
      'customers',
      (w, r) => listCustomersAcross(w, r, { limit: 100 }),
      (c) => listCustomers(c, { limit: 100 }),
    ],
    [
      'customers by words',
      (w, r) => listCustomersAcross(w, r, { q: f.tag }),
      (c) => listCustomers(c, { q: f.tag }),
    ],
    ['duplicates', (w, r) => listDuplicatesAcross(w, r, {}), (c) => listDuplicates(c, {})],
    [
      'a customer’s duplicates',
      (w, r) => listAccountDuplicatesAcross(w, r, account()),
      (c) => listAccountDuplicates(c, account()),
    ],
    ['inbox', (w, r) => listInboxAcross(w, r, { limit: 20 }), (c) => listInbox(c, { limit: 20 })],
    ['inbox count', countInboxAcross, countInbox],
    [
      'chats',
      (w, r) => listChatsAcross(w, r, { view: 'waiting' }, now),
      (c) => listChatsAcross(c.principal, (_, read) => read(c), { view: 'waiting' }, now),
    ],
    ['queues', (w, r) => listTeamQueuesAcross(w, r, {}, now), (c) => listTeamQueues(c, {}, now)],
    [
      'leads by words',
      (w, r) => searchLeadsAcross(w, r, { q: f.tag }),
      (c) => searchLeads(c, { q: f.tag }),
    ],
    [
      'a file',
      (w, r) => getStoredFileAcross(w, r, f.quotePdf),
      (c) => getStoredFile(c, f.quotePdf),
    ],
    [
      'notices',
      (w, r) => listNoticesAcross(w, r, { limit: 20 }),
      (c) => listNotices(c, { limit: 20 }),
    ],
    ['tasks', (w, r) => listMyTasksAcross(w, r, {}), (c) => listMyTasks(c, {})],
    [
      'cited records',
      (w, r) => askSourceLabelsAcross(w, r, cited()),
      (c) => askSourceLabels(c, cited()),
    ],
  ];
  /** The answer, or what it was refused with. */
  const outcome = async (run: () => Promise<unknown>) => {
    try {
      return { answer: await run() };
    } catch (error) {
      const { code, message } = error as { code?: string; message: string };
      return { code, message };
    }
  };

  it.each(ROLE_SEED.map((r) => r.key).filter((key) => key !== 'sales_team_lead'))(
    '%s reads each list as before, by one read',
    async (role) => {
      const who = await createTestPrincipal(role, [1, 2], { entityTeams: f.teams });
      for (const [name, across, one] of PAIRS) {
        const { read, scopes } = reading(who);
        const now = await outcome(() => across(who, read));
        const before = await outcome(() => withRequestContext(who, {}, one));
        expect({ name, ...now }).toEqual({ name, ...before });
        // Never more than the one read; none when the lookup of a record refuses before it.
        expect({ name, scopes }).toEqual({ name, scopes: [undefined] });
      }
    },
  );
});

describe('a role an Executive edited to team scope', () => {
  it('is read company by company where that permission decides the rows', async () => {
    const gm = await manager();
    const edited = withScope(withScope(gm, 'crm.lead.read', 'team'), 'crm.account.read', 'team');
    expect(await customers(edited, { q: f.tag })).toEqual(ACROSS_ORDER.filter((n) => n !== 'X'));
  });
});
