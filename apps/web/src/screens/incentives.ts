// HR3 incentives (docs/03-roadmap-appendix/phase5.md §8.3): what the screens read from their
// address. Pure, so the pages and their tests share them.

import type {
  IncentivePayeeKind,
  IncentiveStatementLineDto,
  TargetMetric,
} from '@shakti/contracts';
import type { Route } from 'next';
import { withQuery } from './grown-list';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** `?month=2026-10`, a calendar month. */
export function monthParam(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw !== undefined && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? raw : undefined;
}

/** `?payee=person:<id>` or `partner:<id>`, the statement asked for. */
export function payeeParam(
  value: string | string[] | undefined,
): { kind: IncentivePayeeKind; id: string } | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  const match = raw === undefined ? null : /^(person|partner):(.+)$/.exec(raw);
  const id = match?.[2];
  if (match === null || id === undefined || !UUID.test(id)) return undefined;
  return { kind: match[1] === 'partner' ? 'partner' : 'person', id };
}

/** `?kind=partner`, the list of referral partners; the staff's without it. */
export const kindParam = (value: string | string[] | undefined): IncentivePayeeKind =>
  value === 'partner' ? 'partner' : 'person';

/** The screen's address for a company, a month and, when given, a payee or how much of a list. */
export function incentivesHref(
  entityId: number,
  month: string,
  more: {
    payee?: { kind: IncentivePayeeKind; id: string };
    kind?: IncentivePayeeKind;
    q?: string | undefined;
    show?: string;
  } = {},
): Route {
  const { payee, kind, q, show } = more;
  return withQuery('/hr/incentives', {
    company: String(entityId),
    month,
    kind: kind === 'partner' ? kind : undefined,
    payee: payee === undefined ? undefined : `${payee.kind}:${payee.id}`,
    q,
    show,
  });
}

const paise = (rupees: string): bigint => {
  const [whole = '0', part = ''] = rupees.replace('-', '').split('.');
  const amount = BigInt(whole) * 100n + BigInt(part.padEnd(2, '0').slice(0, 2));
  return rupees.startsWith('-') ? -amount : amount;
};
const rupees = (amount: bigint): string => {
  const size = amount < 0n ? -amount : amount;
  const text = `${String(size / 100n)}.${String(size % 100n).padStart(2, '0')}`;
  return amount < 0n ? `-${text}` : text;
};

/** Amounts the page shows, added up to the paisa for the line under them. */
export const rupeesTogether = (amounts: readonly string[]): string =>
  rupees(amounts.reduce((sum, amount) => sum + paise(amount), 0n));

/** How far an amount is from another, and which way it went. */
export function rupeesApart(
  now: string,
  before: string,
): { went: 'up' | 'down' | undefined; by: string } {
  const by = paise(now) - paise(before);
  return {
    went: by === 0n ? undefined : by > 0n ? 'up' : 'down',
    by: rupees(by < 0n ? -by : by),
  };
}

export const isNothing = (amount: string): boolean => paise(amount) === 0n;

/** One step of a rule that paid in a month, with all it earned and what of it is paid out. */
export interface IncentiveStep {
  slabPct: string;
  rate: string;
  earned: string;
  released: string;
}

/** A result of the month against its target, as its lines come to together. */
export interface IncentiveResult {
  metric: TargetMetric;
  target: string | null;
  actual: string | null;
  outcome: IncentiveStatementLineDto['outcome'];
  steps: IncentiveStep[];
}

/**
 * The lines of a statement by what they count, in the order they come: orders have a line each,
 * which come to one result with its target. A cancelled line earned nothing.
 */
export function incentiveResults(lines: readonly IncentiveStatementLineDto[]): IncentiveResult[] {
  const results = new Map<TargetMetric, IncentiveResult>();
  for (const line of lines) {
    if (line.metric === null) continue;
    const { metric, target, actual, outcome, slabPct, rate, amount } = line;
    const result = results.get(metric) ?? { metric, target, actual, outcome, steps: [] };
    results.set(metric, result);
    if (outcome !== 'earned' || line.state === 'cancelled') continue;
    if (slabPct === null || rate === null) continue;
    const paid = line.state === 'released' ? amount : '0.00';
    const step = result.steps.find((s) => s.slabPct === slabPct && s.rate === rate);
    if (step === undefined) result.steps.push({ slabPct, rate, earned: amount, released: paid });
    else {
      step.earned = rupeesTogether([step.earned, amount]);
      step.released = rupeesTogether([step.released, paid]);
    }
  }
  return [...results.values()];
}

/** Commissions no payment will ever release, since a credit note settled the order. */
export const stuckCommissions = (
  lines: readonly IncentiveStatementLineDto[],
): IncentiveStatementLineDto[] =>
  lines.filter((l) => l.metric === null && l.settledByCreditNote && l.state !== 'cancelled');

/** What a customer's payment will still release, an order to a line. */
export const waitingOrders = (
  lines: readonly IncentiveStatementLineDto[],
): IncentiveStatementLineDto[] =>
  lines.filter(
    (l) =>
      l.outcome === 'earned' &&
      l.state === 'accrued' &&
      l.releaseOn === 'order_paid' &&
      !l.settledByCreditNote,
  );

/** A number of units as people read it: `3`, `2.5`, `12.275`. */
export const unitsText = (value: string): string =>
  value.includes('.') ? value.replace(/\.?0+$/, '') : value;
