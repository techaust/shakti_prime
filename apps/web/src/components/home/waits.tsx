import { Button } from '@shakti/ui';
import { CallIcon, InboxIcon, ItemIcon, OrdersIcon, QuotesIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { getTranslations } from 'next-intl/server';
import type { Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { callerQueueHref } from '../../screens/calling';
import { customerHref } from '../../screens/customers';
import { formatCount, formatTime } from '../../screens/format';
import type { DaySection } from '../../screens/home';
import { callersWithCallsDue, firstOf } from '../../screens/home-day';
import {
  listedLines,
  waitingLines,
  type HomeReach,
  type WaitingLine,
} from '../../screens/home-waiting';
import { firstFailure } from '../../screens/result';
import { FailedPart } from './home-part';
import {
  readCaller,
  readInbox,
  readLanes,
  readNow,
  readSteps,
  readTeamQueues,
  readWaiting,
} from './reads';
import { LineButton, WaitingLineItem } from './waiting';
import { homeWords } from './words';

/** How many of Converting's next steps Home names before it says how many there are. */
const STEPS_SHOWN = 5;
/** How far the assistants' open suggestions are counted (`INBOX_COUNT_LIMIT`). */
const COUNTED_TO = 100;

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
        <Button asChild size="sm" variant="secondary" className="mt-3">
          <Link href={button.href}>{button.text}</Link>
        </Button>
      )}
    </section>
  );
}

/** What each of Converting's steps is about: the call, the quote, the order or the pump. */
const STEP_ICONS = {
  callback_due: CallIcon,
  quote_expiring: QuotesIcon,
  order_held: OrdersIcon,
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
      {steps.data.slice(0, STEPS_SHOWN).map((step, i) => {
        const who = words.who({ name: step.customerName, place: step.lead?.village ?? null });
        const late = step.rule === 'callback_due';
        const Icon = STEP_ICONS[step.rule];
        const href =
          step.lead !== undefined && reach.opens(step.entityId, 'customers')
            ? customerHref(step.lead.accountId, step.entityId)
            : ('/converting' as Route);
        return (
          <TodoItem
            key={`${step.opportunityId}-${step.rule}`}
            icon={<Icon />}
            title={who}
            detail={t(step.rule, {
              when: step.at === null ? '' : words.when(step.at),
              time: step.at === null ? '' : words.time(step.at),
            })}
            {...(late ? { lateText: say('late') } : {})}
            action={
              <LineButton
                href={href}
                word={say('button.open')}
                what={who}
                primary={primary && i === 0}
              />
            }
          />
        );
      })}
    </>
  );
}

/** The callers with late calls, for a team lead: whose, how many and the way to the queue. */
async function CallersDue({ primary }: { primary: boolean }) {
  const queues = await readTeamQueues();
  if (!queues.ok) return null;
  const t = await getTranslations('home.waiting');
  return (
    <>
      {callersWithCallsDue(queues.data).map((q, i) => {
        const title =
          q.due === 0
            ? t('firstCalls', { name: q.callerName, count: q.late })
            : q.late === 0
              ? t('callbacks', { name: q.callerName, count: q.due })
              : t('both', { name: q.callerName, calls: q.due + q.late, first: q.late });
        return (
          <TodoItem
            key={`${String(q.entityId)}-${q.callerId}`}
            icon={<CallIcon />}
            title={title}
            detail={t('callerDetail', { count: q.callsToday })}
            lateText={t('late')}
            action={
              <LineButton
                href={callerQueueHref(q.callerId, q.entityId)}
                word={t('button.queue')}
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
}: {
  sections: readonly DaySection[];
  reach: HomeReach;
  /** Whether the first line carries the page's main button, for a header without one. */
  primaryHere: boolean;
}) {
  const has = (section: DaySection) => sections.includes(section);
  const suggests = has('executive') && reach.viewed.some((id) => reach.opens(id, 'inbox'));
  const [waiting, day, now, caller, queues, steps, inbox] = await Promise.all([
    readWaiting(),
    readLanes(),
    readNow(),
    has('caller') ? readCaller() : undefined,
    has('lead') ? readTeamQueues() : undefined,
    has('converter') ? readSteps() : undefined,
    suggests ? readInbox() : undefined,
  ]);
  if (!waiting.ok) return <FailedPart part="waiting" failure={firstFailure(waiting)} />;
  const t = await getTranslations('home');
  const words = await homeWords(now);
  const lines = listedLines(waitingLines(waiting.data), sections);
  const next = has('caller') || has('converter') ? firstOf(day.ok ? day.data.next : []) : null;
  const toCall = caller?.ok === true ? sum(caller.data.map((c) => c.waiting)) : 0;
  const suggestions = inbox?.ok === true ? inbox.data.open : 0;
  const callersDue = queues?.ok === true ? callersWithCallsDue(queues.data).length : 0;
  const stepCount = steps?.ok === true ? steps.data.length : 0;
  /** A part whose own read failed says so in its place, so the list is never called empty. */
  const failures = [
    { part: 'calls' as const, failure: caller?.ok === false ? firstFailure(caller) : undefined },
    { part: 'queues' as const, failure: queues?.ok === false ? firstFailure(queues) : undefined },
    { part: 'steps' as const, failure: steps?.ok === false ? firstFailure(steps) : undefined },
    {
      part: 'suggestions' as const,
      failure: inbox?.ok === false ? firstFailure(inbox) : undefined,
    },
  ].filter((f) => f.failure !== undefined);
  const pressing = lines.filter((l) => l.kind !== 'quotes_unanswered');
  const found = pressing.length + suggestions + callersDue + stepCount + toCall;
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
    return (
      <Quiet
        sections={sections}
        next={
          callback ??
          (visit === undefined ? undefined : t('quiet.visit', { time: formatTime(visit.startsAt) }))
        }
        reports={reach.viewed.some((id) => reach.opens(id, 'reports'))}
        unanswered={sum(lines.filter((l) => l.kind === 'quotes_unanswered').map((l) => l.count))}
      />
    );
  }

  const item = (line: WaitingLine, i: number, lead = primaryHere) => (
    <WaitingLineItem
      key={line.kind}
      line={line}
      reach={reach}
      now={now}
      primary={lead && i === 0}
    />
  );
  // The count stops at a hundred, as the top bar's does.
  const asked =
    suggestions >= COUNTED_TO
      ? t('waiting.suggestionsMany', { count: COUNTED_TO - 1 })
      : t('waiting.suggestions', { count: suggestions });
  const late = lines.filter((l) => l.late);
  const other = lines.filter((l) => !l.late);
  const total = (n: number) => (n > 0 ? { note: formatCount(n) } : {});

  if (sections.length === 1 && has('manager')) {
    return (
      <>
        {late.length === 0 ? null : (
          <Section title={t('sections.pastLimit')} {...total(late.length)}>
            <TodoList label={t('sections.pastLimit')}>{late.map((l, i) => item(l, i))}</TodoList>
          </Section>
        )}
        {other.length === 0 ? null : (
          <Section title={t('sections.alsoWaiting')} {...total(other.length)}>
            <TodoList label={t('sections.alsoWaiting')}>
              {other.map((l, i) => item(l, i, primaryHere && late.length === 0))}
            </TodoList>
          </Section>
        )}
      </>
    );
  }

  const [only] = sections;
  const title: ReactNode =
    sections.length === 1 && (only === 'caller' || only === 'converter')
      ? t('sections.nextUp')
      : sections.length === 1 && only === 'lead'
        ? t('sections.needsYou')
        : t('sections.waits');
  const link =
    stepCount > STEPS_SHOWN ? (
      <Link href="/converting">{t('sections.allSteps', { count: stepCount })}</Link>
    ) : undefined;
  // How many things there are to decide, as the drawing has it; the other roles' titles say it.
  const things =
    sections.length === 1 && only === 'executive' ? lines.length + +(suggestions > 0) : 0;
  return (
    <Section title={title} {...total(things)} {...(link === undefined ? {} : { link })}>
      {found + lines.length === 0 && next === null ? null : (
        <TodoList label={t('waiting.label')}>
          {has('lead') ? <CallersDue primary={false} /> : null}
          {has('converter') ? <Steps reach={reach} primary={false} /> : null}
          {late.map((l, i) => item(l, i))}
          {next === null ? null : (
            <TodoItem
              icon={<CallIcon />}
              title={t('waiting.nextCallback', { who: words.who(next), when: words.when(next.at) })}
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
              action={
                <LineButton
                  href="/calling"
                  word={t('waiting.button.queue')}
                  what={t('waiting.toCall', { count: toCall })}
                />
              }
            />
          ) : null}
          {other.map((l, i) => item(l, i, primaryHere && late.length === 0))}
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
                  primary={primaryHere && lines.length === 0}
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
    const count = steps.ok ? steps.data.length : 0;
    return count === 0 ? t('title') : t('titles.converter', { count });
  }
  if (section === 'lead') {
    const queues = await readTeamQueues();
    const count = queues.ok ? sum(queues.data.map((q) => q.due + q.late)) : 0;
    return count === 0 ? t('title') : t('titles.lead', { count });
  }
  return t('title');
}

/** The team lead's main button: the queue of the caller with the most late calls. */
export async function LateQueueButton() {
  const t = await getTranslations('home.actions');
  const queues = await readTeamQueues();
  const [worst] = queues.ok ? callersWithCallsDue(queues.data) : [];
  return (
    <Button asChild>
      {worst === undefined ? (
        <Link href="/calling">{t('openTeam')}</Link>
      ) : (
        <Link href={callerQueueHref(worst.callerId, worst.entityId)}>
          <CallIcon />
          {t('openQueue', { name: worst.callerName })}
        </Link>
      )}
    </Button>
  );
}
