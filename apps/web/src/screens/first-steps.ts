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
   * view. `narrow`: they may in its company, whose page does not open for all those in view.
   * `askGroup`: it is theirs in one company and belongs to every one. `ask`: someone else takes it.
   */
  way: { kind: 'do'; href: Route } | { kind: 'widen' | 'narrow' | 'askGroup' | 'ask' };
}

/** The answers of one kind among a line's parts. */
export function partsOf<K extends HomeFirstStepKind>(
  line: Pick<FirstStepLine, 'parts'>,
  step: K,
): StepOf<K>[] {
  return line.parts.filter((p): p is StepOf<K> => p.step === step);
}

interface StepPage {
  href: Route;
  /** The menu screen that opens it. */
  screen: string;
}

const page = (href: string, screen: string): StepPage => ({ href, screen });

const STAFF_PAGE = {
  shift: page('/hr/shifts', 'hr-shifts'),
  leave_type: page('/hr/leave-types', 'hr-leave-types'),
  person: page('/hr/people', 'hr-people'),
};

/**
 * What the people of a line's companies need next: somebody to be invited, the first of them to
 * sign in, or a team.
 */
export function peopleNext(line: Pick<FirstStepLine, 'parts'>): 'invite' | 'signIn' | 'team' {
  const parts = partsOf(line, 'people');
  if (parts.some((p) => p.active + p.invited === 0)) return 'invite';
  return parts.some((p) => p.active === 0) ? 'signIn' : 'team';
}

const PEOPLE_PAGE = {
  invite: page('/admin/users', 'admin-users'),
  signIn: page('/admin/users?view=invited', 'admin-users'),
  team: page('/admin/teams', 'admin-teams'),
};

/** Every item has its rate, and only the split of what is sold with its installation is missing. */
export function onlySplitMissing(line: Pick<FirstStepLine, 'parts'>): boolean {
  return partsOf(line, 'gst_rates').some((p) => p.anyRate && p.withoutRate === 0);
}

/** Whether the reader takes the step, now or once the view is another one. */
export const isTheirs = ({ way }: Pick<FirstStepLine, 'way'>): boolean =>
  way.kind !== 'ask' && way.kind !== 'askGroup';

/** The page a step is taken on: the record itself where there is one, else its list. */
function pageOf(
  line: Pick<FirstStepLine, 'step' | 'entityIds' | 'parts'>,
  reach: Pick<HomeReach, 'answers'>,
): StepPage {
  /** Whoever reads no price keeps the items on pages of their own. */
  const items = (path: string) =>
    reach.answers('price-master')
      ? page(`/price-master${path}`, 'price-master')
      : page(`/catalogue${path}`, 'catalogue');
  const [entityId] = line.entityIds;
  const only = line.entityIds.length === 1 ? entityId : undefined;
  switch (line.step) {
    case 'company_details':
      return page(`/settings/companies/${String(entityId)}`, 'settings-companies');
    case 'gst_rates':
      return page('/settings/tax', 'settings-tax');
    case 'people':
      return PEOPLE_PAGE[peopleNext(line)];
    case 'items':
      return items('/items/new');
    case 'price_list':
      return page('/price-master/lists', 'price-master');
    case 'pump_curve': {
      const id = partsOf(line, 'pump_curve')[0]?.itemId ?? null;
      return items(id === null ? '?category=pump' : `/items/${id}`);
    }
    case 'hub':
      return page('/inventory/hubs', 'inventory-hubs');
    case 'vendor':
      return page('/procurement/vendors', 'procurement');
    case 'staff_list': {
      const missing = partsOf(line, 'staff_list').flatMap((p) => p.missing);
      const next = (['shift', 'leave_type', 'person'] as const).find((g) => missing.includes(g));
      return STAFF_PAGE[next ?? 'person'];
    }
    case 'converter':
      return page(
        only === undefined ? '/converters' : `/converters?company=${String(only)}`,
        'converters',
      );
    case 'lead_sources':
      return page('/settings/lead-sources', 'settings-lead-sources');
  }
}

/** What the person's request is over, for a step that belongs to every company. */
export interface FirstStepScope {
  /** Every active company is in view. */
  coversGroup: boolean;
  /** They have a role in a company that is not in view. */
  mayWiden: boolean;
}

function wayTo(
  line: Pick<FirstStepLine, 'step' | 'entityIds' | 'parts'>,
  may: boolean,
  group: boolean,
  reach: Pick<HomeReach, 'answers'>,
  scope: FirstStepScope,
): FirstStepLine['way'] {
  if (!may) return { kind: 'ask' };
  if (group && !scope.coversGroup) return { kind: scope.mayWiden ? 'widen' : 'askGroup' };
  const { href, screen } = pageOf(line, reach);
  return reach.answers(screen) ? { kind: 'do', href } : { kind: 'narrow' };
}

/**
 * The lines, in the steps' order: each step once, over every company it stands in, and a step of
 * the whole group's with the one answer every company gives.
 */
export function firstStepLines(
  parts: readonly HomeFirstStepsDto[],
  reach: Pick<HomeReach, 'may' | 'answers'>,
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
    const line = { step, entityIds: told.map((o) => o.entityId), parts: told.map((o) => o.s) };
    return [{ ...line, way: wayTo(line, mine.length > 0, group, reach, scope) }];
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
