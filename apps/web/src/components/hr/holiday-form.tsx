'use client';

import type { HolidayDto, HolidayListDto } from '@shakti/contracts';
import { Button, DateInput, Field, Input } from '@shakti/ui';
import { keepDates } from '@shakti/ui/keep-dates';
import { NoticeBand } from '@shakti/ui/notice-band';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useEffect, useEffectEvent, useState } from 'react';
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
  holiday: given,
  year,
  today,
  holidays,
  companies,
  back,
  onClose,
  onChangedMeanwhile,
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
  /** Another changed the holiday since: the list reads it again, for the way back to it. */
  onChangedMeanwhile: () => void;
  /** `another`: the form stays, for the next one. */
  onSaved: (holiday: HolidayDto, another: boolean) => void;
}) {
  const t = useTranslations('hr.holidays.form');
  const hr = useTranslations('hr');
  // The holiday as it was opened, which a rename says it was read as, whatever the list shows since.
  const [holiday] = useState(given);
  const { run, pending, failure } = useCommand(setHoliday);
  const { fieldError, formFailure } = useFieldFailure(
    // A new day is read again here, under the same form; a renamed one is seen on the list.
    holiday !== undefined && failure?.error === 'holiday_changed_meanwhile'
      ? { ...failure, error: 'hr_setting_changed_meanwhile' }
      : failure,
    ['date', 'name'],
  );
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
  const days = useMarkedDays(
    year,
    today,
    holidays,
    holiday === undefined ? values.date : undefined,
  );
  const { month, setMonth, first, last } = days;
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
  const { inMonth, failedYear, failedYearOfDay } = days;
  const already =
    holiday === undefined && date !== undefined && values.who !== ''
      ? days.on(date).find((h) => h.entityId === companyOf(values.who))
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
        // What stands on the day as this form reads it: nothing, or the holiday it says so of.
        expectedUpdatedAt: (holiday ?? already)?.updatedAt ?? null,
      },
      (saved) => {
        onSaved(saved, another);
        if (!another) return;
        days.add(saved);
        startFrom({ who: values.who, date: undefined, name: '' });
        setTried(false);
        setPicks((n) => n + 1);
        setSaves((n) => n + 1);
      },
      {
        onFailed: ({ error }) => {
          if (error !== 'holiday_changed_meanwhile') return;
          onChangedMeanwhile();
          if (holiday === undefined) days.readAgain(yearOf(date));
        },
      },
    );
  }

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
          <dd className="tabular-nums">{keepDates(dayWithName(holiday.date, 'long'))}</dd>
        </dl>
      ) : (
        <fieldset className="flex min-w-0 flex-col gap-3" aria-describedby="holiday-day-help">
          <legend className="text-text-muted mb-1.5 font-medium">{t('day')}</legend>
          <p id="holiday-day-help" className="text-text-subtle text-caption">
            {t('dayHelp')}
          </p>
          <div className="flex flex-wrap gap-5">
            <div className="border-border flex w-full max-w-sm flex-col gap-2 rounded-xl border p-3">
              <div className="flex justify-center">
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
            helper={date === undefined ? t('dateHelper') : keepDates(dayWithName(date, 'long'))}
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
        {failedYearOfDay === undefined ? null : (
          <NoticeBand tone="plain" title={t('dayNotRead', { year: String(failedYearOfDay) })} />
        )}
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
            // At twice the text its words take two lines rather than run past a phone's side.
            className="min-h-control max-md:min-h-control-phone h-auto max-w-full py-1 whitespace-normal max-md:h-auto"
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

const yearOf = (day: string) => Number(day.slice(0, 4));

/** Another year's holidays, read when it is first asked for; none is asked for with undefined. */
function useYearRead(
  year: number | undefined,
  onRead: (year: number, days: readonly HolidayDto[]) => void,
) {
  const { load, failure } = useQuery<HolidayListDto>(String(year));
  const read = useEffectEvent(onRead);
  useEffect(() => {
    if (year === undefined) return;
    load(
      () => listHolidays({ year }),
      (answer) => {
        read(year, answer.holidays);
      },
    );
  }, [year, load]);
  return year !== undefined && failure !== undefined;
}

/**
 * The month the calendar shows, and the holidays of its year and of the year of the day chosen,
 * which may be typed far from it: the list's own, or another year's, read when it is first come to.
 * Those the form has saved stand among them at once, whatever their year.
 */
function useMarkedDays(
  year: number,
  today: string,
  holidays: readonly HolidayDto[],
  chosen: string | undefined,
) {
  const thisYear = yearOf(today);
  const [month, setMonth] = useState(year === thisYear ? monthOfDay(today) : `${String(year)}-01`);
  const [others, setOthers] = useState<Readonly<Record<number, readonly HolidayDto[]>>>({});
  const [saved, setSaved] = useState<readonly HolidayDto[]>([]);
  const missing = (y: number) => (y !== year && others[y] === undefined ? y : undefined);
  const keep = (y: number, days: readonly HolidayDto[]) => {
    setOthers((all) => ({ ...all, [y]: days }));
  };
  const shown = yearOf(month);
  const ofDay = chosen === undefined ? shown : yearOf(chosen);
  // A year read again, once a save was refused for what another set there.
  const again = useQuery<HolidayListDto>();
  const [readAgainYear, setReadAgainYear] = useState<number>();
  const shownFailed = useYearRead(missing(shown), keep);
  const ofDayFailed = useYearRead(ofDay === shown ? undefined : missing(ofDay), keep);

  /** The holidays of a day's or a month's year, the saved ones in the place of those they replace. */
  const yearsDays = (y: number) => {
    const mine = saved.filter((h) => yearOf(h.date) === y);
    const read = others[y] ?? (y === year ? holidays : []);
    return [
      ...read.filter((h) => !mine.some((m) => m.date === h.date && m.entityId === h.entityId)),
      ...mine,
    ];
  };
  return {
    month,
    setMonth,
    first: `${String(Math.min(thisYear - 1, year))}-01`,
    last: `${String(Math.max(thisYear + 1, year))}-12`,
    inMonth: yearsDays(shown)
      .filter((h) => monthOfDay(h.date) === month)
      .sort((a, b) => (a.date < b.date ? -1 : 1)),
    on: (day: string) => yearsDays(yearOf(day)).filter((h) => h.date === day),
    add: (h: HolidayDto) => {
      setSaved((all) => [...all.filter((s) => s.date !== h.date || s.entityId !== h.entityId), h]);
    },
    /** The holidays of a year as they are now, in the place of those read and saved before. */
    readAgain: (y: number) => {
      setReadAgainYear(y);
      again.load(
        () => listHolidays({ year: y }),
        (answer) => {
          keep(y, answer.holidays);
          setSaved((all) => all.filter((h) => yearOf(h.date) !== y));
        },
      );
    },
    /** The year shown could not be read, or that of the day chosen where it is another. */
    failedYear: shownFailed ? shown : undefined,
    failedYearOfDay:
      ofDayFailed || (again.failure !== undefined && readAgainYear === ofDay) ? ofDay : undefined,
  };
}
