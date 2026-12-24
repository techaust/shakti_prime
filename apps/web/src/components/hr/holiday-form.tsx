'use client';

import type { HolidayDto, HolidayListDto } from '@shakti/contracts';
import { Button, DateInput, Field, Input } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { listHolidays, setHoliday } from '../../actions/hr';
import { dayWithName, monthName, monthOfDay } from '../../screens/calendar-days';
import { useFieldFailure } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';
import { companyName, type CompanyOption } from './hr-text';
import { MonthCalendar, MonthSteps, type CalendarMark } from './month-calendar';
import { useSettingValues } from './setting-lists';
import { companyOf, FormNote, goToProblem, SettingForm, whoAtFirst, WhoFor } from './setting-parts';

/**
 * A holiday's form (`hr.holiday.set`): who has the day off, the day, picked on a calendar that
 * marks the holidays there are or typed, and its name. HR enters a year's list in one sitting, so
 * one after the other can be saved without leaving it. An existing holiday keeps its day and whose
 * it is, and is renamed.
 */
export function HolidayForm({
  holiday,
  year,
  today,
  holidays,
  companies,
  back,
  onClose,
  onSaved,
}: {
  holiday: HolidayDto | undefined;
  /** The year of the list the form stands over, and its holidays. */
  year: number;
  today: string;
  holidays: readonly HolidayDto[];
  companies: readonly CompanyOption[];
  back: { href: Route; label: string };
  onClose: () => void;
  /** `another`: the form stays, for the next one. */
  onSaved: (holiday: HolidayDto, another: boolean) => void;
}) {
  const t = useTranslations('hr.holidays.form');
  const hr = useTranslations('hr');
  const { run, pending, failure } = useCommand(setHoliday);
  const { fieldError, formFailure } = useFieldFailure(failure, ['date', 'name']);
  const { values, set, startFrom, changes } = useSettingValues<{
    who: string;
    date: string | undefined;
    name: string;
  }>({
    who: whoAtFirst(companies),
    date: holiday?.date,
    name: holiday?.name ?? '',
  });
  const [tried, setTried] = useState(false);
  const [more, setMore] = useState(false);
  const { month, setMonth, first, last, marked, failedYear } = useMarkedDays(year, today, holidays);
  // Counts the days the calendar gave, and the holidays saved, after which the box starts anew.
  const [picks, setPicks] = useState(0);
  const [saves, setSaves] = useState(0);
  useEffect(() => {
    if (saves > 0) document.getElementById('holiday-date')?.focus();
  }, [saves]);

  const whoText = (h: Pick<HolidayDto, 'entityId'>) =>
    h.entityId === null ? hr('wholeGroup') : companyName(companies, h.entityId);
  const { date, name } = values;
  const problems = {
    'holiday-who': holiday === undefined && values.who === '' ? true : undefined,
    'holiday-date': date === undefined ? t('dateMissing') : undefined,
    'holiday-name': name.trim() === '' ? t('nameMissing') : undefined,
  };
  const said = (box: keyof typeof problems) => (tried ? problems[box] : undefined);
  const already =
    holiday === undefined && date !== undefined && values.who !== ''
      ? marked.find((h) => h.date === date && h.entityId === companyOf(values.who))
      : undefined;

  function submit(another: boolean) {
    if (pending) return;
    setTried(true);
    if (goToProblem(problems) || date === undefined) return;
    setMore(another);
    run(
      {
        entityId: holiday === undefined ? companyOf(values.who) : holiday.entityId,
        date,
        name: name.trim(),
      },
      (saved) => {
        onSaved(saved, another);
        if (!another) return;
        startFrom({ who: values.who, date: undefined, name: '' });
        setTried(false);
        setPicks((n) => n + 1);
        setSaves((n) => n + 1);
      },
    );
  }

  const inMonth = marked.filter((h) => monthOfDay(h.date) === month);
  return (
    <SettingForm
      title={holiday === undefined ? t('addTitle') : t('renameTitle', { name: holiday.name ?? '' })}
      description={holiday === undefined ? t('intro') : undefined}
      back={back}
      changes={changes}
      pending={pending && !more}
      submitLabel={t('submit')}
      failure={formFailure}
      onSubmit={() => {
        submit(false);
      }}
      onClose={onClose}
    >
      <WhoFor
        id="holiday-who"
        value={values.who}
        fixed={holiday === undefined ? undefined : whoText(holiday)}
        companies={companies}
        missing={said('holiday-who') !== undefined}
        onChoose={(who) => {
          set({ who });
        }}
      />
      {holiday !== undefined ? (
        <dl className="flex flex-col gap-0.5">
          <dt className="text-text-muted font-medium">{t('day')}</dt>
          <dd className="tabular-nums">{dayWithName(holiday.date, 'long')}</dd>
        </dl>
      ) : (
        <fieldset className="flex min-w-0 flex-col gap-3" aria-describedby="holiday-day-help">
          <legend className="text-text-muted mb-1.5 font-medium">{t('day')}</legend>
          <p id="holiday-day-help" className="text-text-subtle text-caption">
            {t('dayHelp')}
          </p>
          <div className="flex flex-wrap gap-5">
            <div className="border-border flex w-full max-w-sm flex-col gap-2 rounded-xl border p-3">
              <div className="self-center">
                <MonthSteps
                  month={month}
                  first={first}
                  last={last}
                  words={{ before: t('before'), after: t('after') }}
                  onStep={setMonth}
                />
              </div>
              <MonthCalendar
                month={month}
                label={t('calendar', { month: monthName(month) })}
                marks={marksOf(inMonth, whoText)}
                today={today}
                chosen={date === undefined ? undefined : { from: date, to: date }}
                onChoose={(day) => {
                  set({ date: day });
                  setPicks((n) => n + 1);
                }}
              />
            </div>
            <div role="status" className="flex min-w-0 flex-1 basis-52 flex-col gap-1.5">
              {failedYear !== undefined ? (
                <p className="text-text-muted">{t('notRead', { year: String(failedYear) })}</p>
              ) : inMonth.length === 0 ? (
                <p className="text-text-muted">{t('noneMarked', { month: monthName(month) })}</p>
              ) : (
                <>
                  <p className="text-text-muted font-medium">
                    {t('marked', { month: monthName(month) })}
                  </p>
                  <ul className="flex flex-col gap-1">
                    {inMonth.map((h) => (
                      <li key={h.id ?? `${String(h.entityId)}-${h.date}`} className="break-words">
                        {t('markedDay', {
                          day: dayWithName(h.date).slice(0, 6),
                          name: h.name ?? '',
                          who: whoText(h),
                        })}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>
          <Field
            id="holiday-date"
            label={t('date')}
            helper={date === undefined ? t('dateHelper') : dayWithName(date, 'long')}
            error={said('holiday-date') ?? fieldError('date')}
            className="max-w-52"
          >
            <DateInput
              key={picks}
              {...(date === undefined ? {} : { defaultValue: date })}
              onValueChange={(day) => {
                set({ date: day });
                const typed = day === undefined ? '' : monthOfDay(day);
                if (first <= typed && typed <= last) setMonth(typed);
              }}
            />
          </Field>
        </fieldset>
      )}
      <Field id="holiday-name" label={t('name')} error={said('holiday-name') ?? fieldError('name')}>
        <Input
          autoComplete="off"
          maxLength={120}
          value={name}
          onChange={(event) => {
            set({ name: event.currentTarget.value });
          }}
        />
      </Field>
      <FormNote>
        {already === undefined ? null : (
          <NoticeBand
            tone="plain"
            title={t('already', { name: already.name ?? '', who: whoText(already) })}
          />
        )}
      </FormNote>
      {holiday === undefined ? (
        <div>
          <Button
            variant="secondary"
            pending={pending && more}
            onClick={() => {
              submit(true);
            }}
          >
            {t('submitMore')}
          </Button>
        </div>
      ) : null}
    </SettingForm>
  );
}

/** The holidays as the calendar marks them, each day with the names it has. */
function marksOf(
  holidays: readonly HolidayDto[],
  whoText: (h: HolidayDto) => string,
): Record<string, CalendarMark> {
  const marks: Record<string, CalendarMark> = {};
  for (const h of holidays) {
    const spoken = `${h.name ?? ''}, ${whoText(h)}`;
    const before = marks[h.date]?.spoken;
    marks[h.date] = {
      tone: 'info',
      spoken: before === undefined ? spoken : `${before}, ${spoken}`,
    };
  }
  return marks;
}

/**
 * The month the calendar shows and the holidays of its year: the list's own, or another year's,
 * read when the calendar first comes to it.
 */
function useMarkedDays(year: number, today: string, holidays: readonly HolidayDto[]) {
  const thisYear = Number(today.slice(0, 4));
  const [month, setMonth] = useState(year === thisYear ? monthOfDay(today) : `${String(year)}-01`);
  const [others, setOthers] = useState<Readonly<Record<number, readonly HolidayDto[]>>>({});
  const { load, failure } = useQuery<HolidayListDto>(month.slice(0, 4));
  const shown = Number(month.slice(0, 4));
  const missing = shown !== year && others[shown] === undefined;
  useEffect(() => {
    if (!missing) return;
    load(
      () => listHolidays({ year: shown }),
      (answer) => {
        setOthers((all) => ({ ...all, [shown]: answer.holidays }));
      },
    );
  }, [missing, shown, load]);
  return {
    month,
    setMonth,
    first: `${String(Math.min(thisYear - 1, year))}-01`,
    last: `${String(Math.max(thisYear + 1, year))}-12`,
    marked: shown === year ? holidays : (others[shown] ?? []),
    failedYear: missing && failure !== undefined ? shown : undefined,
  };
}
