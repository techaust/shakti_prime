import {
  DomainError,
  REPORT_PERIOD_DAYS_MAX,
  type PermissionKey,
  type ReportKey,
  type ReportPeriodChoice,
  type Scope,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { istCalendarDate } from '../../numbering/financial-year';

export type ReportCtx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const DAY_MS = 86_400_000;

/** A report's period: its calendar dates in India and the instants that bound them. */
export interface ReportPeriod {
  from: string;
  to: string;
  /** The start of `from` in India, as an instant. */
  start: string;
  /** The start of the day after `to` in India: the period ends just before it. */
  end: string;
}

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;

/**
 * The period a report reads (docs/runs/phase6/rp1a-reports.md point 4): the dates asked for, or
 * this month so far in India. A period that ends before it starts, or runs past
 * `REPORT_PERIOD_DAYS_MAX` days, is refused with the reason the screen shows.
 */
export function reportPeriod(
  input: { from?: string | undefined; to?: string | undefined },
  now: Date,
): ReportPeriod {
  const today = istCalendarDate(now);
  const from = input.from ?? `${today.slice(0, 8)}01`;
  const to = input.to ?? (input.from === undefined || input.from <= today ? today : input.from);
  if (to < from) {
    throw new DomainError('validation_failed', 'the period ends before it starts', {
      reason: 'report_period_backwards',
    });
  }
  if (dayNumber(to) - dayNumber(from) + 1 > REPORT_PERIOD_DAYS_MAX) {
    throw new DomainError('validation_failed', 'the period is too long', {
      reason: 'report_period_too_long',
    });
  }
  return bounded(from, to);
}

const dateOf = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** The two dates with the instants that bound them in India. */
const bounded = (from: string, to: string): ReportPeriod => ({
  from,
  to,
  start: `${from}T00:00:00+05:30`,
  end: `${dateOf(dayNumber(to) + 1)}T00:00:00+05:30`,
});

/**
 * The same day `months` earlier, or that month's last day when it is shorter (31 March, a month
 * earlier, is 28 February).
 */
function monthsBefore(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  const lastDay = new Date(Date.UTC(year, month - months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 - months, Math.min(day, lastDay)))
    .toISOString()
    .slice(0, 10);
}

/**
 * The period a page's choice names, by the day in India: this month to today, the whole month
 * before it, this month and the two before it to today, or the dates chosen (`reportPeriod()`'s
 * own rules).
 */
export function chosenPeriod(
  choice: ReportPeriodChoice,
  dates: { from?: string | undefined; to?: string | undefined },
  now: Date,
): ReportPeriod {
  if (choice === 'dates') return reportPeriod(dates, now);
  const thisMonth = reportPeriod({}, now);
  if (choice === 'this_month') return thisMonth;
  if (choice === 'last_3_months') return bounded(monthsBefore(thisMonth.from, 2), thisMonth.to);
  return bounded(monthsBefore(thisMonth.from, 1), dateOf(dayNumber(thisMonth.from) - 1));
}

/**
 * The moment a page's choice counts from: noon in India on the day the page asked (`today`), or now.
 * The page asks the clock once and sends the day to each of its reads.
 */
export const dayAsked = (today: string | undefined, now: Date): Date =>
  today === undefined ? now : new Date(`${today}T12:00:00+05:30`);

/**
 * The earlier days a chosen period is set beside, so a part of a month is never compared with a
 * whole one: this month with last month to the same day (its last day when it is shorter), last
 * month with the month before it, the last 3 months with the 3 before them to the same day, and
 * chosen dates with as many days just before them.
 */
export function comparedPeriod(choice: ReportPeriodChoice, period: ReportPeriod): ReportPeriod {
  const from = dayNumber(period.from);
  switch (choice) {
    case 'this_month':
      return bounded(monthsBefore(period.from, 1), monthsBefore(period.to, 1));
    case 'last_month':
      return bounded(monthsBefore(period.from, 1), dateOf(from - 1));
    case 'last_3_months':
      return bounded(monthsBefore(period.from, 3), monthsBefore(period.to, 3));
    case 'dates':
      return bounded(dateOf(2 * from - dayNumber(period.to) - 1), dateOf(from - 1));
  }
}

/** `column` falls in the period, as SQL. */
export function inPeriod(column: SQL, period: Pick<ReportPeriod, 'start' | 'end'>): SQL {
  return sql`${column} >= ${period.start}::timestamptz and ${column} < ${period.end}::timestamptz`;
}

/**
 * The gate of every report (point 3): the library's `reports.read` at team scope or wider, the
 * report's own data grant (row security then decides the rows, so a team lead's figures are
 * their team's), and a company of the request. No principal is refused by its kind: an agent
 * holding both grants reads the counts.
 */
export function requireReport(ctx: ReportCtx, entityId: number, report: ReportKey): void {
  checkPermission(ctx.principal, 'reports.read', 'team');
  for (const need of REPORT_GRANT[report]) {
    checkPermission(ctx.principal, need.permission, need.minScope);
  }
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

/** The rows a report keeps, and whether more matched. */
export function capRows<T>(rows: readonly T[], max: number): { rows: T[]; truncated: boolean } {
  return { rows: rows.slice(0, max), truncated: rows.length > max };
}

/** Postgres answers `count(*)` as a number here (`::int`); a numeric median comes as text. */
export const numberOrNull = (value: string | number | null): number | null =>
  value === null ? null : Number(value);

/**
 * Each report's own data grants (RP1a point 3), at the narrowest scope its query takes: the query
 * checks them, the library lists the report only to their holders, and the download's guard
 * checks them before a key is claimed or replayed. Loan status reads the loans of the orders the
 * viewer opens, and a customer's order is opened with its lead (`sales_orders_read`: the lead
 * must be readable, so `crm.lead.read`), so it needs that grant beside the loans' own
 * `crm.account.read`; a role that reads customers but no leads (the Inventory Manager) would
 * see a report that is always empty (the lead's decision, 01-12-2026).
 */
export const REPORT_GRANT: Readonly<
  Record<ReportKey, readonly { permission: PermissionKey; minScope: Scope }[]>
> = {
  funnel: [{ permission: 'crm.lead.read', minScope: 'own' }],
  ad_roi: [{ permission: 'crm.lead.read', minScope: 'own' }],
  quote_to_order: [{ permission: 'crm.lead.read', minScope: 'own' }],
  // The orders, opened as loan status opens them, and D2's dispatch read: an order's Dispatch tab
  // lists its dispatches with their hubs, which `inventory.stock.read` reads (`warehouses_read`),
  // so the report times only what the viewer's tab shows.
  fulfilment: [
    { permission: 'crm.account.read', minScope: 'own' },
    { permission: 'crm.lead.read', minScope: 'own' },
    { permission: 'inventory.stock.read', minScope: 'own' },
  ],
  project_cycle: [{ permission: 'projects.read', minScope: 'own' }],
  loan_status: [
    { permission: 'crm.account.read', minScope: 'own' },
    { permission: 'crm.lead.read', minScope: 'own' },
  ],
  // J4's applications, read with their projects as the Subsidy tab and the subsidy queue read
  // them (`subsidy_applications_read`).
  subsidy_status: [{ permission: 'projects.read', minScope: 'own' }],
  stock_valuation: [{ permission: 'finance.cost.read', minScope: 'entity' }],
  // RP1b's part (point 7). The job-cost variance reads FN6's queries, which refuse without both
  // grants for the company. The incentive statements need one of two grants, which a list of
  // grants all needed cannot say: `REPORT_ANY_GRANT` holds them, and HR3's row security decides
  // every accrual.
  job_cost_variance: [
    { permission: 'finance.cost.read', minScope: 'entity' },
    { permission: 'finance.read', minScope: 'entity' },
  ],
  incentive_statements: [],
};

/**
 * RP1b's part (point 7): the reports that need any one of several grants besides
 * `REPORT_GRANT`'s. The incentive statements are read by whoever reads every payee's statement:
 * `hr.incentive.read` or `hr.incentive.manage` for every company (the Executive and the HR
 * Admin). The query checks them, and the download's guard checks them before a key is claimed or
 * its stored answer given back, so a person whose pay grant is gone is not answered again.
 */
export const REPORT_ANY_GRANT: Readonly<
  Partial<
    Record<
      ReportKey,
      readonly [
        { permission: PermissionKey; minScope: Scope },
        ...{ permission: PermissionKey; minScope: Scope }[],
      ]
    >
  >
> = {
  incentive_statements: [
    { permission: 'hr.incentive.read', minScope: 'all' },
    { permission: 'hr.incentive.manage', minScope: 'all' },
  ],
};
