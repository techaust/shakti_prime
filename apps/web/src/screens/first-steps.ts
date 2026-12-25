import type {
  HomeFirstStepDto,
  HomeFirstStepKind,
  HomeFirstStepsDto,
  PermissionKey,
  Scope,
} from '@shakti/contracts';
import type { Route } from 'next';
import type { HomeReach } from './home-waiting';

// What comes first on Home while a company is not ready (docs/runs/phase7/fu-first-morning.md):
// the companies' answers put together, one line a step however many companies it stands in, with
// who takes it and the way there. Pure, so the page and its tests share it; the sentences are
// `home.first` of the catalogue.

type StepOf<K extends HomeFirstStepKind> = Extract<HomeFirstStepDto, { step: K }>;

interface StepRule {
  /** The grant that takes the step. */
  does: readonly [PermissionKey, Scope];
  /** What it sets belongs to every company, so its command asks for a request over them all. */
  group: boolean;
}

/** Every step, in the order the list names them (`HOME_FIRST_STEPS`; the test holds them equal). */
export const FIRST_STEP_RULES: Record<HomeFirstStepKind, StepRule> = {
  company_details: { does: ['admin.entities.write', 'all'], group: false },
  gst_rates: { does: ['tax.rates.write', 'entity'], group: true },
  people: { does: ['admin.users.write', 'all'], group: false },
  items: { does: ['catalogue.write', 'entity'], group: true },
  price_list: { does: ['pricing.write', 'entity'], group: false },
  pump_curve: { does: ['catalogue.write', 'entity'], group: true },
  hub: { does: ['inventory.stock.adjust', 'all'], group: true },
  vendor: { does: ['procurement.po.write', 'entity'], group: false },
  staff_list: { does: ['hr.employee.write', 'all'], group: false },
  converter: { does: ['crm.lead.assign', 'team'], group: false },
  lead_sources: { does: ['crm.sources.write', 'all'], group: false },
};

const ORDER = Object.keys(FIRST_STEP_RULES) as HomeFirstStepKind[];

/** One line of the list: a step, the companies it stands in and each one's own answer. */
export interface FirstStepLine {
  step: HomeFirstStepKind;
  entityIds: number[];
  parts: HomeFirstStepDto[];
  /**
   * `do`: the person takes it, on the page of `href`. `widen`: they may once every company is in
   * view. `ask`: someone else takes it.
   */
  way: { kind: 'do'; href: Route } | { kind: 'widen' } | { kind: 'ask' };
}

/** The answers of one kind among a line's parts. */
export function partsOf<K extends HomeFirstStepKind>(
  line: Pick<FirstStepLine, 'parts'>,
  step: K,
): StepOf<K>[] {
  return line.parts.filter((p): p is StepOf<K> => p.step === step);
}

const STAFF_PAGE = {
  shift: '/hr/shifts',
  leave_type: '/hr/leave-types',
  person: '/hr/people',
} as const;

/** The page a step is taken on: the record itself where there is one, else its list. */
function pageOf(step: HomeFirstStepKind, line: Pick<FirstStepLine, 'entityIds' | 'parts'>): Route {
  const [entityId] = line.entityIds;
  const [first] = line.parts;
  const only = line.entityIds.length === 1 ? entityId : undefined;
  switch (step) {
    case 'company_details':
      return `/settings/companies/${String(entityId)}` as Route;
    case 'gst_rates':
      return '/settings/tax';
    case 'people': {
      const alone = partsOf(line, 'people').every((p) => p.active > 0);
      return alone ? '/admin/teams' : '/admin/users';
    }
    case 'items':
      return '/price-master/items/new';
    case 'price_list':
      return '/price-master/lists';
    case 'pump_curve': {
      const id = first?.step === 'pump_curve' ? first.itemId : null;
      return id === null ? '/price-master?category=pump' : `/price-master/items/${id}`;
    }
    case 'hub':
      return '/inventory/hubs';
    case 'vendor':
      return '/procurement/vendors';
    case 'staff_list': {
      const missing = partsOf(line, 'staff_list').flatMap((p) => p.missing);
      const next = (['shift', 'leave_type', 'person'] as const).find((g) => missing.includes(g));
      return STAFF_PAGE[next ?? 'person'];
    }
    case 'converter':
      return only === undefined ? '/converters' : `/converters?company=${String(only)}`;
    case 'lead_sources':
      return '/settings/lead-sources';
  }
}

/** What the person's request is over, for a step that belongs to every company. */
export interface FirstStepScope {
  /** Every active company is in view. */
  coversGroup: boolean;
  /** They have a role in a company that is not in view. */
  mayWiden: boolean;
}

/**
 * The lines, in the steps' order: each step once, over every company it stands in, and a step of
 * the whole group's with the one answer every company gives.
 */
export function firstStepLines(
  parts: readonly HomeFirstStepsDto[],
  reach: Pick<HomeReach, 'may'>,
  scope: FirstStepScope,
): FirstStepLine[] {
  return ORDER.flatMap((step): FirstStepLine[] => {
    const own = parts.flatMap((p) =>
      p.steps.filter((s) => s.step === step).map((s) => ({ entityId: p.entityId, s })),
    );
    if (own.length === 0) return [];
    const { does, group } = FIRST_STEP_RULES[step];
    const mine = own.filter((o) => reach.may(o.entityId, does));
    // The button leads to a company where the person may take the step.
    const told = mine.length > 0 && mine.length < own.length && !group ? mine : own;
    const line = { entityIds: told.map((o) => o.entityId), parts: told.map((o) => o.s) };
    const way: FirstStepLine['way'] =
      mine.length === 0 || (group && !scope.coversGroup && !scope.mayWiden)
        ? { kind: 'ask' }
        : group && !scope.coversGroup
          ? { kind: 'widen' }
          : { kind: 'do', href: pageOf(step, line) };
    return [{ step, ...line, way }];
  });
}

/** Why leads do not come to the person, over their companies. */
export interface OwnLeadsLine {
  /** Where their own switch is off. */
  off: number[];
  /** Where nobody has set them to take qualified leads. */
  notSet: number[];
}

export function ownLeadsLine(parts: readonly HomeFirstStepsDto[]): OwnLeadsLine | undefined {
  const where = (is: (own: NonNullable<HomeFirstStepsDto['ownLeads']>) => boolean) =>
    parts.flatMap((p) => (p.ownLeads !== null && is(p.ownLeads) ? [p.entityId] : []));
  const line = { off: where((o) => o.off), notSet: where((o) => o.notSet) };
  return line.off.length + line.notSet.length === 0 ? undefined : line;
}

/**
 * Whether no company in view has the person on its staff list. On one they can check in, so the
 * others say nothing: somebody may work in two companies and be on the staff of one.
 */
export function onNoStaffList(parts: readonly HomeFirstStepsDto[]): boolean {
  const asked = parts.filter((p) => p.onStaffList !== null);
  return asked.length > 0 && asked.length === parts.length && asked.every((p) => !p.onStaffList);
}

/** The most companies or people a sentence names before "and 1 more". */
const NAMED = 3;

/** Names for one sentence: up to three, and how many more there are. */
export function namedFew(names: readonly string[]): { names: string[]; more: number } {
  return { names: names.slice(0, NAMED), more: Math.max(0, names.length - NAMED) };
}

/** What several answers all say, in their first one's order; undefined where they differ. */
export function sameIn<T extends string>(
  lists: readonly (readonly T[])[],
): readonly T[] | undefined {
  const [first] = lists;
  if (first === undefined) return undefined;
  return lists.every((l) => l.length === first.length && l.every((x) => first.includes(x)))
    ? first
    : undefined;
}
