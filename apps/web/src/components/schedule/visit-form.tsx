'use client';

import type {
  PlannedSlotAsRead,
  ScheduleConflictDto,
  ScheduleSlotDto,
  SlotSuggestionsDto,
  StepVisitsAsRead,
  SubsidyVisitStage,
  VisitCheckDto,
} from '@shakti/contracts';
import { Button, DateInput, Field, Input, Select, Textarea, toast } from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { RadioField, type RadioOption } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import {
  checkScheduleVisit,
  moveSlot,
  proposeSlot,
  suggestScheduleSlots,
} from '../../actions/schedule';
import { bookVisit } from '../../actions/visits';
import { formatDate, formatDateTime } from '../../screens/format';
import { istDay } from '../../screens/ist';
import {
  addDays,
  istTime,
  plannedAsRead,
  planProblem,
  isClash,
  seenClashesIn,
  VISIT_LENGTHS,
  visitHref,
  visitOf,
  weekdayOf,
  type Assignees,
  type SlotMove,
  type VisitPlan,
} from '../../screens/schedule';
import { ActFailure } from '../projects/act-failure';
import { toFirstWrong } from '../projects/to-first-wrong';
import { useFieldFailure } from '../screens/failure';
import { useAsRead, type AsReadWords } from '../screens/use-as-read';
import { useCommand, useQuery, type CommandFailure } from '../screens/use-command';
import { FormPage } from '../shell/form-page';
import type { PageBack } from '../shell/page-header-parts';
import { BookedToldLine } from './booked-told';
import { ConflictList } from './conflict-list';
import { DayOfWho } from './day-of-who';
import type { Names } from './use-conflict-words';
import { usePageForm } from './use-page-form';
import { useVisitFacts } from './use-visit-as-read';
import { useWhoWords, WhoOptions } from './who-options';

type FreeTime = SlotSuggestionsDto['suggestions'][number];
type Holiday = SlotSuggestionsDto['holidays'][number];

/** What the page showed: the visit that is moved, or the visits that stand for the step booked. */
type Shown = PlannedSlotAsRead & StepVisitsAsRead;

/** The facts of a visit that is not there yet: never sent. */
const NO_VISIT: PlannedSlotAsRead = {
  startsAt: '',
  endsAt: '',
  engineerId: null,
  crewId: null,
  state: 'proposed',
};

/** The choice of a time that is not one of the free ones. */
const OTHER = 'other';
const REASON_MAX = 300;

const freeKey = (free: FreeTime) => `${free.engineerId}|${free.startsAt}`;

/** What is booked: a step or a stage of a project, or a visit that is moved. */
export type VisitTarget =
  | {
      mode: 'book';
      entityId: number;
      projectId: string;
      milestoneId: string | null;
      subsidyStage: SubsidyVisitStage | null;
      /** The visits that stand for it already, as the page shows them. */
      visits: StepVisitsAsRead['visits'];
    }
  | {
      mode: 'move';
      entityId: number;
      projectId: string;
      slotId: string;
      /** The visit as the page shows it; once confirmed, the customer and whoever goes know of it. */
      visit: PlannedSlotAsRead;
    };

export interface VisitFormProps {
  target: VisitTarget;
  title: string;
  description: ReactNode;
  back: PageBack;
  /** A time that is already chosen: the visit's own, or where it was dropped. */
  plan: VisitPlan | undefined;
  /** The clashes of that time, when it was dropped on one. */
  clashes: readonly ScheduleConflictDto[];
  /** The first free times, from today on. */
  free: readonly FreeTime[];
  /** The public holidays of the days those times were looked for in. */
  holidays: readonly Holiday[];
  today: string;
  assignees: Assignees;
  names: Names;
  /** What to know before the form is filled in: another visit is booked already. */
  notice?: ReactNode;
  /** The customer beside the form. */
  beside: ReactNode;
}

/** The free times shown first; the rest are one press away. */
const FIRST_FREE = 3;

/**
 * Book a visit, or move one, on a page of its own (docs/runs/phase7/vs-visits.md, points 6 and 9):
 * the free times to choose from, or any other time, checked before it is saved. A clash is named
 * and asks for a reason. A new visit has two endings, which say who is told: booked, or only kept.
 * What a colleague changed since the page was read is told before anything is saved, and what was
 * typed stays.
 */
export function VisitForm({
  target,
  title,
  description,
  back,
  plan,
  clashes,
  free: firstFree,
  holidays: firstHolidays,
  today,
  assignees,
  names,
  notice,
  beside,
}: VisitFormProps) {
  const t = useTranslations('schedule.form');
  const whoWords = useWhoWords();
  const form = usePageForm<{
    /** A free time's key, or another; none when the free times read hold none. */
    pick: string | undefined;
    who: string;
    day: string;
    start: string;
    length: number;
    reason: string;
  }>({
    pick: plan === undefined ? firstFree.map(freeKey)[0] : OTHER,
    who: plan?.who ?? '',
    day: plan?.day ?? today,
    start: plan?.start ?? '09:30',
    length: plan?.length ?? 60,
    reason: '',
  });
  const { values, set } = form;
  const [free, setFree] = useState({
    from: today,
    times: firstFree,
    holidays: firstHolidays,
  });
  const [allFree, setAllFree] = useState(false);
  const [{ conflicts, before }, setClashes] = useState<{
    conflicts: readonly ScheduleConflictDto[];
    /** Those shown before the save found others. */
    before: readonly ScheduleConflictDto[];
  }>({ conflicts: clashes, before: [] });
  const named = conflicts.length > 0;
  /** Something stands in the way, so the save asks why; leave only asked for asks nothing. */
  const clashing = conflicts.some(isClash);
  const [wrong, setWrong] = useState<
    'who' | 'gone' | 'day' | 'start' | 'pick' | 'reason' | undefined
  >();
  const [ending, setEnding] = useState<'book' | 'keep'>('book');
  const check = useQuery<VisitCheckDto>();
  const looking = useQuery<SlotSuggestionsDto>();
  const book = useCommand(bookVisit);
  const keep = useCommand(proposeSlot);
  const move = useCommand(moveSlot);
  const command = target.mode === 'move' ? move : ending === 'book' ? book : keep;
  // The facts the form was opened with, however the page is read again beside it.
  const [opened] = useState<Shown>(() =>
    target.mode === 'move'
      ? { ...plannedAsRead(target.visit), visits: [] }
      : { ...NO_VISIT, visits: target.visits },
  );
  const crewNames = Object.fromEntries(assignees.crews.map((one) => [one.id, one.name]));
  const { seen, changed, otherFailure } = useAsRead(
    opened,
    command.failure,
    useShownWords(names, crewNames),
  );
  const { fieldError, formFailure } = useFieldFailure(otherFailure, ['overrideReason']);
  const busy = command.pending || check.pending;
  const chosen = free.times.find((time) => freeKey(time) === values.pick);
  const other = values.pick === OTHER;

  const change = (next: Partial<typeof values>) => {
    set(next);
    setClashes({ conflicts: [], before: [] });
    setWrong(undefined);
  };

  function look(from: string, length: number) {
    looking.load(
      () =>
        suggestScheduleSlots({
          entityId: target.entityId,
          projectId: target.projectId,
          firstDay: from,
          durationMin: length,
          slotId: target.mode === 'move' ? target.slotId : null,
        }),
      ({ suggestions, holidays }) => {
        setFree({ from, times: suggestions, holidays });
        setAllFree(false);
        // The times before are of another length or week, so none of them stays chosen.
        if (!other) set({ pick: suggestions.map(freeKey)[0] });
      },
    );
  }

  /** Whoever no new visit is given to: the visit's own person who left, or its old crew. */
  const goneOf = (chosenWho: string) =>
    (chosenWho.startsWith('c:') ? assignees.crews : assignees.engineers).find(
      (one) => one.id === chosenWho.slice(2) && one.gone !== undefined,
    );

  /** The time as it is chosen, or what it lacks. */
  function visitChosen(): SlotMove | undefined {
    if (chosen !== undefined) {
      const { engineerId, startsAt, endsAt } = chosen;
      return { engineerId, crewId: null, startsAt, endsAt };
    }
    const typed: VisitPlan = values;
    const chosenGone = goneOf(typed.who) !== undefined;
    const lacks = other ? (planProblem(typed) ?? (chosenGone ? 'gone' : undefined)) : 'pick';
    setWrong(lacks);
    if (lacks === undefined) return visitOf(typed);
    toFirstWrong();
    return undefined;
  }

  function save(ends: 'book' | 'keep') {
    if (busy) return;
    const visit = visitChosen();
    if (visit === undefined) return;
    setEnding(ends);
    const reason = values.reason.trim();
    if (clashing) {
      if (reason === '') {
        setWrong('reason');
        toFirstWrong();
      } else send(ends, visit, reason);
      return;
    }
    if (named) {
      send(ends, visit, null);
      return;
    }
    check.load(
      () =>
        checkScheduleVisit({
          entityId: target.entityId,
          slotId: target.mode === 'move' ? target.slotId : null,
          projectId: target.projectId,
          ...visit,
        }),
      (answer) => {
        setClashes({ conflicts: answer.conflicts, before: [] });
        if (answer.conflicts.length === 0) send(ends, visit, null);
      },
    );
  }

  function send(ends: 'book' | 'keep', visit: SlotMove, overrideReason: string | null) {
    const { entityId } = target;
    // The reason was given for the clashes shown; the save asks again about any other.
    const over = { overrideReason, seenClashes: seenClashesIn(conflicts) };
    const done = (words: 'booked' | 'kept' | 'moved') => (saved: ScheduleSlotDto) => {
      toast.success(t(words));
      form.done(visitHref(entityId, saved.id));
    };
    const options = {
      onFailed: (failure: CommandFailure) => {
        // What a colleague booked since the check, or leave the schedule does not hold yet.
        if (failure.conflicts !== undefined) {
          setClashes({ conflicts: failure.conflicts, before: conflicts });
        }
      },
    };
    if (target.mode === 'move') {
      const { slotId } = target;
      move.run(
        { entityId, slotId, ...visit, ...over, seen: plannedAsRead(seen) },
        done('moved'),
        options,
      );
      return;
    }
    const { projectId, milestoneId, subsidyStage } = target;
    const input = {
      entityId,
      projectId,
      milestoneId,
      subsidyStage,
      ...visit,
      ...over,
      seen: { visits: seen.visits },
    };
    if (ends === 'book') book.run(input, done('booked'), options);
    else keep.run(input, done('kept'), options);
  }

  const who = chosen === undefined ? (other ? values.who : '') : `e:${chosen.engineerId}`;
  const day = chosen === undefined ? values.day : istDay(new Date(chosen.startsAt));
  const crew = assignees.crews.find((one) => `c:${one.id}` === who);
  const whoName = who === '' ? undefined : (crew?.name ?? names[who.slice(2)]);
  const minutes = (length: number) =>
    length < 60
      ? t('minutes', { minutes: length })
      : length % 60 === 0
        ? t('hours', { hours: length / 60 })
        : length % 60 === 30
          ? t('hoursHalf', { hours: Math.floor(length / 60) })
          : t('minutes', { minutes: length });
  /** The road before a free time, and the holiday it is on: work is done on holidays too. */
  const detailOf = (time: FreeTime) => {
    const detail =
      time.travelMin === null ? t('freeFirst') : t('freeRoad', { minutes: time.travelMin });
    const on = istDay(new Date(time.startsAt));
    const holiday = free.holidays.find((one) => one.day === on);
    return holiday === undefined ? detail : t('freeHoliday', { detail, name: holiday.name });
  };
  // Nothing chosen leaves the list, whichever place it had in it.
  const few =
    !allFree && free.times.slice(FIRST_FREE).every((time) => freeKey(time) !== values.pick);
  const shown = few ? free.times.slice(0, FIRST_FREE) : free.times;
  const options: RadioOption<string>[] = [
    ...shown.map((time) => ({
      value: freeKey(time),
      label: t('freeAt', {
        weekday: weekdayOf(istDay(new Date(time.startsAt))),
        day: formatDate(time.startsAt),
        time: istTime(time.startsAt),
        who: names[time.engineerId] ?? '',
      }),
      detail: detailOf(time),
    })),
    { value: OTHER, label: t('anotherTime') },
  ];
  const gone = other ? goneOf(values.who) : undefined;
  const told = gone === undefined ? (whoName ?? t('whoGoes')) : t('whoGoes');
  const tellsCustomer = target.mode === 'book' || seen.state === 'confirmed';

  return (
    <FormPage
      title={title}
      description={description}
      back={back}
      width="detail"
      changes={form.changes}
      cancel={
        target.mode === 'book' ? (
          <Button
            variant="secondary"
            pending={busy && ending === 'keep'}
            onClick={() => {
              save('keep');
            }}
          >
            {t('keepTime')}
          </Button>
        ) : undefined
      }
      save={
        <Button
          pending={busy && ending === 'book'}
          onClick={() => {
            save('book');
          }}
        >
          {t(target.mode === 'book' ? 'bookIt' : 'submitMove')}
        </Button>
      }
    >
      <div className="grid min-w-0 gap-x-9 gap-y-8 lg:grid-cols-3">
        <form
          noValidate
          className="flex min-w-0 flex-col gap-6 lg:col-span-2"
          onSubmit={(event) => {
            event.preventDefault();
            save('book');
          }}
        >
          {notice}
          <div className="max-w-56">
            <Field id="visit-length" label={t('howLong')}>
              <Select
                value={String(values.length)}
                onChange={(event) => {
                  const length = Number(event.currentTarget.value);
                  change({ length });
                  look(free.from, length);
                }}
              >
                {[...new Set([...VISIT_LENGTHS, values.length])]
                  .sort((a, b) => a - b)
                  .map((length) => (
                    <option key={length} value={length}>
                      {minutes(length)}
                    </option>
                  ))}
              </Select>
            </Field>
          </div>
          <div aria-busy={looking.pending} className="flex min-w-0 flex-col items-start gap-3">
            {/* Too narrow for two cards side by side, so each time stands on lines of its own. */}
            <div className="w-full max-w-104">
              <RadioField
                legend={t('freeTimes')}
                look="cards"
                name="visit-time"
                value={values.pick}
                onValueChange={(pick) => {
                  change({ pick });
                }}
                options={options}
                error={wrong === 'pick' ? t('timeMissing') : undefined}
              />
            </div>
            {free.times.length === 0 ? (
              <p role="status" className="text-text-muted">
                {`${t('noFreeTitle')}. ${t('noFree')}`}
              </p>
            ) : null}
            <Button
              size="sm"
              variant="secondary"
              pending={looking.pending}
              onClick={() => {
                if (shown.length < free.times.length) setAllFree(true);
                else look(addDays(free.from, 7), values.length);
              }}
            >
              {t(shown.length < free.times.length ? 'moreFree' : 'weekLater')}
            </Button>
            <ActFailure failure={looking.failure} />
          </div>
          {other ? (
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <Field
                id="visit-who"
                className="sm:col-span-2"
                label={t('who')}
                // Said whole on a phone, whose box is too narrow for a name and what became of them.
                helper={
                  gone === undefined ? undefined : (
                    <span className="sm:hidden">{whoWords(gone)}</span>
                  )
                }
                error={
                  wrong === 'who' ? t('whoMissing') : wrong === 'gone' ? t('whoGone') : undefined
                }
              >
                <Select
                  value={values.who}
                  onChange={(event) => {
                    change({ who: event.currentTarget.value });
                  }}
                >
                  <WhoOptions {...assignees} />
                </Select>
              </Field>
              <Field
                id="visit-day"
                label={t('day')}
                helper={t('dayHelper')}
                error={wrong === 'day' ? t('dayMissing') : undefined}
              >
                <DateInput
                  defaultValue={values.day}
                  onValueChange={(typed) => {
                    change({ day: typed ?? '' });
                  }}
                />
              </Field>
              <Field
                id="visit-start"
                label={t('start')}
                error={wrong === 'start' ? t('startMissing') : undefined}
              >
                <Input
                  type="time"
                  value={values.start}
                  onChange={(event) => {
                    change({ start: event.currentTarget.value });
                  }}
                />
              </Field>
            </div>
          ) : null}
          <ConflictList conflicts={conflicts} before={before} names={names} />
          {clashing ? (
            <Field
              id="visit-reason"
              label={t('reason')}
              helper={t('reasonHelper')}
              error={wrong === 'reason' ? t('reasonMissing') : fieldError('overrideReason')}
            >
              <Textarea
                rows={3}
                maxLength={REASON_MAX}
                value={values.reason}
                onChange={(event) => {
                  set({ reason: event.currentTarget.value });
                  setWrong(undefined);
                }}
              />
            </Field>
          ) : null}
          {changed === undefined ? null : <ChangedFacts {...changed} />}
          <div className="text-text-muted flex flex-col gap-1">
            <p>
              {target.mode === 'book'
                ? t('tellsBoth', { who: told })
                : tellsCustomer
                  ? t('tellsMove', { who: told })
                  : t('tellsNobody')}
            </p>
            {tellsCustomer ? (
              <BookedToldLine entityId={target.entityId} projectId={target.projectId} />
            ) : null}
          </div>
          <ActFailure failure={check.failure} />
          <ActFailure
            // The time that was refused is no longer the one chosen.
            failure={formFailure?.conflicts !== undefined && !named ? undefined : formFailure}
          />
          {/* Enter in a box of the form saves it, as the button in the header does. */}
          <button type="submit" hidden />
        </form>
        <div className="flex min-w-0 flex-col gap-6">
          {whoName === undefined || day === '' ? null : (
            <DayOfWho
              entityId={target.entityId}
              who={who}
              name={whoName}
              day={day}
              except={target.mode === 'move' ? target.slotId : undefined}
            />
          )}
          {beside}
        </div>
      </div>
      {form.question}
    </FormPage>
  );
}

/** How each fact the form was opened with is said when it changed since. */
function useShownWords(names: Names, crews: Names): AsReadWords<Shown> {
  const t = useTranslations('schedule');
  return {
    ...useVisitFacts({ names, crews }),
    visits: {
      label: t('read.visits'),
      show: (visits) =>
        visits.length === 0
          ? t('read.none')
          : visits
              .map((one) =>
                t('read.visit', {
                  when: formatDateTime(one.startsAt),
                  who: names[one.engineerId ?? ''] ?? crews[one.crewId ?? ''] ?? t('someone'),
                }),
              )
              .join('; '),
    },
  };
}
