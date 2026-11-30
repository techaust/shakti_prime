// The load accounts (docs/04-architecture-appendix/load-test.md §3): the Cold Calling
// Tele-Callers who work their queues, the Lead Converters who make quotes and orders, and one
// General Manager who imports. Invited as the first Executive through `admin.user.invite`, given
// the password the run names through the set-password link, and made ready to take leads through
// the caller profile and presence commands, as a team lead and the caller would.
import type { Principal, StaffRoleKey, UserDto } from '../../../packages/contracts/src/index';
import {
  executeCommand,
  executeQuery,
  inviteUser,
  listUsers,
  resetTwoFactor,
  setCallerProfile,
  setPresence,
} from '../../../packages/domain/src/index';
import { actor, type LoadAuth } from './auth';
import type { LoadAccount, LoadRole, LoadState } from './state';

/** What the audit rows record as the device of the seed's changes, as the demo loader does. */
export const LOAD_CLIENT = { ip: null, device: 'tools/load/seed' } as const;

const ROLE_KEYS: Record<LoadRole, StaffRoleKey> = {
  caller: 'tele_caller_cc',
  converter: 'tele_caller_lc',
  importer: 'general_manager',
};

interface Planned {
  role: LoadRole;
  email: string;
  name: string;
  entityId: number;
}

/** The accounts of a run: callers and converters spread over the companies in turn. */
export function plannedAccounts(
  counts: { callers: number; converters: number },
  entityIds: readonly number[],
  domain: string,
): Planned[] {
  const pad = (n: number) => String(n).padStart(3, '0');
  const company = (i: number) => entityIds[i % entityIds.length] ?? 1;
  const planned: Planned[] = [];
  for (let i = 0; i < counts.callers; i++) {
    planned.push({
      role: 'caller',
      email: `load.caller-${pad(i + 1)}@${domain}`,
      name: `Load test caller ${pad(i + 1)}`,
      entityId: company(i),
    });
  }
  for (let i = 0; i < counts.converters; i++) {
    planned.push({
      role: 'converter',
      email: `load.converter-${pad(i + 1)}@${domain}`,
      name: `Load test converter ${pad(i + 1)}`,
      entityId: company(i),
    });
  }
  planned.push({
    role: 'importer',
    email: `load.importer@${domain}`,
    name: 'Load test importer',
    entityId: entityIds[0] ?? 1,
  });
  return planned;
}

async function everyone(operator: Principal): Promise<UserDto[]> {
  const found: UserDto[] = [];
  let cursor: string | undefined;
  do {
    const page = await executeQuery(
      operator,
      {},
      (ctx) => listUsers(ctx, cursor === undefined ? { limit: 100 } : { limit: 100, cursor }),
      { name: 'loadSeed.users' },
    );
    found.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor !== undefined);
  return found;
}

/** Runs `work` over `items`, at most `width` at once, in order of start. */
export async function inTurns<T>(
  items: readonly T[],
  width: number,
  work: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let next = 0;
  const lanes = Array.from({ length: Math.min(width, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      await work(items[index] as T, index);
    }
  });
  await Promise.all(lanes);
}

export interface PeopleDeps {
  operator: Principal;
  auth: LoadAuth;
  password: string;
  log: (line: string) => void;
}

/**
 * Makes the planned accounts ready, leaving what is in place as it is: a missing person is invited,
 * an invited one gets the run's password, the importer gets an authenticator app (its secret kept
 * in the state), and every caller is present, with no cap on open leads, for every language and
 * business line. An address held by someone who is not a load account is refused.
 */
export async function preparePeople(
  deps: PeopleDeps,
  state: LoadState,
  planned: readonly Planned[],
): Promise<void> {
  const people = await everyone(deps.operator);
  const byEmail = new Map(people.map((u) => [u.email, u]));
  const options = { client: LOAD_CLIENT };
  const accounts: LoadAccount[] = [];

  await inTurns(planned, 4, async (plan) => {
    let user = byEmail.get(plan.email);
    if (user !== undefined && user.displayName !== plan.name) {
      throw new Error(`${plan.email} belongs to someone who is not a load account: left alone`);
    }
    if (user === undefined) {
      user = await executeCommand(
        deps.operator,
        {},
        inviteUser,
        {
          email: plan.email,
          displayName: plan.name,
          entityRoles: [{ entityId: plan.entityId, roleKey: ROLE_KEYS[plan.role] }],
        },
        options,
      );
      deps.log(`invited ${plan.email}`);
    }
    if (user.status === 'invited') await deps.auth.setPassword(plan.email, deps.password);

    const account: LoadAccount = {
      role: plan.role,
      email: plan.email,
      name: plan.name,
      userId: user.id,
      entityId: plan.entityId,
    };
    if (plan.role === 'importer') {
      account.totpSecret = await importerSecret(deps, state, user, plan.email);
    }
    if (plan.role === 'caller') {
      await executeCommand(
        deps.operator,
        { entityIds: [plan.entityId] },
        setCallerProfile,
        {
          entityId: plan.entityId,
          userId: user.id,
          isConverter: false,
          maxOpen: null,
          languages: [],
          segments: [],
        },
        options,
      );
      // Presence is the caller's own to set, so it is set in the caller's own session.
      const session = await deps.auth.signIn(plan.email, deps.password);
      await executeCommand(
        actor(session, plan.email),
        { entityIds: [plan.entityId] },
        setPresence,
        { entityId: plan.entityId, presence: 'present' },
        options,
      );
    }
    accounts.push(account);
  });

  const order = new Map(planned.map((p, i) => [p.email, i]));
  state.accounts = accounts.sort((a, b) => (order.get(a.email) ?? 0) - (order.get(b.email) ?? 0));
  deps.log(`${String(accounts.length)} load accounts ready`);
}

/**
 * The importer's authenticator secret: the one this run set up before, or a new one. A secret
 * lost with an earlier state file is replaced: the Executive resets the authenticator app, as
 * Admin › Team members does, and a new one is set up.
 */
async function importerSecret(
  deps: PeopleDeps,
  state: LoadState,
  user: UserDto,
  email: string,
): Promise<string> {
  const kept = state.accounts.find((a) => a.email === email)?.totpSecret;
  if (user.twoFactorEnabled && kept !== undefined) return kept;
  if (user.twoFactorEnabled) {
    await executeCommand(
      deps.operator,
      {},
      resetTwoFactor,
      { userId: user.id },
      {
        client: LOAD_CLIENT,
      },
    );
    deps.log(`reset the authenticator app of ${email}, whose secret this machine did not hold`);
  }
  const session = await deps.auth.signIn(email, deps.password);
  const secret = await deps.auth.enrolAuthenticator(session.cookie, deps.password);
  deps.log(`set up the authenticator app of ${email}`);
  return secret;
}
