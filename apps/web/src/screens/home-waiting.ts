import {
  hasGrant,
  HomeWaitingKindSchema,
  type HomeFirstCallsDto,
  type HomeWaitingDto,
  type HomeWaitingKind,
  type HomeWaitingRowDto,
  type PermissionGrant,
  type PermissionKey,
  type Scope,
} from '@shakti/contracts';
import {
  CallIcon,
  DispatchIcon,
  ExpensesIcon,
  LeadsIcon,
  LeaveIcon,
  MessagesIcon,
  MoneyIcon,
  OrdersIcon,
  PeopleIcon,
  PricesIcon,
  ProjectsIcon,
  PurchasingIcon,
  QuotesIcon,
} from '@shakti/ui/icons';
import type { Route } from 'next';
import { customerHref } from './customers';
import { dispatchHref } from './dispatch';
import { expenseClaimsHref } from './expense-approval';
import type { DaySection } from './home';
import { reportHref } from './inventory-reports';
import { istDay } from './ist';
import { visibleNav } from './menu-access';
import { messagesHref } from './messaging/links';
import { ordersHref } from './order-filter';
import { orderHref } from './orders';
import { projectHref } from './projects';
import { quoteHref } from './quotes';
import { teamAttendanceHref } from './attendance';

// What waits for a person on Home (docs/runs/phase7/vs-home.md, points 4 and 5): the one table that
// gives each kind its icon, its order, its button and its address. Pure, so the page, the list it
// opens and their tests share it. The sentences are `home.waiting.<kind>` of the catalogue.

/** A kind's answer of one company; late first calls also say who has them. */
export type WaitingPart = HomeWaitingDto & Partial<Pick<HomeFirstCallsDto, 'people'>>;

export type WaitingRow = HomeWaitingRowDto & { entityId: number };

/** One line of Home: a kind over every company where it waits for the person. */
export interface WaitingLine {
  kind: HomeWaitingKind;
  count: number;
  /** The first time of them all: since when, or for `until` when the first lapses. */
  at: string;
  time: HomeWaitingDto['time'];
  /** Past a limit: the line says so and comes first. */
  late: boolean;
  /** How many of a kind that is not late as a whole are past their limit. */
  past: number;
  /** The companies where some of them wait, in number order. */
  entityIds: number[];
  /** Every company that was asked, those where none waits included. */
  asked: number[];
  /** The first of them, up to three a company, the first time first. */
  rows: WaitingRow[];
  /** Who has them, most first; empty for a kind that does not say. */
  people: { name: string | null; count: number }[];
}

/** The word on a line's button; `home.waiting.button.<word>`. */
export type WaitingButton = 'open' | 'decide' | 'review' | 'check' | 'openChats';

interface KindRule {
  icon: typeof CallIcon;
  /** Late as a whole, or only for those past their limit (`leads_new`). */
  late: boolean;
  /** The menu screen whose grants open the record a row leads to. */
  screen: string;
  row: (row: WaitingRow, day: string) => Route | undefined;
  /** The word for who may act; `needs` is the grant it takes, a record's own answer aside. */
  button: WaitingButton;
  needs?: readonly [PermissionKey, Scope];
  /**
   * The area's own list, given only where it shows exactly these records: for one company, or for
   * every company the person views.
   */
  list?: { one?: (entityId: number) => Route; all?: Route };
}

const customer = (row: WaitingRow) =>
  row.accountId === null ? undefined : customerHref(row.accountId, row.entityId);
const purchaseOrder = (row: WaitingRow) => `/procurement/orders/${row.id}` as Route;
const purchaseReport = (view: string) => (entityId: number) =>
  reportHref('purchase_orders', { company: String(entityId), view });

/** Every kind, in the order Home names them under one another. */
export const WAITING: Record<HomeWaitingKind, KindRule> = {
  callbacks_late: {
    icon: CallIcon,
    late: true,
    screen: 'customers',
    row: customer,
    button: 'open',
  },
  first_calls_late: {
    icon: CallIcon,
    late: true,
    screen: 'customers',
    row: customer,
    button: 'open',
  },
  purchase_orders_late: {
    icon: PurchasingIcon,
    late: true,
    screen: 'procurement',
    row: purchaseOrder,
    button: 'open',
    list: { one: purchaseReport('overdue') },
  },
  projects_late: {
    icon: ProjectsIcon,
    late: true,
    screen: 'projects',
    row: (r) => projectHref(r.entityId, r.id),
    button: 'open',
  },
  orders_payment_late: {
    icon: OrdersIcon,
    late: true,
    screen: 'orders',
    row: (r) => orderHref(r.entityId, r.id),
    button: 'open',
  },
  customers_past_due: {
    icon: MoneyIcon,
    late: true,
    screen: 'customers',
    row: (r) => customerHref(r.id, r.entityId),
    button: 'open',
  },
  people_not_in: {
    icon: PeopleIcon,
    late: true,
    screen: 'hr-attendance-team',
    row: (r, day) => teamAttendanceHref({ company: r.entityId, date: day, month: day.slice(0, 7) }),
    button: 'open',
  },
  leads_new: { icon: CallIcon, late: false, screen: 'customers', row: customer, button: 'open' },
  quotes_lapsing_today: {
    icon: QuotesIcon,
    late: false,
    screen: 'quotes',
    row: (r) => quoteHref(r.entityId, r.id),
    button: 'open',
  },
  leads_handed_over: {
    icon: LeadsIcon,
    late: false,
    screen: 'customers',
    row: customer,
    button: 'open',
  },
  leads_without_owner: {
    icon: LeadsIcon,
    late: false,
    screen: 'customers',
    row: customer,
    button: 'open',
  },
  orders_held: {
    icon: OrdersIcon,
    late: false,
    screen: 'orders',
    row: (r) => orderHref(r.entityId, r.id),
    button: 'decide',
    needs: ['sales.credit.write', 'entity'],
    list: { all: ordersHref('held') },
  },
  purchase_orders_to_approve: {
    icon: PurchasingIcon,
    late: false,
    screen: 'procurement',
    row: purchaseOrder,
    button: 'review',
    needs: ['procurement.po.approve', 'entity'],
    list: { one: purchaseReport('awaiting_approval') },
  },
  dispatches_without_eway: {
    icon: DispatchIcon,
    late: false,
    screen: 'inventory-dispatch',
    row: (r) => dispatchHref(r.id),
    button: 'open',
    needs: ['inventory.eway.write', 'entity'],
  },
  dispatches_to_collect: {
    icon: DispatchIcon,
    late: false,
    screen: 'inventory-dispatch',
    row: (r) => dispatchHref(r.id),
    button: 'open',
  },
  price_lists_unpriced: {
    icon: PricesIcon,
    late: false,
    screen: 'price-master',
    row: () => '/price-master',
    button: 'review',
    needs: ['pricing.write', 'entity'],
  },
  leave_to_decide: {
    icon: LeaveIcon,
    late: false,
    screen: 'hr-leave',
    row: () => '/hr/leave',
    button: 'decide',
    list: { all: '/hr/leave' },
  },
  claims_to_check: {
    icon: ExpensesIcon,
    late: false,
    screen: 'finance-expenses',
    row: (r) => expenseClaimsHref(r.entityId, 'waiting'),
    button: 'check',
    list: { one: (entityId) => expenseClaimsHref(entityId, 'waiting') },
  },
  chats_waiting: {
    icon: MessagesIcon,
    late: false,
    screen: 'messages',
    row: (r) => messagesHref(r.entityId, r.id),
    button: 'openChats',
    list: { all: '/messages' },
  },
  quotes_unanswered: {
    icon: QuotesIcon,
    late: false,
    screen: 'quotes',
    row: (r) => quoteHref(r.entityId, r.id),
    button: 'open',
  },
};

/** The kinds in the order of the table above. */
const ORDER = Object.keys(WAITING) as HomeWaitingKind[];

/** What each role's home names under "waits"; the other kinds stand behind a figure or a lane. */
export const KINDS_OF_SECTION: Record<DaySection, readonly HomeWaitingKind[]> = {
  caller: ['callbacks_late', 'leads_new', 'chats_waiting'],
  converter: ['orders_payment_late', 'leads_handed_over', 'chats_waiting', 'quotes_unanswered'],
  lead: ['leads_without_owner', 'leave_to_decide', 'claims_to_check'],
  manager: [
    'first_calls_late',
    'purchase_orders_late',
    'projects_late',
    'leads_without_owner',
    'orders_held',
    'dispatches_without_eway',
    'leave_to_decide',
  ],
  executive: ['orders_held', 'purchase_orders_to_approve', 'price_lists_unpriced'],
};

/** The kind an address names, if it names one. */
export function waitingKind(raw: string | string[] | undefined): HomeWaitingKind | undefined {
  const kind = HomeWaitingKindSchema.safeParse(Array.isArray(raw) ? raw[0] : raw);
  return kind.success ? kind.data : undefined;
}

const firstTime = (a: string, b: string) => Date.parse(a) - Date.parse(b);

/**
 * The lines of Home from every company's answers: one line a kind, its counts added up, a kind of
 * which nothing waits left out. What is past its limit comes first, then the table's order.
 */
export function waitingLines(parts: readonly WaitingPart[]): WaitingLine[] {
  const lines = ORDER.flatMap((kind): WaitingLine[] => {
    const own = parts.filter((p) => p.kind === kind && p.count > 0 && p.at !== null);
    const [first] = own;
    if (first === undefined) return [];
    const past = own.reduce((sum, p) => sum + (p.late ?? 0), 0);
    const people = new Map<string, { name: string | null; count: number }>();
    for (const { person, count } of own.flatMap((p) => p.people ?? [])) {
      const key = person?.id ?? '';
      const held = people.get(key) ?? { name: person?.name ?? null, count: 0 };
      people.set(key, { ...held, count: held.count + count });
    }
    return [
      {
        kind,
        count: own.reduce((sum, p) => sum + p.count, 0),
        at: own.flatMap((p) => p.at ?? []).sort(firstTime)[0] ?? '',
        time: first.time,
        late: WAITING[kind].late || past > 0,
        past,
        entityIds: [...new Set(own.map((p) => p.entityId))].sort((a, b) => a - b),
        asked: [...new Set(parts.filter((p) => p.kind === kind).map((p) => p.entityId))],
        rows: own
          .flatMap((p) => p.rows.map((r) => ({ ...r, entityId: p.entityId })))
          .sort((a, b) => firstTime(a.at, b.at)),
        people: [...people.values()].sort((a, b) => b.count - a.count),
      },
    ];
  });
  return [...lines.filter((l) => l.late), ...lines.filter((l) => !l.late)];
}

/** What a person may open and do, company by company: their own grants in each. */
export interface HomeReach {
  /** The companies the page shows. */
  viewed: readonly number[];
  /** Whether the menu opens a screen there. */
  opens: (entityId: number, screen: string) => boolean;
  may: (entityId: number, grant: readonly [PermissionKey, Scope]) => boolean;
}

export function homeReach(
  entities: readonly { entityId: number; grants: readonly PermissionGrant[] }[],
  viewed: readonly number[],
): HomeReach {
  const grants = new Map(entities.map((e) => [e.entityId, e.grants]));
  const screens = new Map(
    entities.map((e) => [e.entityId, new Set(visibleNav(e.grants).map((item) => item.id))]),
  );
  return {
    viewed,
    opens: (entityId, screen) => screens.get(entityId)?.has(screen) === true,
    may: (entityId, [key, scope]) => hasGrant(grants.get(entityId) ?? [], key, scope),
  };
}

/** The address of a kind's own list on Home, for every company or for one. */
export function homeListHref(
  kind: HomeWaitingKind,
  at: { entityId?: number; cursor?: string } = {},
): Route {
  const params = new URLSearchParams({ list: kind });
  if (at.entityId !== undefined) params.set('company', String(at.entityId));
  if (at.cursor !== undefined) params.set('after', at.cursor);
  return `/home?${params.toString()}` as Route;
}

/** The page of one record; undefined where the person's menu does not open its screen. */
export function rowHref(
  kind: HomeWaitingKind,
  row: WaitingRow,
  reach: HomeReach,
  now: Date,
): Route | undefined {
  const rule = WAITING[kind];
  return reach.opens(row.entityId, rule.screen) ? rule.row(row, istDay(now)) : undefined;
}

/**
 * Where a line leads: one record to its own page; several to the area's own list where that shows
 * exactly them, and otherwise to Home's list of the same records.
 */
export function lineHref(
  line: Pick<WaitingLine, 'kind' | 'count' | 'entityIds' | 'asked' | 'rows'>,
  reach: HomeReach,
  now: Date,
): Route | undefined {
  const [first] = line.rows;
  const rule = WAITING[line.kind];
  if (line.count === 1 && first !== undefined) return rowHref(line.kind, first, reach, now);
  const [entityId, ...others] = line.entityIds;
  if (entityId === undefined) return undefined;
  const opens = line.entityIds.every((id) => reach.opens(id, rule.screen));
  if (opens && others.length === 0 && rule.list?.one !== undefined) return rule.list.one(entityId);
  // The area's list holds every company viewed, so it is the same one only if all were asked.
  const whole = reach.viewed.every((id) => line.asked.includes(id));
  if (opens && whole && rule.list?.all !== undefined) return rule.list.all;
  return homeListHref(line.kind);
}

/** Whether the person may do what the line asks for, in one at least of its companies. */
export function mayAct(
  line: Pick<WaitingLine, 'kind' | 'entityIds' | 'rows'>,
  reach: HomeReach,
): boolean {
  const { needs } = WAITING[line.kind];
  const held = needs === undefined || line.entityIds.some((id) => reach.may(id, needs));
  // A record that answers for itself (a purchase order's total, who drafted it) has the last word.
  const answers = line.rows.filter((r) => r.mayDecide !== null);
  return held && (answers.length === 0 || answers.some((r) => r.mayDecide === true));
}

/** The word on a line's button: the act for who may do it, "Open" for everybody else. */
export function lineButton(
  line: Pick<WaitingLine, 'kind' | 'entityIds' | 'rows'>,
  reach: HomeReach,
): WaitingButton {
  return mayAct(line, reach) ? WAITING[line.kind].button : 'open';
}
