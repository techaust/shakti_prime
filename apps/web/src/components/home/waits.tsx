import { Button } from '@shakti/ui';
import { CallIcon, InboxIcon, ItemIcon, OrdersIcon, QuotesIcon } from '@shakti/ui/icons';
import { join, roomForButtons } from '@shakti/ui/join';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { getTranslations } from 'next-intl/server';
import type { Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { customerHref } from '../../screens/customers';
import { formatCount, formatTime } from '../../screens/format';
import type { DaySection } from '../../screens/home';
import { firstOf } from '../../screens/home-day';
import {
  homeListHref,
  lateCallsHref,
  listedLines,
  thingsIn,
  WAITING,
  waitingLines,
  type HomeReach,
  type WaitingLine,
  type WaitingPerson,
} from '../../screens/home-waiting';
import { clashesOf } from '../../screens/home-work';
import { firstFailure } from '../../screens/result';
import { readSums } from './accounts';
import { FirstSteps, somethingComesFirst, type FirstStepsViewer } from './first-steps';
import { FailedPart } from './home-part';
import { LEAVES_SHOWN, LeavesAsked, readLeavesAsked } from './hr';
import { Clashes } from './project-manager';
import {
  readCaller,
  readInbox,
  readLanes,
  readNow,
  readScheduleToday,
  readSteps,
  readTeamQueues,
  readWaiting,
} from './reads';
import { Rest } from './rest';
import { jobTitle } from './field-engineer';
import { readToPick } from './inventory-manager';
import { LineButton, WaitingLineItem } from './waiting';
import { homeWords, rupees } from './words';

/** How many of Converting's next steps, or callers with late calls, Home names before the rest. */
const STEPS_SHOWN = 5;
/** How far the assistants' open suggestions are counted (`INBOX_COUNT_LIMIT`). */
const COUNTED_TO = 100;

/** The homes of the work, whose list is headed by what needs the person (`vs-home-work.md`). */
const WORK: readonly DaySection[] = ['inventory', 'project', 'accounts'];

const sum = (numbers: readonly number[]) => numbers.reduce((n, x) => n + x, 0);

/**
 * What nobody waits for: one sentence, what comes next, and one button (point 3): the header's own
 * for whoever calls, unless a quote waits for its answer.
 */
async function Quiet({
  sections,
  next,
  unanswered,
  reports,
}: {
  sections: readonly DaySection[];
  next: string | undefined;
  unanswered: number;
  /** Whether the person's menu opens the reports. */
  reports: boolean;
}) {
  const t = await getTranslations('home.quiet');
  const calls = sections.some((s) => s === 'caller' || s === 'converter' || s === 'lead');
  const button: { href: Route; text: string } | undefined =
    unanswered > 0
      ? { href: '/home?list=quotes_unanswered', text: t('seeQuotes', { count: unanswered }) }
      : reports && !calls
        ? { href: '/reports', text: t('reports') }
        : undefined;
  return (
    <section className="flex max-w-form flex-col items-start gap-1">
      <h2 className="text-h3">{t('plain')}</h2>
      <p className="text-text-muted">{next ?? (calls ? t('nothing') : t('nothingTeam'))}</p>
      {button === undefined ? null : (
        <div className={join('mt-3 max-w-full', roomForButtons)}>
          <Button asChild size="sm" variant="secondary">
            <Link href={button.href}>{button.text}</Link>
          </Button>
        </div>
      )}
    </section>
  );
}

/** What each of Converting's steps is about: the call, the quote, the order or the pump. */
const STEP_ICONS = {
  callback_due: CallIcon,
  quote_expiring: QuotesIcon,
  order_held: OrdersIcon,
  quote_ready: QuotesIcon,
  sizing_missing: ItemIcon,
} as const;

/** Converting's own list of next steps, in its order, for a Lead Converter. */
async function Steps({ reach, primary }: { reach: HomeReach; primary: boolean }) {
  const steps = await readSteps();
  if (!steps.ok) return null;
  const t = await getTranslations('home.steps');
  const say = await getTranslations('home.waiting');
  const words = await homeWords(await readNow());
  return (
    <>
      {steps.data.steps.slice(0, STEPS_SHOWN).map((step, i) => {
        const who = words.who({ name: step.customerName, place: step.lead.village });
        const late = step.rule === 'callback_due';
        const Icon = STEP_ICONS[step.rule];
        const href: Route | undefined = reach.opens(step.entityId, 'customers')
          ? customerHref(step.lead.accountId, step.entityId)
          : reach.page('converter', 'converting')
            ? '/converting'
            : undefined;
        return (
          <TodoItem
            key={`${step.opportunityId}-${step.rule}`}
            icon={<Icon />}
            title={who}
            detail={t(step.rule, {
              when: step.at === null ? '' : words.when(step.at),
              time: step.at === null ? '' : words.time(step.at),
              number: step.lead.quote?.quoteNo ?? '',
              amount: step.lead.quote === null ? '' : rupees(step.lead.quote.grandTotal),
            })}
            {...(late ? { lateText: say('late') } : {})}
            {...(href === undefined
              ? {}
              : {
                  action: (
                    <LineButton
                      href={href}
                      word={say('button.open')}
                      what={who}
                      primary={primary && i === 0}
                    />
                  ),
                })}
          />
        );
      })}
    </>
  );
}

/** The team's late calls, one line over every company; undefined when nobody has any. */
async function readTeamCalls(): Promise<WaitingLine | undefined> {
  const waiting = await readWaiting();
  return waitingLines(waiting.ok ? waiting.data : []).find((l) => l.kind === 'team_calls_late');
}

/** The callers with late calls, for a team lead: whose, how many and the way to just those. */
async function CallersDue({
  people,
  reach,
  primary,
}: {
  people: readonly WaitingPerson[];
  reach: HomeReach;
  primary: boolean;
}) {
  const [queues, t] = await Promise.all([readTeamQueues(), getTranslations('home.waiting')]);
  const rows = queues.ok ? queues.data : [];
  return (
    <>
      {people.slice(0, STEPS_SHOWN).map((p, i) => {
        const name = p.name ?? '';
        const title =
          p.first === p.count
            ? t('firstCalls', { name, count: p.count })
            : p.first === 0
              ? t('callbacks', { name, count: p.count })
              : t('both', { name, calls: p.count, first: p.first });
        const calls = rows.filter((q) => q.callerId === p.id);
        const { href, queue } = lateCallsHref(p, rows, reach);
        return (
          <TodoItem
            key={p.id}
            icon={<CallIcon />}
            title={title}
            {...(calls.length === 0
              ? {}
              : { detail: t('callerDetail', { count: sum(calls.map((q) => q.callsToday)) }) })}
            lateText={t('late')}
            action={
              <LineButton
                href={href}
                word={t(queue ? 'button.queue' : 'button.open')}
                what={title}
                primary={primary && i === 0}
              />
            }
          />
        );
      })}
    </>
  );
}

/**
 * What waits for this person, over every role and company of theirs (points 4 and 7): each kind
 * once, what is past its limit first, each line with at most one button and the way to exactly
 * the records it counts. The General Manager's stands as two lists, as the drawing has it.
 */
export async function HomeWaits({
  sections,
  reach,
  primaryHere,
  viewer,
}: {
  sections: readonly DaySection[];
  reach: HomeReach;
  /** Whether the first line carries the page's main button, for a header without one. */
  primaryHere: boolean;
  /** Whose Home it is, for what still comes before their first quote, purchase or day. */
  viewer: FirstStepsViewer;
}) {
  const has = (section: DaySection) => sections.includes(section);
  const works = sections.some((s) => WORK.includes(s));
  const suggests = has('executive') && reach.answers('inbox');
  const [waiting, day, now, caller, queues, steps, inbox, clashes, leaves, sumOf] =
    await Promise.all([
      readWaiting(),
      readLanes(),
      readNow(),
      has('caller') ? readCaller() : undefined,
      has('lead') ? readTeamQueues() : undefined,
      has('converter') ? readSteps() : undefined,
      suggests ? readInbox() : undefined,
      has('project') ? readScheduleToday() : undefined,
      has('hr') ? readLeavesAsked() : undefined,
      readSums(),
    ]);
  /** Under what waits, which carries the page's main button. */
  const comesFirst = <FirstSteps viewer={viewer} primary={false} />;
  if (!waiting.ok) {
    return (
      <>
        <FailedPart part="waiting" failure={firstFailure(waiting)} />
        {comesFirst}
      </>
    );
  }
  const t = await getTranslations('home');
  const words = await homeWords(now);
  const lines = listedLines(waitingLines(waiting.data), sections);
  const teamCalls = has('lead') ? await readTeamCalls() : undefined;
  // For who sends goods or enters the number, goods that cannot leave come before what is late.
  const stopped = (l: WaitingLine) => works && WAITING[l.kind].stop !== undefined;
  const late = [...lines.filter(stopped), ...lines.filter((l) => l.late && !stopped(l))];
  const other = lines.filter((l) => !l.late && !stopped(l));
  const next =
    has('caller') || has('converter') || has('store') ? firstOf(day.ok ? day.data.next : []) : null;
  const toCall = caller?.ok === true ? sum(caller.data.map((c) => c.waiting)) : 0;
  const suggestions = inbox?.ok === true ? inbox.data.open : 0;
  const callersDue = teamCalls?.people ?? [];
  const stepCount = steps?.ok === true ? steps.data.steps.length : 0;
  const clashCount = clashes?.ok === true ? clashesOf(clashes.data, now).length : 0;
  const leaveCount = leaves?.ok === true ? leaves.count : 0;
  /** A part whose own read failed says so in its place, so the list is never called empty. */
  const failures = [
    { part: 'calls' as const, failure: caller?.ok === false ? firstFailure(caller) : undefined },
    { part: 'queues' as const, failure: queues?.ok === false ? firstFailure(queues) : undefined },
    { part: 'steps' as const, failure: steps?.ok === false ? firstFailure(steps) : undefined },
    {
      part: 'suggestions' as const,
      failure: inbox?.ok === false ? firstFailure(inbox) : undefined,
    },
    {
      part: 'clashes' as const,
      failure: clashes?.ok === false ? firstFailure(clashes) : undefined,
    },
    { part: 'leaves' as const, failure: leaves?.ok === false ? leaves.failure : undefined },
  ].filter((f) => f.failure !== undefined);
  const pressing = lines.filter((l) => l.kind !== 'quotes_unanswered');
  const found =
    pressing.length +
    suggestions +
    callersDue.length +
    stepCount +
    toCall +
    clashCount +
    leaveCount;
  if (failures.length === 0 && found === 0) {
    const visit = day.ok
      ? day.data.lanes
          .filter((l) => l.lane === 'visits')
          .flatMap((l) => l.marks)
          .find((m) => m.tone === 'to_come' && !m.allDay)
      : undefined;
    const callback =
      next === null
        ? undefined
        : t('quiet.callback', { who: words.who(next), when: words.when(next.at) });
    const comes =
      callback ??
      (visit === undefined ? undefined : t('quiet.visit', { time: formatTime(visit.startsAt) }));
    const unanswered = sum(lines.filter((l) => l.kind === 'quotes_unanswered').map((l) => l.count));
    // "Nothing waits for you" is no word for a company with nothing in it.
    const first = await somethingComesFirst(viewer);
    return (
      <>
        {first && comes === undefined && unanswered === 0 ? null : (
          <Quiet
            sections={sections}
            next={comes}
            reports={reach.answers('reports')}
            unanswered={unanswered}
          />
        )}
        {first ? <FirstSteps viewer={viewer} primary={primaryHere} /> : null}
      </>
    );
  }

  // The page's main button stands on the first line of all.
  const linesLead = primaryHere && callersDue.length === 0 && stepCount === 0;
  const item = (line: WaitingLine, i: number, lead = linesLead) => (
    <WaitingLineItem
      key={line.kind}
      line={line}
      reach={reach}
      now={now}
      primary={lead && i === 0}
      sum={sumOf(line.kind, line.count)}
    />
  );
  // The count stops at a hundred, as the top bar's does.
  const asked =
    suggestions >= COUNTED_TO
      ? t('waiting.suggestionsMany', { count: COUNTED_TO - 1 })
      : t('waiting.suggestions', { count: suggestions });
  const total = (n: number) => (n > 0 ? { note: formatCount(n) } : {});

  if (sections.length === 1 && has('manager')) {
    return (
      <>
        {late.length === 0 ? null : (
          <Section title={t('sections.pastLimit')} {...total(thingsIn(late, true))}>
            <TodoList label={t('sections.pastLimit')}>{late.map((l, i) => item(l, i))}</TodoList>
          </Section>
        )}
        {other.length === 0 ? null : (
          <Section title={t('sections.alsoWaiting')} {...total(thingsIn(other))}>
            <TodoList label={t('sections.alsoWaiting')}>
              {other.map((l, i) => item(l, i, primaryHere && late.length === 0))}
            </TodoList>
          </Section>
        )}
        {comesFirst}
      </>
    );
  }

  const [only] = sections;
  const title: ReactNode =
    sections.length === 1 && (only === 'caller' || only === 'converter')
      ? t('sections.nextUp')
      : sections.length === 1 && only === 'store'
        ? t('sections.customers')
        : sections.length === 1 && (only === 'lead' || works)
          ? t('sections.needsYou')
          : t('sections.waits');
  const links = [
    ...(callersDue.length > STEPS_SHOWN && teamCalls !== undefined
      ? [
          <Link key="calls" href={homeListHref('team_calls_late')}>
            {t('sections.allCalls', { count: teamCalls.count })}
          </Link>,
        ]
      : []),
    ...(leaveCount > LEAVES_SHOWN
      ? [
          <Link
            key="leaves"
            href={
              reach.page('hr', 'hr-leave')
                ? '/hr/leave'
                : homeListHref('leave_to_decide', { figureOf: 'hr' })
            }
          >
            {t('sections.allLeaves', { count: leaveCount })}
          </Link>,
        ]
      : []),
    ...(stepCount > STEPS_SHOWN && steps?.ok === true
      ? [
          <Rest
            key="steps"
            href={reach.page('converter', 'converting') ? '/converting' : undefined}
            left={stepCount - STEPS_SHOWN}
          >
            {t(steps.data.cut ? 'sections.allStepsMore' : 'sections.allSteps', {
              count: stepCount,
            })}
          </Rest>,
        ]
      : []),
  ];
  // How many things there are to decide; the other roles' titles say it, and past a hundred
  // suggestions nobody counted them.
  const things =
    sections.length === 1 && only === 'executive' && suggestions < COUNTED_TO
      ? thingsIn(lines) + suggestions
      : 0;
  return (
    <>
      <Section
        title={title}
        {...total(things)}
        {...(links.length === 0
          ? {}
          : { link: <span className="flex flex-wrap gap-x-4">{links}</span> })}
      >
        {found + lines.length === 0 && next === null ? null : (
          <TodoList label={t('waiting.label')}>
            {has('lead') ? (
              <CallersDue people={callersDue} reach={reach} primary={primaryHere} />
            ) : null}
            {has('converter') ? (
              <Steps reach={reach} primary={primaryHere && callersDue.length === 0} />
            ) : null}
            {clashCount > 0 ? <Clashes reach={reach} /> : null}
            {late.map((l, i) => item(l, i))}
            {leaveCount > 0 ? (
              <LeavesAsked reach={reach} primary={linesLead && late.length === 0} />
            ) : null}
            {next === null ? null : (
              <TodoItem
                icon={<CallIcon />}
                title={t('waiting.nextCallback', {
                  who: words.who(next),
                  when: words.when(next.at),
                })}
                detail={t('waiting.nextCallbackDetail')}
                {...(next.accountId === null || !reach.opens(next.entityId, 'customers')
                  ? {}
                  : {
                      action: (
                        <LineButton
                          href={customerHref(next.accountId, next.entityId)}
                          word={t('waiting.button.open')}
                          what={words.who(next)}
                        />
                      ),
                    })}
              />
            )}
            {lines.length === 0 && toCall > 0 ? (
              <TodoItem
                icon={<CallIcon />}
                title={t('waiting.toCall', { count: toCall })}
                detail={t('waiting.toCallDetail')}
                {...(reach.page('caller', 'calling')
                  ? {
                      action: (
                        <LineButton
                          href="/calling"
                          word={t('waiting.button.queue')}
                          what={t('waiting.toCall', { count: toCall })}
                        />
                      ),
                    }
                  : {})}
              />
            ) : null}
            {other.map((l, i) => item(l, i, linesLead && late.length === 0 && leaveCount === 0))}
            {suggestions === 0 ? null : (
              <TodoItem
                icon={<InboxIcon />}
                title={asked}
                detail={t('waiting.suggestionsDetail')}
                action={
                  <LineButton
                    href="/inbox"
                    word={t('waiting.button.inbox')}
                    what={asked}
                    primary={linesLead && lines.length === 0}
                  />
                }
              />
            )}
          </TodoList>
        )}
        {failures.map(({ part, failure }) => (
          <FailedPart key={part} part={part} failure={failure} />
        ))}
      </Section>
      {comesFirst}
    </>
  );
}

/** The title of the day: a sentence with a count that was read, or a plain "Today" (point 1). */
export async function HomeTitle({ section }: { section: DaySection }) {
  const t = await getTranslations('home.day');
  if (section === 'caller') {
    const queue = await readCaller();
    const count = queue.ok ? sum(queue.data.map((q) => q.waiting)) : 0;
    return count === 0 ? t('title') : t('titles.caller', { count });
  }
  if (section === 'converter') {
    const steps = await readSteps();
    if (!steps.ok || steps.data.steps.length === 0) return t('title');
    return t(steps.data.cut ? 'titles.converterMore' : 'titles.converter', {
      count: steps.data.steps.length,
    });
  }
  if (section === 'lead') {
    const count = (await readTeamCalls())?.count ?? 0;
    return count === 0 ? t('title') : t('titles.lead', { count });
  }
  if (section === 'store') return t('titles.store');
  if (section === 'inventory') {
    const pick = await readToPick();
    return !pick.ok || pick.count === 0 ? t('title') : t('titles.inventory', { count: pick.count });
  }
  if (section === 'project') {
    const days = await readScheduleToday();
    // Of a schedule that was not read, or is not theirs to read, no count is said.
    if (!days.ok || days.data.length === 0) return t('title');
    const visits = sum(days.data.map((d) => d.visits));
    const clashing = clashesOf(days.data, await readNow()).length;
    return visits === 0
      ? t('titles.projectNone')
      : clashing === 0
        ? t('titles.project', { count: visits })
        : t('titles.projectClash', { count: visits, clashing });
  }
  if (section === 'field') return jobTitle();
  if (section === 'hr') {
    const [leaves, waiting] = await Promise.all([readLeavesAsked(), readWaiting()]);
    // Without one of them the count would be too small, and nothing would say so.
    if (!leaves.ok || !waiting.ok) return t('title');
    const asked = waitingLines(waiting.data).filter((l) => l.kind === 'attendance_to_decide');
    const count = leaves.count + thingsIn(asked);
    return count === 0 ? t('title') : t('titles.hr', { count });
  }
  if (section === 'accounts') {
    const waiting = await readWaiting();
    return listedLines(waitingLines(waiting.ok ? waiting.data : []), ['accounts']).length === 0
      ? t('title')
      : t('titles.accounts');
  }
  return t('title');
}

/** The team lead's main button: the calls of the caller with the most late ones. */
export async function LateQueueButton({ reach }: { reach: HomeReach }) {
  const t = await getTranslations('home.actions');
  const [team, queues] = await Promise.all([readTeamCalls(), readTeamQueues()]);
  const [worst] = team?.people ?? [];
  if (worst === undefined) {
    return (
      <Button asChild>
        <Link href="/calling">{t('openTeam')}</Link>
      </Button>
    );
  }
  const { href, queue } = lateCallsHref(worst, queues.ok ? queues.data : [], reach);
  return (
    <Button asChild>
      <Link href={href}>
        <CallIcon />
        {t(queue ? 'openQueue' : 'openCalls', { name: worst.name ?? '' })}
      </Link>
    </Button>
  );
}
