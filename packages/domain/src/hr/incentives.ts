import {
  DomainError,
  ORDER_METRICS,
  type IncentiveMode,
  type IncentiveOutcome,
  type IncentiveRelease,
  type IncentiveSlab,
  type Money,
  type TargetMetric,
} from '@shakti/contracts';
import { divideHalfUp, moneyFromPaise, toPaise } from '../money/paise';

// HR3 the incentive engine's arithmetic (docs/03-roadmap-appendix/phase5.md §8.3): what a month's
// slab gives for R1's figures, spread over the orders counted, in paise. Pure; the rules, targets
// and figures come from the close's definers. Units (calls, qualified leads, orders, kW) are kept
// in thousandths, a target's share in hundredths of a percent, and every comparison is exact.

/** Units are thousandths: a kW figure has three decimals at most. */
const UNIT_SCALE = 1_000n;
/** A slab's start, hundredths of a percent, over 100 % in those hundredths. */
const PCT_SCALE = 10_000n;

/** A non-negative decimal as an integer of `scale` decimals, rounded half-up past them. */
export function decimalToScaled(value: string, scale: number): bigint {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value.trim());
  const whole = match?.[1];
  if (whole === undefined) throw new DomainError('internal', `not a decimal: ${value}`);
  const fraction = match?.[2] ?? '';
  const kept = fraction.slice(0, scale).padEnd(scale, '0');
  const scaled = BigInt(whole) * 10n ** BigInt(scale) + BigInt(kept || '0');
  const next = fraction.charAt(scale);
  return next !== '' && Number(next) >= 5 ? scaled + 1n : scaled;
}

/** Thousandths as a decimal string with three places: `1500n` → `"1.500"`. */
export function unitsText(thousandths: bigint): string {
  return `${(thousandths / UNIT_SCALE).toString()}.${(thousandths % UNIT_SCALE).toString().padStart(3, '0')}`;
}

interface ScaledSlab {
  fromPct: string;
  /** Hundredths of a percent. */
  pct: bigint;
  rate: bigint;
}

function scaledSlabs(slabs: readonly IncentiveSlab[]): ScaledSlab[] {
  return slabs
    .map((s) => ({
      fromPct: s.fromPct,
      pct: decimalToScaled(s.fromPct, 2),
      rate: toPaise(s.perUnit),
    }))
    .sort((a, b) => (a.pct < b.pct ? -1 : a.pct > b.pct ? 1 : 0));
}

export interface SlabFacts {
  mode: IncentiveMode;
  slabs: readonly IncentiveSlab[];
  /** The person's monthly target for the metric; null or 0 when they have none. */
  target: string | null;
  /** R1's figure for the month. */
  actual: string;
}

export interface SlabResult {
  outcome: IncentiveOutcome;
  amount: Money;
  /** The highest slab the month reached, and its rate. */
  slabPct: string | null;
  rate: Money | null;
}

interface Scaled {
  slabs: ScaledSlab[];
  /** The target in thousandths of a unit. */
  target: bigint;
  /** The actual in thousandths of a unit. */
  actual: bigint;
  /** The index of the highest slab reached. */
  reached: number;
}

function scale(facts: SlabFacts): Scaled | SlabResult {
  const target = facts.target === null ? 0n : decimalToScaled(facts.target, 3);
  const none = { amount: '0.00', slabPct: null, rate: null } as const;
  if (target <= 0n) return { outcome: 'no_target', ...none };
  const actual = decimalToScaled(facts.actual, 3);
  const slabs = scaledSlabs(facts.slabs);
  // A slab is reached when actual / target ≥ pct / 100 %, so actual × 10,000 ≥ target × pct.
  let reached = -1;
  slabs.forEach((s, i) => {
    if (actual * PCT_SCALE >= target * s.pct) reached = i;
  });
  // Nothing counted pays nothing, whatever the first slab.
  if (reached < 0 || actual === 0n) return { outcome: 'below_slab', ...none };
  return { slabs, target, actual, reached };
}

const isResult = (v: Scaled | SlabResult): v is SlabResult => 'outcome' in v;

/**
 * What the first `units` thousandths of the month pay, in paise × `UNIT_SCALE` × `PCT_SCALE`:
 * `flat`, every unit at the rate of the slab the month reached; `stepped`, each slab's rate for
 * the units inside it (the units below the first slab pay nothing).
 */
function paidFor(s: Scaled, mode: IncentiveMode, units: bigint): bigint {
  if (mode === 'flat') {
    const reached = s.slabs[s.reached];
    if (reached === undefined) return 0n;
    return units * reached.rate * PCT_SCALE;
  }
  // Slab i covers target × pct_i to target × pct_(i+1), here in thousandths × PCT_SCALE.
  const at = units * PCT_SCALE;
  let total = 0n;
  s.slabs.forEach((slab, i) => {
    const from = s.target * slab.pct;
    const next = s.slabs[i + 1];
    const to = next === undefined ? null : s.target * next.pct;
    if (at <= from) return;
    const inside = (to === null || at < to ? at : to) - from;
    total += inside * slab.rate;
  });
  return total;
}

const PAID_SCALE = UNIT_SCALE * PCT_SCALE;

/**
 * The month's incentive under a rule for R1's figure against the person's monthly target: none
 * without a target (`no_target`) or short of the first slab, or with nothing counted
 * (`below_slab`); else `earned`, `flat` or `stepped`, rounded half-up to the paisa. Pure.
 */
export function slabAmount(facts: SlabFacts): SlabResult {
  const s = scale(facts);
  if (isResult(s)) return s;
  const reached = s.slabs[s.reached];
  if (reached === undefined) throw new DomainError('internal', 'no slab reached');
  return {
    outcome: 'earned',
    amount: moneyFromPaise(divideHalfUp(paidFor(s, facts.mode, s.actual), PAID_SCALE)),
    slabPct: reached.fromPct,
    rate: moneyFromPaise(reached.rate),
  };
}

export interface OrderUnits {
  orderId: string;
  /** The order's units: 1 for orders, its kW (three decimals) for kW. */
  units: string;
}

export interface OrderPart extends OrderUnits {
  amount: Money;
}

/**
 * An `orders` or `kw` accrual spread over the orders counted, in the order they were confirmed:
 * each order is paid what its units add to the month (in `stepped` mode the first units take the
 * first slab's rate), rounded down to the paisa, and the last order takes the remainder, so the
 * parts always sum to `slabAmount()`'s amount. Pure.
 */
export function splitByOrder(facts: SlabFacts, orders: readonly OrderUnits[]): OrderPart[] {
  const total = toPaise(slabAmount(facts).amount);
  if (orders.length === 0) {
    if (total !== 0n) throw new DomainError('internal', 'an accrual with no order to spread on');
    return [];
  }
  const s = scale(facts);
  let before = 0n;
  let cumulative = 0n;
  return orders.map((order, i) => {
    cumulative += decimalToScaled(order.units, 3);
    let upTo: bigint;
    if (i === orders.length - 1) upTo = total;
    else if (isResult(s)) upTo = 0n;
    else {
      const paid = paidFor(s, facts.mode, cumulative) / PAID_SCALE;
      upTo = paid < total ? paid : total;
    }
    const amount = upTo - before;
    before = upTo;
    return { ...order, amount: moneyFromPaise(amount) };
  });
}

// ---------------------------------------------------------------------------------------------
// The month's close: every person holding a rule's role, under the rule in force for the month.

export interface CloseRule {
  id: string;
  roleKey: string;
  metric: TargetMetric;
  mode: IncentiveMode;
  releaseOn: IncentiveRelease;
  slabs: IncentiveSlab[];
}

export interface ClosePerson {
  userId: string;
  roleKey: string;
  /** The monthly caller targets in force for the month, by metric. */
  targets: Partial<Record<TargetMetric, string>>;
}

/** R1's figures for one person, with the orders counted (each with its kW) in confirmation order. */
export interface CloseActuals {
  calls: number;
  qualified: number;
  orders: number;
  kw: string;
  counted: readonly { orderId: string; kw: string }[];
}

/** One accrual the close makes. */
export interface CloseAccrual {
  userId: string;
  ruleId: string;
  releaseOn: IncentiveRelease;
  outcome: IncentiveOutcome;
  target: string | null;
  actual: string;
  slabPct: string | null;
  rate: Money | null;
  /** The units it is paid on: the month's for calls and qualified leads, its order's otherwise. */
  measure: string | null;
  orderId: string | null;
  amount: Money;
}

function actualOf(metric: TargetMetric, a: CloseActuals | undefined): string {
  if (a === undefined) return '0';
  switch (metric) {
    case 'calls':
      return String(a.calls);
    case 'qualified':
      return String(a.qualified);
    case 'orders':
      return String(a.orders);
    case 'kw':
      return a.kw;
  }
}

/**
 * The accruals of a month's close (docs/03-roadmap-appendix/phase5.md §8.3): for every rule and
 * every person holding its role, the person's monthly target for its metric and R1's figure give
 * the slab and the amount. A person with no target, or short of the first slab, gets one nil
 * accrual saying so; a calls or qualified accrual is one row; an orders or kW accrual is spread
 * over its orders. Pure.
 */
export function planClose(
  rules: readonly CloseRule[],
  people: readonly ClosePerson[],
  actuals: ReadonlyMap<string, CloseActuals>,
): CloseAccrual[] {
  const out: CloseAccrual[] = [];
  for (const rule of rules) {
    const byOrder = (ORDER_METRICS as readonly string[]).includes(rule.metric);
    for (const person of people.filter((p) => p.roleKey === rule.roleKey)) {
      const a = actuals.get(person.userId);
      const facts: SlabFacts = {
        mode: rule.mode,
        slabs: rule.slabs,
        target: person.targets[rule.metric] ?? null,
        actual: actualOf(rule.metric, a),
      };
      const result = slabAmount(facts);
      const base = {
        userId: person.userId,
        ruleId: rule.id,
        releaseOn: rule.releaseOn,
        outcome: result.outcome,
        target: facts.target,
        actual: facts.actual,
        slabPct: result.slabPct,
        rate: result.rate,
      };
      if (result.outcome !== 'earned') {
        out.push({ ...base, measure: null, orderId: null, amount: '0.00' });
      } else if (!byOrder) {
        out.push({ ...base, measure: facts.actual, orderId: null, amount: result.amount });
      } else {
        const orders = (a?.counted ?? []).map((o) => ({
          orderId: o.orderId,
          units: rule.metric === 'orders' ? '1' : unitsText(decimalToScaled(o.kw, 3)),
        }));
        for (const part of splitByOrder(facts, orders)) {
          out.push({ ...base, measure: part.units, orderId: part.orderId, amount: part.amount });
        }
      }
    }
  }
  return out;
}
