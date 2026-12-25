import type {
  LeaderboardRowDto,
  StaffRoleKey,
  TargetMetric,
  TargetPeriod,
} from '@shakti/contracts';
import { withoutCommas } from '@shakti/ui/commas';
import { TARGET_METRICS, TARGET_PERIODS } from './contract-values';
import { formatDate } from './format';

/** The parts of the home page a role adds to the shortcuts (docs/03-roadmap-appendix/phase1.md §9). */
// H4: the Inventory Manager's section, the Inventory home's figures.
export const HOME_SECTIONS = [
  'caller',
  'converter',
  'lead',
  'manager',
  'accounts',
  'executive',
  'inventory',
] as const;
export type HomeSection = (typeof HOME_SECTIONS)[number];

const SECTION_OF_ROLE: Partial<Record<StaffRoleKey, HomeSection>> = {
  tele_caller_cc: 'caller',
  tele_caller_lc: 'converter',
  sales_team_lead: 'lead',
  general_manager: 'manager',
  accounts: 'accounts',
  executive: 'executive',
  // H4
  inventory_manager: 'inventory',
};

/**
 * The sections whose home opens on the person's day (docs/runs/phase7/vs-home.md, Part A). The
 * other roles keep their figures and the menu's cards until Part B (`vs-home-work`) gives them one.
 */
export const DAY_SECTIONS = ['caller', 'converter', 'lead', 'manager', 'executive'] as const;
export type DaySection = (typeof DAY_SECTIONS)[number];

export function daySections(sections: readonly HomeSection[]): DaySection[] {
  return DAY_SECTIONS.filter((section) => sections.includes(section));
}

/** The views of the General Manager's and the Executive's home: their day, figures and stock. */
export type HomeView = 'day' | 'figures' | 'inventory';

/** The view the address asks for, the day where the person has no such view. */
export function dayView(
  raw: string | string[] | undefined,
  has: { figures: boolean; inventory: boolean },
): HomeView {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === 'figures' && has.figures) return 'figures';
  return value === 'inventory' && has.inventory ? 'inventory' : 'day';
}

/**
 * The sections of the home page for the roles a person holds in the companies being viewed, in the
 * page's order: a person with several roles sees the sections of each, once. A role with no
 * section of its own (Store, Project, Field, HR) adds none and keeps the shortcuts.
 */
export function homeSections(roles: readonly StaffRoleKey[]): HomeSection[] {
  const held = new Set(roles.map((role) => SECTION_OF_ROLE[role]));
  return HOME_SECTIONS.filter((section) => held.has(section));
}

/**
 * The companies, among those viewed, where a person's role gives them a section: each section's
 * reads run in these companies, as the person acts in each (their own grants there), so a person
 * who is a team lead in one company and a caller in another has the lead section for the first.
 */
export function sectionEntities(
  roles: readonly { entityId: number; roleKey: StaffRoleKey }[],
  section: HomeSection,
): number[] {
  return roles.filter((r) => SECTION_OF_ROLE[r.roleKey] === section).map((r) => r.entityId);
}

/**
 * H4: whether a person's home offers the Inventory view beside their own (the General Manager's
 * and the Executive's, where they read stock in a company viewed).
 */
export function hasInventoryTab(
  sections: readonly HomeSection[],
  inventoryCompanies: number,
): boolean {
  return inventoryCompanies > 0 && sections.some((s) => s === 'manager' || s === 'executive');
}

/** The period the team view is on, from the address; the day when it is missing or unknown. */
export function periodParam(raw: string | string[] | undefined): TargetPeriod {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return TARGET_PERIODS.find((period) => period === value) ?? 'day';
}

/**
 * The periods in which a person has a target, the role's own period first and the others from the
 * shortest to the longest: a target that is set always shows, whichever period it is for.
 */
export function targetPeriods<T extends { period: TargetPeriod }>(
  set: readonly T[],
  own: TargetPeriod,
): { period: TargetPeriod; targets: T[] }[] {
  return [own, ...TARGET_PERIODS.filter((p) => p !== own)]
    .map((period) => ({ period, targets: set.filter((t) => t.period === period) }))
    .filter((p) => p.targets.length > 0);
}

/** A figure of a metric: whole numbers for counts, up to two decimals for kW. */
export function metricNumber(metric: TargetMetric, value: number): string {
  const options: Intl.NumberFormatOptions =
    metric === 'kw' ? { maximumFractionDigits: 2 } : { maximumFractionDigits: 0 };
  return new Intl.NumberFormat('en-IN', options).format(value);
}

/** The words under a name on the leaderboard (`home.lead.stay` in the catalogue), with their dates. */
export type TeamStay =
  | { words: 'joined' | 'left' | 'cameBack' | 'oneDay'; date: string }
  | { words: 'between'; from: string; to: string };

/**
 * When somebody came into the team or left it inside the period, or null when they did neither:
 * their figures are then for the whole of it. Who left and is back joined later than they left. It
 * never reads `inTeam`: somebody in the team now whose role logs no calls has not left it.
 */
export function teamStay({
  joinedAt,
  leftAt,
}: Pick<LeaderboardRowDto, 'joinedAt' | 'leftAt'>): TeamStay | null {
  if (joinedAt === null)
    return leftAt === null ? null : { words: 'left', date: formatDate(leftAt) };
  const joined = formatDate(joinedAt);
  if (leftAt === null) return { words: 'joined', date: joined };
  if (Date.parse(joinedAt) > Date.parse(leftAt)) return { words: 'cameBack', date: joined };
  const left = formatDate(leftAt);
  return joined === left
    ? { words: 'oneDay', date: joined }
    : { words: 'between', from: joined, to: left };
}

/** The metrics in the order the screens list them. */
export const METRIC_ORDER: readonly TargetMetric[] = TARGET_METRICS;

/**
 * The value of the Targets form's "For" choice, `scope:id`, and back: one field names both
 * whether it is a person or a team and which.
 */
export function subjectValue(scope: 'caller' | 'team', id: string): string {
  return `${scope}:${id}`;
}

export function parseSubject(value: string): { scope: 'caller' | 'team'; id: string } | undefined {
  const [scope, id] = value.split(':');
  if ((scope !== 'caller' && scope !== 'team') || id === undefined || id === '') return undefined;
  return { scope, id };
}

/** A typed target figure: digits with up to two decimals, or nothing for the form to refuse. */
export function parseTargetValue(typed: string): number | undefined {
  const text = withoutCommas(typed) ?? '';
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(text)) return undefined;
  return Number(text);
}
