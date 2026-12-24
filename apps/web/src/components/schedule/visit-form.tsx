'use client';

import type {
  ScheduleConflictDto,
  ScheduleSlotDto,
  SlotSuggestionsDto,
  SubsidyVisitStage,
  VisitCheckDto,
} from '@shakti/contracts';
import { Button, DateInput, Field, Input, Select, Textarea, toast } from '@shakti/ui';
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
import { formatDate } from '../../screens/format';
import { istDay } from '../../screens/ist';
import {
  addDays,
  istTime,
  planProblem,
  seenAwayIn,
  VISIT_LENGTHS,
  visitHref,
  visitOf,
  weekdayOf,
  type SlotMove,
  type VisitPlan,
} from '../../screens/schedule';
import { ActFailure } from '../projects/act-failure';
import { toFirstWrong } from '../projects/to-first-wrong';
import { useFieldFailure } from '../screens/failure';
import { useCommand, useQuery, type CommandFailure } from '../screens/use-command';
import { FormPage } from '../shell/form-page';
import type { PageBack } from '../shell/page-header-parts';
import { ConflictList } from './conflict-list';
import { DayOfWho } from './day-of-who';
import type { Names } from './use-conflict-words';
import { usePageForm } from './use-page-form';
import { WhoOptions, type Assignees } from './who-options';

type FreeTime = SlotSuggestionsDto['suggestions'][number];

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
    }
  | {
      mode: 'move';
      entityId: number;
      projectId: string;
      slotId: string;
      /** The customer and whoever goes know of it. */
      confirmed: boolean;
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
  today: string;
  assignees: Assignees;
  names: Names;
  /** The customer as the sentence about who is told names them. */
  customer: string;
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
 */
export function VisitForm({
  target,
  title,
  description,
  back,
  plan,
  clashes,
  free: firstFree,
  today,
  assignees,
  names,
  customer,
  notice,
  beside,
}: VisitFormProps) {
  const t = useTranslations('schedule.form');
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
  const [free, setFree] = useState({ from: today, times: firstFree });
  const [allFree, setAllFree] = useState(false);
  const [conflicts, setConflicts] = useState(clashes);
  const clashing = conflicts.length > 0;
  const [wrong, setWrong] = useState<'who' | 'day' | 'start' | 'pick' | 'reason' | undefined>();
  const [ending, setEnding] = useState<'book' | 'keep'>('book');
  const check = useQuery<VisitCheckDto>();
  const looking = useQuery<SlotSuggestionsDto>();
  const book = useCommand(bookVisit);
  const keep = useCommand(proposeSlot);
  const move = useCommand(moveSlot);
  const command = target.mode === 'move' ? move : ending === 'book' ? book : keep;
  const { fieldError, formFailure } = useFieldFailure(command.failure, ['overrideReason']);
  const busy = command.pending || check.pending;
  const chosen = free.times.find((time) => freeKey(time) === values.pick);
  const other = values.pick === OTHER;

  const change = (next: Partial<typeof values>) => {
    set(next);
    setConflicts([]);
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
      ({ suggestions }) => {
        setFree({ from, times: suggestions });
        setAllFree(false);
        // The times before are of another length or week, so none of them stays chosen.
        if (!other) set({ pick: suggestions.map(freeKey)[0] });
      },
    );
  }

  /** The time as it is chosen, or what it lacks. */
  function visitChosen(): SlotMove | undefined {
    if (chosen !== undefined) {
      const { engineerId, startsAt, endsAt } = chosen;
      return { engineerId, crewId: null, startsAt, endsAt };
    }
    const typed: VisitPlan = values;
    const lacks = other ? planProblem(typed) : 'pick';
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
    check.load(
      () =>
        checkScheduleVisit({
          entityId: target.entityId,
          slotId: target.mode === 'move' ? target.slotId : null,
          projectId: target.projectId,
          ...visit,
        }),
      (answer) => {
        setConflicts(answer.conflicts);
        if (answer.conflicts.length === 0) send(ends, visit, null);
      },
    );
  }

  function send(ends: 'book' | 'keep', visit: SlotMove, overrideReason: string | null) {
    const { entityId } = target;
    // The reason was given for the clashes shown; the save asks again about any other time away.
    const over = {
      overrideReason,
      seenAway: overrideReason === null ? [] : seenAwayIn(conflicts),
    };
    const done = (words: 'booked' | 'kept' | 'moved') => (saved: ScheduleSlotDto) => {
      toast.success(t(words));
      form.done(visitHref(entityId, saved.id));
    };
    const options = {
      onFailed: (failure: CommandFailure) => {
        // The save alone names approved leave the schedule does not hold yet.
        if (failure.conflicts !== undefined) setConflicts(failure.conflicts);
      },
    };
    if (target.mode === 'move') {
      const { slotId } = target;
      move.run({ entityId, slotId, ...visit, ...over }, done('moved'), options);
      return;
    }
    const { projectId, milestoneId, subsidyStage } = target;
    const input = { entityId, projectId, milestoneId, subsidyStage, ...visit, ...over };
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
      detail: time.travelMin === null ? t('freeFirst') : t('freeRoad', { minutes: time.travelMin }),
    })),
    { value: OTHER, label: t('anotherTime') },
  ];
  const told = whoName ?? t('whoGoes');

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
            <div className="grid min-w-0 gap-4 sm:grid-cols-3">
              <Field
                id="visit-who"
                label={t('who')}
                error={wrong === 'who' ? t('whoMissing') : undefined}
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
          {clashing ? (
            <>
              <ConflictList conflicts={conflicts} names={names} />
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
            </>
          ) : null}
          <p className="text-text-muted">
            {target.mode === 'book'
              ? t('tellsBoth', { customer, who: told })
              : t(target.confirmed ? 'tellsMove' : 'tellsNobody', { customer, who: told })}
          </p>
          <ActFailure failure={check.failure} />
          <ActFailure
            // The time that was refused is no longer the one chosen.
            failure={formFailure?.conflicts !== undefined && !clashing ? undefined : formFailure}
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
