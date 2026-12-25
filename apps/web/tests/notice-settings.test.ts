import { newId, type NoticeType, type Principal, type StaffRoleKey } from '@shakti/contracts';
import { intersectGrants, type EntityGrants } from '@shakti/domain';
import {
  asMigrator,
  closeDb,
  createTestUser,
  grantsForRole,
  principalFor,
} from '@shakti/db/testing';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { panelWords } from '../src/i18n/panel-words';

// The kinds of notice a person is shown in their settings and in an empty notification centre:
// their own, whichever company they view, and a kind that reached them however they got it. The
// session is the stand-in; the grants are the seeded roles' own.

const request: { principal: Principal | undefined; entities: EntityGrants[] } = {
  principal: undefined,
  entities: [],
};
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));
vi.mock('../src/auth/current-principal', () => ({
  currentPrincipal: () => Promise.resolve(request.principal),
  currentPrincipalQuietly: () => Promise.resolve(request.principal),
  currentSession: () =>
    Promise.resolve(
      request.principal && {
        principal: request.principal,
        access: { entities: request.entities },
      },
    ),
}));
const { listNotices, notificationSettings, saveNotificationSettings } =
  await import('../src/actions/notifications');

afterAll(closeDb);
beforeEach(() => {
  request.principal = undefined;
  request.entities = [];
});

/** Signs in a new person with the role given in each company, viewing `viewed` of them. */
async function signIn(
  roles: Record<number, StaffRoleKey>,
  viewed = Object.keys(roles).map(Number),
): Promise<Principal> {
  const held = Object.entries(roles).map(([id, roleKey]) => ({ entityId: Number(id), roleKey }));
  const { id } = await createTestUser(held);
  request.entities = held.map((h) => ({
    ...h,
    entityName: `Company ${String(h.entityId)}`,
    teamId: null,
    grants: [...grantsForRole(h.roleKey)],
  }));
  return view(id, viewed);
}
/** The same person, now viewing the companies given, with the grants held in all of them. */
function view(id: string, viewed: readonly number[]): Principal {
  const chosen = request.entities.filter((e) => viewed.includes(e.entityId));
  const principal = principalFor(chosen[0]?.roleKey ?? 'hr_admin', viewed, {
    id,
    permissions: intersectGrants(chosen),
  });
  request.principal = principal;
  return principal;
}
async function tell(who: Principal, entityId: number, type: NoticeType): Promise<void> {
  await asMigrator(
    (
      m,
    ) => m`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id, dedupe_key)
      values (${newId()}, ${who.id}, ${entityId}, ${type}, 'project', ${newId()}, ${`${type}:${newId()}`})`,
  );
}
function ok<T>(result: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!result.ok) throw new Error(`expected success, got ${result.error}`);
  return result.data;
}
const kinds = async () => ok(await notificationSettings()).types.map((t) => t.type);

describe('the kinds of notice in a person’s settings', () => {
  it('are their own role’s, none for HR, and answered to nobody who is not signed in', async () => {
    await signIn({ 1: 'accounts' });
    expect(await kinds()).toEqual(['payments_not_planned']);
    await signIn({ 1: 'hr_admin' });
    expect(await kinds()).toEqual([]);
    request.principal = undefined;
    expect(await notificationSettings()).toMatchObject({ ok: false, error: 'unauthorized' });
  });

  it('cover every company the person has a role in, whichever they view', async () => {
    const person = await signIn({ 1: 'general_manager', 2: 'accounts' });
    const all = await kinds();
    expect(all).toEqual(expect.arrayContaining(['first_call_late', 'payments_not_planned']));
    // The grants held in both would show neither a late first call nor the payments.
    view(person.id, [1]);
    expect(await kinds()).toEqual(all);
    view(person.id, [2]);
    expect(await kinds()).toEqual(all);
  });

  it('hold a kind that reached the person in any of their companies, though no role brings it', async () => {
    const person = await signIn({ 1: 'hr_admin', 2: 'hr_admin' });
    await tell(person, 2, 'visit_assigned');
    view(person.id, [1]);
    expect(await kinds()).toEqual(['visit_assigned']);
    // They can turn it off, and find it there again, off.
    ok(
      await saveNotificationSettings(
        {
          types: [{ type: 'visit_assigned', inApp: false, push: false }],
          quietFrom: null,
          quietTo: null,
        },
        newId(),
      ),
    );
    expect(ok(await notificationSettings()).types).toEqual([
      { type: 'visit_assigned', inApp: false, push: false },
    ]);
  });

  it('are the only ones saved and answered; one left out keeps what it had', async () => {
    const person = await signIn({ 1: 'accounts' });
    await asMigrator(
      (m) => m`insert into notification_preferences (id, user_id, type, in_app, push)
        values (${newId()}, ${person.id}, 'call_due', false, false)`,
    );
    const saved = ok(
      await saveNotificationSettings(
        {
          types: [{ type: 'payments_not_planned', inApp: true, push: false }],
          quietFrom: '21:30',
          quietTo: '08:00',
        },
        newId(),
      ),
    );
    expect(saved).toEqual({
      types: [{ type: 'payments_not_planned', inApp: true, push: false }],
      quietFrom: '21:30',
      quietTo: '08:00',
    });
    const rows = await asMigrator(
      (m) => m<{ type: string; in_app: boolean; push: boolean }[]>`
        select type, in_app, push from notification_preferences
         where user_id = ${person.id} and type is not null order by type`,
    );
    expect(rows.map((r) => ({ ...r }))).toEqual([
      { type: 'call_due', in_app: false, push: false },
      { type: 'payments_not_planned', in_app: true, push: false },
    ]);
  });
});

describe('an empty notification centre', () => {
  it('says what will come in the companies in view, and nothing once there is a notice', async () => {
    const person = await signIn({ 1: 'inventory_manager', 2: 'accounts' });
    const both = ok(await listNotices({ limit: 5 }));
    expect(both).toMatchObject({ items: [], nextCursor: null, empty: { choices: true } });
    view(person.id, [2]);
    expect(ok(await listNotices({ limit: 5 })).empty).toEqual({
      text: 'What will show here: payments to plan by hand.',
      choices: true,
    });
    view(person.id, [1]);
    expect(ok(await listNotices({ limit: 5 })).empty?.text).toBe(
      'What will show here: low stock, e-way bills about to end and held stock about to be released.',
    );
    await tell(person, 1, 'eway_bill_lapsing');
    const page = ok(await listNotices({ limit: 5 }));
    expect(page.items).toHaveLength(1);
    expect(page.empty).toBeNull();
  });

  it('says none will come to HR, and is refused to nobody signed in', async () => {
    await signIn({ 1: 'hr_admin' });
    expect(ok(await listNotices({ limit: 5 }))).toEqual({
      items: [],
      nextCursor: null,
      empty: {
        text: 'No notice we send today is for your role. Your own screens show what waits for you.',
        choices: false,
      },
      // W5: the panel's own words come with its first page, and no page carries them.
      words: panelWords('notifications'),
    });
    request.principal = undefined;
    expect(await listNotices({ limit: 5 })).toMatchObject({ ok: false, error: 'unauthorized' });
  });
});
