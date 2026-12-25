import { JOB_COST_TYPES, type JobCostType } from '@shakti/contracts';
import { toPaise } from '../money/paise';
import { WORKSHOP_DEFAULTS } from '../workshop-defaults';

/**
 * FN6 job costing (docs/03-roadmap-appendix/phase5.md §8.2, PRD FIN-05): the pure roll-up of a
 * job's costs, budget and revenue into its margin, and the groups the summaries add jobs into.
 * Every amount is `bigint` paise. A job is a sales order with its projects; its entries are the
 * `job_cost_entries` of the order and of every project of it.
 */

/** One job cost entry: its type and its signed amount (a reversal, a return or a credit counts down). */
export interface JobCostEntryAmount {
  readonly type: JobCostType;
  readonly amount: bigint;
}

/** An order's budget: its bill of materials at cost, and how many of its items had no cost. */
export interface JobBudgetAmount {
  readonly amount: bigint;
  readonly uncostedItems: number;
}

export interface JobCostInput {
  readonly entries: readonly JobCostEntryAmount[];
  /** None for an order that has no budget. */
  readonly budget: JobBudgetAmount | null;
  /** The taxable value of each revenue voucher, signed: a sale counts up, a credit note down. */
  readonly revenue: readonly bigint[];
}

export type JobCostAmounts = Readonly<Record<JobCostType, bigint>>;

export interface JobCostRollup {
  readonly costs: JobCostAmounts;
  readonly totalCost: bigint;
  readonly budget: bigint | null;
  /** The actual material less the budget (the budget is material); null without a budget. */
  readonly variance: bigint | null;
  readonly revenue: bigint;
  /** Revenue less total cost. */
  readonly margin: bigint;
  /** The margin as a share of revenue in basis points; null while revenue is zero or below. */
  readonly marginShareBp: number | null;
  /** No revenue yet: nothing invoiced, or credit notes have taken it to zero or below. */
  readonly noRevenue: boolean;
  /** No revenue because credit notes took back all that was billed. */
  readonly credited: boolean;
  /** The budget is missing, or some of its items had no cost when it was taken. */
  readonly budgetIncomplete: boolean;
}

function zeroCosts(): Record<JobCostType, bigint> {
  return Object.fromEntries(JOB_COST_TYPES.map((t) => [t, 0n])) as Record<JobCostType, bigint>;
}

/** `numerator / denominator` rounded half away from zero; the denominator is above zero. */
function divideRounded(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n;
  const abs = negative ? -numerator : numerator;
  const rounded = (abs * 2n + denominator) / (denominator * 2n);
  return negative ? -rounded : rounded;
}

/** The margin's share of revenue in basis points (1 % is 100), or null while revenue is not above zero. */
export function marginShareBp(margin: bigint, revenue: bigint): number | null {
  if (revenue <= 0n) return null;
  return Number(divideRounded(margin * 10_000n, revenue));
}

/** One job's cost by type, total, budget and variance, revenue and margin. */
export function rollupJobCost(input: JobCostInput): JobCostRollup {
  const costs = zeroCosts();
  for (const entry of input.entries) costs[entry.type] += entry.amount;
  const totalCost = JOB_COST_TYPES.reduce((sum, t) => sum + costs[t], 0n);
  const revenue = input.revenue.reduce((sum, v) => sum + v, 0n);
  const margin = revenue - totalCost;
  const budget = input.budget?.amount ?? null;
  return {
    costs,
    totalCost,
    budget,
    variance: budget === null ? null : costs.material - budget,
    revenue,
    margin,
    marginShareBp: marginShareBp(margin, revenue),
    noRevenue: revenue <= 0n,
    credited: revenue <= 0n && input.revenue.some((v) => v < 0n),
    budgetIncomplete: input.budget === null || input.budget.uncostedItems > 0,
  };
}

/**
 * Whether a job used more material than its budget. A job without a full budget (none, or items
 * that had no cost when it was taken) is never over: its budget is smaller than the job, so being
 * past it says nothing.
 */
export function overBudget(rollup: Pick<JobCostRollup, 'variance' | 'budgetIncomplete'>): boolean {
  return !rollup.budgetIncomplete && rollup.variance !== null && rollup.variance > 0n;
}

/** Jobs added up: each job counted once in every group it names. */
export interface JobCostGroup {
  readonly key: string;
  readonly jobs: number;
  readonly costs: JobCostAmounts;
  readonly totalCost: bigint;
  /**
   * The budgets of the group's jobs that have a full one, the material of those same jobs, and how
   * it stands to them. A job without a full budget is in none of the three, as it is never over
   * (`overBudget()`): its material would count as over a budget that left items out.
   */
  readonly budget: bigint;
  readonly budgetedMaterial: bigint;
  readonly variance: bigint;
  /**
   * The revenue of the jobs that have any, and that revenue less the costs of the same jobs. A job
   * not billed yet, or credited in full, is in neither: its costs, or its credit past its sales,
   * would make a loss of what the others were billed. Its costs are in `totalCost`.
   */
  readonly revenue: bigint;
  readonly margin: bigint;
  readonly marginShareBp: number | null;
  /** How many of the group's jobs have no revenue, how many of those were credited in full. */
  readonly noRevenueJobs: number;
  readonly creditedJobs: number;
  /** How many have an incomplete budget. */
  readonly budgetIncompleteJobs: number;
}

export interface GroupedJob {
  readonly rollup: JobCostRollup;
  /**
   * The groups the job counts in: its company's or its segment's one, or each engineer who
   * visited it, so the engineers' groups do not add up to the company's (point 14 (d)).
   */
  readonly groups: readonly string[];
}

interface MutableGroup {
  jobs: number;
  costs: Record<JobCostType, bigint>;
  budget: bigint;
  budgetedMaterial: bigint;
  revenue: bigint;
  /** What the jobs with revenue cost. */
  billedCost: bigint;
  noRevenueJobs: number;
  creditedJobs: number;
  budgetIncompleteJobs: number;
}

/** The groups, in the order each was first named, with each job counted once in each of its groups. */
export function rollupJobCosts(jobs: readonly GroupedJob[]): JobCostGroup[] {
  const groups = new Map<string, MutableGroup>();
  for (const job of jobs) {
    for (const key of new Set(job.groups)) {
      let g = groups.get(key);
      if (g === undefined) {
        g = {
          jobs: 0,
          costs: zeroCosts(),
          budget: 0n,
          budgetedMaterial: 0n,
          revenue: 0n,
          billedCost: 0n,
          noRevenueJobs: 0,
          creditedJobs: 0,
          budgetIncompleteJobs: 0,
        };
        groups.set(key, g);
      }
      const r = job.rollup;
      g.jobs += 1;
      for (const t of JOB_COST_TYPES) g.costs[t] += r.costs[t];
      if (!r.budgetIncomplete && r.budget !== null) {
        g.budget += r.budget;
        g.budgetedMaterial += r.costs.material;
      }
      if (r.noRevenue) {
        g.noRevenueJobs += 1;
        if (r.credited) g.creditedJobs += 1;
      } else {
        g.revenue += r.revenue;
        g.billedCost += r.totalCost;
      }
      if (r.budgetIncomplete) g.budgetIncompleteJobs += 1;
    }
  }
  return [...groups].map(([key, g]) => {
    const totalCost = JOB_COST_TYPES.reduce((sum, t) => sum + g.costs[t], 0n);
    const margin = g.revenue - g.billedCost;
    return {
      key,
      jobs: g.jobs,
      costs: g.costs,
      totalCost,
      budget: g.budget,
      budgetedMaterial: g.budgetedMaterial,
      variance: g.budgetedMaterial - g.budget,
      revenue: g.revenue,
      margin,
      marginShareBp: marginShareBp(margin, g.revenue),
      noRevenueJobs: g.noRevenueJobs,
      creditedJobs: g.creditedJobs,
      budgetIncompleteJobs: g.budgetIncompleteJobs,
    };
  });
}

/** A Tally voucher as TC2 keeps it: its amount with GST and its ledger entries. */
export interface VoucherForTaxableValue {
  readonly amount: string;
  readonly ledgerEntries: readonly { readonly ledgerName: string; readonly amount: string }[];
}

function escapeForPattern(word: string): string {
  return word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** A name that holds one of the words, each as a whole word, in any case. */
function wholeWords(words: readonly string[]): RegExp {
  return new RegExp(
    `(^|[^\\p{L}\\p{N}])(${words.map(escapeForPattern).join('|')})(?=$|[^\\p{L}\\p{N}])`,
    'iu',
  );
}

const GST_LEDGER_WORDS = WORKSHOP_DEFAULTS.finance.gstLedgerWords;
/** Built once: the job-cost summary tests every ledger entry of a period's vouchers against it. */
const GST_LEDGER = wholeWords(GST_LEDGER_WORDS);

/** Whether a ledger's name holds one of the words, each as a whole word, in any case. */
export function isGstLedger(
  ledgerName: string,
  words: readonly string[] = GST_LEDGER_WORDS,
): boolean {
  if (words.length === 0) return false;
  return (words === GST_LEDGER_WORDS ? GST_LEDGER : wholeWords(words)).test(ledgerName);
}

/**
 * A sales voucher's or credit note's taxable value, without GST (question 10 (a), the lead's
 * decision of 01-12-2026, point 14 (a)): its amount less the absolute amounts of its entries on
 * GST ledgers, never below zero. Tally's voucher carries the total with GST and no taxable value
 * of its own, and its ledgers come without their groups, so a GST ledger is known by its name.
 */
export function voucherTaxableValue(
  voucher: VoucherForTaxableValue,
  words: readonly string[] = GST_LEDGER_WORDS,
): bigint {
  let gst = 0n;
  for (const entry of voucher.ledgerEntries) {
    if (!isGstLedger(entry.ledgerName, words)) continue;
    const amount = toPaise(entry.amount);
    gst += amount < 0n ? -amount : amount;
  }
  const taxable = toPaise(voucher.amount) - gst;
  return taxable > 0n ? taxable : 0n;
}
