import { sql, type SQL } from 'drizzle-orm';
import { rawDb, readerConfigured, readerDb } from './client';

/**
 * Runs a readiness probe with a time limit: `down` on an error or when it takes too long. A probe
 * that fails before it starts (a connection string that is not set) is `down` too, not a 500
 * without an envelope (AUDIT L11).
 */
export async function probeReady(
  run: () => Promise<unknown>,
  timeoutMs = 3_000,
): Promise<'ok' | 'down'> {
  const timeout = new Promise<'down'>((resolveTimeout) => {
    setTimeout(() => {
      resolveTimeout('down');
    }, timeoutMs).unref();
  });
  try {
    const probe = run().then(() => 'ok' as const);
    return await Promise.race([probe, timeout]);
  } catch {
    return 'down';
  }
}

/** Readiness probe for `/api/v1/health/ready`: a round trip as `app_user`, no table touched. */
export function checkDatabaseReady(timeoutMs = 3_000): Promise<'ok' | 'down'> {
  return probeReady(() => rawDb().execute(sql`select 1`), timeoutMs);
}

/**
 * Readiness of the queries' `app_reader` pool (audit 2026-10, OPS-9): a round trip as that role
 * when `DATABASE_URL_READER` is set, since every `executeQuery()` then reads there, and `ok`
 * when it is not, as the queries read on `app_user` then. A reader whose password no longer
 * matches after a rotation turns readiness down instead of failing every screen unseen.
 */
export function checkReaderReady(timeoutMs = 3_000): Promise<'ok' | 'down'> {
  if (!readerConfigured()) return Promise.resolve('ok');
  return probeReady(() => readerDb().execute(sql`select 1`), timeoutMs);
}

/**
 * Readiness of the list of stopped numbers: `down` while it holds signs of a secret whose id is not
 * among those the app has (docs/runbooks/deploy.md §5). Such a number could come back and be written to,
 * so the intake refuses every new number meanwhile; this says so before anybody meets it.
 */
export function checkStopKeysReady(
  keyIds: () => readonly string[],
  timeoutMs = 3_000,
): Promise<'ok' | 'down'> {
  return probeReady(async () => {
    const ids = `{${keyIds().join(',')}}`;
    const [row] = (await rawDb().execute(
      sql`select app.whatsapp_stop_keys_known(${ids}::text[]) as known`,
    )) as unknown as { known: boolean }[];
    if (row?.known !== true) throw new Error('a secret of the list of stopped numbers is missing');
  }, timeoutMs);
}

/**
 * How many spike-only Realtime send policies `<schema>.messages` carries
 * (docs/04-architecture-appendix/realtime/spike-only-latency.sql). Broadcasts come only from the
 * notify worker after commit (ADR 0005), so its presence on any environment is drift (SR1-L12).
 * `pg_policies` is readable by every role, and answers nothing where the schema is absent. The
 * schema is `realtime`, Supabase's own; the security suite asks it of a stand-in.
 */
export function spikePolicyCount(schema = 'realtime'): SQL {
  return sql`
    select count(*)::int as found from pg_catalog.pg_policies
     where schemaname = ${schema} and tablename = 'messages' and policyname = 'bos_spike_self_send'`;
}

/** The spike-only send policies on this database, read as `app_user`. */
async function spikePoliciesHere(): Promise<number> {
  const rows = (await rawDb().execute(spikePolicyCount())) as unknown as { found: number }[];
  return rows[0]?.found ?? 0;
}

/**
 * Readiness of the Realtime channel policies: `down` while the spike-only send policy exists. The
 * count is this database's unless a caller (the security suite) gives its own.
 */
export function checkRealtimePoliciesReady(
  timeoutMs = 3_000,
  spikePolicies: () => Promise<number> = spikePoliciesHere,
): Promise<'ok' | 'down'> {
  return probeReady(async () => {
    if ((await spikePolicies()) > 0) throw new Error('the spike-only Realtime send policy exists');
  }, timeoutMs);
}
