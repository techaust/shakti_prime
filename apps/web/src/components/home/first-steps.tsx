import type { HomeFirstStepKind, StaffRoleKey } from '@shakti/contracts';
import {
  CallIcon,
  CompanyIcon,
  ItemIcon,
  LeadsIcon,
  MoneyIcon,
  PeopleIcon,
  PricesIcon,
  StockIcon,
  VendorsIcon,
} from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { cache } from 'react';
import {
  firstStepLines,
  isTheirs,
  namedFew,
  onlySplitMissing,
  onNoStaffList,
  ownLeadsLine,
  partsOf,
  peopleNext,
  sameIn,
  type FirstStepLine,
  type OwnLeadsLine,
} from '../../screens/first-steps';
import { formatCount } from '../../screens/format';
import type { HomeReach } from '../../screens/home-waiting';
import { firstFailure } from '../../screens/result';
import { inSentence, namesOf } from '../../screens/settings-words';
import { FailedPart } from './home-part';
import { readFirstSteps } from './reads';
import { TakeLeads } from './take-leads';
import { LineButton } from './waiting';

/** How many steps stand open with what they stop and a button; the rest are one line each. */
const OPEN_STEPS = 2;

const ICONS: Record<HomeFirstStepKind, typeof CallIcon> = {
  company_details: CompanyIcon,
  gst_rates: MoneyIcon,
  people: PeopleIcon,
  items: ItemIcon,
  price_list: PricesIcon,
  pump_curve: ItemIcon,
  hub: StockIcon,
  vendor: VendorsIcon,
  staff_list: PeopleIcon,
  converter: LeadsIcon,
  lead_sources: LeadsIcon,
};

/** Whose Home it is: what they may open, and how the companies are called. */
export interface FirstStepsViewer {
  reach: HomeReach;
  companies: Readonly<Record<number, string>>;
  /** Whether they have a role in a company that is not in view. */
  mayWiden: boolean;
  /** Their role in each company in view. */
  roles: readonly StaffRoleKey[];
}

/** What stands on the list for this person; undefined when it could not be read. */
const linesFor = cache(async (viewer: FirstStepsViewer) => {
  const read = await readFirstSteps();
  if (!read.ok) return undefined;
  const { parts, coversGroup } = read.data;
  return {
    steps: firstStepLines(parts, viewer.reach, {
      coversGroup,
      mayWiden: viewer.mayWiden,
    }),
    leads: ownLeadsLine(parts),
    noStaffList: onNoStaffList(parts),
  };
});

/** Whether anything comes first for the person: the page then does not call the day quiet. */
export async function somethingComesFirst(viewer: FirstStepsViewer): Promise<boolean> {
  const lines = await linesFor(viewer);
  return (
    lines !== undefined &&
    (lines.steps.length > 0 || lines.leads !== undefined || lines.noStaffList)
  );
}

/** The words of the list: names of companies, and each step's title, why and who. */
async function firstWords(viewer: FirstStepsViewer) {
  const t = await getTranslations('home.first');
  const segment = await getTranslations('home.executive.segments');
  const detail = await getTranslations('home.first.papers');
  const gap = await getTranslations('home.first.staffGaps');
  /** Up to three names, then "and 1 more". */
  const few = (all: readonly string[]) => {
    const { names, more } = namedFew(all);
    return more === 0 ? namesOf(names) : t('more', { names: names.join(', '), count: more });
  };
  const companies = (ids: readonly number[]) =>
    few(ids.map((id) => viewer.companies[id] ?? String(id)));

  /** What is missing and what waits for it, one sentence or two. */
  const why = (line: FirstStepLine): string[] => {
    const where = { companies: companies(line.entityIds) };
    switch (line.step) {
      case 'company_details': {
        const missing = sameIn(partsOf(line, 'company_details').map((p) => p.missing));
        return [
          missing === undefined
            ? t('why.detailsSome', where)
            : t('why.details', { ...where, missing: namesOf(missing.map((m) => detail(m))) }),
          t('why.detailsStop'),
        ];
      }
      case 'gst_rates': {
        const [p] = partsOf(line, 'gst_rates');
        if (p === undefined) return [];
        // The splits come after the rates: one thing at a time.
        if (!p.anyRate) return [t('why.noRates')];
        if (p.withoutRate > 0) {
          return [t('why.someRates', { count: p.withoutRate, items: p.items })];
        }
        return [t('why.split', { work: namesOf(p.noSplit.map((s) => inSentence(segment(s)))) })];
      }
      case 'people': {
        const of = (is: (p: { active: number; invited: number; withoutTeam: number }) => boolean) =>
          line.entityIds.filter((_, i) => partsOf(line, 'people').some((p, n) => n === i && is(p)));
        const nobody = of((p) => p.active === 0 && p.invited === 0);
        const waiting = of((p) => p.active === 0 && p.invited > 0);
        const alone = of((p) => p.withoutTeam > 0);
        return [
          ...(nobody.length === 0 ? [] : [t('why.nobody', { companies: companies(nobody) })]),
          ...(waiting.length === 0 ? [] : [t('why.invited', { companies: companies(waiting) })]),
          ...(alone.length === 0 ? [] : [t('why.noTeam', { companies: companies(alone) })]),
        ];
      }
      case 'price_list': {
        const parts = partsOf(line, 'price_list');
        const none = line.entityIds.filter((_, i) => parts[i]?.inUse === false);
        const drafts = Math.max(0, ...parts.map((p) => p.drafts));
        const tiers = [...new Set(parts.flatMap((p) => (p.inUse ? p.tiersWithout : [])))];
        const without = line.entityIds.filter((_, i) => parts[i]?.inUse === true);
        return [
          ...(none.length === 0 ? [] : [t('why.noList', { companies: companies(none) })]),
          ...(tiers.length === 0
            ? []
            : [
                t('why.noTier', {
                  companies: companies(without),
                  tiers: namesOf(tiers),
                  count: tiers.length,
                }),
              ]),
          ...(drafts === 0 ? [] : [t('why.drafts', { count: drafts })]),
        ];
      }
      case 'pump_curve':
        return [t('why.curve', { count: partsOf(line, 'pump_curve')[0]?.pumps ?? 1 })];
      case 'staff_list': {
        const missing = sameIn(partsOf(line, 'staff_list').map((p) => p.missing));
        return [
          missing === undefined
            ? t('why.staffSome', where)
            : t('why.staff', { ...where, missing: namesOf(missing.map((m) => gap(m))) }),
          t('why.staffStop'),
        ];
      }
      case 'converter': {
        const off = partsOf(line, 'converter').flatMap((p) => p.off);
        return off.length === 0
          ? [
              t(
                viewer.roles.includes('sales_team_lead') ? 'why.converterYou' : 'why.converter',
                where,
              ),
            ]
          : [t('why.converterOff', { names: few(off), count: off.length })];
      }
      case 'items':
      case 'hub':
      case 'vendor':
        return [t(`why.${line.step}`)];
      case 'lead_sources':
        return [t('why.sources', where)];
    }
  };

  const executive = viewer.roles.includes('executive');
  return {
    companies,
    title: (line: FirstStepLine): string => {
      const split = line.step === 'gst_rates' && onlySplitMissing(line);
      if (!isTheirs(line)) return t(split ? 'missing.split' : `missing.${line.step}`);
      const waits =
        line.step === 'converter' && partsOf(line, 'converter').some((p) => p.off.length > 0);
      if (waits) return t('missing.converterOff');
      if (split) return t('todo.split');
      return t(line.step === 'people' ? `people.${peopleNext(line)}` : `todo.${line.step}`);
    },
    why,
    /** Who takes the step: the reader and who else, or whom to ask. */
    who: (line: FirstStepLine): string =>
      !isTheirs(line)
        ? t(line.way.kind === 'askGroup' ? 'askGroup' : `ask.${line.step}`)
        : executive
          ? t(`who.${line.step}`)
          : t('who.orExecutive'),
    /** What to choose at the top first, where the page does not open as things stand. */
    first: (line: FirstStepLine): string[] =>
      line.way.kind === 'widen'
        ? [t('widen')]
        : line.way.kind === 'narrow'
          ? [t('narrow', { company: companies(line.entityIds.slice(0, 1)) })]
          : [],
  };
}
type FirstWords = Awaited<ReturnType<typeof firstWords>>;

/** A step that stands open: what is missing, what it stops, who takes it, and the button. */
function OpenStep({
  line,
  words,
  button,
  primary,
}: {
  line: FirstStepLine;
  words: FirstWords;
  button: string;
  primary: boolean;
}) {
  const Icon = ICONS[line.step];
  const title = words.title(line);
  return (
    <TodoItem
      icon={<Icon />}
      title={title}
      detail={`${words.who(line)} · ${[...words.why(line), ...words.first(line)].join(' ')}`}
      {...(line.way.kind === 'do'
        ? {
            action: (
              <LineButton href={line.way.href} word={button} what={title} primary={primary} />
            ),
          }
        : {})}
    />
  );
}

/** The steps after the open ones, a line each: the way there, and who takes it. */
function LaterSteps({
  lines,
  label,
  words,
}: {
  lines: readonly FirstStepLine[];
  label: string;
  words: FirstWords;
}) {
  return (
    <ul aria-label={label} className="border-border divide-border flex flex-col divide-y border-t">
      {lines.map((line) => (
        <li
          key={line.step}
          className="flex flex-wrap items-center gap-x-3 py-1.5 max-md:min-h-control-phone"
        >
          {line.way.kind === 'do' ? (
            <Link
              href={line.way.href}
              className="text-accent-text inline-flex items-center font-medium underline-offset-4 hover:underline max-md:min-h-control-phone"
            >
              {words.title(line)}
            </Link>
          ) : (
            <span className="font-medium">{words.title(line)}</span>
          )}
          <span className="text-text-muted text-body-dense">{words.who(line)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Why leads do not come to the person, with their own switch to press. */
async function OwnLeads({
  leads,
  words,
  several,
  primary,
}: {
  leads: OwnLeadsLine;
  words: FirstWords;
  several: boolean;
  primary: boolean;
}) {
  const t = await getTranslations('home.first.own');
  const where = (ids: readonly number[]) => ({
    several: several ? 'yes' : 'no',
    companies: words.companies(ids),
  });
  const title = t(leads.notSet.length > 0 ? 'qualifiedTitle' : 'leadsTitle');
  return (
    <TodoItem
      icon={<CallIcon />}
      title={title}
      detail={[
        ...(leads.off.length === 0 ? [] : [t('off', where(leads.off))]),
        ...(leads.notSet.length === 0 ? [] : [t('notSet', where(leads.notSet))]),
      ].join(' ')}
      {...(leads.off.length === 0
        ? {}
        : {
            action: (
              <TakeLeads
                entityIds={leads.off}
                primary={primary}
                label={t('turnOn')}
                name={t('turnOnFor', where(leads.off))}
                done={t(leads.notSet.length === 0 ? 'on' : 'onNotSet')}
              />
            ),
          })}
    />
  );
}

/**
 * What comes first while a company is not ready (docs/runs/phase7/fu-first-morning.md point 1): the
 * steps that stop the first quote, the first purchase and the first day at work, in their order,
 * the first two open and the rest a line each; and what keeps leads and check-ins from the person
 * themselves. It is gone by itself once nothing is missing.
 */
export async function FirstSteps({
  viewer,
  primary,
}: {
  viewer: FirstStepsViewer;
  /** Whether the first step carries the page's main button, for a page where nothing else does. */
  primary: boolean;
}) {
  const [lines, read] = await Promise.all([linesFor(viewer), readFirstSteps()]);
  if (lines === undefined) return <FailedPart part="first" failure={firstFailure(read)} />;
  const { steps, leads, noStaffList } = lines;
  if (steps.length === 0 && leads === undefined && !noStaffList) return null;
  const t = await getTranslations('home.first');
  const words = await firstWords(viewer);
  // One more than the open ones is no list of its own.
  const open = steps.length === OPEN_STEPS + 1 ? steps : steps.slice(0, OPEN_STEPS);
  const later = steps.slice(open.length);
  /** The first step the reader may take from here: a step somebody else takes has no button. */
  const main = open.find((line) => line.way.kind === 'do');
  const count = steps.length + Number(leads !== undefined) + Number(noStaffList);
  const setsUp = steps.some(isTheirs);
  return (
    <Section
      title={t(setsUp ? 'title' : 'titleWork')}
      {...(count > 1 ? { note: formatCount(count) } : {})}
    >
      <TodoList label={t('label')}>
        {leads === undefined ? null : (
          <OwnLeads
            leads={leads}
            words={words}
            several={viewer.reach.viewed.length > 1}
            primary={primary}
          />
        )}
        {noStaffList ? (
          <TodoItem icon={<PeopleIcon />} title={t('own.staffTitle')} detail={t('own.staff')} />
        ) : null}
        {open.map((line) => (
          <OpenStep
            key={line.step}
            line={line}
            words={words}
            button={t('open')}
            primary={primary && line === main && leads === undefined}
          />
        ))}
      </TodoList>
      {later.length === 0 ? null : <LaterSteps lines={later} label={t('later')} words={words} />}
    </Section>
  );
}
