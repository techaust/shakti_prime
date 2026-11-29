// The 3-day outage rehearsal (docs/03-roadmap-appendix/phase5.md §9.2; the exit gate's second
// item, run again on the office PC in the final phase). Run locally, never in CI:
//   pnpm exec tsx apps/tally-connector/scripts/outage.ts
// It runs the connector's own sync against the Tally fixture server and a BOS behind a proxy that
// can be cut off: a first sync, then three simulated days with the BOS unreachable while Accounts
// keep working in Tally (new vouchers every hour, some edited), then the BOS back and the connector
// left to catch up. It checks, from what crossed the proxy and from the BOS's own cursor:
//   - in order: each company's accepted batches run from the cursor without a gap or an overlap;
//   - nothing twice: no batch was applied twice (a resend is answered from its key), no voucher
//     version reached the BOS twice and the BOS counted no voucher unchanged;
//   - nothing lost: the BOS's cursor is Tally's last AlterID, and every voucher Tally holds reached
//     the BOS at its latest version.
// With TALLY_OUTAGE_SETUP naming the file `tally-outage-bos.ts setup` wrote (the local BOS's
// address, a connector registered there and its mapped company), it runs against that BOS; then
// `tally-outage-bos.ts check <TALLY_OUTAGE_OUT> <setup>` compares the BOS's stored vouchers and cursor with
// Tally's. Without it, the connector tests' stub BOS stands in. The numbers go to
// docs/04-architecture-appendix/tally.md.
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BosClient } from '../src/client';
import type { CompanyMapping } from '../src/config';
import { createMemoryLog } from '../src/log';
import { Outbox } from '../src/outbox';
import { SETTINGS, type Settings } from '../src/settings';
import { Syncer } from '../src/sync';
import { TallyReader } from '../src/tally/reader';
import { FixtureTally, type FixtureVoucherType } from '../test/fixture-tally';
import { StubBos } from '../test/stub-bos';

if ((process.env.CI ?? '') !== '') {
  process.stderr.write('the outage rehearsal runs locally, never in CI\n');
  process.exit(1);
}

/** The office's volume, per company: a busy day's vouchers, a tenth of them edited later. */
const VOUCHERS_BEFORE = Number(process.env.TALLY_OUTAGE_BEFORE ?? 500);
const VOUCHERS_PER_DAY = Number(process.env.TALLY_OUTAGE_PER_DAY ?? 300);
const EDITED_SHARE = 0.1;
const DAYS = 3;
const TYPES: FixtureVoucherType[] = ['Sales', 'Receipt', 'Credit Note', 'Sales', 'Receipt'];

/**
 * The connector's own settings, but for the BOS's retries: during three simulated days a cycle
 * runs every simulated hour, and each would otherwise wait out its doubling retries in real time.
 */
const RUN_SETTINGS: Settings = { ...SETTINGS, bosRetries: 1, bosBackoffMs: 50 };

interface Setup {
  bosUrl: string;
  connectorId: string;
  key: string;
  company: string;
  entityCode: string;
}

interface Crossed {
  method: string;
  path: string;
  key: string | undefined;
  body: string;
  status: number;
  answer: string;
}

/** A proxy in front of the BOS that records every call and its answer, and can be cut off. */
class CutOffProxy {
  down = false;
  readonly crossed: Crossed[] = [];
  private server: Server | undefined;
  url = '';

  constructor(private readonly target: string) {}

  async start(): Promise<void> {
    const target = new URL(this.target);
    this.server = createServer((req, res) => {
      if (this.down) {
        req.socket.destroy();
        return;
      }
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const body = Buffer.concat(chunks);
        const upstream = httpRequest(
          {
            host: target.hostname,
            port: target.port,
            method: req.method,
            path: req.url,
            // Uncompressed, so the proxy reads every answer it records.
            headers: { ...req.headers, host: target.host, 'accept-encoding': 'identity' },
          },
          (answer) => {
            const parts: Buffer[] = [];
            answer.on('data', (c: Buffer) => parts.push(c));
            answer.on('end', () => {
              const text = Buffer.concat(parts);
              this.crossed.push({
                method: req.method ?? '',
                path: (req.url ?? '').split('?')[0] ?? '',
                key: req.headers['idempotency-key'] as string | undefined,
                body: body.toString('utf8'),
                status: answer.statusCode ?? 0,
                answer: text.toString('utf8'),
              });
              res.writeHead(answer.statusCode ?? 502, answer.headers).end(text);
            });
          },
        );
        upstream.on('error', () => res.socket?.destroy());
        upstream.end(body);
      });
    });
    await new Promise<void>((resolve) => this.server?.listen(0, '127.0.0.1', resolve));
    this.url = `http://127.0.0.1:${String((this.server.address() as AddressInfo).port)}`;
  }

  async close(): Promise<void> {
    this.server?.closeAllConnections();
    await new Promise<void>((resolve) => {
      if (this.server === undefined) resolve();
      else
        this.server.close(() => {
          resolve();
        });
    });
  }
}

function fail(message: string): never {
  process.stderr.write(`FAILED: ${message}\n`);
  process.exit(1);
}

async function main(): Promise<void> {
  const setupFile = process.env.TALLY_OUTAGE_SETUP;
  const setup: Setup | undefined =
    setupFile === undefined || setupFile === ''
      ? undefined
      : (JSON.parse(readFileSync(setupFile, 'utf8')) as Setup);
  const stub =
    setup === undefined
      ? new StubBos(randomUUID(), 'tally-outage-stub-key-for-the-rehearsal')
      : undefined;
  if (stub !== undefined) await stub.start();
  const bosUrl = setup?.bosUrl ?? stub?.url ?? '';
  const connectorId = setup?.connectorId ?? stub?.connectorId ?? '';
  const key = setup?.key ?? 'tally-outage-stub-key-for-the-rehearsal';
  const companies: CompanyMapping[] =
    setup === undefined
      ? [
          { name: `Outage ${randomUUID().slice(0, 8)} Shakti Supreme`, entityCode: 'SS' },
          { name: `Outage ${randomUUID().slice(0, 8)} Motor Pumps`, entityCode: 'SMP' },
        ]
      : [{ name: setup.company, entityCode: setup.entityCode }];

  const proxy = new CutOffProxy(bosUrl);
  await proxy.start();
  const tally = new FixtureTally();
  // A company GUID of this run's own, so its vouchers' GUIDs are new to the BOS.
  for (const c of companies) tally.addCompany(c.name, { companyGuid: randomUUID() });
  await tally.start();
  const dir = mkdtempSync(join(tmpdir(), 'tally-outage-'));
  // Three days before now, so the snapshots' times are never ahead of the BOS's clock.
  const clock = { now: new Date(Date.now() - DAYS * 24 * 3_600_000 - 3_600_000) };
  const outbox = new Outbox(join(dir, 'outbox.sqlite'), () => clock.now.getTime());
  const log = createMemoryLog();
  const client = new BosClient({
    baseUrl: proxy.url,
    connectorId,
    key,
    settings: RUN_SETTINGS,
    log,
  });
  const syncer = new Syncer({
    companies,
    reader: new TallyReader({ url: tally.url, settings: RUN_SETTINGS, log }),
    client,
    outbox,
    log,
    settings: RUN_SETTINGS,
    now: () => clock.now,
  });

  const addVouchers = (count: number) => {
    for (const c of companies) {
      for (let i = 0; i < count; i += 1) {
        tally.addVoucher(c.name, { type: TYPES[i % TYPES.length] ?? 'Sales' });
      }
    }
  };
  const editSome = (count: number) => {
    for (const c of companies) {
      const vouchers = tally.vouchersOf(c.name);
      for (let i = 0; i < count && vouchers.length > 0; i += 1) {
        const v = vouchers[Math.floor(Math.random() * vouchers.length)];
        if (v !== undefined) tally.alterVoucher(c.name, v.guid);
      }
    }
  };
  const untilCaughtUp = async (most: number): Promise<number> => {
    for (let cycle = 1; cycle <= most; cycle += 1) {
      const outcome = await syncer.cycle();
      if (outcome === 'caught_up' && outbox.depth() === 0) return cycle;
      if (outcome === 'bos_unavailable') fail(`the BOS did not answer (${outcome})`);
    }
    return fail(`not caught up after ${String(most)} cycles`);
  };

  // 1. The connector in step with the BOS.
  addVouchers(VOUCHERS_BEFORE);
  for (const c of companies) for (let i = 0; i < 20; i += 1) tally.addLedger(c.name);
  const firstCycles = await untilCaughtUp(20);
  const beforeOutage = proxy.crossed.length;

  // 2. Three days without the BOS; Tally takes a day's vouchers hour by hour.
  proxy.down = true;
  const perHour = Math.ceil(VOUCHERS_PER_DAY / 24);
  const editsPerHour = Math.max(1, Math.round(perHour * EDITED_SHARE));
  let outageCycles = 0;
  for (let hour = 0; hour < DAYS * 24; hour += 1) {
    clock.now = new Date(clock.now.getTime() + 3_600_000);
    addVouchers(perHour);
    editSome(editsPerHour);
    if ((await syncer.cycle()) !== 'bos_unavailable')
      fail('a cycle reached the BOS during the outage');
    if (await syncer.heartbeat()) fail('a heartbeat reached the BOS during the outage');
    outageCycles += 1;
  }
  const waitingAfterOutage = outbox.depth();

  // 3. The BOS back: the connector catches up on its own.
  proxy.down = false;
  clock.now = new Date(clock.now.getTime() + 3_600_000);
  const started = performance.now();
  const catchUpCycles = await untilCaughtUp(50);
  const catchUpMs = Math.round(performance.now() - started);
  if (!(await syncer.heartbeat())) fail('the heartbeat after the outage was not answered');

  // 4. The checks.
  const batches = proxy.crossed.filter(
    (c) => c.method === 'POST' && c.path.endsWith('/connector/tally/batches') && c.status === 200,
  );
  const byKey = new Map<string, string>();
  let resends = 0;
  const applied: typeof batches = [];
  for (const b of batches) {
    const seen = byKey.get(b.key ?? '');
    if (seen !== undefined) {
      resends += 1;
      if (seen !== b.answer) fail(`a resend under ${b.key ?? ''} was answered differently`);
      continue;
    }
    byKey.set(b.key ?? '', b.answer);
    applied.push(b);
  }
  const summary = [];
  for (const c of companies) {
    const mine = applied
      .map((b) => ({
        request: JSON.parse(b.body) as {
          company: string;
          fromAlterId: number;
          vouchers: { guid: string; alterId: number }[];
        },
        answer: JSON.parse(b.answer) as {
          lastAlterId: number;
          accepted: { vouchersNew: number; vouchersChanged: number; vouchersUnchanged: number };
        },
      }))
      .filter((b) => b.request.company === c.name);
    let cursor = 0;
    const sent = new Map<string, number>();
    let expectedNew = 0;
    let expectedChanged = 0;
    const counted = { new: 0, changed: 0, unchanged: 0 };
    for (const b of mine) {
      if (b.request.fromAlterId !== cursor) {
        fail(
          `${c.name}: a batch from ${String(b.request.fromAlterId)} after the cursor ${String(cursor)}`,
        );
      }
      cursor = b.answer.lastAlterId;
      for (const v of b.request.vouchers) {
        const before = sent.get(v.guid);
        if (before !== undefined && before >= v.alterId)
          fail(`${v.guid} sent twice at ${String(v.alterId)}`);
        if (before === undefined) expectedNew += 1;
        else expectedChanged += 1;
        sent.set(v.guid, v.alterId);
      }
      counted.new += b.answer.accepted.vouchersNew;
      counted.changed += b.answer.accepted.vouchersChanged;
      counted.unchanged += b.answer.accepted.vouchersUnchanged;
    }
    const last = tally.lastAlterId(c.name);
    if (cursor !== last)
      fail(`${c.name}: the BOS's cursor ${String(cursor)} is not Tally's ${String(last)}`);
    const bosCursor = (await client.cursor(c.name)).lastAlterId;
    if (bosCursor !== last)
      fail(`${c.name}: GET cursor answers ${String(bosCursor)}, Tally ${String(last)}`);
    if (
      counted.new !== expectedNew ||
      counted.changed !== expectedChanged ||
      counted.unchanged !== 0
    ) {
      fail(
        `${c.name}: the BOS counted ${JSON.stringify(counted)}, sent ${String(expectedNew)} new and ${String(expectedChanged)} changed`,
      );
    }
    const vouchers = tally.vouchersOf(c.name);
    for (const v of vouchers) {
      if (sent.get(v.guid) !== v.alterId)
        fail(`${v.guid} did not reach the BOS at its latest version`);
    }
    summary.push({
      company: c.name,
      entityCode: c.entityCode,
      vouchers: vouchers.length,
      lastAlterId: last,
      batches: mine.length,
      batchesAfterOutage: applied.filter(
        (b) =>
          (JSON.parse(b.body) as { company: string }).company === c.name &&
          proxy.crossed.indexOf(b) >= beforeOutage,
      ).length,
      new: counted.new,
      changed: counted.changed,
      expected: vouchers.map((v) => [v.guid, v.alterId] as const),
    });
  }
  const snapshots = proxy.crossed.filter(
    (c) => c.method === 'POST' && c.path.endsWith('/connector/tally/snapshot') && c.status === 200,
  ).length;

  const result = {
    bos: setup === undefined ? 'stub' : setup.bosUrl,
    companies: companies.length,
    vouchersBefore: VOUCHERS_BEFORE,
    vouchersPerDay: VOUCHERS_PER_DAY,
    days: DAYS,
    firstCycles,
    outageCycles,
    waitingAfterOutage,
    catchUpCycles,
    catchUpMs,
    resends,
    snapshots,
    summary,
  };
  const out = process.env.TALLY_OUTAGE_OUT ?? join(tmpdir(), 'tally-outage-result.json');
  writeFileSync(out, `${JSON.stringify(result)}\n`);
  for (const s of summary) {
    process.stdout.write(
      `${s.entityCode}: ${String(s.vouchers)} vouchers to AlterID ${String(s.lastAlterId)}; ${String(s.batches)} batches (${String(s.batchesAfterOutage)} after the outage), ${String(s.new)} new and ${String(s.changed)} changed, none twice, none lost\n`,
    );
  }
  process.stdout.write(
    `caught up in ${String(catchUpCycles)} cycle(s), ${String(catchUpMs)} ms after ${String(DAYS)} days away; ${String(resends)} resends; ${String(snapshots)} snapshots; result in ${out}\n`,
  );

  outbox.close();
  await tally.close();
  await proxy.close();
  await stub?.close();
  rmSync(dir, { recursive: true, force: true });
}

void main();
