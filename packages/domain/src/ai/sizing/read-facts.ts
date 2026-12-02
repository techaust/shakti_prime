import {
  isStaleSizing,
  ItemCategorySchema,
  ItemUnitSchema,
  SegmentSchema,
  type ItemCategory,
  type ItemUnit,
  type QuoteChoiceDto,
  type Segment,
  type SizingDto,
  type SizingKind,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { latestSizing } from '../../queries/crm/latest-sizing';
import { previewLineAvailability } from '../../queries/inventory/availability';
import { loadQuoteBuilder } from '../../queries/sales/quote-builder';
import { AGENT_DEFAULTS } from '../agent-defaults';
import type {
  CandidateComponent,
  SizedFacts,
  SizedPart,
  SizingCandidate,
  SizingFacts,
} from './facts';

// Reads what the Sizing & Quote agent knows of one sized lead (AG1), as the agent itself, inside
// its own request context: every read runs under the agent's policies (crm.lead.read and
// crm.account.read for its company, pricing.read, sales.quote.create, inventory.stock.read), so it
// sees only what it may. Prices are read only where the quote builder lists them and are dropped
// at once; availability is kept as its status and date, never its count.

/** The kind of sizing a segment's quote relies on; the agent quotes only these segments. */
const SIZED_KIND: Partial<Record<Segment, SizingKind>> = {
  farmer_pumps: 'pump',
  residential_rooftop: 'rooftop',
};

/** The quotes of a lead that still stand: while one does, the agent proposes nothing. */
const LIVE_QUOTE_STATES = ['draft', 'sent', 'accepted'];

/** The categories of the lines the model chooses beside the sized parts. */
const CHOSEN_CATEGORIES: ReadonlySet<ItemCategory> = new Set([
  'controller',
  'inverter',
  'structure',
  'cable',
  'pipe',
  'other',
]);

/** The order the candidates are listed in after the sized parts. */
const CATEGORY_ORDER: readonly (ItemCategory | 'kit')[] = [
  'kit',
  'controller',
  'inverter',
  'structure',
  'cable',
  'pipe',
  'other',
];

/** The sized event: one sizing a person recorded on one lead. */
export interface SizedLead {
  entityId: number;
  opportunityId: string;
  /** The sizing the event names (its `aggregateId`). */
  sizingId: string;
}

type ReadContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The gate's answer: the lead and its sizing, when a run may go on. */
export interface SizingGate {
  segment: Segment;
  ownerId: string | null;
  sizing: SizingDto;
}

/**
 * Whether a run may go on (AG1 point 1), read as the agent: the lead is open, of a segment whose
 * quote relies on a sizing, the event's sizing is the newest one a person recorded on it, from
 * today's engine, in bounds and of the segment's kind, a pump sizing has a chosen pump whose duty
 * point is in bounds, and the lead has no quote that still stands. Undefined otherwise.
 */
export async function readSizingGate(
  ctx: ReadContext,
  lead: SizedLead,
): Promise<SizingGate | undefined> {
  const o = schema.opportunities;
  const p = schema.pipelines;
  const [row] = await ctx.tx
    .select({ segment: p.segment, state: o.state, ownerId: o.ownerId })
    .from(o)
    .innerJoin(p, eq(p.id, o.pipelineId))
    .where(and(eq(o.id, lead.opportunityId), eq(o.entityId, lead.entityId), isNull(o.archivedAt)))
    .limit(1);
  const segment = SegmentSchema.safeParse(row?.segment);
  if (row === undefined || !segment.success || row.state !== 'open') return undefined;
  const kind = SIZED_KIND[segment.data];
  if (kind === undefined) return undefined;

  const sizing = await latestSizing(ctx, {
    entityId: lead.entityId,
    opportunityId: lead.opportunityId,
    kind,
  });
  if (sizing === null || isStaleSizing(sizing)) return undefined;
  if (sizing.id !== lead.sizingId || !sizing.inBounds || sizing.kind !== kind) return undefined;
  if (sizing.kind === 'pump') {
    const duty = sizing.result.dutyPoint;
    if (sizing.itemId === null || duty === null || !duty.inBounds) return undefined;
  }

  const q = schema.quotes;
  const [live] = await ctx.tx
    .select({ id: q.id })
    .from(q)
    .where(
      and(
        eq(q.opportunityId, lead.opportunityId),
        eq(q.entityId, lead.entityId),
        inArray(q.state, LIVE_QUOTE_STATES),
      ),
    )
    .limit(1);
  if (live !== undefined) return undefined;
  return { segment: segment.data, ownerId: row.ownerId, sizing };
}

/** The sizing in figures, as the prompt and the filter read it. */
function sizedFacts(sizing: SizingDto): SizedFacts {
  if (sizing.kind === 'rooftop') {
    const r = sizing.result.rooftop;
    return {
      kind: 'rooftop',
      recommendedKwp: r.recommendedKwp,
      moduleCount: r.moduleCount,
      moduleWp: sizing.result.constants.moduleWp,
      boundBy: r.boundBy,
    };
  }
  const solar = sizing.result.solar;
  const moduleWp = sizing.result.constants.moduleWp;
  return {
    kind: 'pump',
    drive: sizing.inputs.drive,
    pumpType: sizing.inputs.pumpType,
    headM: sizing.result.head.tdhM,
    flowLph: sizing.inputs.flowLph,
    requiredHp: sizing.result.power.requiredHp,
    standardHp: sizing.result.power.standardHp,
    pipeLengthM: sizing.inputs.pipeLengthM,
    // The gate let only a sizing with a chosen pump through.
    pumpItemId: sizing.itemId ?? '',
    solar:
      solar === null || moduleWp === null
        ? null
        : { moduleCount: solar.moduleCount, arrayKwp: solar.arrayKwp, moduleWp },
  };
}

/** An item's specifications as numbers and words only, at most twelve, keys as written. */
function specsOf(json: unknown): Record<string, number | string> {
  if (json === null || typeof json !== 'object' || Array.isArray(json)) return {};
  return Object.fromEntries(
    Object.entries(json as Record<string, unknown>)
      .filter(
        (e): e is [string, number | string] =>
          /^[A-Za-z][A-Za-z0-9]{0,29}$/.test(e[0]) &&
          ((typeof e[1] === 'number' && Number.isFinite(e[1])) ||
            (typeof e[1] === 'string' && e[1].trim() !== '')),
      )
      .slice(0, 12)
      .map(([k, v]) => [k, typeof v === 'string' ? v.trim().slice(0, 40) : v]),
  );
}

interface ItemRow {
  id: string;
  name: string;
  category: ItemCategory;
  unit: ItemUnit;
  isDcr: boolean;
  specs: Record<string, number | string>;
}

/** The catalogue items named, with their category, unit, DCR mark and specifications. */
async function readItems(ctx: ReadContext, ids: readonly string[]): Promise<Map<string, ItemRow>> {
  if (ids.length === 0) return new Map();
  const i = schema.items;
  const rows = await ctx.tx
    .select({
      id: i.id,
      name: i.name,
      category: i.category,
      unit: i.unit,
      isDcr: i.isDcr,
      specs: i.specsJson,
    })
    .from(i)
    .where(inArray(i.id, [...ids]));
  return new Map(
    rows.flatMap((r) => {
      const category = ItemCategorySchema.safeParse(r.category);
      const unit = ItemUnitSchema.safeParse(r.unit);
      if (!category.success || !unit.success) return [];
      return [
        [
          r.id,
          {
            id: r.id,
            name: r.name,
            category: category.data,
            unit: unit.data,
            isDcr: r.isDcr,
            specs: specsOf(r.specs),
          },
        ],
      ];
    }),
  );
}

/** The items each kit holds, with how many. */
async function readKitComponents(
  ctx: ReadContext,
  kitIds: readonly string[],
): Promise<Map<string, CandidateComponent[]>> {
  const byKit = new Map<string, CandidateComponent[]>();
  if (kitIds.length === 0) return byKit;
  const kc = schema.kitComponents;
  const rows = await ctx.tx
    .select({ kitId: kc.kitId, itemId: kc.itemId, qty: kc.qty })
    .from(kc)
    .where(inArray(kc.kitId, [...kitIds]));
  const items = await readItems(ctx, [...new Set(rows.map((r) => r.itemId))]);
  for (const r of rows) {
    const item = items.get(r.itemId);
    // A kit whose item the agent cannot read is never offered: its checks would be incomplete.
    const list = byKit.get(r.kitId) ?? [];
    if (item === undefined) list.push({ ...UNREADABLE, itemId: r.itemId });
    else {
      list.push({
        itemId: item.id,
        category: item.category,
        isDcr: item.isDcr,
        specs: item.specs,
        unit: item.unit,
        qty: Number(r.qty),
      });
    }
    byKit.set(r.kitId, list);
  }
  return byKit;
}

/** A kit component the agent could not read: it keeps the kit off the list. */
const UNREADABLE: CandidateComponent = {
  itemId: '',
  category: 'other',
  isDcr: false,
  specs: {},
  unit: 'nos',
  qty: Number.NaN,
};

/** A module of the sizing's own Wp. */
const moduleOfWp = (specs: Readonly<Record<string, number | string>>, wp: number): boolean =>
  specs.wp === wp;

/**
 * The sized parts a candidate fills, or undefined when it may not be offered: a pump other than
 * the sizing's, a module of another Wp, a kit that holds either, or more or fewer than the sized
 * count; a motor or battery, which no sized quote carries.
 */
function partsOf(
  components: readonly CandidateComponent[],
  sized: SizedFacts,
): SizedPart[] | undefined {
  if (components.some((c) => !Number.isFinite(c.qty) || c.qty <= 0)) return undefined;
  const pumps = components.filter((c) => c.category === 'pump');
  const modules = components.filter((c) => c.category === 'solar_module');
  const pumpUnits = pumps.reduce((n, c) => n + c.qty, 0);
  const moduleUnits = modules.reduce((n, c) => n + c.qty, 0);
  const parts: SizedPart[] = [];
  if (pumps.length > 0) {
    if (sized.kind !== 'pump' || pumpUnits !== 1) return undefined;
    if (pumps.some((c) => c.itemId !== sized.pumpItemId)) return undefined;
    parts.push('pump');
  }
  if (modules.length > 0) {
    const want =
      sized.kind === 'rooftop'
        ? { count: sized.moduleCount, wp: sized.moduleWp }
        : sized.solar === null
          ? undefined
          : { count: sized.solar.moduleCount, wp: sized.solar.moduleWp };
    if (want === undefined || moduleUnits !== want.count) return undefined;
    if (modules.some((c) => !moduleOfWp(c.specs, want.wp))) return undefined;
    parts.push('modules');
  }
  return parts;
}

/** The candidate an item or kit of the builder's list makes, or undefined when it is not offered. */
function candidateOf(
  choice: QuoteChoiceDto,
  sized: SizedFacts,
  items: ReadonlyMap<string, ItemRow>,
  kits: ReadonlyMap<string, CandidateComponent[]>,
): Omit<SizingCandidate, 'label' | 'availability'> | undefined {
  const moduleCount =
    sized.kind === 'rooftop' ? sized.moduleCount : (sized.solar?.moduleCount ?? null);
  if (choice.kind === 'item') {
    const item = items.get(choice.id);
    if (item === undefined) return undefined;
    const component: CandidateComponent = {
      itemId: item.id,
      category: item.category,
      isDcr: item.isDcr,
      specs: item.specs,
      unit: item.unit,
      qty: 1,
    };
    const base = {
      kind: 'item' as const,
      id: item.id,
      name: item.name,
      category: item.category,
      unit: item.unit,
      isDcr: item.isDcr,
      specs: item.specs,
      components: [component],
    };
    if (item.category === 'pump') {
      return sized.kind === 'pump' && item.id === sized.pumpItemId
        ? { ...base, fills: ['pump'], sizedQty: 1 }
        : undefined;
    }
    if (item.category === 'solar_module') {
      const wp = sized.kind === 'rooftop' ? sized.moduleWp : (sized.solar?.moduleWp ?? null);
      return moduleCount !== null && moduleCount > 0 && wp !== null && moduleOfWp(item.specs, wp)
        ? { ...base, fills: ['modules'], sizedQty: moduleCount }
        : undefined;
    }
    if (!CHOSEN_CATEGORIES.has(item.category)) return undefined;
    return { ...base, fills: [], sizedQty: null };
  }
  const components = kits.get(choice.id);
  if (components === undefined || components.length === 0) return undefined;
  if (components.some((c) => c.category === 'motor' || c.category === 'battery')) return undefined;
  const fills = partsOf(components, sized);
  if (fills === undefined) return undefined;
  return {
    kind: 'kit',
    id: choice.id,
    name: choice.name,
    category: 'kit',
    unit: 'set',
    isDcr: false,
    specs: {},
    components,
    fills,
    sizedQty: fills.length === 0 ? null : 1,
  };
}

/** Where a candidate is listed: the pump's first, then the modules', then by category and name. */
function rank(c: Omit<SizingCandidate, 'label' | 'availability'>): number {
  if (c.fills.includes('pump')) return 0;
  if (c.fills.includes('modules')) return 1;
  return 2 + CATEGORY_ORDER.indexOf(c.category);
}

/**
 * The facts of one sized lead, or undefined when the gate does not let a run go on. The candidates
 * are the items and kits the quote builder lists for the lead (`loadQuoteBuilder`, read as the
 * agent), at most `AGENT_DEFAULTS.sizing.candidatesOffered`, the sized parts first, each with its
 * availability at the quantity it would be quoted; their prices are never kept.
 */
export async function readSizingFacts(
  ctx: ReadContext,
  lead: SizedLead,
  now: Date,
): Promise<SizingFacts | undefined> {
  const gate = await readSizingGate(ctx, lead);
  if (gate === undefined) return undefined;
  const sized = sizedFacts(gate.sizing);

  const builder = await loadQuoteBuilder(
    ctx,
    { entityId: lead.entityId, opportunityId: lead.opportunityId },
    now,
  );
  const itemIds = builder.choices.filter((c) => c.kind === 'item').map((c) => c.id);
  const kitIds = builder.choices.filter((c) => c.kind === 'kit').map((c) => c.id);
  const pumpId = sized.kind === 'pump' ? [sized.pumpItemId] : [];
  const items = await readItems(ctx, [...new Set([...itemIds, ...pumpId])]);
  const kits = await readKitComponents(ctx, kitIds);

  const offered = builder.choices
    .flatMap((choice) => {
      const c = candidateOf(choice, sized, items, kits);
      return c === undefined ? [] : [c];
    })
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1))
    .slice(0, AGENT_DEFAULTS.sizing.candidatesOffered);

  const availability =
    offered.length === 0
      ? undefined
      : await previewLineAvailability(ctx, {
          entityId: lead.entityId,
          lines: offered.map((c, i) => ({
            position: i + 1,
            ...(c.kind === 'item' ? { itemId: c.id } : { kitId: c.id }),
            qty: String(c.sizedQty ?? 1),
          })),
        });
  const byPosition = new Map(
    (availability?.lines ?? []).map((l) => [
      l.position,
      { status: l.status, expectedOn: l.expectedOn },
    ]),
  );

  const pumpItem = sized.kind === 'pump' ? items.get(sized.pumpItemId) : undefined;
  return {
    entityId: lead.entityId,
    opportunityId: lead.opportunityId,
    segment: gate.segment,
    ownerId: gate.ownerId,
    sizing: gate.sizing,
    sized,
    pump: pumpItem === undefined ? null : { name: pumpItem.name, specs: pumpItem.specs },
    candidates: offered.map((c, i) => ({
      ...c,
      label: `C${String(i + 1)}`,
      availability: byPosition.get(i + 1) ?? null,
    })),
  };
}
