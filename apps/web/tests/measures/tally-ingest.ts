// G5's batch ingest measure (docs/runs/phase5/g5-phase5-exit.md point 10; results in
// docs/04-architecture-appendix/finance.md): 10 signed batches of 500 vouchers through
// `POST /api/v1/connector/tally/batches` on this machine's production build (`next start`, with G2's
// harness, `./server.ts`), in order as the connector sends them, each answer timed from the send to
// the end of its body; then TC3's matcher, which the server runs after each batch (no queue
// locally), timed until no voucher of the run waits for it. Every voucher must be stored once and
// the cursor end at the last batch's maximum. Local database and server only: a connector is
// registered and mapped here as a made-up Executive, with its key sealed by the journeys' field key.
// Nothing here runs in CI.
// Usage: pnpm build && pnpm --filter web exec tsx tests/measures/tally-ingest.ts
//        [--port <n>] [--batches <n>] [--size <n>] [--out <file.json>]
import { newId } from '@shakti/contracts';
import { asMigrator, closeDb, createTestPrincipal, testTag } from '@shakti/db/testing';
import {
  envelopeCipher,
  executeCommand,
  localKeyProvider,
  mapTallyCompany,
  newConnectorKey,
  registerTallyConnector,
  revokeTallyConnector,
} from '@shakti/domain';
import { writeFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import { JOURNEY_SERVER_ENV } from '../../e2e/setup/server-env';
import { percentiles } from '../../scripts/measures/stats';
import { CONNECTOR_HEADERS, signConnectorRequest } from '../../src/integrations/tally/signature';
import { loadRootEnv, measureServer } from './server';

/** The connector's own wait for an answer (`bosTimeoutMs` in apps/tally-connector). */
const BOS_TIMEOUT_MS = 30_000;
/** The lead's target (question c): the whole applied and matched within a minute. */
const WHOLE_TARGET_MS = 60_000;
/** How long the matcher may take before the measure gives up on it. */
const MATCH_GIVE_UP_MS = 5 * 60_000;
const BASE = '/api/v1/connector/tally';

const args = process.argv.slice(2);
const option = (name: string): string | undefined => {
  const at = args.indexOf(`--${name}`);
  const value = at === -1 ? undefined : args[at + 1];
  return value === undefined || value.startsWith('--') ? undefined : value;
};
const whole = (name: string, fallback: number, max: number): number => {
  const value = Number(option(name) ?? fallback);
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new Error(`--${name} takes a whole number from 1 to ${String(max)}`);
  }
  return value;
};

const BATCHES = whole('batches', 10, 100);
const SIZE = whole('size', 500, 500);
const PORT = whole('port', 3075, 65_535);

const guidBase = newId();
const guid = (n: number): string => `${guidBase}-${n.toString(16)}`;
const TYPES = ['receipt', 'sales', 'credit_note'] as const;

/** A made-up voucher, as the connector reads one: a receipt, sale or credit note naming no order. */
function voucher(n: number) {
  const type = TYPES[n % TYPES.length] ?? 'receipt';
  const amount = `${String(1_000 + (n % 97) * 10)}.00`;
  return {
    guid: guid(n),
    alterId: n,
    type,
    typeName: type === 'credit_note' ? 'Credit Note' : type === 'sales' ? 'Sales' : 'Receipt',
    voucherNo: `G5M/${String(n)}`,
    date: '2026-11-20',
    partyName: `Measure party ${String(n % 400)}`,
    partyGstin: null,
    buyerOrderNo: null,
    amount,
    isCancelled: false,
    isOptional: false,
    ledgerEntries: [
      { ledgerName: `Measure party ${String(n % 400)}`, amount },
      { ledgerName: 'Sales', amount: `-${amount}` },
    ],
    inventoryEntries: [],
  };
}

async function signedPost(
  baseUrl: string,
  connectorId: string,
  key: string,
  path: string,
  body: unknown,
): Promise<{ status: number; ms: number; answer: unknown }> {
  const text = JSON.stringify(body);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const started = performance.now();
  const response = await fetch(new URL(path, baseUrl), {
    method: 'POST',
    headers: {
      [CONNECTOR_HEADERS.id]: connectorId,
      [CONNECTOR_HEADERS.timestamp]: timestamp,
      [CONNECTOR_HEADERS.signature]: signConnectorRequest(key, 'POST', path, timestamp, text),
      'content-type': 'application/json',
      'idempotency-key': newId(),
    },
    body: text,
    signal: AbortSignal.timeout(BOS_TIMEOUT_MS),
  });
  const answer: unknown = await response.json().catch(() => null);
  return { status: response.status, ms: performance.now() - started, answer };
}

async function waitingForMatcher(company: string): Promise<number> {
  const [row] = await asMigrator(
    (m) => m<{ n: number }[]>`select count(*)::int as n from tally_vouchers
      where entity_id = 1 and tally_company = ${company} and state = 'received'`,
  );
  return row?.n ?? 0;
}

async function main(): Promise<void> {
  loadRootEnv();
  const server = await measureServer({ port: PORT });
  const exec = await createTestPrincipal('executive', [1, 2, 3, 4]);
  const made = newConnectorKey();
  const cipher = envelopeCipher(localKeyProvider(JOURNEY_SERVER_ENV.FIELD_ENCRYPTION_KEY));
  const company = `G5 measure ${testTag(8)} Shakti Supreme`;
  const connector = await executeCommand(
    exec,
    { entityIds: [1, 2, 3, 4] },
    registerTallyConnector,
    { name: `G5 measure ${testTag(6)}`, key: made.key },
    { drawnFor: undefined, fieldCipher: cipher },
  );
  try {
    await executeCommand(exec, { entityIds: [1] }, mapTallyCompany, {
      connectorId: connector.id,
      tallyCompany: company,
      entityId: 1,
    });
    const answers: number[] = [];
    const started = performance.now();
    let cursor = 0;
    for (let b = 0; b < BATCHES; b += 1) {
      const vouchers = Array.from({ length: SIZE }, (_, i) => voucher(b * SIZE + i + 1));
      const maxAlterId = (b + 1) * SIZE;
      const sent = await signedPost(server.baseUrl, connector.id, made.key, `${BASE}/batches`, {
        company,
        entityCode: 'SS',
        fromAlterId: cursor,
        maxAlterId,
        vouchers,
        ledgers: [],
      });
      if (sent.status !== 200) {
        throw new Error(
          `batch ${String(b + 1)} answered ${String(sent.status)}: ${JSON.stringify(sent.answer)}`,
        );
      }
      answers.push(sent.ms);
      cursor = maxAlterId;
    }
    const applied = performance.now() - started;
    let waiting = await waitingForMatcher(company);
    while (waiting > 0 && performance.now() - started < MATCH_GIVE_UP_MS) {
      await new Promise((r) => setTimeout(r, 100));
      waiting = await waitingForMatcher(company);
    }
    const matched = performance.now() - started;
    const [stored] = await asMigrator(
      (m) => m<{ n: number; distinct_guids: number }[]>`
        select count(*)::int as n, count(distinct guid)::int as distinct_guids
          from tally_vouchers where entity_id = 1 and tally_company = ${company}`,
    );
    const byState = await asMigrator(
      (m) => m<{ state: string; n: number }[]>`
        select state, count(*)::int as n from tally_vouchers
         where entity_id = 1 and tally_company = ${company} group by state order by state`,
    );
    const [cur] = await asMigrator(
      (m) => m<{ last_alter_id: string }[]>`select last_alter_id from tally_cursors
        where entity_id = 1 and tally_company = ${company}`,
    );
    const p = percentiles(answers);
    const result = {
      ranOn: { processors: cpus().length, memoryGb: Math.round(totalmem() / 2 ** 30) },
      batches: BATCHES,
      size: SIZE,
      answerMs: { p50: p.p50, p95: p.p95, longest: p.max },
      appliedMs: Math.round(applied),
      matchedMs: Math.round(matched),
      matcherAfterLastBatchMs: Math.round(matched - applied),
      stillWaiting: waiting,
      stored: stored?.n ?? 0,
      storedOnce: (stored?.n ?? 0) === BATCHES * SIZE && stored?.distinct_guids === BATCHES * SIZE,
      states: Object.fromEntries(byState.map((r) => [r.state, r.n])),
      cursor: Number(cur?.last_alter_id ?? -1),
      cursorAtLastMax: Number(cur?.last_alter_id ?? -1) === BATCHES * SIZE,
      targets: {
        eachBatchWithinBosTimeout: p.max < BOS_TIMEOUT_MS,
        wholeWithinAMinute: waiting === 0 && matched <= WHOLE_TARGET_MS,
      },
    };
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    const out = option('out');
    if (out !== undefined) writeFileSync(out, `${JSON.stringify(result)}\n`);
  } finally {
    await executeCommand(exec, { entityIds: [1, 2, 3, 4] }, revokeTallyConnector, {
      connectorId: connector.id,
    });
    await server.stop();
    await closeDb();
  }
}

await main();
