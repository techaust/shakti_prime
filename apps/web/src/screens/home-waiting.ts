import type {
  ApprovalsGroup,
  HomeFirstCallsDto,
  HomeTeamCallsDto,
  HomeWaitingDto,
  HomeWaitingKind,
  HomeWaitingRowDto,
  PermissionKey,
  Scope,
  StaffRoleKey,
  TeamQueueDto,
} from '@shakti/contracts';
import {
  AttendanceIcon,
  CallIcon,
  DealerCreditIcon,
  DispatchIcon,
  ExpensesIcon,
  LeadsIcon,
  LeaveIcon,
  MessagesIcon,
  MoneyIcon,
  OrdersIcon,
  PapersIcon,
  PeopleIcon,
  PricesIcon,
  ProjectsIcon,
  PurchasingIcon,
  QuotesIcon,
  StockCountsIcon,
  TallyIcon,
  VisitScheduleIcon,
  WarrantyIcon,
} from '@shakti/ui/icons';
import type { Route } from 'next';
import { approvalsHref, paperHref } from './approvals';
import { PURCHASES_PATH } from './buying-links';
import type { AttentionKind } from './buying-list';
import { callerQueueHref, memberOf } from './calling';
import { companyParam, customerHref } from './customers';
import { dealerHref } from './dealer-credit';
import { dispatchHref } from './dispatch';
import { expenseClaimHref, expenseClaimsHref } from './expense-approval';
import { withQuery } from './grown-list';
import { DAY_SECTIONS, sectionEntities, type DaySection, type HomeSection } from './home';
import { istDay } from './ist';
import { LEAVE_TO_DECIDE_HREF, leaveRequestHref } from './leave';
import { messagesHref } from './messaging/links';
import { ordersHref } from './order-filter';
import { orderHref } from './orders';
import { projectHref } from './projects';
import { quoteHref } from './quotes';
import { countReviewHref } from './stock-counts';
import { dailyCheckHref, dailyChecksHref, findOrderHref, recordsHref } from './tally-work';
import { bookVisitHref } from './visit-links';
import { CLAIMS_PATH, warrantyClaimHref } from './warranty';
import { decisionHref, teamAttendanceHref } from './attendance';

// What waits for a person on Home (docs/runs/phase7/vs-home.md, points 4 and 5): the one table that
// gives each kind its icon, its order, its button and its address. Pure, so the page, the list it
// opens and their tests share it. The sentences are `home.waiting.<kind>` of the catalogue.

/** A kind's answer of one company; late calls also say who has them. */
export type WaitingPart = HomeWaitingDto & {
  people?: (HomeFirstCallsDto['people'][number] &
    Partial<Pick<HomeTeamCallsDto['people'][number], 'first'>>)[];
};

export type WaitingRow = HomeWaitingRowDto & { entityId: number };

/** Who has some of a line's records, over every company. */
export interface WaitingPerson {
  /** Null for the records nobody has. */
  id: string | null;
  name: string | null;
  count: number;
  /** Of a team's late calls: how many are first calls. */
  first: number;
  /** When the first of them began to wait. */
  at: string;
  entityIds: number[];
}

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
  /** How many goods to be collected cannot leave yet, over the companies. */
  held: number;
  /** The companies where some of them wait, in number order. */
  entityIds: number[];
  /** Every company that was asked, those where none waits included. */
  asked: number[];
  /** The first of them, up to three a company, the first time first. */
  rows: WaitingRow[];
  /** Who has them, most first; empty for a kind that does not say. */
  people: WaitingPerson[];
}

/** The word on a line's button; `home.waiting.button.<word>`. */
export type WaitingButton =
  | 'open'
  | 'decide'
  | 'review'
  | 'check'
  | 'openChats'
  | 'addNumber'
  | 'send'
  | 'bookVisit'
  | 'match'
  | 'pay'
  | 'fileIt';

interface KindRule {
  icon: typeof CallIcon;
  /** Late as a whole, or only for those past their limit (`leads_new`). */
  late: boolean;
  /** Red words of its own: `home.waiting.<stop>`, for a thing that is stopped and not late. */
  stop?: 'cannotLeave';
  /** The menu screen whose grants open the record a row leads to. */
  screen: string;
  /** Grants that page goes by beside those the menu asks for. */
  reads?: readonly PermissionKey[];
  row: (row: WaitingRow, day: string) => Route | undefined;
  /** The word for who may act; `needs` is the grant it takes, a record's own answer aside. */
  button: WaitingButton;
  needs?: readonly [PermissionKey, Scope];
  /**
   * The area's own list, given only where it shows exactly these records: for one company, or for
   * every company the person views.
   */
  list?: {
    one?: (entityId: number) => Route;
    all?: Route;
    /** The menu screen of that list, where it is not the record's own. */
    screen?: string;
  };
}

const customer = (row: WaitingRow) =>
  row.accountId === null ? undefined : customerHref(row.accountId, row.entityId);
const purchaseOrder = (row: WaitingRow) => `/procurement/orders/${row.id}` as Route;
/** One group of Papers and approvals, of a company or of every one viewed. */
const approvalsOf = (group: ApprovalsGroup) => ({
  one: (entityId: number) => approvalsHref('todo', { entityId, group }),
  all: approvalsHref('todo', { group }),
});
/** One group of what needs attention in Buying's list, of a company or of every one viewed. */
const purchases = (only: AttentionKind) => ({
  one: (entityId: number) =>
    withQuery(PURCHASES_PATH, { company: String(entityId), view: 'attention', only }),
  all: withQuery(PURCHASES_PATH, { view: 'attention', only }),
});

/** Every kind, in the order Home names them under one another. */
export const WAITING: Record<HomeWaitingKind, KindRule> = {
  callbacks_late: {
    icon: CallIcon,
    late: true,
    screen: 'customers',
    row: customer,
    button: 'open',
  },
  team_calls_late: {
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
    list: purchases('late'),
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
    row: (r, day) =>
      teamAttendanceHref({ company: String(r.entityId), date: day, month: day.slice(0, 7) }),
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
    list: purchases('approve'),
  },
  dispatches_without_eway: {
    icon: DispatchIcon,
    late: false,
    stop: 'cannotLeave',
    screen: 'inventory-dispatch',
    row: (r) => dispatchHref(r.id),
    button: 'addNumber',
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
    reads: ['hr.leave.approve'],
    row: (r) => leaveRequestHref(r.id),
    button: 'decide',
    list: { all: LEAVE_TO_DECIDE_HREF },
  },
  claims_to_check: {
    icon: ExpensesIcon,
    late: false,
    screen: 'finance-expenses',
    row: (r) => expenseClaimHref(String(r.entityId), r.id, { tab: 'waiting' }),
    button: 'check',
    list: { one: (entityId) => expenseClaimsHref(String(entityId), { tab: 'waiting' }) },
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
  // The homes of the work (docs/runs/phase7/vs-home-work.md).
  dispatches_to_send: {
    icon: DispatchIcon,
    late: false,
    screen: 'inventory-dispatch',
    row: (r) => dispatchHref(r.id),
    button: 'send',
    needs: ['inventory.dispatch.write', 'entity'],
  },
  counts_to_check: {
    icon: StockCountsIcon,
    late: false,
    screen: 'inventory-counts',
    row: (r) => countReviewHref(r.entityId, r.id),
    button: 'check',
    needs: ['inventory.stock.adjust', 'entity'],
    list: {
      one: (entityId) =>
        withQuery('/inventory/counts', {
          company: String(entityId),
          view: 'open',
          state: 'review',
        }),
    },
  },
  claims_at_supplier: {
    icon: WarrantyIcon,
    late: false,
    screen: 'inventory-warranty',
    row: (r) => warrantyClaimHref(r.entityId, r.id),
    button: 'open',
    list: {
      one: (entityId) => withQuery(CLAIMS_PATH, { company: String(entityId), state: 'rma_raised' }),
    },
  },
  visits_to_book: {
    icon: VisitScheduleIcon,
    late: false,
    screen: 'projects-schedule',
    row: (r) => bookVisitHref(r.entityId, r.projectId ?? r.id),
    button: 'bookVisit',
    needs: ['projects.schedule.write', 'entity'],
    // They stand beside the day's visits, which the schedule opens on.
    list: { one: (entityId) => `/projects/schedule?company=${String(entityId)}#waiting` as Route },
  },
  checks_to_sign: {
    icon: StockCountsIcon,
    late: false,
    screen: 'projects-approvals',
    row: (r) =>
      r.projectId === null
        ? approvalsHref('todo', { entityId: r.entityId, group: 'check' })
        : projectHref(r.entityId, r.projectId, { tab: 'checks' }),
    button: 'check',
    needs: ['projects.qc.signoff', 'entity'],
    list: approvalsOf('check'),
  },
  approvals_to_send: {
    icon: PapersIcon,
    late: false,
    screen: 'projects-approvals',
    row: (r) =>
      r.projectId === null
        ? approvalsHref('todo', { entityId: r.entityId, group: 'approval' })
        : projectHref(r.entityId, r.projectId),
    button: 'open',
    list: approvalsOf('approval'),
  },
  papers_to_file: {
    icon: PapersIcon,
    late: false,
    screen: 'projects-approvals',
    row: (r) => paperHref({ entityId: r.entityId, intakeId: r.id }, { group: 'paper' }),
    button: 'fileIt',
    list: approvalsOf('paper'),
  },
  tally_records_unmatched: {
    icon: TallyIcon,
    late: false,
    screen: 'reconciliation',
    row: (r) => findOrderHref(String(r.entityId), r.id),
    button: 'match',
    needs: ['finance.recon.write', 'entity'],
    list: { one: (entityId) => recordsHref(String(entityId)) },
  },
  tally_checks_held: {
    icon: TallyIcon,
    late: false,
    screen: 'tally-checks',
    row: (r) => dailyCheckHref(String(r.entityId), r.id),
    button: 'check',
    needs: ['finance.recon.write', 'entity'],
    list: { one: (entityId) => dailyChecksHref(String(entityId)) },
  },
  claims_to_pay: {
    icon: ExpensesIcon,
    late: false,
    screen: 'finance-expenses',
    row: (r) => expenseClaimHref(String(r.entityId), r.id, { tab: 'approved' }),
    button: 'pay',
    needs: ['finance.payment.write', 'entity'],
    list: { one: (entityId) => expenseClaimsHref(String(entityId), { tab: 'approved' }) },
  },
  credit_notes_to_write: {
    icon: MoneyIcon,
    late: false,
    screen: 'reconciliation',
    row: (r) => recordsHref(String(r.entityId), 'credit-notes', { q: r.number ?? undefined }),
    button: 'open',
    needs: ['finance.payment.write', 'entity'],
    list: { one: (entityId) => recordsHref(String(entityId), 'credit-notes') },
  },
  money_to_give_back: {
    icon: MoneyIcon,
    late: false,
    screen: 'reconciliation',
    row: (r) => recordsHref(String(r.entityId), 'give-back', { q: r.number ?? undefined }),
    button: 'open',
    needs: ['finance.payment.write', 'entity'],
    list: { one: (entityId) => recordsHref(String(entityId), 'give-back') },
  },
  // Dealer credit's own tab also holds who is late, held or without a limit.
  dealers_over_limit: {
    icon: DealerCreditIcon,
    late: false,
    screen: 'dealer-credit',
    row: (r) => dealerHref({ entityId: r.entityId, accountId: r.id }),
    button: 'open',
  },
  attendance_to_decide: {
    icon: AttendanceIcon,
    late: false,
    screen: 'hr-attendance-team',
    row: (r) =>
      r.decision === null
        ? teamAttendanceHref({ company: String(r.entityId), view: 'decide' })
        : decisionHref({ kind: r.decision, id: r.id }, String(r.entityId)),
    button: 'decide',
    list: {
      one: (entityId) => teamAttendanceHref({ company: String(entityId), view: 'decide' }),
    },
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
  store: ['callbacks_late', 'dispatches_to_collect', 'quotes_lapsing_today'],
  inventory: [
    'dispatches_without_eway',
    'dispatches_to_send',
    'purchase_orders_late',
    'purchase_orders_to_approve',
    'counts_to_check',
    'claims_at_supplier',
  ],
  project: [
    'projects_late',
    'visits_to_book',
    'checks_to_sign',
    'approvals_to_send',
    'papers_to_file',
    'claims_to_check',
  ],
  // The engineer works in the field app: their page says what the job of this hour needs.
  field: [],
  accounts: [
    'dispatches_without_eway',
    'orders_held',
    'tally_records_unmatched',
    'tally_checks_held',
    'claims_to_check',
    'claims_to_pay',
    'credit_notes_to_write',
    'money_to_give_back',
  ],
  // Each leave asked for is a line of its own (`LeavesAsked`).
  hr: ['attendance_to_decide'],
};

/**
 * Kinds a role's day line shows and its list leaves to who acts on them (the Executive), or says
 * caller by caller (the team lead).
 */
export const LINE_ONLY_KINDS: Partial<Record<DaySection, readonly HomeWaitingKind[]>> = {
  lead: ['team_calls_late'],
  executive: ['first_calls_late'],
};

/** Kinds behind a role's figure or a lane of its day line, whose list opens from there. */
export const FIGURE_KINDS: Partial<Record<DaySection, readonly HomeWaitingKind[]>> = {
  converter: ['quotes_lapsing_today'],
  manager: ['people_not_in'],
  executive: ['customers_past_due', 'projects_late'],
  accounts: ['customers_past_due', 'dealers_over_limit'],
  hr: ['people_not_in', 'leave_to_decide'],
};

/** The lines a person's list shows: the kinds of the roles they hold. */
export function listedLines(
  lines: readonly WaitingLine[],
  sections: readonly DaySection[],
): WaitingLine[] {
  const listed = new Set(sections.flatMap((section) => KINDS_OF_SECTION[section]));
  return lines.filter((line) => listed.has(line.kind));
}

/** What the address of a list on Home asks for, and the companies it is read in. */
export interface HomeList {
  kind: HomeWaitingKind;
  /** The companies the list holds; none when no role of the person's names the kind. */
  entityIds: number[];
  cursor: string | undefined;
  personId: string | undefined;
}

/**
 * The companies whose role names a kind: those of the roles whose line counts it, or of the role
 * whose figure does. The list then holds the companies its number was counted in, and not another
 * company of the person's that their grants would show as well.
 */
function companiesOf(
  kind: HomeWaitingKind,
  roles: readonly { entityId: number; roleKey: StaffRoleKey }[],
  figureOf: DaySection | undefined,
): number[] {
  const names = (kinds: readonly HomeWaitingKind[] | undefined) => kinds?.includes(kind) === true;
  const counting = DAY_SECTIONS.filter(
    (s) =>
      (names(KINDS_OF_SECTION[s]) || names(LINE_ONLY_KINDS[s])) &&
      sectionEntities(roles, s).length > 0,
  );
  const figures = DAY_SECTIONS.filter((s) => names(FIGURE_KINDS[s]));
  const sections =
    figureOf !== undefined && figures.includes(figureOf)
      ? [figureOf]
      : counting.length > 0
        ? counting
        : figures;
  const asked = new Set(sections.flatMap((s) => sectionEntities(roles, s)));
  return roles.map((r) => r.entityId).filter((id) => asked.has(id));
}

const one = (raw: string | string[] | undefined) => (Array.isArray(raw) ? raw[0] : raw);

/** The list an address of `homeListHref()` opens; undefined when it names none. */
export function homeList(
  query: Record<string, string | string[] | undefined>,
  roles: readonly { entityId: number; roleKey: StaffRoleKey }[],
): HomeList | undefined {
  const kind = waitingKind(query.list);
  if (kind === undefined) return undefined;
  const company = companyParam(query.company);
  const own = roles.some((r) => r.entityId === company) ? company : undefined;
  return {
    kind,
    entityIds:
      own === undefined
        ? companiesOf(
            kind,
            roles,
            DAY_SECTIONS.find((s) => s === one(query.for)),
          )
        : [own],
    // A page belongs to one company's list.
    cursor: own === undefined ? undefined : one(query.after),
    personId:
      kind === 'team_calls_late' ? memberOf(query.person, undefined, '')?.callerId : undefined,
  };
}

/** The kind an address names, if it names one. */
export function waitingKind(raw: string | string[] | undefined): HomeWaitingKind | undefined {
  const value = one(raw);
  return ORDER.find((kind) => kind === value);
}

const firstTime = (a: string, b: string) => Date.parse(a) - Date.parse(b);

/** How many records several companies hold: the group's own answer in each and count once. */
const countOnce = (parts: readonly WaitingPart[]) =>
  parts.reduce((sum, p) => sum + p.count - p.shared, 0) +
  Math.max(0, ...parts.map((p) => p.shared));

/** Rows of several companies, the first time first, a record of the group's once. */
function rowsOnce(parts: readonly WaitingPart[]): WaitingRow[] {
  const rows = new Map<string, WaitingRow>();
  for (const p of parts) {
    for (const r of p.rows) {
      const key = p.shared > 0 ? r.id : `${String(p.entityId)}:${r.id}`;
      if (!rows.has(key)) rows.set(key, { ...r, entityId: p.entityId });
    }
  }
  return [...rows.values()].sort((a, b) => firstTime(a.at, b.at));
}

/** Who has the records, over the companies, the most first. */
function peopleOf(parts: readonly WaitingPart[]): WaitingPerson[] {
  const people = new Map<string, WaitingPerson>();
  for (const part of parts) {
    for (const p of part.people ?? []) {
      const key = p.person?.id ?? '';
      const held = people.get(key);
      people.set(key, {
        id: p.person?.id ?? null,
        name: p.person?.name ?? null,
        count: (held?.count ?? 0) + p.count,
        first: (held?.first ?? 0) + (p.first ?? 0),
        at: held !== undefined && firstTime(held.at, p.at) < 0 ? held.at : p.at,
        entityIds: [...(held?.entityIds ?? []), part.entityId],
      });
    }
  }
  return [...people.values()].sort(
    (a, b) => b.count - a.count || (a.name ?? '').localeCompare(b.name ?? '', 'en-IN'),
  );
}

/**
 * The lines of Home from every company's answers: one line a kind, its counts added up, a kind of
 * which nothing waits left out. What is past its limit comes first, then what has waited longest.
 */
export function waitingLines(parts: readonly WaitingPart[]): WaitingLine[] {
  const lines = ORDER.flatMap((kind): WaitingLine[] => {
    const own = parts.filter((p) => p.kind === kind && p.count > 0 && p.at !== null);
    const [first] = own;
    if (first === undefined) return [];
    const past = own.reduce((sum, p) => sum + (p.late ?? 0), 0);
    return [
      {
        kind,
        count: countOnce(own),
        at: own.flatMap((p) => p.at ?? []).sort(firstTime)[0] ?? '',
        time: first.time,
        late: WAITING[kind].late || past > 0,
        past,
        held: own.reduce((sum, p) => sum + (p.held ?? 0), 0),
        entityIds: [...new Set(own.map((p) => p.entityId))].sort((a, b) => a - b),
        asked: [...new Set(parts.filter((p) => p.kind === kind).map((p) => p.entityId))],
        rows: rowsOnce(own),
        people: peopleOf(own),
      },
    ];
  });
  const oldestFirst = (of: WaitingLine[]) => of.sort((a, b) => firstTime(a.at, b.at));
  return [
    ...oldestFirst(lines.filter((l) => l.late)),
    ...oldestFirst(lines.filter((l) => !l.late)),
  ];
}

/** One block of a list: a company's records, or the group's own (`entityId` null). */
export interface ListBlock {
  entityId: number | null;
  count: number;
  time: HomeWaitingDto['time'];
  rows: WaitingRow[];
  next: string | null;
}

/** A list's companies one under another, the group's own records once, before them all. */
export function listBlocks(parts: readonly WaitingPart[]): ListBlock[] {
  const own = parts.filter((p) => p.count > 0);
  const [first] = own;
  if (first === undefined) return [];
  const at = (entityId: number) => (r: HomeWaitingRowDto) => ({ ...r, entityId });
  const blocks: ListBlock[] = own.map((p) => ({
    entityId: p.entityId,
    count: p.count,
    time: p.time,
    rows: p.rows.map(at(p.entityId)),
    next: p.next,
  }));
  if (own.length === 1 || first.shared === 0) return blocks;
  const group = new Set(
    first.rows.map((r) => r.id).filter((id) => own.every((p) => p.rows.some((r) => r.id === id))),
  );
  return [
    {
      entityId: null,
      count: first.shared,
      time: first.time,
      rows: first.rows.filter((r) => group.has(r.id)).map(at(first.entityId)),
      next: null,
    },
    ...blocks.map((b) => ({
      ...b,
      count: b.count - first.shared,
      rows: b.rows.filter((r) => !group.has(r.id)),
    })),
  ].filter((b) => b.count > 0);
}

/** How many things some lines hold: those past their limit, or all of them. */
export function thingsIn(lines: readonly WaitingLine[], past = false): number {
  return lines.reduce((n, l) => n + (past && l.past > 0 ? l.past : l.count), 0);
}

/** What a person may open and do, company by company: their own grants in each. */
export interface HomeReach {
  /** Who the page is for. */
  me: string;
  /** The companies the page shows. */
  viewed: readonly number[];
  /** Whether a screen's page answers at all, with whatever it shows of every company viewed. */
  answers: (screen: string) => boolean;
  /**
   * Whether a screen opens for one company's records as the person reads them there. `reads` are
   * grants the page goes by beside those of the menu.
   */
  opens: (entityId: number, screen: string, reads?: readonly PermissionKey[]) => boolean;
  /** The same for a page without a company in its address, in each company of a role's. */
  page: (section: HomeSection, screen: string) => boolean;
  /** Whether some screens open only while one company is viewed, and not all of them at once. */
  oneAtATime: boolean;
  may: (entityId: number, grant: readonly [PermissionKey, Scope]) => boolean;
}

/** The address of a kind's own list on Home, for every company or for one. */
export function homeListHref(
  kind: HomeWaitingKind,
  at: {
    entityId?: number | undefined;
    cursor?: string | undefined;
    /** One person's part of a team's late calls. */
    personId?: string | undefined;
    /** The role whose figure the list stands behind, where another role's line counts the kind too. */
    figureOf?: DaySection | undefined;
  } = {},
): Route {
  const params = new URLSearchParams({ list: kind });
  if (at.entityId !== undefined) params.set('company', String(at.entityId));
  if (at.personId !== undefined) params.set('person', at.personId);
  if (at.figureOf !== undefined) params.set('for', at.figureOf);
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
  return reach.opens(row.entityId, rule.screen, rule.reads)
    ? rule.row(row, istDay(now))
    : undefined;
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
  const screen = rule.list?.screen ?? rule.screen;
  const opens = line.entityIds.every((id) => reach.opens(id, screen, rule.reads));
  if (opens && others.length === 0 && rule.list?.one !== undefined) return rule.list.one(entityId);
  // The area's list holds every company viewed, so it is the same one only if all were asked.
  const whole = reach.viewed.every((id) => line.asked.includes(id));
  if (opens && whole && rule.list?.all !== undefined) return rule.list.all;
  return homeListHref(line.kind);
}

/**
 * Where a caller's late calls open for their team lead: the caller's own queue where it opens and
 * holds just these, and otherwise Home's list of them, since the queue leaves a Lead Converter's
 * calls out.
 */
export function lateCallsHref(
  person: WaitingPerson,
  queues: readonly TeamQueueDto[],
  reach: Pick<HomeReach, 'opens'>,
): { href: Route; queue: boolean } {
  const [entityId, ...others] = person.entityIds;
  const held =
    others.length > 0
      ? undefined
      : queues.find((q) => q.callerId === person.id && q.entityId === entityId);
  if (
    held !== undefined &&
    held.due + held.late === person.count &&
    reach.opens(held.entityId, 'calling')
  ) {
    return { href: callerQueueHref(held.callerId, held.entityId), queue: true };
  }
  return {
    href: homeListHref('team_calls_late', {
      entityId: others.length > 0 ? undefined : entityId,
      personId: person.id ?? undefined,
    }),
    queue: false,
  };
}

/** Whether the person may do what the line asks for, in one at least of its companies. */
export function mayAct(
  line: Pick<WaitingLine, 'kind' | 'entityIds' | 'rows'>,
  reach: HomeReach,
): boolean {
  const { needs } = WAITING[line.kind];
  const held = needs === undefined || line.entityIds.some((id) => reach.may(id, needs));
  // Nobody has anything to decide of a held order that can be confirmed by now.
  if (line.rows.length > 0 && line.rows.every((r) => r.ready)) return false;
  // A record that answers for itself (a purchase order's total, who drafted it) has the last word.
  const answers = line.rows.filter((r) => r.mayDecide !== null);
  return held && (answers.length === 0 || answers.some((r) => r.mayDecide === true));
}

/**
 * The word on a line's button: the act for who may do it where the record opens, "Open" for
 * everybody else.
 */
export function lineButton(
  line: Pick<WaitingLine, 'kind' | 'entityIds' | 'rows'>,
  reach: HomeReach,
): WaitingButton {
  const { button, screen, reads } = WAITING[line.kind];
  return mayAct(line, reach) && line.entityIds.some((id) => reach.opens(id, screen, reads))
    ? button
    : 'open';
}
