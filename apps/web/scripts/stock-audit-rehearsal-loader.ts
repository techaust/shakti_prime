// The stock audit rehearsal (docs/runs/phase3/g3-phase3-exit.md point 3; docs/13-client-packs/
// stock-audit.md): two hubs standing for the two sites, stock of two companies side by side, and
// one scripted whole-hub count per company and hub, posted, then reconciled against the ledger.
// Everything goes through the domain commands, as the operator (the first Executive, who holds
// both `inventory.count.record` and `inventory.stock.adjust`); the ledger check alone is read as
// the workers principal, which alone may run it. `stock-audit-rehearsal.ts` is the command line;
// the web suite runs this module on the test database (tests/stock-audit-rehearsal.test.ts).
import {
  newId,
  type HubDto,
  type Principal,
  type StockBalanceRowDto,
  type StockCountDto,
  type StockCountReviewDto,
} from '@shakti/contracts';
import {
  adjustStock,
  archiveHub,
  archiveItem,
  checkStockLedger,
  createBin,
  createHub,
  createItem,
  executeCommand,
  executeQuery,
  getSerial,
  getStockCard,
  getStockCountReview,
  listHubs,
  listItems,
  listStockBalances,
  postStockCount,
  recordStockCount,
  recountStockCount,
  searchSerials,
  startStockCount,
  submitStockCount,
  transferStock,
  type AnyCommand,
} from '@shakti/domain';
import { systemWorkersPrincipal } from '../src/workers/events/system-principal';

/** The mark every hub and item of the rehearsal carries in its name. */
export const REHEARSAL_MARK = '(rehearsal)';
/** Every hub and item code of the rehearsal starts with this. */
export const REHEARSAL_CODE = 'RH-';
/** The reason each movement of the rehearsal carries. */
export const REHEARSAL_NOTE = `Stock audit rehearsal ${REHEARSAL_MARK}`;

/** The audit trail's client of every command the rehearsal runs. */
export const REHEARSAL_CLIENT = { ip: null, device: 'scripts/stock-audit-rehearsal.ts' } as const;

/** The hubs, standing for the two sites. */
const SITES = ['A', 'B'] as const;
type Site = (typeof SITES)[number];
/** Untracked items and serial-tracked items: 40 in all. */
const UNTRACKED = 32;
const TRACKED = 8;
/** Serials each tracked item holds in each company and hub. */
const SERIALS = 3;

/** A rehearsal already in place, or none to remove: the message says what to do. */
export class RehearsalRefused extends Error {
  override name = 'RehearsalRefused';
}

export interface RehearsalOptions {
  /** Who acts: the first Executive, or in the suite an Executive of both companies. */
  operator: Principal;
  /** The two companies side by side. */
  entityIds: readonly [number, number];
  /** Letters that make the run's codes its own; a fresh one by default. */
  tag?: string;
  log: (line: string) => void;
}

/** One line of a count's reconciliation: quantities only. */
export interface ReconciledLine {
  bin: string;
  sku: string;
  serialNo: string | null;
  /** What the ledger held in the bin when the line was counted. */
  ledgerWhenCounted: string;
  counted: string;
  difference: string;
}

/** A count's reconciliation, per hub and company. */
export interface CountReconciliation {
  entityId: number;
  hubCode: string;
  hubName: string;
  countId: string;
  postedAt: string | null;
  lines: ReconciledLine[];
  linesCounted: number;
  linesWithDifference: number;
  /** Each item's net difference, by its code, for the items that differ. */
  differenceByItem: Record<string, string>;
  /** Bins and items whose ledger after posting differs from what was counted. */
  ledgerDiffers: string[];
  /** Rows H1's ledger check answers for the rehearsal's bins of this company. */
  ledgerCheckRows: number;
}

export interface RehearsalResult {
  tag: string;
  counts: CountReconciliation[];
  /** Whether every count's ledger equals what was counted and the ledger check answers nothing. */
  passed: boolean;
  markdown: string;
}

/** Thousandths of a unit, the ledger's precision. */
function milli(value: string): number {
  const negative = value.startsWith('-');
  const [whole = '0', fraction = ''] = (negative ? value.slice(1) : value).split('.');
  const m = Number(whole) * 1000 + Number(fraction.padEnd(3, '0').slice(0, 3));
  return negative ? -m : m;
}

function qty(m: number): string {
  const sign = m < 0 ? '-' : '';
  const abs = Math.abs(m);
  return `${sign}${String(Math.floor(abs / 1000))}.${String(abs % 1000).padStart(3, '0')}`;
}

const signed = (m: number) => (m > 0 ? `+${qty(m)}` : qty(m));

/** Five capital letters, for the run's codes. */
function freshTag(): string {
  return Array.from({ length: 5 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26)))
    .join('')
    .toUpperCase();
}

type QueryContext = Parameters<Parameters<typeof executeQuery>[2]>[0];

function runner(operator: Principal) {
  return {
    run<T>(command: AnyCommand, input: unknown, entityIds?: readonly number[]): Promise<T> {
      return executeCommand(
        operator,
        { requestId: newId(), ...(entityIds === undefined ? {} : { entityIds }) },
        command,
        input,
        { drawnFor: undefined, client: REHEARSAL_CLIENT },
      ) as Promise<T>;
    },
    read<T>(
      name: string,
      query: (context: QueryContext) => Promise<T>,
      entityIds?: readonly number[],
    ): Promise<T> {
      return executeQuery(
        operator,
        { requestId: newId(), ...(entityIds === undefined ? {} : { entityIds }) },
        query,
        { name },
      );
    },
  };
}
type Runner = ReturnType<typeof runner>;

const itemCode = (tag: string, n: number) =>
  `${REHEARSAL_CODE}${tag}-${String(n).padStart(2, '0')}`;
const serialNo = (tag: string, entityId: number, site: Site, n: number, k: number) =>
  `${REHEARSAL_CODE}${tag}-${String(entityId)}${site}-${String(n).padStart(2, '0')}-${String(k)}`;

/** The rehearsal's hubs still in use. */
async function liveHubs(r: Runner): Promise<HubDto[]> {
  const { hubs } = await r.read('rehearsal.hubs', (ctx) =>
    listHubs(ctx, { includeArchived: false }),
  );
  return hubs.filter((h) => h.code.startsWith(REHEARSAL_CODE) && h.name.includes(REHEARSAL_MARK));
}

/** Every balance of a company in a hub, page by page. */
async function balancesOf(r: Runner, entityId: number, hubId: string) {
  const rows: StockBalanceRowDto[] = [];
  let cursor: string | undefined;
  do {
    const page = await r.read(
      'rehearsal.balances',
      (ctx) =>
        listStockBalances(ctx, {
          entityId,
          hubId,
          limit: 100,
          ...(cursor === undefined ? {} : { cursor }),
        }),
      [entityId],
    );
    rows.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor !== undefined);
  return rows;
}

/** What one company holds of one item in one hub's bins, as the script put it there. */
interface Holding {
  site: Site;
  bin: 'S1' | 'S2';
  item: number;
  qty?: number;
  serials?: string[];
}

/**
 * The opening stock of one company in one hub: ten untracked items across the two storage bins
 * and two tracked items of three serials each in the first, a different slice of the 40 items for
 * each company and hub.
 */
function openingStock(tag: string, entityId: number, site: Site, group: number): Holding[] {
  const holdings: Holding[] = [];
  for (let i = 0; i < 10; i += 1) {
    const item = ((group * 8 + i) % UNTRACKED) + 1;
    holdings.push({ site, bin: i % 2 === 0 ? 'S1' : 'S2', item, qty: 5 + ((item * 7) % 20) });
  }
  for (let j = 0; j < 2; j += 1) {
    const item = UNTRACKED + group * 2 + j + 1;
    holdings.push({
      site,
      bin: 'S1',
      item,
      serials: Array.from({ length: SERIALS }, (_, k) =>
        serialNo(tag, entityId, site, item, k + 1),
      ),
    });
  }
  return holdings;
}

/**
 * Puts the rehearsal in place and runs its four counts: two hubs, 40 items, the opening stock of
 * two companies in each hub through adjustments (at the moving average, which is zero for the
 * rehearsal's own new items: its values are its own), then per company and hub a whole-hub count
 * with a gain, a loss, a serial missing with its reason, a serial found in another bin, a line
 * counted again and a transfer into a counted bin while the count is live; each is submitted,
 * posted and reconciled against the ledger and H1's ledger check.
 */
export async function runRehearsal(options: RehearsalOptions): Promise<RehearsalResult> {
  const r = runner(options.operator);
  const { log } = options;
  if ((await liveHubs(r)).length > 0) {
    throw new RehearsalRefused(
      'A rehearsal is already in place on this database: remove it first (the remove action).',
    );
  }
  const tag = (options.tag ?? freshTag()).toUpperCase();

  // The catalogue's 40 items.
  const items = new Map<number, string>();
  for (let n = 1; n <= UNTRACKED + TRACKED; n += 1) {
    const tracked = n > UNTRACKED;
    const made = await r.run<{ id: string }>(createItem, {
      sku: itemCode(tag, n),
      name: `Rehearsal ${tracked ? 'structure' : 'cable'} ${String(n)} ${REHEARSAL_MARK}`,
      category: tracked ? 'structure' : 'cable',
      hsn: tracked ? '7308' : '8544',
      unit: tracked ? 'nos' : 'metre',
      isSerialTracked: tracked,
      specs: {},
    });
    items.set(n, made.id);
  }
  log(`items: ${String(items.size)} (${itemCode(tag, 1)} to ${itemCode(tag, items.size)})`);

  // The two sites, each with two storage bins and a quarantine bin.
  const hubs = new Map<Site, { hub: HubDto; bins: Record<'S1' | 'S2' | 'Q1', string> }>();
  for (const site of SITES) {
    const hub = await r.run<HubDto>(createHub, {
      code: `${REHEARSAL_CODE}${tag}-${site}`,
      name: `Site ${site} ${REHEARSAL_MARK}`,
      kind: 'godown',
      address: `Rehearsal site ${site}`,
      stateCode: '08',
      pinCode: '302001',
    });
    const bin = async (code: string, kind: 'storage' | 'quarantine') =>
      (await r.run<{ id: string }>(createBin, { hubId: hub.id, code, kind })).id;
    hubs.set(site, {
      hub,
      bins: {
        S1: await bin('S1', 'storage'),
        S2: await bin('S2', 'storage'),
        Q1: await bin('Q1', 'quarantine'),
      },
    });
    log(`hub ${hub.code}: ${hub.name}`);
  }
  const hubOf = (site: Site) => {
    const h = hubs.get(site);
    if (h === undefined) throw new Error(`no hub ${site}`);
    return h;
  };
  const itemId = (n: number) => {
    const id = items.get(n);
    if (id === undefined) throw new Error(`no item ${String(n)}`);
    return id;
  };

  // The opening stock of both companies, side by side in each hub.
  const plan = new Map<string, Holding[]>();
  let group = 0;
  for (const entityId of options.entityIds) {
    for (const site of SITES) {
      const holdings = openingStock(tag, entityId, site, group);
      group += 1;
      plan.set(`${String(entityId)}${site}`, holdings);
      for (const h of holdings) {
        await r.run(
          adjustStock,
          {
            entityId,
            itemId: itemId(h.item),
            binId: hubOf(site).bins[h.bin],
            adjustment: 'gain',
            note: REHEARSAL_NOTE,
            ...(h.serials === undefined ? { qty: String(h.qty ?? 0) } : { serialNos: h.serials }),
          },
          [entityId],
        );
      }
    }
  }
  log('opening stock: 4 companies and hubs, 12 items each');

  const counts: CountReconciliation[] = [];
  for (const entityId of options.entityIds) {
    for (const site of SITES) {
      const holdings = plan.get(`${String(entityId)}${site}`) ?? [];
      counts.push(await scriptedCount(r, { entityId, site, hub: hubOf(site), holdings, itemId }));
      log(`count posted: ${hubOf(site).hub.code}, company ${String(entityId)}`);
    }
  }

  // H1's ledger check over the rehearsal's bins, as the workers principal.
  // Each hub's own bins (receiving and dispatch) and the bins the script made.
  const allBins = [
    ...new Set(
      [...hubs.values()].flatMap((h) => [...h.hub.bins.map((b) => b.id), ...Object.values(h.bins)]),
    ),
  ];
  const mismatches = await executeQuery(
    systemWorkersPrincipal(null),
    { entityIds: [], requestId: newId() },
    (ctx) => checkStockLedger(ctx, { binIds: allBins }),
    { name: 'rehearsal.ledgerCheck', pool: 'app_user' },
  );
  for (const c of counts) {
    c.ledgerCheckRows = mismatches.find((m) => m.entityId === c.entityId)?.rows ?? 0;
  }
  const passed = counts.every((c) => c.ledgerDiffers.length === 0 && c.ledgerCheckRows === 0);
  return { tag, counts, passed, markdown: rehearsalMarkdown(tag, counts, passed) };
}

/** The count of one company in one hub, as the script plays it, then its reconciliation. */
async function scriptedCount(
  r: Runner,
  args: {
    entityId: number;
    site: Site;
    hub: { hub: HubDto; bins: Record<'S1' | 'S2' | 'Q1', string> };
    holdings: Holding[];
    itemId: (n: number) => string;
  },
): Promise<CountReconciliation> {
  const { entityId, hub, holdings, itemId } = args;
  const only = [entityId];
  const untracked = holdings.filter((h) => h.qty !== undefined);
  const tracked = holdings.filter((h) => h.serials !== undefined);
  const [gainLine, lossLine, recountLine, movedLine] = untracked;
  const [missingItem, foundItem] = tracked;
  if (!gainLine || !lossLine || !recountLine || !movedLine || !missingItem || !foundItem) {
    throw new Error('the opening stock is too small for the script');
  }

  const count = await r.run<StockCountDto>(
    startStockCount,
    { entityId, hubId: hub.hub.id, scope: 'hub' },
    only,
  );

  // A transfer into a counted bin while the count is live: one unit of an item to the other
  // storage bin, before either bin's line of it is counted.
  const otherBin = movedLine.bin === 'S1' ? 'S2' : 'S1';
  await r.run(
    transferStock,
    {
      entityId,
      itemId: itemId(movedLine.item),
      fromBinId: hub.bins[movedLine.bin],
      toBinId: hub.bins[otherBin],
      qty: '1',
    },
    only,
  );

  const record = (
    bin: 'S1' | 'S2',
    item: number,
    what: { qty: string } | { serialNos: string[] },
  ) =>
    r.run(
      recordStockCount,
      { countId: count.id, binId: hub.bins[bin], itemId: itemId(item), ...what },
      only,
    );

  for (const h of untracked) {
    const truth = h.qty ?? 0;
    if (h === gainLine) await record(h.bin, h.item, { qty: String(truth + 2) });
    else if (h === lossLine) await record(h.bin, h.item, { qty: String(truth - 1) });
    else if (h === movedLine) {
      await record(h.bin, h.item, { qty: String(truth - 1) });
      await record(otherBin, h.item, { qty: '1' });
    } else if (h === recountLine) {
      // Counted wrong first, then asked for again and counted right.
      await record(h.bin, h.item, { qty: String(truth + 5) });
      await r.run(
        recountStockCount,
        { countId: count.id, binId: hub.bins[h.bin], itemId: itemId(h.item) },
        only,
      );
      await record(h.bin, h.item, { qty: String(truth) });
    } else await record(h.bin, h.item, { qty: String(truth) });
  }
  // A serial missing: the last of the first tracked item is not found.
  const missingSerials = missingItem.serials ?? [];
  await record(missingItem.bin, missingItem.item, { serialNos: missingSerials.slice(0, -1) });
  // A serial found in another bin than the ledger's: the first of the second tracked item.
  const foundSerials = foundItem.serials ?? [];
  await record(foundItem.bin, foundItem.item, { serialNos: foundSerials.slice(1) });
  await record(foundItem.bin === 'S1' ? 'S2' : 'S1', foundItem.item, {
    serialNos: foundSerials.slice(0, 1),
  });

  await r.run(submitStockCount, { countId: count.id }, only);
  const review = await r.read(
    'rehearsal.review',
    (ctx) => getStockCountReview(ctx, { countId: count.id }),
    only,
  );
  const refused = review.lines.filter((l) => l.postRefusal !== null);
  if (refused.length > 0) {
    throw new Error(
      `the count of ${hub.hub.code} for company ${String(entityId)} cannot post: ${refused
        .map((l) => `${l.binCode} ${l.sku} ${l.postRefusal ?? ''}`)
        .join('; ')}`,
    );
  }
  const missingLine = review.lines.find(
    (l) => l.serialNo === missingSerials.at(-1) && l.variance !== null && milli(l.variance) < 0,
  );
  await r.run(
    postStockCount,
    {
      countId: count.id,
      seenChanges: review.lines.filter((l) => l.variance !== null && milli(l.variance) !== 0)
        .length,
      note: REHEARSAL_NOTE,
      serialNotes:
        missingLine === undefined
          ? []
          : [{ lineId: missingLine.lineId, note: `Not found at the count ${REHEARSAL_MARK}` }],
    },
    only,
  );
  const posted = await r.read(
    'rehearsal.review',
    (ctx) => getStockCountReview(ctx, { countId: count.id }),
    only,
  );
  return reconcile(posted, await balancesOf(r, entityId, hub.hub.id));
}

/**
 * A posted count against the ledger: the lines counted and their differences, and for each bin
 * and item counted whether the ledger now holds what was counted.
 */
export function reconcile(
  review: StockCountReviewDto,
  balances: readonly Pick<StockBalanceRowDto, 'binId' | 'itemId' | 'onHand'>[],
): CountReconciliation {
  const lines: ReconciledLine[] = [];
  const byItem = new Map<string, number>();
  const counted = new Map<string, number>();
  for (const l of review.lines) {
    const done = l.counted ?? '0.000';
    const difference = milli(done) - milli(l.expectedAtCount);
    lines.push({
      bin: l.binCode,
      sku: l.sku,
      serialNo: l.serialNo,
      ledgerWhenCounted: l.expectedAtCount,
      counted: done,
      difference: signed(difference),
    });
    byItem.set(l.sku, (byItem.get(l.sku) ?? 0) + difference);
    const key = `${l.binId}|${l.itemId}`;
    counted.set(key, (counted.get(key) ?? 0) + milli(done));
  }
  const onHand = new Map(balances.map((b) => [`${b.binId}|${b.itemId}`, milli(b.onHand)]));
  const ledgerDiffers = [...counted.entries()]
    .filter(([key, q]) => (onHand.get(key) ?? 0) !== q)
    .map(([key]) => {
      const line = review.lines.find((l) => `${l.binId}|${l.itemId}` === key);
      return `${line?.binCode ?? key} ${line?.sku ?? ''}`;
    });
  return {
    entityId: review.count.entityId,
    hubCode: review.count.hubCode,
    hubName: review.count.hubName,
    countId: review.count.id,
    postedAt: review.count.postedAt,
    lines,
    linesCounted: lines.length,
    linesWithDifference: lines.filter((l) => milli(l.difference) !== 0).length,
    differenceByItem: Object.fromEntries(
      [...byItem.entries()].filter(([, m]) => m !== 0).map(([sku, m]) => [sku, signed(m)]),
    ),
    ledgerDiffers,
    ledgerCheckRows: 0,
  };
}

/** The reconciliation as Markdown, for the record: quantities only. */
export function rehearsalMarkdown(
  tag: string,
  counts: readonly CountReconciliation[],
  passed: boolean,
): string {
  const out: string[] = [`## Stock audit rehearsal ${tag}`, ''];
  for (const c of counts) {
    out.push(`### ${c.hubName} (${c.hubCode}), company ${String(c.entityId)}`, '');
    out.push(`- Posted: ${c.postedAt ?? 'not posted'}`);
    out.push(`- Lines counted: ${String(c.linesCounted)}`);
    out.push(`- Lines with a difference: ${String(c.linesWithDifference)}`);
    const items = Object.entries(c.differenceByItem);
    out.push(
      `- Differences by item: ${items.length === 0 ? 'none' : items.map(([sku, d]) => `${sku} ${d}`).join(', ')}`,
    );
    out.push(
      `- The ledger after posting equals the count: ${c.ledgerDiffers.length === 0 ? 'yes' : `no (${c.ledgerDiffers.join('; ')})`}`,
    );
    out.push(
      `- The ledger check answers nothing for these bins: ${c.ledgerCheckRows === 0 ? 'yes' : `no (${String(c.ledgerCheckRows)} rows)`}`,
    );
    out.push('', '| Bin | Item | Serial | Ledger when counted | Counted | Difference |');
    out.push('|---|---|---|---|---|---|');
    for (const l of c.lines) {
      out.push(
        `| ${l.bin} | ${l.sku} | ${l.serialNo ?? ''} | ${l.ledgerWhenCounted} | ${l.counted} | ${l.difference} |`,
      );
    }
    out.push('');
  }
  out.push(`Result: ${passed ? 'every count reconciles with the ledger' : 'FAILED'}`);
  return out.join('\n');
}

/** What `removeRehearsal` did. */
export interface RemovalSummary {
  writtenOff: number;
  hubs: string[];
  items: number;
}

/**
 * Writes off what the rehearsal left, with its reason, and archives its hubs and items. The
 * movements and audit rows stay, as the ledger is append-only, and carry the mark.
 */
export async function removeRehearsal(
  options: Pick<RehearsalOptions, 'operator' | 'entityIds' | 'log'>,
): Promise<RemovalSummary> {
  const r = runner(options.operator);
  const hubs = await liveHubs(r);
  if (hubs.length === 0) {
    throw new RehearsalRefused('No rehearsal is in place on this database.');
  }
  let writtenOff = 0;
  for (const entityId of options.entityIds) {
    for (const hub of hubs) {
      for (const row of await balancesOf(r, entityId, hub.id)) {
        if (milli(row.onHand) === 0) continue;
        const serialNos = row.isSerialTracked
          ? await serialsIn(r, entityId, row.itemId, row.binId)
          : undefined;
        await r.run(
          adjustStock,
          {
            entityId,
            itemId: row.itemId,
            binId: row.binId,
            adjustment: 'loss',
            note: `Rehearsal removed ${REHEARSAL_MARK}`,
            ...(serialNos === undefined ? { qty: row.onHand } : { serialNos }),
          },
          [entityId],
        );
        writtenOff += 1;
      }
    }
  }
  for (const hub of hubs) {
    await r.run(archiveHub, { hubId: hub.id });
    options.log(`hub archived: ${hub.code}`);
  }
  const page = await r.read('rehearsal.items', (ctx) =>
    listItems(ctx, { q: REHEARSAL_CODE, includeArchived: false, limit: 200 }),
  );
  const items = page.items.filter(
    (i) => i.sku.startsWith(REHEARSAL_CODE) && i.name.includes(REHEARSAL_MARK),
  );
  for (const item of items) await r.run(archiveItem, { itemId: item.id });
  options.log(`items archived: ${String(items.length)}`);
  return { writtenOff, hubs: hubs.map((h) => h.code), items: items.length };
}

/** The serials of an item in stock in one bin: the numbers its movements name, each looked up. */
async function serialsIn(
  r: Runner,
  entityId: number,
  itemId: string,
  binId: string,
): Promise<string[]> {
  const card = await r.read(
    'rehearsal.card',
    (ctx) => getStockCard(ctx, { entityId, itemId, limit: 100 }),
    [entityId],
  );
  const numbers = [
    ...new Set(card.movements.map((m) => m.serialNo).filter((s): s is string => s !== null)),
  ];
  const found: string[] = [];
  for (const number of numbers) {
    const hits = await r.read('rehearsal.serial', (ctx) => searchSerials(ctx, { q: number }), [
      entityId,
    ]);
    for (const hit of hits.filter((h) => h.serialNo === number && h.entityId === entityId)) {
      const serial = await r.read(
        'rehearsal.serial',
        (ctx) => getSerial(ctx, { entityId, serialId: hit.id }),
        [entityId],
      );
      if (serial.state === 'in_stock' && serial.bin?.id === binId) found.push(serial.serialNo);
    }
  }
  return found;
}
