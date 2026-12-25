import {
  COST_PERMISSIONS,
  EwayWatchWorkerResponse,
  INVENTORY_REPORTS,
  newId,
  PURCHASE_ORDER_REPORT_VIEWS,
  ReorderWorkerResponse,
  ReservationScanWorkerResponse,
  type ExportInventoryReportInput,
  type PermissionKey,
  type Principal,
} from '@shakti/contracts';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  forbiddenFields,
  isPersonOwn,
  sweepPrincipals,
  testTag,
  type SweepPrincipal,
} from '@shakti/db/testing';
import {
  approvePurchaseOrder,
  createPurchaseOrder,
  databaseAuditSink,
  databaseOutboxSink,
  executeCommand,
  exportInventoryReport,
  exportReport,
  getPurchaseOrder,
  localDiskFileStore,
  postGoodsReceipt,
  purchaseOrderPdfFileId,
  runCommand,
  sendPurchaseOrder,
  type AnyCommand,
  type FileStore,
} from '@shakti/domain';
import { createHash, createHmac } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { leadsTo } from './support/leads-to';

// G3's Phase 3 isolation sweep, the routes' and exports' part (docs/runs/phase3/g3-phase3-exit.md
// point 1): the purchase order's PDF at its address, H4's report downloads
// (`inventory.report.export`) and RP1a's stock valuation download (`reports.report.export`), each
// the answer a CSV is made from, as every role, agent, voice session and the workers principal;
// and the Phase 3 worker routes, which answer counts only. Two receipts at rates of their own
// move the moving average to a cost that is not a rate; no answer carries a rate without
// `procurement.rate.read` or a cost without `finance.cost.read`. The tables and definers are
// packages/db's sweep, the queries, commands, events, audit values and notices packages/domain's.

interface RouteState {
  store: FileStore | undefined;
  principal: Principal | undefined;
}
const state = vi.hoisted((): RouteState => ({ store: undefined, principal: undefined }));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined, set: () => undefined }),
}));
vi.mock('../src/auth/current-principal', () => ({
  currentPrincipal: () => Promise.resolve(state.principal),
  currentPrincipalQuietly: () => Promise.resolve(state.principal),
}));
vi.mock('../src/files/store', () => ({
  fileStore: () => state.store,
  localFilesSecret: () => 'phase three sweep signing phrase',
}));

const { GET: pdfGet } = await import('../src/app/(bos)/procurement/orders/[id]/pdf/route');
const { POST: reorderPost } = await import('../src/app/api/v1/workers/procurement/reorder/route');
const { POST: scanPost } = await import('../src/app/api/v1/workers/reservations/scan/route');
const { POST: ewayPost } = await import('../src/app/api/v1/workers/inventory/eway-watch/route');

const E = 2;
const APP = 'http://localhost:3000';
const tag = testTag(8).toUpperCase();
const f = { hub: newId(), receiving: newId(), bin: newId(), item: newId(), vendor: newId() };
let dir: string;
let manager: Principal;
let orderId = '';

// Two receipt rates no other fixture uses, in rupees (test data): 3 units at the first and one at
// the second leave the moving average at (3 × 2,719.43 + 3,581.17) / 4 = 2,934.865.
const RATE_ONE = '2719.43';
const RATE_TWO = '3581.17';
let rateTexts: string[] = [];
let costTexts: string[] = [];

/** A positive decimal's text to the paisa, rounded half up on its digits (no binary rounding). */
function toPaise(value: string): string {
  const [whole = '0', fraction = ''] = value.split('.');
  const paise = BigInt(whole + fraction.padEnd(2, '0').slice(0, 2));
  const up = Number(fraction.charAt(2) || '0') >= 5 ? 1n : 0n;
  const text = (paise + up).toString().padStart(3, '0');
  return `${text.slice(0, -2)}.${text.slice(-2)}`;
}

/** The written forms a figure may take: as stored, to the paisa, truncated, and grouped. */
function textsOf(value: string): string[] {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 100 || Number.isInteger(n)) return [];
  const stored = value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value;
  const rounded = toPaise(value);
  const grouped = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(rounded));
  const [whole = '0', fraction = ''] = value.split('.');
  const truncated = `${whole}.${fraction.padEnd(2, '0').slice(0, 2)}`;
  return [...new Set([stored, rounded, truncated, grouped])];
}

/**
 * The sweep's principals in the company, each with a `principals` row so its downloads are
 * audited; a voice session holds its person's grants without either cost permission, as the
 * domain's `voiceSessionPrincipal` builds it (SECURITY §3.4).
 */
const SWEEP: SweepPrincipal[] = sweepPrincipals(E).map(({ label, principal }) => ({
  label,
  principal:
    principal.kind === 'voice_session'
      ? {
          ...principal,
          permissions: principal.permissions.filter(
            (g) => !(COST_PERMISSIONS as readonly string[]).includes(g.key),
          ),
        }
      : principal,
}));

/** A grant held by a person or their voice session (an agent's or the platform's never counts). */
const holds = (principal: Principal, key: PermissionKey): boolean =>
  (isPersonOwn(principal) || principal.kind === 'voice_session') &&
  principal.permissions.some((g) => g.key === key);

const forbiddenFor = (principal: Principal): string[] => [
  ...(holds(principal, 'procurement.rate.read') ? [] : rateTexts),
  ...(holds(principal, 'finance.cost.read') ? [] : costTexts),
];

function run<T>(who: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(who, (context) =>
    runCommand(command, { context, audit: databaseAuditSink, outbox: databaseOutboxSink }, input),
  ) as Promise<T>;
}

/** What the approver is shown of the order, which their approval names. */
async function seenBy(reader: Principal, purchaseOrderId: string) {
  const order = await asPrincipal(reader, (context) =>
    getPurchaseOrder(context, { purchaseOrderId }),
  );
  return {
    purchaseOrderId,
    seenTotal: ('totals' in order ? order.totals?.grandTotal : undefined) ?? null,
    seenUpdatedAt: order.updatedAt,
  };
}

/** An order of `qty` at `rate` to the vendor, approved, sent and received whole. */
async function received(checker: Principal, qty: string, rate: string): Promise<string> {
  const po = await run<{ id: string }>(manager, createPurchaseOrder, {
    entityId: E,
    vendorId: f.vendor,
    deliverToWarehouseId: f.hub,
    lines: [{ itemId: f.item, qty, rate }],
  });
  await run(checker, approvePurchaseOrder, await seenBy(checker, po.id));
  await run(manager, sendPurchaseOrder, { purchaseOrderId: po.id, via: 'by_hand' });
  const [line] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from po_lines where po_id = ${po.id}`,
  );
  await run(manager, postGoodsReceipt, {
    purchaseOrderId: po.id,
    seen: { received: [{ poLineId: line?.id, qty: '0.000' }] },
    lines: [{ poLineId: line?.id, qty, binId: f.bin }],
  });
  return po.id;
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'shakti-g3-sweep-'));
  state.store = localDiskFileStore(dir, {
    signing: { secret: 'phase three sweep signing phrase', url: (t) => `${APP}/files/${t}` },
  });
  manager = await createTestPrincipal('inventory_manager', [E]);
  const checker = await createTestPrincipal('inventory_manager', [E]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
        values (${f.hub}, ${`G${tag}`}, ${`Sweep hub ${tag}`}, 'godown', '08', '302001', ${manager.id})`;
      await tx`insert into bins (id, warehouse_id, code, kind, created_by) values
        (${f.receiving}, ${f.hub}, 'RECEIVING', 'receiving', ${manager.id}),
        (${f.bin}, ${f.hub}, 'A1', 'storage', ${manager.id})`;
      await tx`insert into vendors (id, name, state_code, created_by)
        values (${f.vendor}, ${`Sweep vendor ${tag}`}, '08', ${manager.id})`;
      await tx`insert into items (id, sku, name, category, hsn, unit, is_active, is_stocked)
        values (${f.item}, ${`GS-${tag}`}, ${`Sweep cable ${tag}`}, 'cable', '8544', 'metre', true, true)`;
      await tx`insert into tax_rates (id, item_id, rate_pct, effective_from)
        values (${newId()}, ${f.item}, 18, '2020-01-01')`;
    }),
  );
  await asMigrator((m) =>
    m.begin(async (tx) => {
      for (const { label, principal } of SWEEP) {
        await tx`insert into principals (id, kind, display_name)
                 values (${principal.id}, ${principal.kind}, ${`G3 sweep ${label}`})
                 on conflict (id) do nothing`;
      }
    }),
  );
  orderId = await received(checker, '3', RATE_ONE);
  await received(checker, '1', RATE_TWO);

  // The order's PDF as the render worker stores it: the vendor's copy, with its rate.
  const fileId = purchaseOrderPdfFileId(orderId, 1);
  const key = `${String(E)}/purchase_order_pdf/${fileId}.pdf`;
  const bytes = new TextEncoder().encode(`%PDF-1.4\n(Rate ${RATE_ONE})\n%%EOF\n`);
  await state.store.put(key, bytes, 'application/pdf');
  await asMigrator(
    (m) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                sha256, status, created_by)
      values (${fileId}, ${E}, 'purchase_order_pdf', ${state.store?.bucket ?? ''}, ${key},
              'order.pdf', 'application/pdf', ${bytes.length},
              ${createHash('sha256').update(bytes).digest('hex')}, 'ready', ${manager.id})`,
  );

  const rates = await asMigrator(
    (m) => m<{ v: string }[]>`
      select r.unit_rate::text as v from po_line_rates r join po_lines l on l.id = r.po_line_id
       where l.item_id = ${f.item}
      union all
      select r.amount::text from po_line_rates r join po_lines l on l.id = r.po_line_id
       where l.item_id = ${f.item}
      union all
      select sum(r.amount)::text from po_line_rates r join po_lines l on l.id = r.po_line_id
       where l.item_id = ${f.item}`,
  );
  const costs = await asMigrator(
    (m) => m<{ v: string }[]>`
      select moving_avg_cost::text as v from item_costs where entity_id = ${E} and item_id = ${f.item}`,
  );
  rateTexts = [...new Set(rates.flatMap((r) => textsOf(r.v)))];
  const rateSet = new Set(rateTexts);
  costTexts = [...new Set(costs.flatMap((r) => textsOf(r.v)))].filter((t) => !rateSet.has(t));
}, 120_000);

afterAll(async () => {
  await asMigrator(
    (m) => m`update items set archived_at = coalesce(archived_at, now()), is_active = false
               where id = ${f.item}`,
  );
  await rm(dir, { recursive: true, force: true });
  await closeOutboxDb();
  await closeDb();
});

describe('the sentinels (G3)', () => {
  it('hold both rates, the amounts and the moving average between them', () => {
    // The first order's amount, and the vendor's total the purchase order report shows.
    expect(rateTexts).toEqual(expect.arrayContaining([RATE_ONE, RATE_TWO, '8158.29', '11739.46']));
    expect(costTexts).toEqual(expect.arrayContaining(['2934.865', '2934.87']));
  });
});

describe('the purchase order’s PDF at /procurement/orders/{id}/pdf (G3)', () => {
  const download = (who: Principal | undefined) => {
    state.principal = who;
    return pdfGet(new Request(`${APP}/procurement/orders/${orderId}/pdf`), {
      params: Promise.resolve({ id: orderId }),
    });
  };

  it('answers the file only to a person holding procurement.rate.read in the company', async () => {
    // Signed out: led to sign in and back to the file, with nothing of it read or answered.
    const reads = vi.spyOn(state.store ?? expect.fail('no store'), 'get');
    expect(await leadsTo(download(undefined))).toBe(
      `/sign-in?reason=session_ended&returnTo=${encodeURIComponent(`/procurement/orders/${orderId}/pdf`)}`,
    );
    expect(reads).not.toHaveBeenCalled();
    reads.mockRestore();
    const answered: string[] = [];
    for (const { label, principal } of SWEEP) {
      const response = await download(principal);
      const body = await response.text();
      if (holds(principal, 'procurement.rate.read')) {
        expect(response.status, label).toBe(200);
        expect(body, label).toContain(RATE_ONE);
        answered.push(label);
      } else {
        expect(response.status, label).toBe(404);
        expect(body, label).not.toContain(RATE_ONE);
      }
    }
    expect(answered).toContain('inventory_manager');
    // A holder acting in another company only finds nothing.
    const elsewhere = sweepPrincipals(1).find((p) => p.label === 'executive');
    expect((await download(elsewhere?.principal)).status).toBe(404);
  });
});

describe('the Phase 3 downloads carry no cost or rate to a caller without the grant (G3)', () => {
  /** The date in India, some days from today. */
  const dayIst = (days: number) =>
    new Date(Date.now() + 330 * 60_000 + days * 86_400_000).toISOString().slice(0, 10);
  // The fixture's stock moves after this list is made, on the other side of a midnight perhaps.
  const around = { from: dayIst(0), to: dayIst(1) };
  const inventoryExports: ExportInventoryReportInput[] = INVENTORY_REPORTS.flatMap(
    (report): ExportInventoryReportInput[] => {
      switch (report) {
        case 'stock_on_hand':
          return [{ report, entityId: E, filters: { hubId: f.hub } }];
        case 'movements':
          return [{ report, entityId: E, filters: around }];
        case 'ageing':
          return [{ report, entityId: E, filters: {} }];
        case 'backorders':
          return [{ report, entityId: E, filters: {} }];
        case 'purchase_orders':
          return PURCHASE_ORDER_REPORT_VIEWS.map((view) => ({
            report,
            entityId: E,
            filters: view === 'vendors' ? { view, ...around } : { view },
          }));
      }
    },
  );

  it('H4’s report downloads and RP1a’s stock valuation, as every principal', async () => {
    const leaks: string[] = [];
    const seen: string[] = [];
    for (const { label, principal } of SWEEP) {
      const downloads: [string, AnyCommand, unknown][] = [
        ...inventoryExports.map((input): [string, AnyCommand, unknown] => [
          `inventory ${input.report}`,
          exportInventoryReport,
          input,
        ]),
        [
          'stock_valuation',
          exportReport,
          { report: 'stock_valuation', entityId: E, filters: { asOf: dayIst(0) } },
        ],
      ];
      for (const [name, command, input] of downloads) {
        let answer: unknown;
        try {
          answer = await executeCommand(principal, { entityIds: [E] }, command, input);
        } catch {
          continue;
        }
        const all = forbiddenFields(answer, { texts: [...rateTexts, ...costTexts] });
        if (all.length > 0) seen.push(`${label} ${name}`);
        for (const path of forbiddenFields(answer, { texts: forbiddenFor(principal) })) {
          leaks.push(`${label} ${name} ${path}`);
        }
      }
    }
    expect(leaks).toEqual([]);
    // The figures do reach their holders: the valuation shows the Executive the average, and the
    // purchase order report shows the Inventory Manager the rates.
    expect(seen).toContain('executive stock_valuation');
    expect(seen.some((s) => s.startsWith('inventory_manager inventory purchase_orders'))).toBe(
      true,
    );
  }, 300_000);
});

// ---- the worker routes, which answer counts only ----------------------------------------------

// Low-entropy phrases, so the secret scan never mistakes them for real keys (CLAUDE.md).
const CURRENT_KEY = 'phase-three-sweep-current-signing-key';
const QSTASH_ENV = [
  'QSTASH_TOKEN',
  'QSTASH_CURRENT_SIGNING_KEY',
  'QSTASH_NEXT_SIGNING_KEY',
  'BETTER_AUTH_URL',
] as const;
const saved = new Map<string, string | undefined>();
beforeEach(() => {
  for (const name of QSTASH_ENV) saved.set(name, process.env[name]);
  process.env.QSTASH_TOKEN = 'phase-three-sweep-token';
  process.env.QSTASH_CURRENT_SIGNING_KEY = CURRENT_KEY;
  process.env.QSTASH_NEXT_SIGNING_KEY = 'phase-three-sweep-next-signing-key';
  process.env.BETTER_AUTH_URL = APP;
});
afterEach(() => {
  for (const [name, value] of saved) {
    if (value === undefined) Reflect.deleteProperty(process.env, name);
    else process.env[name] = value;
  }
});

/** A signature as QStash makes it: an HS256 token naming the route and the body's hash. */
function sign(body: string, address: string): string {
  const b64 = (value: string) => Buffer.from(value).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const header = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const claims = b64(
    JSON.stringify({
      iss: 'Upstash',
      sub: address,
      iat: now,
      nbf: now,
      exp: now + 300,
      jti: newId(),
      body: createHash('sha256').update(body).digest('base64url'),
    }),
  );
  const signature = createHmac('sha256', CURRENT_KEY)
    .update(`${header}.${claims}`)
    .digest('base64url');
  return `${header}.${claims}.${signature}`;
}

const WORKERS = [
  { path: 'procurement/reorder', post: reorderPost, answer: ReorderWorkerResponse },
  { path: 'reservations/scan', post: scanPost, answer: ReservationScanWorkerResponse },
  { path: 'inventory/eway-watch', post: ewayPost, answer: EwayWatchWorkerResponse },
] as const;

describe('the Phase 3 worker routes answer counts only (G3)', () => {
  for (const { path, post, answer } of WORKERS) {
    it(`/api/v1/workers/${path}`, async () => {
      const url = `${APP}/api/v1/workers/${path}`;
      const body = '{}';
      const headers = new Headers({ 'content-type': 'application/json' });
      // Without QStash's signature, nothing runs.
      const refused = await post(new Request(url, { method: 'POST', headers, body }));
      expect(refused.status).toBe(401);
      headers.set('upstash-signature', sign(body, url));
      const response = await post(new Request(url, { method: 'POST', headers, body }));
      expect(response.status).toBe(200);
      const json: unknown = await response.json();
      // Its contract is strict: counts and whether the run finished, nothing else.
      expect(answer.safeParse(json).success, JSON.stringify(json)).toBe(true);
      expect(forbiddenFields(json, { texts: [...rateTexts, ...costTexts] })).toEqual([]);
    }, 120_000);
  }
});
