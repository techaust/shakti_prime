import { closeAuthDb } from '@shakti/db/auth';
import { hasGrant, newId, type Principal } from '@shakti/contracts';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  asOutboxPublisher,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  grantsForRole,
  inLetters,
  principalFor,
  roleId,
  runSeeds,
  settleOutbox,
  testPhone,
  testTag,
  whatsappChannel,
  whatsappCustomer,
} from '@shakti/db/testing';
import { createSignInGuard } from '@shakti/domain';
import { createTranslator } from 'next-intl';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../messages/en.json';
import { answerTo, fromPageOf } from './support/from-page';

// Server actions outside a Next.js request (AUDIT M41): the request headers and cookies, the
// redirect and the signed-in caller are stand-ins; the commands and the database are real.
interface RequestState {
  jar: Map<string, string>;
  principal: Principal | undefined;
  session: unknown;
  forgotten: string[];
  /** Makes every cache invalidation fail, as an unreachable key-value store would. */
  forgetFails: boolean;
  headers: Headers;
}

const request = vi.hoisted((): RequestState => ({
  jar: new Map(),
  principal: undefined,
  session: undefined,
  forgotten: [],
  forgetFails: false,
  headers: new Headers(),
}));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(request.headers),
  cookies: () =>
    Promise.resolve({
      get: (name: string) =>
        request.jar.has(name) ? { name, value: request.jar.get(name) } : undefined,
      set: (name: string, value: string) => {
        request.jar.set(name, value);
      },
      delete: (name: string) => {
        request.jar.delete(name);
      },
    }),
}));

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
  notFound: () => {
    throw new Error('not found');
  },
}));

vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: 'paletteFound') =>
    Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace })),
}));

vi.mock('../src/auth/current-principal', () => ({
  ACTIVE_ENTITY_COOKIE: 'entity',
  TWO_FACTOR_PENDING_COOKIE: 'shakti.two_factor',
  currentPrincipal: () => Promise.resolve(request.principal),
  currentPrincipalQuietly: () => Promise.resolve(request.principal),
  currentSession: () => Promise.resolve(request.session),
  forgetPrincipal: (userId: string) => {
    if (request.forgetFails) return Promise.reject(new Error('key-value store unreachable'));
    request.forgotten.push(userId);
    return Promise.resolve();
  },
}));

const { switchEntity } = await import('../src/actions/auth');
const { companyInView, stayInCompany } = await import('../src/actions/company');
const {
  assignOpportunity,
  createLead,
  leadFormOptions,
  listBoardLeads,
  listLeadAssignees,
  listLeads,
  loadAccount360,
  loseOpportunity,
  nurtureOpportunity,
  moveOpportunityStage,
  reopenOpportunity,
  winOpportunity,
} = await import('../src/actions/crm');
const { listEntities, updateEntity } = await import('../src/actions/org');
const {
  listAccountThreads,
  loadThread,
  takeOverThread: takeOver,
} = await import('../src/actions/messaging');
const { listOrders } = await import('../src/actions/orders');
const { listQuotes } = await import('../src/actions/quotes');
const { readCatalogueWrite } = await import('../src/actions/catalogue');
const { searchPalette } = await import('../src/actions/search');
const { saveContrast } = await import('../src/actions/profile');
const { listPriceLists, listPrices, setPrice } = await import('../src/actions/pricing');
const {
  clearSignInLock,
  getRoleGrants,
  inviteUser,
  listAuditLog,
  listAuditPeople,
  listRoles,
  listUserSessions,
  listUsers,
  reactivateUser,
  replayDeadLetter,
  resetTwoFactor,
  revokeSession,
  setRolePermissions,
  setUserRoles,
  suspendUser,
} = await import('../src/actions/admin');
const {
  archiveTeam,
  countOpenLeads,
  createTeam,
  listTeamOptions,
  listTeamPeople,
  loadTeams,
  renameTeam,
} = await import('../src/actions/teams');
const { setCompositeRule, setTaxRate } = await import('../src/actions/tax');
const { saveTheme } = await import('../src/actions/profile');
const { defaultAuthDeps } = await import('../src/auth/deps');
const { auditChanges } = await import('../src/screens/audit');
const { screenAccess, screenTitle } = await import('../src/screens/access');
const { navRequires } = await import('../src/nav');

afterAll(async () => {
  await closeAuthDb();
  await closeOutboxDb();
  await closeDb();
});
beforeEach(() => {
  request.jar.clear();
  request.principal = undefined;
  request.session = undefined;
  request.forgotten.length = 0;
  request.forgetFails = false;
  request.headers = new Headers();
});

/** The data of a result that must have succeeded. */
function ok<T>(result: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!result.ok) throw new Error(`expected success, got ${result.error}`);
  return result.data;
}

/**
 * A mobile number no earlier lead has: the suites never clean the CRM tables, and a new customer
 * with the number of a colleague's customer in the company is refused (0055).
 */
const freshPhone = () => testPhone();

const lead = (entityId: number) => ({
  entityId,
  pipelineKey: 'farmer_pumps',
  contact: { name: 'Action test customer', phone: freshPhone() },
  account: { type: 'farm' },
});

/** Every customer the rows of a list link to opens for the caller, in the row's company. */
async function expectCustomersOpen(rows: readonly { accountId: string; entityId: number }[]) {
  const pages = [];
  for (const { accountId, entityId } of rows) {
    const page = ok(await loadAccount360({ accountId, entityId }));
    expect(page).toMatchObject({ account: { id: accountId }, entityId });
    pages.push(page);
  }
  return pages;
}

describe('server actions (AUDIT M41)', () => {
  it('ask who is calling before reading the input', async () => {
    await expect(createLead({ nonsense: true }, fromPageOf(request.principal))).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'unauthorized',
      }),
    );
  });

  it('narrow the request to the company named in the input', async () => {
    request.principal = await createTestPrincipal('tele_caller_cc', [1]);
    // A page of the first company cannot name the second one, which the person does not hold.
    await expect(createLead(lead(2), fromPageOf(request.principal))).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'company_changed',
      }),
    );
  });

  it('drop the cached principal of a user whose roles change', async () => {
    request.principal = await createTestPrincipal('executive');
    const target = await createTestUser([{ entityId: 1, roleKey: 'accounts' }]);
    ok(
      await setUserRoles(
        {
          userId: target.id,
          entityRoles: [{ entityId: 1, roleKey: 'store_manager' }],
          rolesRead: [{ entityId: 1, roleKey: 'accounts', teamId: null }],
        },
        fromPageOf(request.principal, newId()),
      ),
    );
    expect(request.forgotten).toEqual([target.id]);
  });

  it('the company switcher keeps only a company the user holds', async () => {
    const form = (value: string) => {
      const data = new FormData();
      data.set('entityId', value);
      data.set('drawnFor', 'asha');
      return data;
    };
    await expect(switchEntity(form('2'))).rejects.toThrow('redirect /sign-in');

    request.session = {
      session: { userId: 'asha' },
      access: { entities: [{ entityId: 1 }, { entityId: 2 }] },
    };
    await expect(switchEntity(form('2'))).rejects.toThrow('redirect /home');
    expect(request.jar.get('entity')).toBe('2');
    await expect(switchEntity(form('3'))).rejects.toThrow('redirect /home');
    expect(request.jar.get('entity')).toBe('2');
    await expect(switchEntity(form(''))).rejects.toThrow('redirect /home');
    expect(request.jar.has('entity')).toBe(false);

    // Chosen on a page of somebody who was signed in before, or on one that does not say whose.
    for (const drawnFor of ['birju', undefined]) {
      const data = form('2');
      if (drawnFor === undefined) data.delete('drawnFor');
      else data.set('drawnFor', drawnFor);
      await expect(switchEntity(data)).resolves.toEqual({ error: 'person_changed' });
      expect(request.jar.has('entity')).toBe(false);
    }
  });

  it('a tab asks which company is in view, and brings its own back only if the user holds it', async () => {
    const signedOut = { ok: false, error: 'unauthorized' };
    await expect(companyInView()).resolves.toMatchObject(signedOut);
    await expect(
      stayInCompany({ company: 1 }, fromPageOf(request.principal)),
    ).resolves.toMatchObject(signedOut);
    expect(request.jar.has('entity')).toBe(false);

    request.session = { access: { entities: [{ entityId: 1 }, { entityId: 2 }] } };
    request.principal = await createTestPrincipal('tele_caller_cc', [2]);
    expect(ok(await companyInView())).toEqual({ company: 2 });
    request.principal = await createTestPrincipal('tele_caller_cc', [1, 2]);
    expect(ok(await companyInView())).toEqual({ company: null });

    expect(ok(await stayInCompany({ company: 1 }, fromPageOf(request.principal)))).toEqual({
      company: 1,
    });
    expect(request.jar.get('entity')).toBe('1');
    await expect(stayInCompany({ company: 3 }, fromPageOf(request.principal))).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'forbidden',
      }),
    );
    await expect(
      stayInCompany({ company: '2' }, fromPageOf(request.principal)),
    ).resolves.toMatchObject({
      ok: false,
      error: 'validation_failed',
    });
    expect(request.jar.get('entity')).toBe('1');
    expect(ok(await stayInCompany({ company: null }, fromPageOf(request.principal)))).toEqual({
      company: null,
    });
    expect(request.jar.has('entity')).toBe(false);
  });

  it('a change of roles says what it was chosen from, and is refused over a newer one', async () => {
    request.principal = await createTestPrincipal('executive');
    const target = await createTestUser([{ entityId: 1, roleKey: 'accounts' }]);
    const entityRoles = [{ entityId: 1, roleKey: 'store_manager' }];
    const sent = fromPageOf(request.principal, newId());
    await expect(setUserRoles({ userId: target.id, entityRoles }, sent)).resolves.toMatchObject({
      ok: false,
      error: 'validation_failed',
    });
    await expect(
      setUserRoles({ userId: target.id, entityRoles, rolesRead: [] }, sent),
    ).resolves.toEqual(
      answerTo(request.principal, { ok: false, error: 'user_roles_changed_meanwhile' }),
    );
    expect(request.forgotten).toEqual([]);
  });

  it('the company switcher returns to the screen it was on, and only to a BOS screen', async () => {
    const form = (returnTo: string) => {
      const data = new FormData();
      data.set('entityId', '1');
      data.set('returnTo', returnTo);
      data.set('drawnFor', 'asha');
      return data;
    };
    request.session = {
      session: { userId: 'asha' },
      access: { entities: [{ entityId: 1 }] },
    };
    await expect(switchEntity(form('/leads'))).rejects.toThrow('redirect /leads');
    await expect(switchEntity(form('//evil.example/leads'))).rejects.toThrow('redirect /home');
    await expect(switchEntity(form('/sign-in'))).rejects.toThrow('redirect /home');
  });

  it('the company switcher answers a failure as a form state with a reference, not a throw', async () => {
    // A session whose access cannot be read stands in for a failing session lookup.
    request.session = { access: null };
    const data = new FormData();
    data.set('entityId', '1');
    const state = await switchEntity(data);
    expect(state.error).toBe('internal');
    expect(state.reference).toMatch(/^[0-9A-Z]{6,}$/);
  });

  it('record the caller’s address, browser and request on the audit trail, read back by an Executive', async () => {
    const caller = await createTestPrincipal('tele_caller_cc', [1]);
    request.principal = caller;
    const requestId = `req-${caller.id}`;
    request.headers = new Headers({
      'x-forwarded-for': '198.51.100.23',
      'user-agent': 'Mozilla/5.0 (Linux; Android 14) Chrome/140',
      'x-request-id': requestId,
    });
    const created = ok(await createLead(lead(1), fromPageOf(request.principal)));

    request.principal = await createTestPrincipal('executive');
    const now = Date.now();
    const page = ok(
      await listAuditLog({
        from: new Date(now - 60_000).toISOString(),
        to: new Date(now + 60_000).toISOString(),
        actorPrincipalId: caller.id,
      }),
    );
    expect(page.items).toEqual([
      expect.objectContaining({
        actorName: 'test tele_caller_cc',
        command: 'crm.lead.create',
        outcome: 'ok',
        entityId: 1,
        aggregateId: created.id,
        ip: '198.51.100.23',
        device: 'Mozilla/5.0 (Linux; Android 14) Chrome/140',
        requestId,
      }),
    ]);
  });

  it('record the platform’s request id, never one the caller chose, and no unsafe id', async () => {
    const auditedRequestIds = async (actorPrincipalId: string) => {
      request.principal = await createTestPrincipal('executive');
      const now = Date.now();
      const page = ok(
        await listAuditLog({
          from: new Date(now - 60_000).toISOString(),
          to: new Date(now + 60_000).toISOString(),
          actorPrincipalId,
        }),
      );
      return page.items.map((item) => item.requestId);
    };

    const onAmplify = await createTestPrincipal('tele_caller_cc', [1]);
    request.principal = onAmplify;
    const platformId = `cf-${onAmplify.id}==`;
    request.headers = new Headers({ 'x-amz-cf-id': platformId, 'x-request-id': 'chosen-id' });
    ok(await createLead(lead(1), fromPageOf(request.principal)));
    expect(await auditedRequestIds(onAmplify.id)).toEqual([platformId]);

    const unsafe = await createTestPrincipal('tele_caller_cc', [1]);
    request.principal = unsafe;
    request.headers = new Headers({ 'x-request-id': 'chosen id with spaces' });
    ok(await createLead(lead(1), fromPageOf(request.principal)));
    const [made] = await auditedRequestIds(unsafe.id);
    expect(made).not.toBe('chosen id with spaces');
    expect(made).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('store the events of a change with it and have the publisher deliver them after the commit', async () => {
    // What this file's earlier tests left waiting is settled first, so the nudge after this change
    // reaches its own event whatever the backlog (review L7); the file's setup settles earlier files'.
    await settleOutbox();
    request.principal = await createTestPrincipal('tele_caller_cc', [1]);
    const created = ok(await createLead(lead(1), fromPageOf(request.principal)));
    const [row, ...more] = await asOutboxPublisher(
      (p) => p<
        { type: string; entity_id: number; payload_json: unknown; published_at: Date | null }[]
      >`
        select type, entity_id, payload_json, published_at
          from outbox_events where aggregate_id = ${created.id}`,
    );
    expect(more).toEqual([]);
    expect(row).toMatchObject({
      type: 'crm.lead.created',
      entity_id: 1,
      payload_json: { v: 1, pipelineKey: 'farmer_pumps', sourceCode: null, existingAccount: false },
    });
    // The nudge after the commit ran the publisher in this process and delivered it to Triage.
    expect(row?.published_at).toBeInstanceOf(Date);
  });

  it('act once for a form sent twice with one key, and refuse a key that is not one', async () => {
    request.principal = await createTestPrincipal('tele_caller_cc', [1]);
    const key = crypto.randomUUID();
    const input = lead(1);
    const first = ok(await createLead(input, fromPageOf(request.principal, key)));
    const repeat = ok(await createLead(input, fromPageOf(request.principal, key)));
    expect(repeat.id).toBe(first.id);
    await expect(
      createLead(lead(1), fromPageOf(request.principal, 'not-a-key')),
    ).resolves.toMatchObject({
      ok: false,
      error: 'validation_failed',
    });
  });

  it('reset a lost authenticator app, drop the cached principal and tell the user once', async () => {
    request.principal = await createTestPrincipal('executive');
    const target = await createTestUser([{ entityId: 1, roleKey: 'accounts' }], {
      twoFactorEnabled: true,
      name: 'Meena',
    });
    await asMigrator(
      (m) => m`insert into user_two_factor (id, user_id, secret, backup_codes)
               values (${crypto.randomUUID()}, ${target.id}, 'sealed', 'sealed')`,
    );
    const send = vi.spyOn(defaultAuthDeps().mailer, 'send');
    try {
      const user = ok(await resetTwoFactor({ userId: target.id }, fromPageOf(request.principal)));
      expect(user.twoFactorEnabled).toBe(false);
      expect(request.forgotten).toEqual([target.id]);
      expect(send).toHaveBeenCalledTimes(1);
      const [mail] = send.mock.calls[0] ?? [];
      expect(mail?.to).toBe(target.email);
      expect(mail?.subject).toBe('Your Shakti Prime authenticator app was reset');
      expect(mail?.text).toContain('\n\nMeena, your authenticator app was reset\n\n');

      // Nothing left to reset: the answer is the same and no second email goes out.
      ok(await resetTwoFactor({ userId: target.id }, fromPageOf(request.principal)));
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      send.mockRestore();
    }
  });

  it('keep a reset when the notice email fails', async () => {
    request.principal = await createTestPrincipal('executive');
    const target = await createTestUser([{ entityId: 1, roleKey: 'accounts' }], {
      twoFactorEnabled: true,
    });
    await asMigrator(
      (m) => m`insert into user_two_factor (id, user_id, secret, backup_codes)
               values (${crypto.randomUUID()}, ${target.id}, 'sealed', 'sealed')`,
    );
    const send = vi
      .spyOn(defaultAuthDeps().mailer, 'send')
      .mockRejectedValue(new Error('mail provider down'));
    try {
      const user = ok(await resetTwoFactor({ userId: target.id }, fromPageOf(request.principal)));
      expect(user.twoFactorEnabled).toBe(false);
    } finally {
      send.mockRestore();
    }
  });

  it('tell the user once when two resets race, and once for a form sent twice', async () => {
    request.principal = await createTestPrincipal('executive');
    const enrolled = async () => {
      const target = await createTestUser([{ entityId: 1, roleKey: 'accounts' }], {
        twoFactorEnabled: true,
      });
      await asMigrator(
        (m) => m`insert into user_two_factor (id, user_id, secret, backup_codes)
                 values (${crypto.randomUUID()}, ${target.id}, 'sealed', 'sealed')`,
      );
      return target;
    };
    const send = vi.spyOn(defaultAuthDeps().mailer, 'send');
    try {
      // Two tabs, two keys: the command decides in its own transaction which one removed the app.
      const raced = await enrolled();
      const both = await Promise.all([
        resetTwoFactor({ userId: raced.id }, fromPageOf(request.principal, crypto.randomUUID())),
        resetTwoFactor({ userId: raced.id }, fromPageOf(request.principal, crypto.randomUUID())),
      ]);
      for (const result of both) expect(ok(result).twoFactorEnabled).toBe(false);
      expect(send.mock.calls.filter(([mail]) => mail.to === raced.email)).toHaveLength(1);

      // One form sent twice with one key replays the first answer, and sends no second email.
      const repeated = await enrolled();
      const key = crypto.randomUUID();
      ok(await resetTwoFactor({ userId: repeated.id }, fromPageOf(request.principal, key)));
      ok(await resetTwoFactor({ userId: repeated.id }, fromPageOf(request.principal, key)));
      expect(send.mock.calls.filter(([mail]) => mail.to === repeated.email)).toHaveLength(1);
    } finally {
      send.mockRestore();
    }
  });

  it('keep the audit trail and its people from a role without audit.read', async () => {
    request.principal = await createTestPrincipal('tele_caller_cc', [1]);
    const now = Date.now();
    const window = {
      from: new Date(now - 60_000).toISOString(),
      to: new Date(now + 60_000).toISOString(),
    };
    await expect(listAuditLog(window)).resolves.toEqual(
      answerTo(request.principal, { ok: false, error: 'forbidden' }),
    );
    await expect(listAuditPeople(window)).resolves.toEqual(
      answerTo(request.principal, { ok: false, error: 'forbidden' }),
    );
  });

  it('offer the Activity log the people who acted in the window', async () => {
    const caller = await createTestPrincipal('tele_caller_cc', [1]);
    // A name that sorts first, so the filter's cap of 500 never leaves this caller out.
    const name = `Aa activity person ${inLetters(caller.id.slice(-6))}`;
    await asMigrator(
      (m) => m`update principals set display_name = ${name} where id = ${caller.id}`,
    );
    request.principal = caller;
    ok(await createLead(lead(1), fromPageOf(request.principal)));
    request.principal = await createTestPrincipal('general_manager', [1]);
    const now = Date.now();
    const people = ok(
      await listAuditPeople({
        from: new Date(now - 60_000).toISOString(),
        to: new Date(now + 60_000).toISOString(),
      }),
    );
    expect(people).toContainEqual({ id: caller.id, name });
    await expect(listAuditPeople({ from: 'yesterday', to: 'today' })).resolves.toMatchObject({
      ok: false,
      error: 'validation_failed',
    });
  });
});

describe('command and query actions answer a result, never a thrown error (review 3)', () => {
  it('name the field of an input problem', async () => {
    request.principal = await createTestPrincipal('tele_caller_cc', [1]);
    const bad = { ...lead(1), contact: { name: 'Field check customer', phone: '12' } };
    await expect(createLead(bad, fromPageOf(request.principal))).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'validation_failed',
        field: 'contact.phone',
      }),
    );
  });

  it('create a lead from All companies with the caller team in the chosen company (AUDIT M24)', async () => {
    const team1 = await createTestTeam(1, 'form path team 1');
    const team2 = await createTestTeam(2, 'form path team 2');
    request.principal = await createTestPrincipal('tele_caller_cc', [1, 2], {
      entityTeams: [
        { entityId: 1, teamId: team1 },
        { entityId: 2, teamId: team2 },
      ],
    });
    const created = ok(
      await createLead(lead(2), fromPageOf(request.principal, crypto.randomUUID())),
    );
    expect(created.entityId).toBe(2);
    expect(created.teamId).toBe(team2);
  });

  it('move a lead once for a form sent twice, and answer the machine refusals as sentences', async () => {
    request.principal = await createTestPrincipal('tele_caller_cc', [1]);
    const created = ok(await createLead(lead(1), fromPageOf(request.principal)));
    const pipelineStages = ok(await leadFormOptions()).pipelines.find(
      (p) => p.id === created.pipelineId,
    )?.stages;
    const next = pipelineStages?.find((s) => s.id !== created.stageId && s.kind === 'open');
    if (next === undefined) throw new Error('the pipeline has no second open stage');
    const move = { entityId: 1, opportunityId: created.id, stageId: next.id };
    const key = crypto.randomUUID();
    const first = ok(await moveOpportunityStage(move, fromPageOf(request.principal, key)));
    expect(ok(await moveOpportunityStage(move, fromPageOf(request.principal, key)))).toEqual(first);
    expect(first).toMatchObject({ stageId: next.id, state: 'open' });

    const target = { entityId: 1, opportunityId: created.id };
    await expect(winOpportunity(target, fromPageOf(request.principal))).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'win_needs_order',
      }),
    );
    await expect(reopenOpportunity(target, fromPageOf(request.principal))).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'opportunity_transition_not_allowed',
      }),
    );
    await expect(
      loseOpportunity({ ...target, reasonCode: 'weather' }, fromPageOf(request.principal)),
    ).resolves.toMatchObject({
      ok: false,
      error: 'validation_failed',
      field: 'reasonCode',
    });
    expect(
      ok(
        await loseOpportunity(
          { ...target, reasonCode: 'no_budget' },
          fromPageOf(request.principal),
        ),
      ),
    ).toMatchObject({
      state: 'lost',
    });
  });

  it('send a failed message again for an Executive only, and answer a second try as a sentence', async () => {
    const eventId = newId();
    await asMigrator(
      (m) => m`insert into outbox_events (id, entity_id, type, aggregate_type, aggregate_id,
                                          payload_json, attempts, last_error, dead_lettered_at)
               values (${eventId}, 1, 'admin.user.reactivated', 'test_action_replay', ${newId()},
                       '{"v": 1}'::jsonb, 10, 'http_404', now())`,
    );
    request.principal = await createTestPrincipal('general_manager', [1]);
    await expect(replayDeadLetter({ eventId }, fromPageOf(request.principal))).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'forbidden',
      }),
    );

    request.principal = await createTestPrincipal('executive');
    expect(ok(await replayDeadLetter({ eventId }, fromPageOf(request.principal)))).toEqual({
      eventId,
      requeued: true,
      attempts: 0,
    });
    await expect(replayDeadLetter({ eventId }, fromPageOf(request.principal))).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'not_dead_lettered',
      }),
    );
    await expect(
      replayDeadLetter({ eventId: newId() }, fromPageOf(request.principal)),
    ).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'dead_letter_missing',
      }),
    );
  });

  it('read the leads board of one company and pipeline, and refuse another company', async () => {
    request.principal = await createTestPrincipal('tele_caller_cc', [1]);
    const created = ok(await createLead(lead(1), fromPageOf(request.principal)));
    const board = ok(await listBoardLeads({ entityId: 1, pipelineKey: 'farmer_pumps' }));
    expect(board.items.map((l) => l.id)).toEqual([created.id]);
    expect(board.counts).toEqual([{ stageId: created.stageId, count: 1 }]);
    expect(board.items[0]).toMatchObject({
      customerName: 'Action test customer',
      ownerId: request.principal.id,
      sla: null,
    });
    await expect(listBoardLeads({ entityId: 2, pipelineKey: 'farmer_pumps' })).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'forbidden',
      }),
    );
    await expect(
      listBoardLeads({ entityId: 1, pipelineKey: 'farmer_pumps', states: [] }),
    ).resolves.toMatchObject({ ok: false, error: 'validation_failed', field: 'states' });
    await expect(listBoardLeads({ pipelineKey: 'no_such_pipeline' })).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'lead_pipeline_missing',
      }),
    );
  });

  it('offer the people to hand a lead to, then assign, park and reopen it from the board', async () => {
    request.principal = await createTestPrincipal('tele_caller_cc', [1]);
    await expect(listLeadAssignees({ entityId: 1 })).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'forbidden',
      }),
    );

    const team = await createTestTeam(1, 'board action team');
    // The dialog lists people by name, a bounded number of them; a name that sorts before every
    // earlier run's keeps this person on the list however many people the suites have added.
    const converter = await createTestUser(
      [{ entityId: 1, roleKey: 'tele_caller_lc', teamId: team }],
      { name: `0 ${String(1e13 - Date.now()).padStart(13, '0')} board converter` },
    );
    request.principal = await createTestPrincipal('general_manager', [1]);
    const people = ok(await listLeadAssignees({ entityId: 1 }));
    expect(people.map((p) => p.id)).toContain(converter.id);

    const created = ok(
      await createLead(
        { ...lead(1), contact: { ...lead(1).contact, phone: '9812300011' } },
        fromPageOf(request.principal),
      ),
    );
    const target = { entityId: 1, opportunityId: created.id };
    const assigned = ok(
      await assignOpportunity(
        { ...target, ownerId: converter.id },
        fromPageOf(request.principal, crypto.randomUUID()),
      ),
    );
    expect(assigned).toMatchObject({ ownerId: converter.id, teamId: team });
    const parked = ok(
      await nurtureOpportunity(
        { ...target, reasonCode: 'waiting_for_funds' },
        fromPageOf(request.principal, crypto.randomUUID()),
      ),
    );
    expect(parked.state).toBe('nurture');
    const nurtureBoard = ok(
      await listBoardLeads({ entityId: 1, pipelineKey: 'farmer_pumps', states: ['nurture'] }),
    );
    expect(nurtureBoard.items.find((l) => l.id === created.id)).toMatchObject({
      state: 'nurture',
      ownerId: converter.id,
      ownerName: expect.stringContaining('board converter') as unknown,
    });
    expect(
      ok(await reopenOpportunity(target, fromPageOf(request.principal, crypto.randomUUID()))).state,
    ).toBe('open');
  });

  it('list leads a page at a time, and give the lead form its choices', async () => {
    request.principal = await createTestPrincipal('tele_caller_cc', [3]);
    const a = ok(await createLead(lead(3), fromPageOf(request.principal)));
    const b = ok(await createLead(lead(3), fromPageOf(request.principal)));
    const first = ok(await listLeads({ limit: 1 }));
    expect(first.items.map((l) => l.id)).toEqual([b.id]);
    expect(first.nextCursor).not.toBeNull();
    const second = ok(await listLeads({ limit: 1, cursor: first.nextCursor ?? '' }));
    expect(second.items.map((l) => l.id)).toEqual([a.id]);
    const options = ok(await leadFormOptions());
    expect(options.pipelines.map((p) => p.key)).toContain('farmer_pumps');
    expect(options.sources.length).toBeGreaterThan(0);
  });

  it('list a team lead’s teams from All companies, as the board of each company does', async () => {
    const team1 = await createTestTeam(1, 'list path team 1');
    const team2 = await createTestTeam(2, 'list path team 2');
    const made: string[] = [];
    for (const [entityId, teamId] of [
      [1, team1],
      [2, team2],
    ] as const) {
      request.principal = await createTestPrincipal('tele_caller_cc', [entityId], { teamId });
      made.push(ok(await createLead(lead(entityId), fromPageOf(request.principal))).id);
    }
    request.principal = await createTestPrincipal('sales_team_lead', [1, 2], {
      entityTeams: [
        { entityId: 1, teamId: team1 },
        { entityId: 2, teamId: team2 },
      ],
    });
    const { items } = ok(await listLeads({ limit: 50 }));
    expect(items.map((l) => l.id)).toEqual([...made].reverse());
    // Each lead's name opens its customer, the teammate's as one's own (`customerHref()`).
    await expectCustomersOpen(items.map((l) => ({ ...l, accountId: l.account.id })));
    const boards: string[] = [];
    for (const entityId of [1, 2]) {
      const board = await listBoardLeads({
        entityId,
        pipelineKey: 'farmer_pumps',
        states: ['open'],
      });
      boards.push(...ok(board).items.map((l) => l.id));
    }
    expect(boards).toEqual(made);
  });

  it('list a team lead’s teams’ quotes and orders from All companies too', async () => {
    const teams = [
      { entityId: 1, teamId: await createTestTeam(1, 'sales list team 1') },
      { entityId: 2, teamId: await createTestTeam(2, 'sales list team 2') },
    ];
    const quotes: string[] = [];
    const orders: string[] = [];
    for (const { entityId, teamId } of teams) {
      const caller = await createTestPrincipal('tele_caller_cc', [entityId], { teamId });
      request.principal = caller;
      const { id: leadId } = ok(await createLead(lead(entityId), fromPageOf(request.principal)));
      const [quote, order, priceList] = [newId(), newId(), newId()];
      const no = `ACT/${quote.slice(-8)}`;
      await asMigrator((m) =>
        m.begin(async (tx) => {
          // The suite runs on a database of its own, where no other suite has left a price list.
          await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
            select ${priceList}, (select id from price_tiers limit 1), ${entityId},
                   coalesce(max(version), 9400) + 1, '2090-01-01', now()
              from price_lists`;
          await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                     price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, state,
                     accepted_via, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total,
                     created_by)
            select ${quote}, o.entity_id, ${`${no}/Q`}, '2098-99', o.id, o.account_id,
                   (select id from price_tiers limit 1), ${priceList}, 'none',
                   '08', 'intra', now() + interval '15 days', 'accepted', 'whatsapp_reply', 0, 0, 0, 0,
                   0, 0, 0, ${caller.id}
              from opportunities o where o.id = ${leadId}`;
          await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
                     account_type, tier_id, place_of_supply_state, supply_kind, subtotal, cgst, sgst, igst,
                     tax_total, round_off, grand_total, created_by)
            select ${order}, o.entity_id, ${`${no}/O`}, '2098-99', ${quote}, o.id, o.account_id, 'farm',
                   (select id from price_tiers limit 1), '08', 'intra', 0, 0, 0, 0, 0, 0, 0, ${caller.id}
              from opportunities o where o.id = ${leadId}`;
        }),
      );
      quotes.unshift(quote);
      orders.unshift(order);
    }
    request.principal = await createTestPrincipal('sales_team_lead', [1, 2], {
      entityTeams: teams,
    });
    const quoteRows = ok(await listQuotes({ limit: 50 })).items;
    const orderRows = ok(await listOrders({ limit: 50 })).items;
    expect(quoteRows.map((q) => q.id)).toEqual(quotes);
    expect(orderRows.map((o) => o.id)).toEqual(orders);
    // Each quote and order names its customer, whose page opens and shows it.
    await expectCustomersOpen(quoteRows);
    const pages = await expectCustomersOpen(orderRows);
    expect(pages.map((c) => c.orders.map((o) => o.id))).toEqual(orders.map((id) => [id]));
    expect(pages.map((c) => c.quotes.map((q) => q.id))).toEqual(quotes.map((id) => [id]));
  });

  it('open a customer’s page and chats in the company named, for a team lead under All companies', async () => {
    const customers = [await whatsappCustomer(1), await whatsappCustomer(2)];
    const [one, two] = customers;
    if (one === undefined || two === undefined) throw new Error('two customers were made');
    const threads: string[] = [];
    for (const c of customers) {
      const { channelId } = await whatsappChannel(c.entityId);
      const thread = newId();
      threads.push(thread);
      await asMigrator(
        (m) => m`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id,
                   contact_phone_id, opportunity_id, last_inbound_at, needs_reply, created_by)
          values (${thread}, ${c.entityId}, ${channelId}, ${c.waId}, ${c.accountId}, ${c.phoneId},
                  ${c.opportunityId}, now(), true, ${c.owner.id})`,
      );
    }
    // The first customer is with the second company too, looked after by another team there.
    const other = await whatsappCustomer(2);
    await asMigrator(
      (
        m,
      ) => m`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${one.accountId}, 2, ${other.owner.id}, ${other.teamId}, ${other.owner.id})`,
    );
    const open = (c: { accountId: string }, entityId?: number) =>
      loadAccount360({ accountId: c.accountId, ...(entityId === undefined ? {} : { entityId }) });

    request.principal = await createTestPrincipal('sales_team_lead', [1, 2], {
      entityTeams: customers.map(({ entityId, teamId }) => ({ entityId, teamId })),
    });
    await expectCustomersOpen(customers);
    for (const [i, c] of customers.entries()) {
      const chats = ok(await listAccountThreads({ entityId: c.entityId, accountId: c.accountId }));
      expect(chats.map((t) => t.id)).toEqual([threads[i]]);
      const thread = { entityId: c.entityId, threadId: threads[i] };
      expect(ok(await loadThread(thread)).canSend).toBe(true);
      // The chat's buttons act where it was read.
      expect(
        ok(await takeOver({ ...thread, reason: 'request' }, fromPageOf(request.principal))),
      ).toMatchObject({
        id: threads[i],
      });
    }
    // Nothing more than the lists show: another team's customer, the first customer where another
    // team looks after them, and a company the person does not work for.
    const missing = { ok: false, error: 'account_missing' };
    await expect(open(other, 2)).resolves.toMatchObject(missing);
    await expect(open(one, 2)).resolves.toMatchObject(missing);
    await expect(open(one, 3)).resolves.toMatchObject(missing);

    // Everyone else keeps the one wide read, with the customer's other companies.
    request.principal = await createTestPrincipal('general_manager', [1, 2]);
    expect(ok(await open(one, 1))).toMatchObject({ entityId: 1, otherEntityIds: [2] });
    expect(ok(await open(one, 2))).toMatchObject({ entityId: 2, otherEntityIds: [1] });
    await expect(open(one, 3)).resolves.toMatchObject(missing);
  });

  it('says who may change the catalogue: the caller now, under All companies, or an Executive', async () => {
    const all = (
      await asMigrator(
        (m) => m<{ id: number }[]>`select id from entities where archived_at is null order by id`,
      )
    ).map((e) => e.id);
    const answer = async (
      roleKey: 'inventory_manager' | 'accounts',
      held: number[],
      viewed: number[],
    ) => {
      request.principal = await createTestPrincipal(roleKey, viewed);
      request.session = {
        access: {
          entities: held.map((entityId) => ({
            entityId,
            entityName: String(entityId),
            roleKey,
            teamId: null,
            grants: grantsForRole(roleKey),
          })),
        },
      };
      return ok(await readCatalogueWrite());
    };
    await expect(answer('inventory_manager', all, all)).resolves.toBe('now');
    await expect(answer('inventory_manager', all, [1])).resolves.toBe('all_companies');
    // A person of one company, or of some, has no choice that would help.
    await expect(answer('inventory_manager', [1], [1])).resolves.toBe('executive');
    await expect(answer('inventory_manager', [1, 2], [1, 2])).resolves.toBe('executive');
    await expect(answer('accounts', all, [1])).resolves.toBe('none');
    request.session = undefined;
  });

  it('save the contrast on the caller profile once per key and drop the cached principal', async () => {
    await expect(
      saveContrast({ contrast: 'high' }, fromPageOf(request.principal)),
    ).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'unauthorized',
      }),
    );
    const user = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }]);
    request.principal = principalFor('field_engineer', [1], { id: user.id });
    const key = crypto.randomUUID();
    expect(
      ok(await saveContrast({ contrast: 'high' }, fromPageOf(request.principal, key))),
    ).toEqual({ contrast: 'high' });
    expect(
      ok(await saveContrast({ contrast: 'high' }, fromPageOf(request.principal, key))),
    ).toEqual({ contrast: 'high' });
    expect(request.forgotten).toContain(user.id);
    const [row] = await asMigrator(
      (m) => m<{ contrast: string }[]>`select contrast from users where id = ${user.id}`,
    );
    expect(row?.contrast).toBe('high');
    const [audit] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from audit_logs
        where actor_principal_id = ${user.id} and command = 'profile.contrast.set' and outcome = 'ok'`,
    );
    expect(audit?.n).toBe(1);
    await expect(
      saveContrast({ contrast: 'maximum' }, fromPageOf(request.principal)),
    ).resolves.toMatchObject({
      ok: false,
      field: 'contrast',
    });
    expect(
      ok(
        await saveContrast(
          { contrast: 'standard' },
          fromPageOf(request.principal, crypto.randomUUID()),
        ),
      ),
    ).toEqual({
      contrast: 'standard',
    });
  });

  it('search the palette for customers and quotes and, for an Executive only, team members', async () => {
    // Long and random: the search also matches by spelling, and short tags that share the
    // "palette" start would resemble the ones earlier runs left behind.
    const tag = `palette${testTag(24)}`;
    request.principal = await createTestPrincipal('tele_caller_cc', [3]);
    const created = ok(
      await createLead(
        { ...lead(3), contact: { name: `Kamla ${tag}`, phone: freshPhone() } },
        fromPageOf(request.principal),
      ),
    );
    const { found, words } = ok(await searchPalette({ q: `kamla ${tag}` }));
    // The lead is found as its customer, whose page lists it.
    expect(found.customers.map((c) => c.id)).toEqual([created.account.id]);
    expect(words[`customer-${created.account.id}`]).toEqual({
      label: `Kamla ${tag}`,
      hint: expect.stringMatching(/^Customer/) as string,
    });
    expect(found.people).toEqual([]);
    await expect(searchPalette({ q: 'k' })).resolves.toMatchObject({ ok: false, field: 'q' });

    request.principal = await createTestPrincipal('executive');
    const person = await createTestUser([{ entityId: 1, roleKey: 'accounts' }], {
      name: `Kamla ${tag} staff`,
    });
    const forExecutive = ok(await searchPalette({ q: tag })).found;
    expect(forExecutive.people.map((p) => p.id)).toEqual([person.id]);
    expect(forExecutive.customers.map((c) => c.id)).toContain(created.account.id);

    // Quotes and orders are found by their number for whoever reads leads; nobody's number holds the tag.
    expect(forExecutive.quotes).toEqual([]);
    expect(forExecutive.orders).toEqual([]);
    // H4: serials by their last characters, for whoever opens the serial page; none ends so.
    expect(forExecutive.serials).toEqual([]);

    request.principal = await createTestPrincipal('hr_admin', [1]);
    expect(ok(await searchPalette({ q: tag })).found).toEqual({
      customers: [],
      quotes: [],
      orders: [],
      projects: [],
      dispatches: [],
      purchaseOrders: [],
      vendors: [],
      serials: [],
      people: [],
    });
  });

  it('search the palette with All companies chosen: a Sales Team Lead finds their teams’ customers', async () => {
    const tag = `teams${testTag(24)}`;
    const made: string[] = [];
    const entityTeams: { entityId: number; teamId: string }[] = [];
    for (const entityId of [1, 2]) {
      const teamId = await createTestTeam(entityId, tag);
      entityTeams.push({ entityId, teamId });
      request.principal = await createTestPrincipal('tele_caller_cc', [entityId], { teamId });
      const input = { ...lead(entityId), contact: { name: `Veer ${tag}`, phone: freshPhone() } };
      made.push(ok(await createLead(input, fromPageOf(request.principal))).account.id);
    }
    const ids = async () =>
      ok(await searchPalette({ q: tag }))
        .found.customers.map((c) => c.id)
        .sort();
    request.principal = await createTestPrincipal('sales_team_lead', [1, 2], { entityTeams });
    expect(await ids()).toEqual([...made].sort());
    // Another team's lead of the same companies finds neither.
    const others = await Promise.all(
      [1, 2].map(async (entityId) => ({
        entityId,
        teamId: await createTestTeam(entityId, 'other'),
      })),
    );
    request.principal = await createTestPrincipal('sales_team_lead', [1, 2], {
      entityTeams: others,
    });
    expect(await ids()).toEqual([]);
  });

  it('search the palette for a stock reader: serials, customers and orders of their company, no quotes or people of that name', async () => {
    // H4: `searchReach()` opens the palette's search to every holder of `inventory.stock.read` for
    // a company; of them only the Inventory Manager reads no leads. It finds serials and, with
    // `crm.account.read`, every customer of the company and orders by number, the rows `/customers`
    // and `/orders` already show; quotes and team members stay behind their own grants.
    const tag = `IHPAL${testTag(12)}`.toUpperCase();
    const im = await createTestPrincipal('inventory_manager', [1]);
    const person = await createTestUser([{ entityId: 1, roleKey: 'store_manager' }], {
      name: `Person ${tag}`,
    });
    expect(hasGrant(im.permissions, 'crm.lead.read', 'own')).toBe(false);
    expect(hasGrant(im.permissions, 'crm.account.read', 'own')).toBe(true);
    expect(hasGrant(im.permissions, 'admin.users.write', 'all')).toBe(false);
    const [item, serial, customer] = [newId(), newId(), newId()];
    await asMigrator(async (m) => {
      await m`insert into accounts (id, type, name, created_by)
              values (${customer}, 'farm', ${`Customer ${tag}`}, ${im.id})`;
      await m`insert into account_entities (id, account_id, entity_id, created_by)
              values (${newId()}, ${customer}, 1, ${im.id})`;
      await m`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_active)
              values (${item}, ${tag}, ${`Palette pump ${tag}`}, 'pump', '8413', 'nos', true, false)`;
      await m`insert into serials (id, entity_id, item_id, serial_no, state, created_by)
              values (${serial}, 1, ${item}, ${`SN-${tag}`}, 'scrapped', ${im.id})`;
    });
    try {
      request.principal = im;
      const found = async () => {
        const f = ok(await searchPalette({ q: tag })).found;
        return {
          serials: f.serials.map((x) => x.id),
          customers: f.customers.map((x) => x.id),
          quotes: f.quotes.length,
          orders: f.orders.length,
          people: f.people.map((x) => x.id),
        };
      };
      const none = { serials: [], customers: [], quotes: 0, orders: 0, people: [] };
      expect(await found()).toEqual({ ...none, serials: [serial], customers: [customer] });
      // Nobody in another company finds them, nor does whoever reads neither customers nor stock.
      request.principal = await createTestPrincipal('inventory_manager', [2]);
      expect(await found()).toEqual(none);
      request.principal = await createTestPrincipal('hr_admin', [1]);
      expect(await found()).toEqual(none);
      // The person of that name is there to be found, by whoever keeps the team members.
      request.principal = await createTestPrincipal('executive', [1]);
      expect((await found()).people).toEqual([person.id]);
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`delete from serials where id = ${serial}`;
          await tx`delete from items where id = ${item}`;
          await tx`delete from account_entities where account_id = ${customer}`;
          await tx`delete from accounts where id = ${customer}`;
        }),
      );
    }
  });

  it('list team members and their sign-ins for an Executive only', async () => {
    request.principal = await createTestPrincipal('general_manager', [1]);
    await expect(listUsers({})).resolves.toEqual(
      answerTo(request.principal, { ok: false, error: 'forbidden' }),
    );

    request.principal = await createTestPrincipal('executive');
    const target = await createTestUser([{ entityId: 1, roleKey: 'accounts' }]);
    const session = newId();
    await asMigrator(
      (m) => m`insert into sessions (id, user_id, token, expires_at)
               values (${session}, ${target.id}, ${`t-${session}`}, now() + interval '1 day')`,
    );
    const page = ok(await listUsers({ limit: 5 }));
    expect(page.items.length).toBeGreaterThan(0);
    const sessions = ok(await listUserSessions({ userId: target.id }));
    expect(sessions.map((s) => s.id)).toEqual([session]);

    const revoked = ok(
      await revokeSession(
        { sessionId: session },
        fromPageOf(request.principal, crypto.randomUUID()),
      ),
    );
    expect(revoked.revokedSessionIds).toEqual([session]);
    await expect(
      revokeSession({ sessionId: session }, fromPageOf(request.principal)),
    ).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'session_missing',
      }),
    );
  });

  it('suspend and reactivate a person, and lift a sign-in lock', async () => {
    const exec = await createTestPrincipal('executive');
    request.principal = exec;
    const target = await createTestUser([{ entityId: 1, roleKey: 'store_manager' }]);
    const suspended = ok(
      await suspendUser({ userId: target.id }, fromPageOf(request.principal, crypto.randomUUID())),
    );
    expect(suspended.status).toBe('suspended');
    const back = ok(
      await reactivateUser(
        { userId: target.id },
        fromPageOf(request.principal, crypto.randomUUID()),
      ),
    );
    expect(back.status).toBe('active');
    // Lock the account the way failed sign-ins do, then lift it through the command.
    const guard = createSignInGuard(defaultAuthDeps().keyValue);
    for (let i = 0; i < 5; i += 1) await (await guard.take(target.email, '10.0.9.1')).failed();
    await expect(guard.take(target.email, '10.0.9.1')).rejects.toBeDefined();
    const key = crypto.randomUUID();
    await expect(
      clearSignInLock({ userId: target.id }, fromPageOf(request.principal, key)),
    ).resolves.toEqual(
      answerTo(request.principal, {
        ok: true,
        data: null,
      }),
    );
    await expect(guard.take(target.email, '10.0.9.1')).resolves.toBeDefined();
    // A repeat with the same key is answered from the first call and records nothing more.
    await expect(
      clearSignInLock({ userId: target.id }, fromPageOf(request.principal, key)),
    ).resolves.toEqual(
      answerTo(request.principal, {
        ok: true,
        data: null,
      }),
    );
    const recorded = await asMigrator(
      (m) => m<{ actor: string; entity: number | null }[]>`
        select actor_principal_id as actor, entity_id as entity from audit_logs
         where aggregate_id = ${target.id} and command = 'admin.user.lock.clear'`,
    );
    expect(recorded).toEqual([{ actor: exec.id, entity: null }]);
    await expect(
      clearSignInLock({ userId: exec.id }, fromPageOf(request.principal, crypto.randomUUID())),
    ).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'self_lock_clear',
      }),
    );
    request.principal = await createTestPrincipal('general_manager', [1]);
    await expect(
      clearSignInLock({ userId: target.id }, fromPageOf(request.principal, crypto.randomUUID())),
    ).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'forbidden',
      }),
    );
  });

  it('invite a person, and refuse the email of someone already active', async () => {
    request.principal = await createTestPrincipal('executive');
    const email = `invite-${testTag(8)}@shakti.test`;
    const invite = {
      email,
      displayName: 'Invited colleague',
      entityRoles: [{ entityId: 1, roleKey: 'accounts' }],
    };
    const [inviter] = await asMigrator(
      (m) =>
        m<
          { name: string }[]
        >`select display_name as name from principals where id = ${request.principal?.id ?? ''}`,
    );
    const [company] = await asMigrator(
      (m) => m<{ brand_name: string }[]>`select brand_name from entities where id = 1`,
    );
    const send = vi.spyOn(defaultAuthDeps().mailer, 'send');
    try {
      const invited = ok(
        await inviteUser(invite, fromPageOf(request.principal, crypto.randomUUID())),
      );
      expect(invited).toMatchObject({ email, status: 'invited' });
      // The mail says who invited the person, for which company and as what, and only theirs.
      const mail = send.mock.calls[0]?.[0];
      expect(mail?.to).toBe(email);
      expect(mail?.subject).toBe(`${inviter?.name ?? ''} invited you to Shakti Prime`);
      expect(mail?.text).toContain(
        `the daily work of ${company?.brand_name ?? ''}.\n\nYour role is Accounts.\n\nChoose your password:\n`,
      );
    } finally {
      send.mockRestore();
    }
    const active = await createTestUser([{ entityId: 1, roleKey: 'accounts' }]);
    await expect(
      inviteUser({ ...invite, email: active.email }, fromPageOf(request.principal)),
    ).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'invite_email_taken',
      }),
    );
  });

  it('make, rename and archive a team, and say how many people keep one from its archive', async () => {
    const wanted = { entityId: 1, name: `Team ${testTag(8)}` };
    request.principal = await createTestPrincipal('general_manager', [1]);
    const refused = answerTo(request.principal, { ok: false, error: 'forbidden' });
    await expect(
      createTeam(wanted, fromPageOf(request.principal, crypto.randomUUID())),
    ).resolves.toEqual(refused);
    await expect(loadTeams()).resolves.toEqual(refused);
    await expect(listTeamOptions()).resolves.toEqual(refused);
    await expect(listTeamPeople({ teamId: newId() })).resolves.toEqual(refused);
    await expect(countOpenLeads({ userId: newId() })).resolves.toEqual(refused);

    request.principal = await createTestPrincipal('executive');
    const team = ok(await createTeam(wanted, fromPageOf(request.principal, crypto.randomUUID())));
    await expect(
      createTeam(
        { ...wanted, name: wanted.name.toUpperCase() },
        fromPageOf(request.principal, crypto.randomUUID()),
      ),
    ).resolves.toEqual(answerTo(request.principal, { ok: false, error: 'team_name_taken' }));
    const renamed = ok(
      await renameTeam(
        { teamId: team.id, name: `${wanted.name} new` },
        fromPageOf(request.principal, crypto.randomUUID()),
      ),
    );
    expect(renamed.name).toBe(`${wanted.name} new`);

    const member = await createTestUser([
      { entityId: 1, roleKey: 'tele_caller_cc', teamId: team.id },
    ]);
    expect(ok(await loadTeams()).teams.find((t) => t.id === team.id)).toMatchObject({ people: 1 });
    expect(ok(await listTeamOptions()).teams.map((t) => t.id)).toContain(team.id);
    const inIt = ok(await listTeamPeople({ teamId: team.id }));
    expect(inIt.people.map((p) => p.userId)).toEqual([member.id]);
    expect(inIt.leadsLeft).toEqual([]);
    expect(ok(await countOpenLeads({ userId: member.id }))).toEqual([]);
    await expect(
      archiveTeam({ teamId: team.id }, fromPageOf(request.principal, crypto.randomUUID())),
    ).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'team_has_people',
        count: 1,
      }),
    );

    const roles = [{ entityId: 1, roleKey: 'tele_caller_cc', teamId: null }];
    ok(
      await setUserRoles(
        {
          userId: member.id,
          entityRoles: roles,
          rolesRead: [{ entityId: 1, roleKey: 'tele_caller_cc', teamId: team.id }],
        },
        fromPageOf(request.principal, newId()),
      ),
    );
    // The Activity log says, from the command's own row, which team they left.
    const [row] = await asMigrator(
      (m) => m<{ before: unknown; after: unknown }[]>`
        select before_json as before, after_json as after from audit_logs
         where command = 'admin.user.role.set' and aggregate_id = ${member.id}`,
    );
    expect(
      auditChanges(row?.before, row?.after, 'user').find((c) => c.field === 'entityRoles'),
    ).toMatchObject({
      before: {
        roles: [{ entityId: 1, roleKey: 'tele_caller_cc', team: `${wanted.name} new` }],
      },
      after: { roles: [{ entityId: 1, roleKey: 'tele_caller_cc', team: null }] },
    });
    const archived = ok(
      await archiveTeam({ teamId: team.id }, fromPageOf(request.principal, crypto.randomUUID())),
    );
    expect(archived.archivedAt).not.toBeNull();
  });

  it('read companies and refuse a company change to someone without the permission', async () => {
    request.principal = await createTestPrincipal('tele_caller_cc', [1]);
    const companies = ok(await listEntities());
    expect(companies.map((c) => c.id)).toEqual([1]);
    await expect(
      updateEntity({ entityId: 1, brandName: 'Unchanged name' }, fromPageOf(request.principal)),
    ).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'forbidden',
      }),
    );
    request.principal = await createTestPrincipal('executive');
    await expect(
      updateEntity({ entityId: 1, upiId: 'not a upi' }, fromPageOf(request.principal)),
    ).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'validation_failed',
        field: 'upiId',
      }),
    );
    // Entity 1 is registered in state 08: a GSTIN of another state is named under the GSTIN.
    await expect(
      updateEntity(
        { entityId: 1, gstin: '27ABCDE1234F1Z5' },
        fromPageOf(request.principal, crypto.randomUUID()),
      ),
    ).resolves.toEqual(
      answerTo(request.principal, { ok: false, error: 'gstin_state_mismatch', field: 'gstin' }),
    );
    await expect(
      updateEntity({ entityId: 1, pin: '12345' }, fromPageOf(request.principal)),
    ).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'validation_failed',
        field: 'pin',
      }),
    );
  });

  it('read price lists and prices, and keep price changes to an Executive', async () => {
    request.principal = await createTestPrincipal('tele_caller_cc', [1]);
    const lists = ok(await listPriceLists());
    const list = lists[0];
    if (list !== undefined) {
      const page = ok(await listPrices({ priceListId: list.id, limit: 2 }));
      expect(page.items.length).toBeLessThanOrEqual(2);
      for (const row of page.items) expect(row).not.toHaveProperty('cost');
      if (page.nextCursor !== null) {
        const next = ok(await listPrices({ priceListId: list.id, cursor: page.nextCursor }));
        const seen = new Set(page.items.map((r) => r.itemId));
        for (const row of next.items) expect(seen.has(row.itemId)).toBe(false);
      }
      const item = page.items[0];
      if (item !== undefined) {
        await expect(
          setPrice(
            { priceListId: list.id, itemId: item.itemId, price: '100.00' },
            fromPageOf(request.principal),
          ),
        ).resolves.toEqual(answerTo(request.principal, { ok: false, error: 'forbidden' }));
      }
    }
    await expect(listPrices({ priceListId: 'nope' })).resolves.toMatchObject({
      ok: false,
      error: 'validation_failed',
    });
  });
});

describe('tax and appearance actions answer a result, never a thrown error', () => {
  // Tax rows are shared by every company and the suites never clean shared tables, so each rate
  // has an HSN code of its own and each split a closed period far from any real one; both are
  // removed afterwards, as in the domain tax suite.
  const created = { rates: [] as string[], rules: [] as string[] };
  afterAll(async () => {
    await asMigrator(async (m) => {
      await m`delete from tax_rates where id = any(${created.rates}::uuid[])`;
      await m`delete from composite_supply_rules where id = any(${created.rules}::uuid[])`;
    });
  });
  const hsn = () => String(10_000_000 + Math.floor(Math.random() * 89_999_999));
  const farDay = (() => {
    const start = Date.UTC(3000 + Math.floor(Math.random() * 5000), 0, 1);
    return (days: number) => new Date(start + days * 86_400_000).toISOString().slice(0, 10);
  })();

  it('setTaxRate records a rate for Accounts and refuses anyone else', async () => {
    request.principal = await createTestPrincipal('accounts');
    const code = hsn();
    const rate = ok(
      await setTaxRate(
        { hsn: code, ratePct: '12.00', effectiveFrom: farDay(0) },
        fromPageOf(request.principal, newId()),
      ),
    );
    created.rates.push(rate.id);
    expect(rate).toMatchObject({ hsn: code, ratePct: '12.00', effectiveTo: null });
    await expect(
      setTaxRate(
        { hsn: code, itemId: newId(), ratePct: '12.00', effectiveFrom: farDay(1) },
        fromPageOf(request.principal),
      ),
    ).resolves.toMatchObject({ ok: false, error: 'validation_failed' });

    // Rates price every company, so Accounts acting for one company is told to switch (0048).
    request.principal = await createTestPrincipal('accounts', [1]);
    await expect(
      setTaxRate(
        { hsn: hsn(), ratePct: '18.00', effectiveFrom: farDay(2) },
        fromPageOf(request.principal),
      ),
    ).resolves.toEqual(answerTo(request.principal, { ok: false, error: 'tax_group_scope' }));

    request.principal = await createTestPrincipal('general_manager', [1]);
    await expect(
      setTaxRate(
        { hsn: hsn(), ratePct: '18.00', effectiveFrom: farDay(2) },
        fromPageOf(request.principal),
      ),
    ).resolves.toEqual(answerTo(request.principal, { ok: false, error: 'forbidden' }));
    request.principal = undefined;
    await expect(
      setTaxRate(
        { hsn: hsn(), ratePct: '18.00', effectiveFrom: farDay(2) },
        fromPageOf(request.principal),
      ),
    ).resolves.toEqual(answerTo(request.principal, { ok: false, error: 'unauthorized' }));
  });

  it('setCompositeRule records a split for Accounts and refuses shares that miss 100', async () => {
    request.principal = await createTestPrincipal('accounts');
    const split = {
      segment: 'dealer_wholesale',
      goodsSharePct: '70.00',
      servicesSharePct: '30.00',
      goodsRatePct: '5.00',
      servicesRatePct: '18.00',
    };
    const rule = ok(
      await setCompositeRule(
        { ...split, effectiveFrom: farDay(10), effectiveTo: farDay(20) },
        fromPageOf(request.principal, newId()),
      ),
    );
    created.rules.push(rule.id);
    expect(rule).toMatchObject({ goodsSharePct: '70.00', effectiveTo: farDay(20) });
    await expect(
      setCompositeRule(
        { ...split, servicesSharePct: '20.00', effectiveFrom: farDay(30) },
        fromPageOf(request.principal),
      ),
    ).resolves.toMatchObject({ ok: false, error: 'validation_failed' });

    request.principal = await createTestPrincipal('general_manager', [1]);
    await expect(
      setCompositeRule(
        { ...split, effectiveFrom: farDay(40), effectiveTo: farDay(50) },
        fromPageOf(request.principal),
      ),
    ).resolves.toEqual(answerTo(request.principal, { ok: false, error: 'forbidden' }));
  });

  it('saveTheme keeps the choice on the profile once per key and drops the cached principal', async () => {
    // The theme is saved on the caller's own user row, so the caller is a real user.
    const user = await createTestUser([{ entityId: 1, roleKey: 'tele_caller_cc' }]);
    const caller = principalFor('tele_caller_cc', [1], { id: user.id });
    request.principal = caller;
    const key = newId();
    await expect(saveTheme({ theme: 'dark' }, fromPageOf(request.principal, key))).resolves.toEqual(
      answerTo(request.principal, {
        ok: true,
        data: { theme: 'dark' },
      }),
    );
    // The same change delivered again is answered from the key, not saved twice.
    await expect(saveTheme({ theme: 'dark' }, fromPageOf(request.principal, key))).resolves.toEqual(
      answerTo(request.principal, {
        ok: true,
        data: { theme: 'dark' },
      }),
    );
    expect(request.forgotten).toContain(caller.id);
    await expect(
      saveTheme({ theme: 'sepia' }, fromPageOf(request.principal)),
    ).resolves.toMatchObject({
      ok: false,
      error: 'validation_failed',
    });
    request.principal = undefined;
    await expect(saveTheme({ theme: 'light' }, fromPageOf(request.principal))).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'unauthorized',
      }),
    );
  });
});

describe('screen guards match the menu', () => {
  const session = (principal: Principal) => ({ principal, access: { entities: [] } });

  it('a tele-caller opening Settings › Companies by its address gets the not-found screen', async () => {
    request.session = session(await createTestPrincipal('tele_caller_cc', [1]));
    await expect(screenAccess(navRequires('settings-companies'))).rejects.toThrow('not found');
  });

  it('the browser tab names Settings › Companies only for a caller who may open it', async () => {
    request.session = session(await createTestPrincipal('tele_caller_cc', [1]));
    await expect(screenTitle(navRequires('settings-companies'), 'Companies')).resolves.toEqual({});
    request.session = session(await createTestPrincipal('executive'));
    await expect(screenTitle(navRequires('settings-companies'), 'Companies')).resolves.toEqual({
      title: 'Companies',
    });
  });

  it('an Executive opens Settings › Companies', async () => {
    const executive = await createTestPrincipal('executive');
    request.session = session(executive);
    await expect(screenAccess(navRequires('settings-companies'))).resolves.toMatchObject({
      principal: { id: executive.id },
    });
  });

  it('New lead needs the customer write grant as well as the lead write grant', async () => {
    const caller = await createTestPrincipal('tele_caller_cc', [1]);
    request.session = session({
      ...caller,
      permissions: caller.permissions.filter((g) => g.key !== 'crm.account.write'),
    });
    await expect(screenAccess(navRequires('leads-new'))).rejects.toThrow('not found');
    request.session = session(caller);
    await expect(screenAccess(navRequires('leads-new'))).resolves.toBeDefined();
  });

  it('sends a caller with no session to sign in', async () => {
    await expect(screenAccess(navRequires('home'))).rejects.toThrow('redirect /sign-in');
  });
});

describe('Admin › Roles actions (docs/03-roadmap-appendix/phase1.md §6.2)', () => {
  const addSession = async (userId: string): Promise<string> => {
    const id = newId();
    await asMigrator(
      (m) => m`insert into sessions (id, user_id, token, expires_at)
        values (${id}, ${userId}, ${`tok-${id}`}, now() + interval '12 hours')`,
    );
    return id;
  };
  const revokedReason = async (id: string): Promise<string | null> => {
    const [row] = await asMigrator(
      (m) =>
        m<
          { reason: string | null }[]
        >`select revoked_reason as reason from sessions where id = ${id}`,
    );
    return row?.reason ?? null;
  };
  const seeded = grantsForRole('field_engineer').map((g) => ({
    permission: g.key,
    scope: g.scope,
  }));

  it('are refused for a General Manager and name the screens only to an Executive', async () => {
    request.principal = await createTestPrincipal('general_manager');
    await expect(listRoles()).resolves.toEqual(
      answerTo(request.principal, { ok: false, error: 'forbidden' }),
    );
    await expect(getRoleGrants({ roleKey: 'accounts' })).resolves.toEqual(
      answerTo(request.principal, {
        ok: false,
        error: 'forbidden',
      }),
    );
    await expect(
      setRolePermissions(
        {
          roleKey: 'field_engineer',
          grants: seeded,
          expectedVersion: '0'.repeat(64),
        },
        fromPageOf(request.principal),
      ),
    ).resolves.toEqual(answerTo(request.principal, { ok: false, error: 'forbidden' }));
    request.session = { principal: request.principal, access: { entities: [] } };
    await expect(screenAccess(navRequires('admin-roles'))).rejects.toThrow('not found');
  });

  it("list the roles and one role's permissions for an Executive", async () => {
    request.principal = await createTestPrincipal('executive');
    const roles = ok(await listRoles());
    expect(roles.roles.map((r) => r.key)).toContain('field_engineer');
    const page = ok(await getRoleGrants({ roleKey: 'field_engineer' }));
    expect(page.permissions.filter((p) => p.scope !== null)).toHaveLength(seeded.length);
  });

  it("save a role, keep the caller signed in on this device and drop every holder's cached access", async () => {
    const callerUser = await createTestUser([
      { entityId: 1, roleKey: 'executive' },
      { entityId: 4, roleKey: 'field_engineer' },
    ]);
    const holder = await createTestUser([{ entityId: 2, roleKey: 'field_engineer' }]);
    const caller = principalFor('executive', [1, 2, 3, 4], { id: callerUser.id });
    const kept = await addSession(callerUser.id);
    const other = await addSession(callerUser.id);
    const holderSession = await addSession(holder.id);
    request.principal = caller;
    request.session = { session: { sessionId: kept }, principal: caller, access: { entities: [] } };
    try {
      const { version } = ok(await getRoleGrants({ roleKey: 'field_engineer' }));
      const saved = ok(
        await setRolePermissions(
          {
            roleKey: 'field_engineer',
            grants: seeded.filter((g) => g.permission !== 'documents.write'),
            expectedVersion: version,
            // the browser cannot choose which sign-in survives: the action names the caller's own
            keepSessionId: holderSession,
          },
          fromPageOf(request.principal),
        ),
      );
      expect(saved).toMatchObject({ roleKey: 'field_engineer', grantCount: seeded.length - 1 });
      expect(Object.keys(saved)).not.toContain('holderUserIds');
      expect(request.forgotten).toEqual(expect.arrayContaining([callerUser.id, holder.id]));
      expect(await revokedReason(kept)).toBeNull();
      expect(await revokedReason(other)).toBe('role_changed');
      expect(await revokedReason(holderSession)).toBe('role_changed');
    } finally {
      await asMigrator(
        (m) => m`update roles set customised_at = null where id = ${roleId('field_engineer')}`,
      );
      await runSeeds();
    }
  });

  it('reports a committed save as saved when the cached access cannot be dropped', async () => {
    const callerUser = await createTestUser([{ entityId: 1, roleKey: 'executive' }]);
    const caller = principalFor('executive', [1, 2, 3, 4], { id: callerUser.id });
    request.principal = caller;
    request.session = {
      session: { sessionId: newId() },
      principal: caller,
      access: { entities: [] },
    };
    request.forgetFails = true;
    try {
      const { version } = ok(await getRoleGrants({ roleKey: 'field_engineer' }));
      const saved = await setRolePermissions(
        {
          roleKey: 'field_engineer',
          grants: seeded.filter((g) => g.permission !== 'documents.read'),
          expectedVersion: version,
        },
        fromPageOf(request.principal),
      );
      expect(saved).toMatchObject({ ok: true, data: { roleKey: 'field_engineer' } });
    } finally {
      await asMigrator(
        (m) => m`update roles set customised_at = null where id = ${roleId('field_engineer')}`,
      );
      await runSeeds();
    }
  });
});
