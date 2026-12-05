// The shared helpers of a phase's isolation sweep (G4's Phase 4 sweep, in the shape G3's and G5's
// reuse; docs/runs/phase4/g4-phase4-exit.md point 1): the principals a sweep reads as (every
// seeded role acting as a person on nothing, every agent, the workers principal and a voice
// session), both request pools, and the forbidden-field check over any answer, event or audit
// value. Each sweep keeps its own table, definer, route and collection lists.
import { newId, type Principal, type RoleKey } from '@shakti/contracts';
import type { SQL } from 'drizzle-orm';
import { AGENT_PRINCIPAL_SEED } from '../../seeds/principals';
import { AGENT_MATRIX, grantsForRole } from '../../seeds/role-permissions';
import { ROLE_SEED } from '../../seeds/roles';
import { rawDb, readerDb } from '../client';
import { withRequestContext, type RequestContext } from '../context';

/** The two request pools: `app_user` for commands and reads, `app_reader` for reads only. */
export const SWEEP_POOLS = ['app_user', 'app_reader'] as const;
export type SweepPool = (typeof SWEEP_POOLS)[number];

/** Runs `fn` inside a request context on the given pool (`app_reader` is read-only). */
export function asPrincipalOn<T>(
  principal: Principal,
  pool: SweepPool,
  fn: (ctx: RequestContext) => Promise<T>,
): Promise<T> {
  return withRequestContext(principal, {}, fn, { reader: pool === 'app_reader' });
}

/** Runs one statement on the given pool with no context at all: every policy must fail closed. */
export async function withoutContextOn<T = Record<string, unknown>>(
  pool: SweepPool,
  query: SQL,
): Promise<T[]> {
  const db = pool === 'app_reader' ? readerDb() : rawDb();
  return (await db.execute(query)) as unknown as T[];
}

/** One principal the sweep reads as, with the label its failures are named by. */
export interface SweepPrincipal {
  label: string;
  principal: Principal;
}

/**
 * Every principal a sweep reads as, acting in `entityId`:
 * - each role of `ROLE_SEED` as a person who owns nothing and is on nothing (a fresh id, no
 *   team), so an `own` grant reads none of the fixture's records;
 * - each agent principal of `AGENT_MATRIX` (by its seeded id), unbound to any thread;
 * - `system:workers`;
 * - a voice session of each `voiceRoles` person (`createTestVoicePrincipal`'s shape, without its
 *   rows: a read needs none).
 * Agents and the workers principal are left out of the roles, since they are listed apart.
 */
export function sweepPrincipals(
  entityId: number,
  voiceRoles: readonly RoleKey[] = ['executive', 'project_manager', 'field_engineer'],
): SweepPrincipal[] {
  const acting = (roleKey: RoleKey, overrides: Partial<Principal> = {}): Principal => ({
    id: newId(),
    kind: roleKey.startsWith('agent:') ? 'agent' : roleKey.startsWith('system:') ? 'system' : 'user',
    roleKey,
    entityIds: [entityId],
    permissions: grantsForRole(roleKey),
    ...overrides,
  });
  const people = ROLE_SEED.filter(
    (r) => !r.key.startsWith('agent:') && !r.key.startsWith('system:'),
  ).map((r) => ({ label: r.key, principal: acting(r.key) }));
  const agents = (Object.keys(AGENT_MATRIX) as RoleKey[]).map((roleKey) => {
    const seeded = AGENT_PRINCIPAL_SEED.find((a) => a.roleKey === roleKey);
    return {
      label: roleKey,
      principal: acting(roleKey, seeded === undefined ? {} : { id: seeded.id }),
    };
  });
  const voice = voiceRoles.map((roleKey) => ({
    label: `voice:${roleKey}`,
    principal: acting(roleKey, { kind: 'voice_session', voiceSessionId: newId() }),
  }));
  return [
    ...people,
    ...agents,
    { label: 'system:workers', principal: acting('system:workers') },
    ...voice,
  ];
}

/** Whether a principal is an agent's, the platform's or a voice session's: never a person's own. */
export const isPersonOwn = (principal: Principal): boolean =>
  principal.kind === 'user' &&
  !principal.roleKey.startsWith('agent:') &&
  !principal.roleKey.startsWith('system:');

/**
 * Every place in `value` (an answer, an event's payload, an audit value, a notice, a record) that
 * carries a forbidden key, or a string holding a forbidden text: the paths, empty when clean. Keys
 * are compared without case and separators (`unitCost`, `unit_cost`), texts as substrings.
 */
export function forbiddenFields(
  value: unknown,
  forbidden: { keys?: readonly string[]; texts?: readonly string[] },
): string[] {
  const norm = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, '');
  const keys = new Set((forbidden.keys ?? []).map(norm));
  const texts = (forbidden.texts ?? []).filter((t) => t.length > 0);
  const found: string[] = [];
  const walk = (v: unknown, path: string): void => {
    if (typeof v === 'string') {
      if (texts.some((t) => v.includes(t))) found.push(path);
      return;
    }
    if (typeof v === 'number' || typeof v === 'bigint') {
      if (texts.some((t) => String(v).includes(t))) found.push(path);
      return;
    }
    if (Array.isArray(v)) {
      v.forEach((x, i) => {
        walk(x, `${path}[${String(i)}]`);
      });
      return;
    }
    if (v !== null && typeof v === 'object') {
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        const at = path === '' ? k : `${path}.${k}`;
        if (keys.has(norm(k))) found.push(at);
        walk(x, at);
      }
    }
  };
  walk(value, '');
  return found;
}
