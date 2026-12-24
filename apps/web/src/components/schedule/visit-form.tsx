'use client';

import type {
  ScheduleConflictDto,
  ScheduleSlotDto,
  SlotSuggestionsDto,
  VisitCheckDto,
} from '@shakti/contracts';
import {
  Button,
  DateInput,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Select,
  Textarea,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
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
  checkInputOf,
  istTime,
  planProblem,
  saveInputOf,
  targetClashes,
  targetPlan,
  visitOf,
  visitStep,
  VISIT_LENGTHS,
  type VisitPlan,
  type VisitTarget,
} from '../../screens/schedule';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery, type CommandFailure } from '../screens/use-command';

export type { VisitTarget };
import { ConflictList } from './conflict-list';

/** Who may do a visit: the company's engineers and its crews, for the form's one choice. */
export interface Assignees {
  engineers: readonly { id: string; name: string }[];
  crews: readonly { id: string; name: string }[];
}

/**
 * Books a visit to a step from the queue, or moves one, by keyboard as well as by mouse: who does
 * it (an engineer or a crew), the day, the start and how long. Before saving, the visit's
 * conflicts are named by the same check the command makes; to save over them the person gives a
 * reason, which the visit keeps and the Activity log records. The save itself may find one more,
 * approved leave of somebody not on the board so far: it is named in the same list, and a reason
 * already typed does not carry the save over it. A new visit can take one
 * of the slot finder's free times.
 */
export function VisitForm({
  target,
  assignees,
  today,
  nameOf,
  onClose,
  onDone,
}: {
  target: VisitTarget;
  assignees: Assignees;
  today: string;
  /** The name of a person or a crew, as the board gives it. */
  nameOf: (id: string) => string;
  onClose: () => void;
  onDone: (saved: ScheduleSlotDto) => void;
}) {
  const t = useTranslations('schedule.visit');
  const common = useTranslations('common');
  const [plan, setPlan] = useState<VisitPlan>(() => targetPlan(target, today));
  const [dayKey, setDayKey] = useState(0);
  const [conflicts, setConflicts] = useState<ScheduleConflictDto[] | undefined>(() =>
    targetClashes(target),
  );
  const [reasonMissing, setReasonMissing] = useState(false);
  const [invalid, setInvalid] = useState<'who' | 'day' | 'start' | undefined>();
  const check = useQuery<VisitCheckDto>();
  const suggestions = useQuery<SlotSuggestionsDto>();
  const [offered, setOffered] = useState<SlotSuggestionsDto['suggestions'] | undefined>();
  const propose = useCommand(proposeSlot);
  const move = useCommand(moveSlot);
  // J9: a new visit is proposed, or booked at once (proposed and confirmed in one save).
  const book = useCommand(bookVisit);
  const [intent, setIntent] = useState<'propose' | 'book'>('propose');
  const command = target.mode === 'propose' ? (intent === 'book' ? book : propose) : move;
  const { fieldError, formFailure } = useFieldFailure(command.failure, ['overrideReason']);

  function change(next: Partial<VisitPlan>) {
    setPlan((now) => ({ ...now, ...next }));
    setConflicts(undefined);
  }

  const projectId = target.mode === 'propose' ? target.projectId : target.slot.projectId;

  function suggest() {
    suggestions.load(
      () =>
        suggestScheduleSlots({
          entityId: target.entityId,
          projectId,
          firstDay: plan.day === '' ? today : plan.day,
          durationMin: plan.length,
        }),
      (answer) => {
        setOffered(answer.suggestions);
      },
    );
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (command.pending || check.pending) return;
    const problem = planProblem(plan);
    setInvalid(problem);
    if (problem !== undefined) return;
    const visit = visitOf(plan);
    const reason = formText(new FormData(e.currentTarget), 'reason');
    // Which button sent the form: Book visit books at once, Propose visit proposes.
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    const booking = submitter?.getAttribute('value') === 'book';
    setIntent(booking ? 'book' : 'propose');
    const save = (overrideReason: string | null) => {
      const shown = overrideReason === null ? undefined : conflicts;
      const input = saveInputOf(target, visit, overrideReason, shown);
      const options = {
        onFailed: (failure: CommandFailure) => {
          if (failure.conflicts !== undefined) setConflicts(failure.conflicts);
        },
      };
      if ('slotId' in input) move.run(input, onDone, options);
      else if (booking) book.run(input, onDone, options);
      else propose.run(input, onDone, options);
    };
    const step = visitStep(conflicts, reason);
    setReasonMissing(step === 'askReason');
    if (step === 'askReason') return;
    if (step === 'saveWithReason') {
      save(reason);
      return;
    }
    check.load(
      () => checkScheduleVisit(checkInputOf(target, visit)),
      (answer) => {
        setConflicts(answer.conflicts);
        if (answer.conflicts.length === 0) save(null);
      },
    );
  }

  const clashing = conflicts !== undefined && conflicts.length > 0;
  // The visit's own person or crew, and the one a drop asked for, stay in the lists by the name the
  // board gives, though they are no engineer or the crew is archived since.
  const kept = target.mode === 'move' ? [target.slot, target.dropped ?? target.slot] : [];
  const withKept = (
    offered: readonly { id: string; name: string }[],
    of: 'engineerId' | 'crewId',
  ) => {
    const ids = new Set(kept.map((k) => k[of]).filter((id) => id !== null));
    for (const { id } of offered) ids.delete(id);
    return [...offered, ...[...ids].map((id) => ({ id, name: nameOf(id) }))];
  };
  const engineers = withKept(assignees.engineers, 'engineerId');
  const crews = withKept(assignees.crews, 'crewId');
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>
              {target.mode === 'propose' ? t('proposeTitle') : t('moveTitle')}
            </DialogTitle>
            <DialogDescription>{target.label}</DialogDescription>
          </DialogHeader>
          <Field
            id="visit-who"
            label={t('who')}
            error={invalid === 'who' ? t('whoMissing') : undefined}
          >
            <Select
              value={plan.who}
              onChange={(e) => {
                change({ who: e.currentTarget.value });
              }}
            >
              <option value="">{t('whoChoose')}</option>
              {engineers.length > 0 ? (
                <optgroup label={t('engineers')}>
                  {engineers.map((p) => (
                    <option key={p.id} value={`e:${p.id}`}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              ) : null}
              {crews.length > 0 ? (
                <optgroup label={t('crews')}>
                  {crews.map((c) => (
                    <option key={c.id} value={`c:${c.id}`}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field
              id="visit-day"
              label={t('day')}
              helper={t('dayHelper')}
              error={invalid === 'day' ? t('dayMissing') : undefined}
            >
              <DateInput
                key={dayKey}
                defaultValue={plan.day}
                onValueChange={(iso) => {
                  change({ day: iso ?? '' });
                }}
              />
            </Field>
            <Field
              id="visit-start"
              label={t('start')}
              error={invalid === 'start' ? t('startMissing') : undefined}
            >
              <Input
                type="time"
                value={plan.start}
                onChange={(e) => {
                  change({ start: e.currentTarget.value });
                }}
              />
            </Field>
            <Field id="visit-length" label={t('length')}>
              <Select
                value={String(plan.length)}
                onChange={(e) => {
                  change({ length: Number(e.currentTarget.value) });
                }}
              >
                {[...new Set([...VISIT_LENGTHS, plan.length])]
                  .sort((a, b) => a - b)
                  .map((m) => (
                    <option key={m} value={m}>
                      {t('minutes', { minutes: m })}
                    </option>
                  ))}
              </Select>
            </Field>
          </div>
          {target.mode === 'propose' ? (
            <section className="flex flex-col gap-2" aria-label={t('suggestionsLabel')}>
              <div>
                <Button variant="secondary" pending={suggestions.pending} onClick={suggest}>
                  {t('suggestTimes')}
                </Button>
              </div>
              <FailureMessage failure={suggestions.failure} />
              {offered === undefined ? null : offered.length === 0 ? (
                <p className="text-text-muted text-sm">{t('noSuggestions')}</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {offered.map((s) => (
                    <li key={`${s.engineerId}:${s.startsAt}`}>
                      <Button
                        variant="ghost"
                        className="h-auto w-full min-w-0 justify-start py-2 text-left whitespace-normal"
                        onClick={() => {
                          change({
                            who: `e:${s.engineerId}`,
                            day: istDay(new Date(s.startsAt)),
                            start: istTime(s.startsAt),
                          });
                          setDayKey((k) => k + 1);
                        }}
                      >
                        {s.travelMin === null
                          ? t('suggestionFirst', {
                              person: nameOf(s.engineerId),
                              day: formatDate(s.startsAt),
                              time: istTime(s.startsAt),
                            })
                          : t('suggestionTravel', {
                              person: nameOf(s.engineerId),
                              day: formatDate(s.startsAt),
                              time: istTime(s.startsAt),
                              minutes: s.travelMin,
                            })}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}
          {clashing ? (
            <>
              <ConflictList conflicts={conflicts} nameOf={nameOf} />
              <Field
                id="visit-reason"
                label={t('reason')}
                helper={t('reasonHelper')}
                error={reasonMissing ? t('reasonMissing') : fieldError('overrideReason')}
              >
                <Textarea
                  name="reason"
                  rows={3}
                  maxLength={300}
                  onChange={() => {
                    setReasonMissing(false);
                  }}
                />
              </Field>
            </>
          ) : null}
          <FailureMessage failure={check.failure} />
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            {target.mode === 'propose' ? (
              <>
                <Button
                  type="submit"
                  variant="secondary"
                  value="propose"
                  pending={(propose.pending || check.pending) && intent === 'propose'}
                >
                  {clashing ? t('proposeAnyway') : t('proposeSubmit')}
                </Button>
                <Button
                  type="submit"
                  value="book"
                  pending={(book.pending || check.pending) && intent === 'book'}
                >
                  {clashing ? t('bookAnyway') : t('bookSubmit')}
                </Button>
              </>
            ) : (
              <Button type="submit" pending={command.pending || check.pending}>
                {clashing ? t('saveAnyway') : t('moveSubmit')}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
