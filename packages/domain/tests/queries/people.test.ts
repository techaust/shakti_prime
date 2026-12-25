import {
  newId,
  type PeopleView,
  type PermissionKey,
  type Principal,
  type Scope,
  type UserCountsDto,
} from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  principalFor,
  testPhone,
  testTag,
  type TestUser,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { redactAuthEvent } from '../../src/audit/redact';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { clearSignInLock } from '../../src/commands/admin/clear-sign-in-lock';
import { createLead } from '../../src/commands/crm/create-lead';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { countUsers, listUsers, readUser } from '../../src/queries/admin/list-users';
import { teamsScreen } from '../../src/queries/admin/teams';
import { listEntities } from '../../src/queries/org/list-entities';
import { missingPaperDetails } from '../../src/queries/org/missing-paper-details';
import { companyPaperGaps } from '../../src/queries/org/paper-gaps';

// Admin › People: its views, filters and counts, one person's page and what each person needs
// (docs/runs/phase7/vs-settings.md, New in the domain). Every person carries this run's tag in
// the name, and every read filters by it, so people of other suites change no count. The tag sorts
// first: `admin-lists.test.ts` reads the last names of the whole list.

afterAll(closeDb);

const tag = `aa-people-${testTag(8)}`;
const ALL = [1, 2, 3, 4];
const MINUTE = 60_000;
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE);

const executive = (entityIds: readonly number[] = ALL) => principalFor('executive', entityIds);
/** An administrator with one permission taken away, or left at a narrower scope. */
function without(key: PermissionKey, scope?: Scope): Principal {
  const exec = executive();
  const others = exec.permissions.filter((g) => g.key !== key);
  return { ...exec, permissions: scope === undefined ? others : [...others, { key, scope }] };
}

const list = (input: Record<string, unknown> = {}, as: Principal = executive()) =>
  asPrincipal(as, (ctx) => listUsers(ctx, { q: tag, ...input }));
const names = async (input: Record<string, unknown> = {}, as?: Principal) =>
  (await list(input, as)).items.map((p) => p.displayName.slice(tag.length + 1));
const count = (input: Record<string, unknown> = {}, as: Principal = executive()) =>
  asPrincipal(as, (ctx) => countUsers(ctx, { q: tag, ...input }));
const read = (userId: string, as: Principal = executive()) =>
  asPrincipal(as, (ctx) => readUser(ctx, { userId }));
const needsOf = async (userId: string, as?: Principal) => (await read(userId, as)).needs;

/** The team of each company, so that a caller made here needs none. */
const teamOf = new Map<number, string>();

const inATeam = (entityId: number) => ({
  entityId,
  roleKey: 'tele_caller_cc' as const,
  teamId: teamOf.get(entityId) ?? '',
});

const person = (name: string, entityIds: number[], options: { status?: string } = {}) =>
  createTestUser(entityIds.map(inATeam), { name: `${tag} ${name}`, ...options });

/** An open lead of the person's own in one company, made while they still work. */
async function leadOf(user: TestUser, entityId: number): Promise<string> {
  const owner = await createTestPrincipal('tele_caller_cc', [entityId], { id: user.id });
  const { id } = await withRequestContext(owner, { entityIds: [entityId] }, (context) =>
    runCommand(
      createLead,
      { context, audit, outbox },
      {
        entityId,
        pipelineKey: 'farmer_pumps',
        contact: { name: `${tag} customer`, phone: testPhone() },
        account: { type: 'farm' as const },
      },
    ),
  );
  return id;
}

/** A sign-in on the audit trail, as `recordAuthEvent()` writes it; no actor for an unknown email. */
async function signInRow(
  user: TestUser | null,
  at: Date,
  row: { outcome?: string; detail?: string } = {},
): Promise<void> {
  const { outcome = 'denied', detail = 'locked' } = row;
  const fields = redactAuthEvent('auth.sign_in', { email: 'someone@shakti.test', detail });
  const actor = user?.id ?? null;
  await asMigrator(
    (m) => m`insert into audit_logs (id, actor_principal_id, actor_kind, command, outcome,
                                     error_code, input_json, created_at)
             values (${newId()}, ${actor}, ${actor === null ? null : 'user'}, 'auth.sign_in',
                     ${outcome}, 'ACCOUNT_LOCKED', ${m.json(fields)}, ${at.toISOString()})`,
  );
}
const signedIn = (user: TestUser, at: Date) =>
  asMigrator((m) => m`update users set last_login_at = ${at.toISOString()} where id = ${user.id}`);

let working: TestUser;
let inBoth: TestUser;
let onlyTwo: TestUser;
let invited: TestUser;
let suspended: TestUser;
let suspendedOwner: TestUser;
let gone: TestUser;
let goneOwner: TestUser;

beforeAll(async () => {
  for (const entityId of [1, 2]) teamOf.set(entityId, await createTestTeam(entityId, tag));
  working = await person('a working', [1]);
  inBoth = await createTestUser(
    [
      { entityId: 1, roleKey: 'accounts' },
      { entityId: 2, roleKey: 'store_manager' },
    ],
    { name: `${tag} b both` },
  );
  onlyTwo = await person('c two', [2]);
  invited = await person('d invited', [1], { status: 'invited' });
  suspended = await person('e suspended', [1], { status: 'suspended' });
  suspendedOwner = await person('f suspended owner', [1, 2]);
  gone = await person('g gone', [1], { status: 'offboarded' });
  goneOwner = await person('h gone owner', [1]);

  await leadOf(working, 1);
  await leadOf(suspendedOwner, 1);
  await leadOf(suspendedOwner, 2);
  await leadOf(suspendedOwner, 2);
  const won = await leadOf(suspendedOwner, 1);
  const archived = await leadOf(suspendedOwner, 1);
  await leadOf(goneOwner, 1);
  await asMigrator(async (m) => {
    await m`update opportunities set state = 'won' where id = ${won}`;
    await m`update opportunities set archived_at = now() where id = ${archived}`;
    await m`update users set status = 'suspended' where id = ${suspendedOwner.id}`;
    await m`update users set status = 'offboarded' where id = ${goneOwner.id}`;
  });
});

describe('who may read Admin › People', () => {
  it('refuses every role but the Executive, whatever the read', async () => {
    const roles = [
      'general_manager',
      'accounts',
      'sales_team_lead',
      'tele_caller_cc',
      'agent:chief',
      'system:workers',
    ] as const;
    for (const role of roles) {
      const as = principalFor(role, [1]);
      const refused = { code: 'forbidden' };
      await expect(list({ view: 'needs_you' }, as)).rejects.toMatchObject(refused);
      await expect(count({}, as)).rejects.toMatchObject(refused);
      await expect(read(working.id, as)).rejects.toMatchObject(refused);
    }
  });

  it('refuses a company outside the request as a filter', async () => {
    const wrong = { code: 'forbidden', details: { entityId: 2 } };
    await expect(list({ entityId: 2 }, executive([1]))).rejects.toMatchObject(wrong);
    await expect(count({ entityId: 2 }, executive([1]))).rejects.toMatchObject(wrong);
  });
});

describe('the views and filters', () => {
  const viewed: Record<PeopleView, keyof UserCountsDto> = {
    needs_you: 'needsYou',
    working: 'working',
    invited: 'invited',
    suspended: 'suspended',
    left: 'left',
    all: 'all',
  };

  it('shows each view its people, and everyone when none is asked for', async () => {
    expect(await names({ view: 'needs_you' })).toEqual([
      'd invited',
      'f suspended owner',
      'h gone owner',
    ]);
    expect(await names({ view: 'working' })).toEqual(['a working', 'b both', 'c two']);
    expect(await names({ view: 'invited' })).toEqual(['d invited']);
    expect(await names({ view: 'suspended' })).toEqual(['e suspended', 'f suspended owner']);
    expect(await names({ view: 'left' })).toEqual(['g gone', 'h gone owner']);
    expect(await names()).toHaveLength(8);
    expect(await names({ view: 'all' })).toEqual(await names());
  });

  it('counts what each view lists, under every filter and in every request', async () => {
    const filters = [
      {},
      { entityId: 2 },
      { roleKey: 'accounts' },
      { roleKey: 'tele_caller_cc', entityId: 1 },
      { q: `${tag} f` },
      { q: `${tag} nobody` },
    ];
    for (const as of [executive(), executive([1]), executive([2])]) {
      for (const filter of filters) {
        if (filter.entityId !== undefined && !as.entityIds.includes(filter.entityId)) continue;
        const counts = await count(filter, as);
        for (const [view, key] of Object.entries(viewed)) {
          const listed = await names({ ...filter, view, limit: 100 }, as);
          expect({ filter, view, n: counts[key] }).toEqual({ filter, view, n: listed.length });
        }
      }
    }
    expect(await count()).toEqual({
      needsYou: 3,
      leftSignIns: { people: [], more: false },
      nightClosed: [],
      working: 3,
      invited: 1,
      suspended: 2,
      left: 2,
      all: 8,
    });
  });

  it('takes a company and a role together as that role in that company', async () => {
    expect(await names({ entityId: 2 })).toEqual(['b both', 'c two', 'f suspended owner']);
    expect(await names({ roleKey: 'accounts' })).toEqual(['b both']);
    expect(await names({ roleKey: 'accounts', entityId: 1 })).toEqual(['b both']);
    expect(await names({ roleKey: 'accounts', entityId: 2 })).toEqual([]);
    // Their role in a company that is not viewed finds nobody either.
    expect(await names({ roleKey: 'store_manager' }, executive([1]))).toEqual([]);
  });

  it('finds part of a name or an email in any letter case, and no wildcard', async () => {
    expect(await names({ q: `${tag.toUpperCase()} A` })).toEqual(['a working']);
    expect(await names({ q: working.email.slice(0, -5) })).toEqual(['a working']);
    expect(await names({ q: `${tag}%two` })).toEqual([]);
  });

  it('pages a view through to its end', async () => {
    const first = await list({ view: 'needs_you', limit: 2 });
    expect(first.items.map((p) => p.id)).toEqual([invited.id, suspendedOwner.id]);
    const second = await list({ view: 'needs_you', limit: 2, cursor: first.nextCursor });
    expect(second.items.map((p) => p.id)).toEqual([goneOwner.id]);
    expect(second.nextCursor).toBeNull();
  });
});

describe('one person’s page', () => {
  it('answers someone outside the companies viewed as it answers an unknown id', async () => {
    const answer = async (id: string) =>
      read(id, executive([1])).then(
        () => 'found',
        (e: unknown) => {
          const { code, details } = e as { code: unknown; details: unknown };
          return { code, details };
        },
      );
    const unknown = await answer(newId());
    expect(unknown).toEqual({ code: 'not_found', details: { reason: 'user_missing' } });
    expect(await answer(onlyTwo.id)).toEqual(unknown);
    expect((await read(onlyTwo.id)).user.id).toBe(onlyTwo.id);
  });

  it('shows from one company the role there, and that others are not viewed', async () => {
    const { user } = await read(inBoth.id, executive([1]));
    expect(user.entityRoles.map((r) => r.entityId)).toEqual([1]);
    expect(user.canChangeAccess).toBe(false);
    const whole = await read(inBoth.id, executive([1, 2]));
    expect(whole.user.entityRoles.map((r) => r.entityId)).toEqual([1, 2]);
    expect(whole.user.canChangeAccess).toBe(true);
  });

  it('counts the open leads of someone who works, who needs nothing for it', async () => {
    expect(await read(working.id)).toMatchObject({
      needs: [],
      openLeads: [{ entityId: 1, leads: 1 }],
    });
    expect((await read(onlyTwo.id)).openLeads).toEqual([]);
  });

  it('gives the list and the page the same needs', async () => {
    const { items } = await list();
    for (const row of items) expect(row.needs).toEqual(await needsOf(row.id));
  });
});

describe('suspended or gone, with open leads', () => {
  it('counts the open leads in the companies viewed, and only those', async () => {
    const leads = async (as: Principal) => {
      const { needs, openLeads } = await read(suspendedOwner.id, as);
      return { needs, openLeads };
    };
    expect(await leads(executive())).toEqual({
      needs: [{ kind: 'leaves_open_leads', leads: 3 }],
      openLeads: [
        { entityId: 1, leads: 1 },
        { entityId: 2, leads: 2 },
      ],
    });
    expect(await leads(executive([1]))).toEqual({
      needs: [{ kind: 'leaves_open_leads', leads: 1 }],
      openLeads: [{ entityId: 1, leads: 1 }],
    });
    expect(await needsOf(goneOwner.id)).toEqual([{ kind: 'leaves_open_leads', leads: 1 }]);
  });

  it('names somebody at work whose open leads were left in a company they no longer work in', async () => {
    const moved = await person('i moved', [1, 2]);
    await leadOf(moved, 1);
    await leadOf(moved, 2);
    await leadOf(moved, 2);
    expect(await needsOf(moved.id)).toEqual([]);
    await asMigrator(
      (m) => m`delete from user_entity_roles where user_id = ${moved.id} and entity_id = 2`,
    );
    expect(await needsOf(moved.id)).toEqual([{ kind: 'leaves_open_leads', leads: 2 }]);
    expect(await names({ view: 'needs_you', q: `${tag} i` })).toEqual(['i moved']);
    // The leads of the company they still work in are nobody's concern, seen from there alone.
    expect(await needsOf(moved.id, executive([1]))).toEqual([]);
    await asMigrator((m) => m`update users set status = 'offboarded' where id = ${moved.id}`);
    expect(await needsOf(moved.id)).toEqual([{ kind: 'leaves_open_leads', leads: 3 }]);
    await asMigrator((m) => m`update users set name = 'moved away' where id = ${moved.id}`);
  });

  it('asks nothing for someone suspended or gone who has none', async () => {
    expect(await needsOf(suspended.id)).toEqual([]);
    expect(await needsOf(gone.id)).toEqual([]);
  });

  it('gives no count to an administrator who does not see every lead', async () => {
    for (const as of [without('crm.lead.read'), without('crm.lead.read', 'own')]) {
      expect(await read(suspendedOwner.id, as)).toMatchObject({ needs: [], openLeads: null });
      expect(await names({ view: 'needs_you' }, as)).toEqual(['d invited']);
    }
  });
});

describe('invited and never signed in', () => {
  it('counts from the day of the invitation', async () => {
    const [row] = await asMigrator(
      (m) => m<{ at: Date }[]>`select created_at as at from users where id = ${invited.id}`,
    );
    expect(await needsOf(invited.id)).toEqual([
      { kind: 'never_signed_in', since: row?.at.toISOString() },
    ]);
  });
});

describe('without a team', () => {
  // Names of their own, so that the lists above keep theirs.
  const alike = tag.replace('people', 'no-team');
  const alone = (name: string, roles: Parameters<typeof createTestUser>[0], status = 'active') =>
    createTestUser(roles, { name: `${alike} ${name}`, status });
  const none = (entityId: number, gap: 'sees_own_work' | 'no_target') => ({
    kind: 'needs_team',
    entityId,
    gap,
  });
  /** The people Admin › Teams lists at its head, by the same request. */
  const onTeams = async (userId: string, as: Principal = executive()) =>
    (await asPrincipal(as, (ctx) => teamsScreen(ctx))).withoutTeam
      .filter((row) => row.userId === userId && row.gap !== 'may_do_without')
      .map((row) => none(row.entityId, row.gap as 'no_target'));

  it('names the one company of two where a person needs a team, and why', async () => {
    const lead = await alone('lead', [
      { entityId: 1, roleKey: 'sales_team_lead', teamId: teamOf.get(1) ?? '' },
      { entityId: 2, roleKey: 'sales_team_lead' },
    ]);
    const caller = await alone('caller', [
      { entityId: 1, roleKey: 'tele_caller_cc' },
      { entityId: 2, roleKey: 'tele_caller_cc', teamId: teamOf.get(2) ?? '' },
    ]);
    expect(await needsOf(lead.id)).toEqual([none(2, 'sees_own_work')]);
    expect(await needsOf(caller.id)).toEqual([none(1, 'no_target')]);
    for (const { id } of [lead, caller]) expect(await needsOf(id)).toEqual(await onTeams(id));
    // A gap at a company that is not viewed is not told, and does not make the person need anyone.
    expect(await needsOf(lead.id, executive([1]))).toEqual([]);
    const q = alike;
    expect((await list({ q, view: 'needs_you' })).items.map((p) => p.id)).toEqual([
      caller.id,
      lead.id,
    ]);
    expect(await count({ q })).toMatchObject({ needsYou: 2, working: 2 });
    expect(await count({ q }, executive([1]))).toMatchObject({ needsYou: 1, working: 2 });
  });

  it('names each company where somebody at work in both has no team', async () => {
    const both = await alone('neither', [
      { entityId: 1, roleKey: 'tele_caller_cc' },
      { entityId: 2, roleKey: 'sales_team_lead' },
    ]);
    expect(await needsOf(both.id)).toEqual([none(1, 'no_target'), none(2, 'sees_own_work')]);
    expect((await onTeams(both.id)).toSorted((a, b) => a.entityId - b.entityId)).toEqual(
      await needsOf(both.id),
    );
  });

  it('asks nothing for who may do without, for any other role, or for the suspended and gone', async () => {
    const store = await alone('store', [{ entityId: 1, roleKey: 'store_manager' }]);
    const accounts = await alone('accounts', [{ entityId: 1, roleKey: 'accounts' }]);
    const stopped = await alone(
      'stopped',
      [{ entityId: 1, roleKey: 'tele_caller_cc' }],
      'suspended',
    );
    const left = await alone('left', [{ entityId: 1, roleKey: 'tele_caller_cc' }], 'offboarded');
    for (const { id } of [store, accounts, stopped, left]) expect(await needsOf(id)).toEqual([]);
  });

  it('asks for the team of someone invited beside the first sign-in', async () => {
    const soon = await alone('soon', [{ entityId: 1, roleKey: 'tele_caller_cc' }], 'invited');
    expect((await needsOf(soon.id)).map((n) => n.kind)).toEqual(['never_signed_in', 'needs_team']);
  });
});

describe('refused by the sign-in lock', () => {
  let n = 0;
  const locked = (entityIds: number[] = [1], options = {}) => {
    n += 1;
    // Out of the way of the views above, which read by the tag.
    return createTestUser(entityIds.map(inATeam), {
      name: `aa-refused-${testTag(8)} ${String(n)}`,
      ...options,
    });
  };
  const refusedAt = (at: Date) => [{ kind: 'sign_in_refused', at: at.toISOString() }];

  it('says when the last refusal was, from one address or of the whole account', async () => {
    const pair = await locked();
    await signInRow(pair, ago(30));
    await signInRow(pair, ago(10));
    const last = ago(5);
    await signInRow(pair, last);
    expect(await needsOf(pair.id)).toEqual(refusedAt(last));

    const capped = await locked();
    const at = ago(20);
    await signInRow(capped, at, { detail: 'account_capped' });
    expect(await needsOf(capped.id)).toEqual(refusedAt(at));

    const found = await list({ view: 'needs_you', q: 'refused', limit: 100 });
    expect(found.items.map((p) => p.id)).toEqual(expect.arrayContaining([pair.id, capped.id]));
  });

  it('lets a refusal go after an hour', async () => {
    const user = await locked();
    await signInRow(user, ago(61));
    expect(await needsOf(user.id)).toEqual([]);
    await signInRow(user, ago(59));
    expect(await needsOf(user.id)).toHaveLength(1);
  });

  it('ends at a sign-in, and starts again at a later refusal', async () => {
    const user = await locked();
    await signInRow(user, ago(20));
    await signedIn(user, ago(10));
    expect(await needsOf(user.id)).toEqual([]);
    const again = ago(2);
    await signInRow(user, again);
    expect(await needsOf(user.id)).toEqual(refusedAt(again));
  });

  it('ends when an administrator lets them try again, and starts again at a later refusal', async () => {
    const user = await locked();
    await signInRow(user, ago(5));
    const exec = await createTestPrincipal('executive');
    const denied = await createTestPrincipal('general_manager', [1]);
    const lift = (as: Principal) =>
      asPrincipal(as, (context) =>
        runCommand(clearSignInLock, { context, audit, outbox }, { userId: user.id }),
      );
    await expect(lift(denied)).rejects.toMatchObject({ code: 'forbidden' });
    expect(await needsOf(user.id)).toHaveLength(1);
    await lift(exec);
    expect(await needsOf(user.id)).toEqual([]);
    const later = new Date(Date.now() + 1000);
    await signInRow(user, later);
    expect(await needsOf(user.id)).toEqual(refusedAt(later));
  });

  it('leaves a wrong password, an inactive account and a completed sign-in alone', async () => {
    const user = await locked();
    await signInRow(user, ago(3), { outcome: 'failed', detail: '' });
    await signInRow(user, ago(3), { detail: 'inactive' });
    await signInRow(user, ago(3), { outcome: 'ok', detail: 'complete' });
    expect(await needsOf(user.id)).toEqual([]);
  });

  it('names nobody for a try from an email that is no account', async () => {
    const before = await names({ view: 'needs_you' });
    await signInRow(null, ago(1));
    expect(await names({ view: 'needs_you' })).toEqual(before);
  });

  it('leaves out someone who may not sign in at all', async () => {
    const user = await locked([1], { status: 'suspended' });
    await signInRow(user, ago(3));
    expect(await needsOf(user.id)).toEqual([]);
  });

  it('is told from one company too, though the lock is lifted only from all of theirs', async () => {
    const user = await locked([1, 2]);
    await signInRow(user, ago(3));
    const { needs, user: seen } = await read(user.id, executive([1]));
    expect(needs).toHaveLength(1);
    expect(seen.canChangeAccess).toBe(false);
  });

  it('tells an administrator without the group’s activity log nothing, and refuses nothing', async () => {
    const user = await locked();
    await signInRow(user, ago(3));
    for (const as of [without('audit.read'), without('audit.read', 'entity')]) {
      expect(await needsOf(user.id, as)).toEqual([]);
      const filter = { q: user.email };
      expect((await list({ ...filter, view: 'needs_you' }, as)).items).toEqual([]);
      expect((await count(filter, as)).needsYou).toBe(0);
    }
    expect((await count({ q: user.email })).needsYou).toBe(1);
  });
});

describe('what a company’s papers lack', () => {
  it('is the same from the list of companies as before a quote', async () => {
    const before = await asMigrator(
      (m) => m<{ gstin: string | null }[]>`select gstin from entities where id = 1`,
    );
    const both = () =>
      asPrincipal(executive(), async (ctx) => {
        const out = [];
        for (const company of await listEntities(ctx)) {
          const { missing } = await companyPaperGaps(ctx, company.id);
          out.push({ page: missingPaperDetails(company), quote: missing });
        }
        return out;
      });
    for (const { page, quote } of await both()) expect(page).toEqual(quote);
    try {
      await asMigrator((m) => m`update entities set gstin = null where id = 1`);
      const [first] = await both();
      expect(first?.page).toContain('gstin');
      expect(first?.page).toEqual(first?.quote);
    } finally {
      await asMigrator(
        (m) => m`update entities set gstin = ${before[0]?.gstin ?? null} where id = 1`,
      );
    }
  });
});
