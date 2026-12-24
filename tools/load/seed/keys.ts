// The website keys of the load test, one per company (`crm.ingest_key.create`, as Settings › Lead
// sources makes them), and the file k6 reads: a fresh session of every load account and the keys.
import type { Principal } from '../../../packages/contracts/src/index';
import {
  createIngestKey,
  executeCommand,
  executeQuery,
  listEntities,
  listIngestSources,
  newIngestKey,
} from '../../../packages/domain/src/index';
import { join } from 'node:path';
import type { DemoTarget } from '../../../apps/web/scripts/demo-data-target';
import type { LoadAuth } from './auth';
import { LOAD_MARK } from './fixtures';
import { SEED_OPTIONS } from './options';
import { inTurns } from './people';
import { OUT_DIR, writeJson, type LoadState } from './state';

const KEY_LABEL = `Load test website ${LOAD_MARK}`;

/**
 * A live load key in each company: the one this machine made before while it is still live, or a
 * new one. A key is shown once, so a key whose text this machine lost is left in place and another
 * made beside it; the Executive revokes either in Settings › Lead sources.
 */
export async function prepareKeys(
  operator: Principal,
  state: LoadState,
  log: (line: string) => void,
): Promise<void> {
  const entities = await executeQuery(operator, {}, (ctx) => listEntities(ctx), {
    name: 'loadSeed.entities',
  });
  const keys = [];
  for (const entityId of operator.entityIds) {
    const code = entities.find((e) => e.id === entityId)?.code;
    if (code === undefined) throw new Error(`company ${String(entityId)} is not readable`);
    const live = await executeQuery(
      operator,
      { entityIds: [entityId] },
      (ctx) => listIngestSources(ctx, { entityId }),
      { name: 'loadSeed.keys' },
    );
    const kept = state.ingestKeys.find((k) => k.entityId === entityId);
    if (kept !== undefined && live.keys.some((k) => k.id === kept.keyId && k.revokedAt === null)) {
      keys.push(kept);
      continue;
    }
    const made = newIngestKey();
    const row = await executeCommand(
      operator,
      { entityIds: [entityId] },
      createIngestKey,
      {
        entityId,
        label: KEY_LABEL,
        sourceId: null,
        keyHash: made.keyHash,
        keyHint: made.keyHint,
      },
      SEED_OPTIONS,
    );
    keys.push({ entityId, entityCode: code, keyId: row.id, key: made.key });
    log(`made the load key of ${code}`);
  }
  state.ingestKeys = keys;
}

/** Where `accounts` writes the file k6 reads (`LOAD_ACCOUNTS_FILE`). */
export function k6InputPath(kind: 'local' | 'hosted'): string {
  return join(OUT_DIR, `k6-input-${kind}.json`);
}

/** A session lives 12 hours from its last use (docs/07-security.md §2); the file says so. */
const SESSION_HOURS = 12;

/**
 * Signs every load account in afresh and writes what the k6 scripts need: the site the sessions
 * belong to, each account's session cookie and company, the converters' fixtures, the load items
 * and the website keys. The file holds live sessions and keys: it stays on this machine, or goes
 * into the workflow's secret, and nowhere else.
 */
export async function writeK6Input(
  auth: LoadAuth,
  password: string,
  state: LoadState,
  target: DemoTarget,
  log: (line: string) => void,
): Promise<string> {
  const { kind } = target;
  if (state.items === null || (kind === 'local' && state.ingestKeys.length === 0)) {
    throw new Error('the load data is not prepared here: run prepare first');
  }
  const cookies = new Map<string, string>();
  await inTurns(state.accounts, 4, async (account) => {
    const session = await auth.signIn(account.email, password, account.totpSecret);
    cookies.set(account.email, session.cookie);
  });
  const cookieOf = (email: string) => cookies.get(email) ?? '';
  const of = (role: string) => state.accounts.filter((a) => a.role === role);
  const madeAt = new Date();
  const input = {
    origin: state.origin,
    kind,
    // The project whose database was asked for its mark just now (`checkAccounts` in lib/target.js).
    ...(target.kind === 'hosted' ? { projectRef: target.projectRef } : {}),
    madeAt: madeAt.toISOString(),
    idleLimit: new Date(madeAt.getTime() + SESSION_HOURS * 3_600_000).toISOString(),
    items: state.items,
    callers: of('caller').map((a) => ({ cookie: cookieOf(a.email), entityId: a.entityId })),
    converters: state.converters.map((c) => ({
      cookie: cookieOf(c.email),
      entityId: c.entityId,
      opportunityIds: c.opportunityIds,
      dealerAccountId: c.dealerAccountId,
    })),
    importers: of('importer').map((a) => ({ cookie: cookieOf(a.email), entityId: a.entityId })),
    ingestKeys: state.ingestKeys.map((k) => ({ entityCode: k.entityCode, key: k.key })),
  };
  const path = k6InputPath(kind);
  writeJson(path, input);
  log(`signed ${String(cookies.size)} load accounts in; k6 reads ${path}`);
  return path;
}
