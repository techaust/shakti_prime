import type { DispatchHold } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { TodoItem } from '@shakti/ui/todo-list';
import { getTranslations } from 'next-intl/server';
import type { Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatDate } from '../../screens/format';
import {
  lineButton,
  lineHref,
  mayAct,
  rowHref,
  WAITING,
  type HomeReach,
  type WaitingLine,
  type WaitingRow,
} from '../../screens/home-waiting';
import { homeWords, rupees } from './words';

/** A name the table of kinds makes from its key: the catalogue holds every one (its test). */
type Say = (key: string, values?: Record<string, string | number>) => string;

/** A line's or a row's button: the word people see, and the whole of it for a screen reader. */
export async function LineButton({
  href,
  word,
  what,
  primary = false,
}: {
  href: Route;
  word: string;
  what: string;
  primary?: boolean;
}) {
  const t = await getTranslations('home.waiting');
  return (
    <Button asChild size="sm" variant={primary ? 'primary' : 'secondary'}>
      <Link href={href} aria-label={t('buttonFor', { button: word, what })}>
        {word}
      </Link>
    </Button>
  );
}

/**
 * The word on who acts, for a person who may not: why this very purchase order is not theirs, for
 * an approver, and else who does it.
 */
function cannotKey(kind: WaitingLine['kind'], row: WaitingRow | undefined): string {
  const own = kind === 'purchase_orders_to_approve' ? (row?.reason ?? null) : null;
  return `kind.${kind}.${own ?? 'cannot'}`;
}

/** What keeps goods from being collected, as the row says it; whom to ask where that is not told. */
async function heldBy(kind: WaitingLine['kind'], row: WaitingRow): Promise<string | undefined> {
  if (kind !== 'dispatches_to_collect' || row.reason === null) return undefined;
  const t = await getTranslations('home.waiting.kind.dispatches_to_collect');
  const holds = await getTranslations('dispatch.work.holds');
  const moves = await getTranslations('dispatch.work.movedOnBy');
  const hold = row.reason as DispatchHold;
  // The Dispatch list's own words, so that both say the same of the same goods.
  return hold === 'accounts_to_clear'
    ? `${holds(hold)}. ${moves(hold)}.`
    : t('heldBy', { hold: holds(hold) });
}

/** The sentences of one record of a kind: its title and the facts under it. */
async function recordWords(
  kind: WaitingLine['kind'],
  row: WaitingRow,
  { time, cannot, now, me }: { time: WaitingLine['time']; cannot: boolean; now: Date; me: string },
) {
  const say = (await getTranslations('home.waiting')) as unknown as Say & {
    has: (key: string) => boolean;
  };
  const words = await homeWords(now);
  const vendor = kind.startsWith('purchase_orders');
  const nameless = vendor ? say('vendor') : say('somebody');
  const person =
    kind === 'people_not_in' || kind === 'leave_to_decide' || kind === 'claims_to_check';
  const values = {
    who: row.name === null && (vendor || person) ? nameless : words.who(row),
    number: row.number ?? '',
    amount: row.amount === null ? '' : rupees(row.amount),
    step: row.step === null ? say('step') : words.step(row.step),
    missing: row.missing ?? 0,
    differ: row.differ ?? 0,
    from: row.from === null ? '' : formatDate(row.from),
    to: row.to === null ? '' : formatDate(row.to),
    when: words.when(row.at),
    time: words.time(row.at),
  };
  // Held before, and in order by now: somebody confirms it, and nobody decides.
  if (kind === 'orders_held' && row.ready) {
    return {
      title: say('kind.orders_held.ready', values),
      detail: say('kind.orders_held.readyDetail', values),
      late: undefined,
    };
  }
  const detail =
    kind === 'team_calls_late' && row.reason === 'first_call'
      ? 'firstCall'
      : kind === 'purchase_orders_to_approve' && row.amount !== null
        ? 'amount'
        : kind === 'leave_to_decide' && row.from === row.to
          ? 'day'
          : kind === 'counts_to_check' && row.differ !== null
            ? 'differ'
            : kind === 'money_to_give_back' && row.amount === null
              ? 'tooMuch'
              : 'detail';
  const held = await heldBy(kind, row);
  const facts = [
    say(`kind.${kind}.${detail}`, values),
    ...(held === undefined ? [] : [held]),
    ...(row.overBy === null ? [] : [say('over', { amount: rupees(row.overBy) })]),
    // What is the reader's own needs no name beside it.
    ...(row.person === null || row.person.id === me
      ? []
      : [say(kind === 'projects_late' ? 'owner' : 'has', { name: row.person.name })]),
    ...(cannot && say.has(cannotKey(kind, row)) ? [say(cannotKey(kind, row))] : []),
  ];
  const { stop } = WAITING[kind];
  const late = !WAITING[kind].late
    ? stop === undefined
      ? undefined
      : say(stop)
    : row.days !== null && row.days > 0
      ? say('days', { count: row.days })
      : time === 'since'
        ? say('late')
        : undefined;
  return { title: say(`kind.${kind}.one`, values), detail: facts.join(' '), late };
}

/** One record of a kind, as the kind's own list shows it: the same words as a line of one. */
export async function WaitingRecord({
  kind,
  row,
  time,
  reach,
  now,
}: {
  kind: WaitingLine['kind'];
  row: WaitingRow;
  time: WaitingLine['time'];
  reach: HomeReach;
  now: Date;
}) {
  const say = (await getTranslations('home.waiting')) as unknown as Say;
  const own = { kind, entityIds: [row.entityId], rows: [row] };
  const words = await recordWords(kind, row, {
    time,
    cannot: !mayAct(own, reach),
    now,
    me: reach.me,
  });
  const href = rowHref(kind, row, reach, now);
  const Icon = WAITING[kind].icon;
  return (
    <TodoItem
      icon={<Icon />}
      title={words.title}
      detail={words.detail}
      {...(words.late === undefined ? {} : { lateText: words.late })}
      {...(href === undefined
        ? {}
        : {
            action: (
              <LineButton
                href={href}
                word={say(`button.${lineButton(own, reach)}`)}
                what={words.title}
              />
            ),
          })}
    />
  );
}

/** One line of what waits: a kind, how many, and where exactly those open. */
export async function WaitingLineItem({
  line,
  reach,
  now,
  primary = false,
  sum,
}: {
  line: WaitingLine;
  reach: HomeReach;
  now: Date;
  /** What they come to in rupees, in a sentence, where the reader may know it. */
  sum?: string | undefined;
  /** The page's one main button, where the header has none. */
  primary?: boolean;
}) {
  const say = (await getTranslations('home.waiting')) as unknown as Say & {
    has: (key: string) => boolean;
  };
  const words = await homeWords(now);
  const { kind, count } = line;
  const [first] = line.rows;
  const cannot = !mayAct(line, reach);
  const one =
    count === 1 && first !== undefined
      ? await recordWords(kind, first, { time: line.time, cannot, now, me: reach.me })
      : undefined;
  // How many of them only wait to be confirmed, said when every one of them was read.
  const ready = line.rows.length === count ? line.rows.filter((r) => r.ready).length : 0;
  const title =
    one?.title ?? say(`kind.${kind}.${ready === count ? 'manyReady' : 'many'}`, { count });
  const have = line.people.flatMap((p) =>
    p.name === null
      ? [say('nobody', { count: p.count })]
      : [say('people', { name: p.name, count: p.count })],
  );
  const days = first?.days ?? null;
  // Who they are, where the line does not already say who has them.
  const names = [...new Set(line.rows.flatMap((r) => r.name ?? []))].slice(0, 2);
  const people = have.slice(0, 4).join(', ');
  const more = count - names.length;
  const named =
    names.length === 0 || have.length > 0
      ? []
      : [
          more > 0
            ? say('namesMore', { names: names.join(', '), count: more })
            : say('names', { names: names.join(', ') }),
        ];
  const detail: ReactNode =
    one?.detail ??
    [
      ...named,
      ...(sum === undefined ? [] : [sum]),
      // "The oldest is 9 days late" already says since when.
      ...(line.late && days !== null && days > 0
        ? []
        : [
            say(`kind.${kind}.details`, {
              when: words.when(line.at),
              time: words.time(line.at),
            }),
          ]),
      ...(line.held > 0 ? [say(`kind.${kind}.held`, { count: line.held })] : []),
      ...(have.length === 0
        ? []
        : [
            have.length > 4
              ? say('peopleMore', { names: people, count: have.length - 4 })
              : say('names', { names: people }),
          ]),
      ...(ready > 0 && ready < count ? [say(`kind.${kind}.someReady`, { count: ready })] : []),
      ...(cannot && ready < count && say.has(cannotKey(kind, first))
        ? [say(cannotKey(kind, first))]
        : []),
    ].join(' ');
  const { stop } = WAITING[kind];
  const late = !line.late
    ? stop === undefined
      ? undefined
      : say(stop)
    : line.past > 0
      ? say('past', { count: line.past })
      : (one?.late ??
        (days === null || days < 1 ? say('late') : say('oldestDays', { count: days })));
  const href = lineHref(line, reach, now);
  const Icon = WAITING[kind].icon;
  return (
    <TodoItem
      icon={<Icon />}
      title={title}
      detail={detail}
      {...(late === undefined ? {} : { lateText: late })}
      {...(href === undefined
        ? {}
        : {
            action: (
              <LineButton
                href={href}
                word={say(`button.${lineButton(line, reach)}`)}
                what={title}
                primary={primary}
              />
            ),
          })}
    />
  );
}
