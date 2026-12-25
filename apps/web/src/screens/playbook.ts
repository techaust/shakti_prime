import type {
  PlaybookDirectiveDto,
  PlaybookDirectiveState,
  PlaybookDirectiveType,
  PlaybookReviewDto,
} from '@shakti/contracts';
import type { Route } from 'next';
import { PLAYBOOK_STATE_VALUES, PLAYBOOK_TYPE_VALUES } from './contract-values';
import { idParam } from './knowledge';

// The Playbook screen's pure parts (docs/03-roadmap-appendix/phase2.md §5.4): its address, its
// keys, moving through the list, and which pairs of a review still block approval.

/** What the Playbook is asked to show, as its address says it. */
export interface PlaybookLook {
  /** Where the rules listed stand; undefined when the address does not say. */
  state: PlaybookDirectiveState | undefined;
  type: PlaybookDirectiveType | null;
  /** One company's rules, those for every company (`group`), or all the reader sees. */
  company: number | 'group' | null;
  /** The rule beside the list. */
  rule: string | undefined;
}

/** What the address of the Playbook asks for; a value it does not know is passed over. */
export function playbookLook(
  params: Readonly<Record<string, string | string[] | undefined>>,
  companyIds: readonly number[],
): PlaybookLook {
  return {
    state: PLAYBOOK_STATE_VALUES.find((state) => state === params.view),
    type: PLAYBOOK_TYPE_VALUES.find((type) => type === params.kind) ?? null,
    company:
      params.company === 'group'
        ? 'group'
        : (companyIds.find((id) => String(id) === params.company) ?? null),
    rule: idParam(params.rule),
  };
}

/** The Playbook's address for a look; the rules to approve are the ones it opens with. */
export function playbookHref({ state, type, company, rule }: PlaybookLook): Route {
  const asked = new URLSearchParams();
  // A rule alone finds its own list, so its address says which one is meant.
  if (state !== undefined && (state !== 'draft' || rule !== undefined)) asked.set('view', state);
  if (type !== null) asked.set('kind', type);
  if (company !== null) asked.set('company', String(company));
  if (rule !== undefined) asked.set('rule', rule);
  return `/knowledge/playbook${asked.size === 0 ? '' : `?${asked.toString()}`}` as Route;
}

/** The list a look reads, as `listPlaybook` takes it. */
export const rulesOf = ({ state, type, company }: PlaybookLook) => ({
  state: state ?? ('draft' as const),
  type,
  company,
});

export type PlaybookShortcut = 'next' | 'previous' | 'approve';

/** The screen's keys: J the next rule, K the one before, A approve; none with a modifier held. */
export function playbookShortcut(event: {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}): PlaybookShortcut | undefined {
  if (event.altKey || event.ctrlKey || event.metaKey) return undefined;
  switch (event.key) {
    case 'j':
    case 'J':
      return 'next';
    case 'k':
    case 'K':
      return 'previous';
    case 'a':
    case 'A':
      return 'approve';
    default:
      return undefined;
  }
}

/**
 * The rule `step` places after (1) or before (-1) the current one, staying at either end; the
 * first rule when none is chosen.
 */
export function stepDirective(
  list: readonly Pick<PlaybookDirectiveDto, 'id'>[],
  currentId: string | undefined,
  step: 1 | -1,
): string | undefined {
  if (list.length === 0) return undefined;
  const at = list.findIndex((d) => d.id === currentId);
  if (at === -1) return list[0]?.id;
  return list[Math.min(list.length - 1, Math.max(0, at + step))]?.id;
}

/** The pairs of a review a person must still settle: not labelled `none`, not resolved. */
export function openPairs(review: PlaybookReviewDto): PlaybookReviewDto['pairs'] {
  return review.pairs.filter((p) => p.check.label !== 'none' && p.check.resolvedAt === null);
}

/** Whether the rule can be approved now, as the screen shows it; the command decides. */
export function approvable(review: PlaybookReviewDto): boolean {
  return (
    review.directive.state === 'draft' &&
    review.directive.checkedAt !== null &&
    openPairs(review).length === 0
  );
}
