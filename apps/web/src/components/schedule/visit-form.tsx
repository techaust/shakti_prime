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
import { formatDate } from '../../screens/format';
import { istDay } from '../../screens/ist';
import { istInstant, istTime, lengthMinutes, VISIT_LENGTHS } from '../../screens/schedule';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery } from '../screens/use-command';
import { ConflictList } from './conflict-list';

/** Who may do a visit: the company's engineers and its crews, for the form's one choice. */
export interface Assignees {
  engineers: readonly { id: string; name: string }[];
  crews: readonly { id: string; name: string }[];
}

/** What the form books: a step of a project (a new visit), or a visit to move. */
export type VisitTarget =
  | {
      mode: 'propose';
      entityId: number;
      projectId: string;
      milestoneId: string;
      /** The project and step, as the dialog's title names them. */
      label: string;
    }
  | {
      mode: 'move';
      entityId: number;
      slot: Pick<ScheduleSlotDto, 'id' | 'projectId'> & {
        engineerId: string | null;
        crewId: string | null;
        startsAt: string;
        endsAt: string;
      };
      label: string;
      /** A drop's place, already checked, with the conflicts it found. */
      dropped?: {
        engineerId: string | null;
        crewId: string | null;
        startsAt: string;
        endsAt: string;
        conflicts: ScheduleConflictDto[];
      };
    };

interface Plan {
  who: string;
  day: string;
  start: string;
  length: number;
}

const whoOf = (engineerId: string | null, crewId: string | null) =>
  engineerId !== null ? `e:${engineerId}` : crewId !== null ? `c:${crewId}` : '';

function startPlan(target: VisitTarget, today: string): Plan {
  if (target.mode === 'propose') return { who: '', day: today, start: '09:30', length: 60 };
  const at = target.dropped ?? target.slot;
  return {
    who: whoOf(at.engineerId, at.crewId),
    day: istDay(new Date(at.startsAt)),
    start: istTime(at.startsAt),
    length: lengthMinutes(at.startsAt, at.endsAt),
  };
}

/**
 * Books a visit to a step from the queue, or moves one, by keyboard as well as by mouse: who does
 * it (an engineer or a crew), the day, the start and how long. Before saving, the visit's
 * conflicts are named by the same check the command makes; to save over them the person gives a
 * reason, which the visit keeps and the Activity log records. A new visit can take one of the slot
 * finder's free times.
 */
export function VisitForm({
  target,
  assignees,
  today,
  nameOf,
  projectOf,
  onClose,
  onDone,
}: {
  target: VisitTarget;
  assignees: Assignees;
  today: string;
  nameOf: (personId: string) => string;
  projectOf: (slotId: string) => string | undefined;
  onClose: () => void;
  onDone: (saved: ScheduleSlotDto) => void;
}) {
  const t = useTranslations('schedule.visit');
  const common = useTranslations('common');
  const [plan, setPlan] = useState<Plan>(() => startPlan(target, today));
  const [dayKey, setDayKey] = useState(0);
  const [conflicts, setConflicts] = useState<ScheduleConflictDto[] | undefined>(
    target.mode === 'move' ? target.dropped?.conflicts : undefined,
  );
  const [reasonMissing, setReasonMissing] = useState(false);
  const [invalid, setInvalid] = useState<'who' | 'day' | 'start' | undefined>();
  const check = useQuery<VisitCheckDto>();
  const suggestions = useQuery<SlotSuggestionsDto>();
  const [offered, setOffered] = useState<SlotSuggestionsDto['suggestions'] | undefined>();
  const propose = useCommand(proposeSlot);
  const move = useCommand(moveSlot);
  const command = target.mode === 'propose' ? propose : move;
  const { fieldError, formFailure } = useFieldFailure(command.failure, ['overrideReason']);

  function change(next: Partial<Plan>) {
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
    if (plan.who === '') {
      setInvalid('who');
      return;
    }
    if (plan.day === '') {
      setInvalid('day');
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(plan.start)) {
      setInvalid('start');
      return;
    }
    setInvalid(undefined);
    const start = istInstant(plan.day, plan.start);
    const visit = {
      engineerId: plan.who.startsWith('e:') ? plan.who.slice(2) : null,
      crewId: plan.who.startsWith('c:') ? plan.who.slice(2) : null,
      startsAt: start.toISOString(),
      endsAt: new Date(start.getTime() + plan.length * 60_000).toISOString(),
    };
    const reason = formText(new FormData(e.currentTarget), 'reason');
    const save = (overrideReason: string | null) => {
      if (target.mode === 'propose') {
        propose.run(
          {
            entityId: target.entityId,
            projectId: target.projectId,
            milestoneId: target.milestoneId,
            ...visit,
            overrideReason,
          },
          onDone,
        );
      } else {
        move.run(
          { entityId: target.entityId, slotId: target.slot.id, ...visit, overrideReason },
          onDone,
        );
      }
    };
    if (conflicts !== undefined && conflicts.length > 0) {
      if (reason === '') {
        setReasonMissing(true);
        return;
      }
      setReasonMissing(false);
      save(reason);
      return;
    }
    check.load(
      () =>
        checkScheduleVisit({
          entityId: target.entityId,
          slotId: target.mode === 'move' ? target.slot.id : null,
          projectId,
          ...visit,
        }),
      (answer) => {
        setConflicts(answer.conflicts);
        if (answer.conflicts.length === 0) save(null);
      },
    );
  }

  const clashing = conflicts !== undefined && conflicts.length > 0;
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
              {assignees.engineers.length > 0 ? (
                <optgroup label={t('engineers')}>
                  {assignees.engineers.map((p) => (
                    <option key={p.id} value={`e:${p.id}`}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              ) : null}
              {assignees.crews.length > 0 ? (
                <optgroup label={t('crews')}>
                  {assignees.crews.map((c) => (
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
                        className="h-auto w-full justify-start text-left"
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
              <ConflictList conflicts={conflicts} nameOf={nameOf} projectOf={projectOf} />
              <Field
                id="visit-reason"
                label={t('reason')}
                helper={t('reasonHelper')}
                error={reasonMissing ? t('reasonMissing') : fieldError('overrideReason')}
              >
                <Textarea name="reason" rows={3} maxLength={300} />
              </Field>
            </>
          ) : null}
          <FailureMessage failure={check.failure} />
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={command.pending || check.pending}>
              {clashing
                ? t('saveAnyway')
                : target.mode === 'propose'
                  ? t('proposeSubmit')
                  : t('moveSubmit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
