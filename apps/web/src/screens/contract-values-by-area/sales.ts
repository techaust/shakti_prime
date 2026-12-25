import type {
  CommissionAccrualState,
  DealerStandingView,
  QuoteAcceptedVia,
  QuoteSendChannel,
  OrderView,
  QuoteState,
  QuoteView,
  SalesOrderState,
  SubsidyScheme,
  TargetMetric,
  TargetPeriod,
  TargetScope,
} from '@shakti/contracts';

// Quotes, orders, targets and commission: the contract values browser code reads (see `contract-values.ts`).

/** J11: the years a CMC is renewed for (`CMC_RENEW_YEARS_MIN`, `CMC_RENEW_YEARS_MAX`). */
export const CMC_RENEW_YEARS_MIN = 1;

export const CMC_RENEW_YEARS_MAX = 5;

/** How a quote is sent (`QUOTE_SEND_CHANNELS`). */
export const QUOTE_SEND_CHANNELS = [
  'recorded',
  'whatsapp',
] as const satisfies readonly QuoteSendChannel[];

/** Where a quote stands, as the quote screens show it (docs/03-roadmap-appendix/phase1.md §7.3). */
export const QUOTE_STATES = [
  'draft',
  'sent',
  'accepted',
  'expired',
  'superseded',
  'withdrawn',
] as const satisfies readonly QuoteState[];

/** The views of `/quotes` (`QUOTE_VIEWS`), the first one open when the address names none. */
export const QUOTE_VIEWS = [
  'follow_up',
  'not_sent',
  'waiting',
  'accepted',
  'all',
] as const satisfies readonly QuoteView[];

/** The views of `/orders` (`ORDER_VIEWS`), the first one open when the address names none. */
export const ORDER_VIEWS = [
  'attention',
  'on_the_way',
  'delivered',
  'all',
] as const satisfies readonly OrderView[];

/** Where a sales order stands (docs/03-roadmap-appendix/phase1.md §8.3). */
export const SALES_ORDER_STATES = [
  'draft',
  'confirmed',
  'partially_dispatched',
  'dispatched',
  'invoiced',
  'closed',
  'cancelled',
] as const satisfies readonly SalesOrderState[];

/** The views of Dealer credit (`DEALER_STANDING_VIEWS`). */
export const DEALER_STANDING_VIEWS = [
  'attention',
  'by_hand',
  'all',
] as const satisfies readonly DealerStandingView[];

/** Whose a target is, what it counts and how long its period is (design §9, TEL-06). */
export const TARGET_SCOPES = ['caller', 'team'] as const satisfies readonly TargetScope[];

export const TARGET_METRICS = [
  'calls',
  'qualified',
  'orders',
  'kw',
] as const satisfies readonly TargetMetric[];

/** The largest target one box takes (`TARGET_VALUE_MAX`). */
export const TARGET_VALUE_MAX = 1_000_000;

export const TARGET_PERIODS = ['day', 'week', 'month'] as const satisfies readonly TargetPeriod[];

/** How a customer accepted a quote (SAL-05). */
export const QUOTE_ACCEPTED_VIA = [
  'whatsapp_reply',
  'whatsapp_otp',
  'signed_upload',
] as const satisfies readonly QuoteAcceptedVia[];

/** Where a referral partner's commission on an order stands (CRM-09). */
export const COMMISSION_ACCRUAL_STATES = [
  'accrued',
  'cancelled',
] as const satisfies readonly CommissionAccrualState[];

/** The subsidy schemes a quote may be sold under, as the builder offers them. */
export const SUBSIDY_SCHEMES = [
  'none',
  'pm_surya_ghar',
  'pm_kusum',
] as const satisfies readonly SubsidyScheme[];

/** The largest quantity one quote line takes (`QUOTE_MAX_QTY`). */
export const QUOTE_MAX_QTY = 100_000;

/** The most items and kits a form's search shows (`PRICED_SEARCH_LIMIT`). */
export const PRICED_SEARCH_LIMIT = 8;
