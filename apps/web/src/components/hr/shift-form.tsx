'use client';

import type { ShiftDto } from '@shakti/contracts';
import { Field, Input } from '@shakti/ui';
import { CheckField, ChoiceError } from '@shakti/ui/checkbox';
import { NoticeBand } from '@shakti/ui/notice-band';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { setShift } from '../../actions/hr';
import { ISO_WEEKDAYS } from '../../screens/contract-values';
import { useFieldFailure } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { companyName, useDayName, type CompanyOption } from './hr-text';
import { useSettingValues } from './setting-lists';
import { companyOf, FormNote, goToProblem, SettingForm, whoAtFirst, WhoFor } from './setting-parts';
import type { ShiftStart } from './shifts-screen';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** The longest lunch and the most minutes allowed (`SHIFT_LUNCH_MAX_MIN`, `SHIFT_GRACE_MAX_MIN`). */
const LUNCH_MAX = 240;
const GRACE_MAX = 120;

/** Whole minutes as typed, up to the most there may be. */
const minutesOk = (typed: string, most: number) =>
  /^\d{1,3}$/.test(typed.trim()) && Number(typed) <= most;

/**
 * A shift's form (`hr.shift.set`): whose it is, its hours, lunch, the minutes allowed and its days
 * off. A shift keeps no history, so a change of its hours, the minutes allowed or its days off
 * counts for the days already worked too, and the form says so, with how many people it touches.
 * Lunch is kept for the record: no day is counted by it.
 */
export function ShiftForm({
  shift: given,
  people,
  companies,
  start,
  back,
  onClose,
  onChangedMeanwhile,
  onSaved,
}: {
  shift: ShiftDto | undefined;
  /** How many people work it; undefined when it could not be counted, and for a new one. */
  people: number | undefined;
  companies: readonly CompanyOption[];
  start: ShiftStart;
  back: { href: Route; label: string };
  onClose: () => void;
  /** Another changed the row since: the list reads it again, for the way back to it. */
  onChangedMeanwhile: () => void;
  onSaved: (shift: ShiftDto) => void;
}) {
  const t = useTranslations('hr.shifts.form');
  const hr = useTranslations('hr');
  const dayName = useDayName();
  // The row as it was opened, which a save says it was read as, whatever the list shows since.
  const [shift] = useState(given);
  const { run, pending, failure } = useCommand(setShift);
  const { fieldError, formFailure } = useFieldFailure(failure, [
    'name',
    'startTime',
    'endTime',
    'lunchMinutes',
    'graceMinutes',
    'weeklyOffDays',
  ]);
  const hours = shift ?? start;
  const { values, first, set, changes } = useSettingValues({
    who: whoAtFirst(companies),
    name: shift?.name ?? '',
    startTime: hours.startTime,
    endTime: hours.endTime,
    lunch: String(hours.lunchMinutes),
    grace: String(hours.graceMinutes),
    off: shift?.weeklyOffDays ?? [],
  });
  const [tried, setTried] = useState(false);

  /** What is wrong with the form as it stands, by the box it is in, from top to foot. */
  function problemsNow() {
    const times = TIME.test(values.startTime) && TIME.test(values.endTime);
    return {
      'shift-who': shift === undefined && values.who === '' ? true : undefined,
      'shift-name': values.name.trim() === '' ? t('nameMissing') : undefined,
      'shift-start': times ? undefined : t('timesMissing'),
      'shift-end': times && values.startTime === values.endTime ? t('timesSame') : undefined,
      'shift-lunch': minutesOk(values.lunch, LUNCH_MAX)
        ? undefined
        : t('minutesWrong', { most: LUNCH_MAX }),
      'shift-grace': minutesOk(values.grace, GRACE_MAX)
        ? undefined
        : t('minutesWrong', { most: GRACE_MAX }),
      'shift-off-1': values.off.length > 6 ? t('daysWrong') : undefined,
    };
  }
  const problems = problemsNow();
  const said = (box: keyof typeof problems) => (tried ? problems[box] : undefined);

  function submit() {
    setTried(true);
    if (goToProblem(problems)) return;
    run(
      {
        ...(shift === undefined ? {} : { id: shift.id, expectedUpdatedAt: shift.updatedAt }),
        entityId: shift === undefined ? companyOf(values.who) : shift.entityId,
        name: values.name.trim(),
        startTime: values.startTime,
        endTime: values.endTime,
        lunchMinutes: Number(values.lunch),
        graceMinutes: Number(values.grace),
        weeklyOffDays: values.off,
        archived: shift?.archived ?? false,
      },
      onSaved,
      {
        onFailed: ({ error }) => {
          if (error === 'hr_setting_changed_meanwhile') onChangedMeanwhile();
        },
      },
    );
  }

  const daysCountAnew =
    shift !== undefined &&
    people !== 0 &&
    (['startTime', 'endTime', 'grace', 'off'] as const).some(
      (name) => String(values[name]) !== String(first[name]),
    );
  return (
    <SettingForm
      title={shift === undefined ? t('addTitle') : t('changeTitle', { name: shift.name })}
      description={shift === undefined ? t('addIntro') : undefined}
      back={back}
      changes={changes}
      pending={pending}
      submitLabel={t('submit')}
      failure={formFailure}
      onSubmit={submit}
      onClose={onClose}
    >
      <WhoFor
        id="shift-who"
        value={values.who}
        fixed={
          shift === undefined
            ? undefined
            : shift.entityId === null
              ? hr('wholeGroup')
              : companyName(companies, shift.entityId)
        }
        companies={companies}
        missing={said('shift-who') !== undefined}
        onChoose={(who) => {
          set({ who });
        }}
      />
      <Field id="shift-name" label={t('name')} error={said('shift-name') ?? fieldError('name')}>
        <Input
          name="name"
          autoComplete="off"
          maxLength={120}
          value={values.name}
          onChange={(event) => {
            set({ name: event.currentTarget.value });
          }}
        />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          id="shift-start"
          label={t('startTime')}
          error={said('shift-start') ?? fieldError('startTime')}
        >
          <Input
            type="time"
            value={values.startTime}
            onChange={(event) => {
              set({ startTime: event.currentTarget.value });
            }}
          />
        </Field>
        <Field
          id="shift-end"
          label={t('endTime')}
          error={said('shift-end') ?? fieldError('endTime')}
        >
          <Input
            type="time"
            value={values.endTime}
            onChange={(event) => {
              set({ endTime: event.currentTarget.value });
            }}
          />
        </Field>
        <Field
          id="shift-lunch"
          label={t('lunchMinutes')}
          error={said('shift-lunch') ?? fieldError('lunchMinutes')}
        >
          <Input
            inputMode="numeric"
            autoComplete="off"
            maxLength={3}
            value={values.lunch}
            onChange={(event) => {
              set({ lunch: event.currentTarget.value });
            }}
          />
        </Field>
        <Field
          id="shift-grace"
          label={t('graceMinutes')}
          helper={t('graceHelper')}
          error={said('shift-grace') ?? fieldError('graceMinutes')}
        >
          <Input
            inputMode="numeric"
            autoComplete="off"
            maxLength={3}
            value={values.grace}
            onChange={(event) => {
              set({ grace: event.currentTarget.value });
            }}
          />
        </Field>
      </div>
      <fieldset
        className="flex min-w-0 flex-col gap-1.5"
        aria-describedby={said('shift-off-1') === undefined ? undefined : 'shift-off-error'}
      >
        <legend className="text-text-muted mb-1.5 font-medium">{t('daysOff')}</legend>
        {/* Two beside each other on a phone, and one under the other at twice the text. */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-x-4 sm:grid-cols-4">
          {ISO_WEEKDAYS.map((day) => (
            <CheckField
              key={day}
              id={`shift-off-${String(day)}`}
              label={dayName(day)}
              checked={values.off.includes(day)}
              onChange={(event) => {
                set({
                  off: event.currentTarget.checked
                    ? [...values.off, day].sort((a, b) => a - b)
                    : values.off.filter((d) => d !== day),
                });
              }}
            />
          ))}
        </div>
        {said('shift-off-1') === undefined ? (
          fieldError('weeklyOffDays')
        ) : (
          <ChoiceError id="shift-off-error">{said('shift-off-1')}</ChoiceError>
        )}
      </fieldset>
      <FormNote>
        {daysCountAnew ? (
          <NoticeBand
            tone="plain"
            title={people === undefined ? t('touchesNotCounted') : t('touches', { count: people })}
            detail={t('pastDays')}
          />
        ) : null}
      </FormNote>
    </SettingForm>
  );
}
