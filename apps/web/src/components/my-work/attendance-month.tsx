'use client';

import type { AttendanceDayDto, DaysOffDto, MyAttendanceMonthDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { AttendanceIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import { useState } from 'react';
import {
  canAskToCorrect,
  DAY_STATUS_TONE,
  hoursAndMinutes,
  istTime,
} from '../../screens/attendance';
import { dayWithName, monthName } from '../../screens/calendar-days';
import { dayToLookAt } from '../../screens/my-work';
import { MonthCalendar, MonthSteps, type CalendarMark } from '../hr/month-calendar';
import { CorrectDay } from './correct-day';

/**
 * A person's month (docs/runs/phase7/vs-people.md point 13): the calendar with a word on the days
 * that have something to say, the times of the day chosen, and the days to look at. How a day
 * counts comes from the server; a day to come says only whether it is one off.
 */
export function AttendanceMonth({
  screen,
  daysOff,
  months,
}: {
  screen: MyAttendanceMonthDto & { employeeId: string };
  /** The month's days that are no working day, for the days still to come. */
  daysOff: DaysOffDto['days'];
  /** The address of each month there is a way to, by month. */
  months: Readonly<Record<string, Route>>;
}) {
  const t = useTranslations('myWork.attendance');
  const { month, days, totals, workingDays, today, employeeId } = screen;
  const [chosen, setChosen] = useState(days.some((d) => d.date === today) ? today : undefined);
  const markOf = useDayMark(today, daysOff);
  const name = monthName(month);
  const offered = Object.keys(months).sort();
  const day = days.find((d) => d.date === chosen);
  const wrong = days
    .filter((d) => dayToLookAt(d, today) !== null)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const lastDay = days.at(-1)?.date;

  return (
    <>
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <MonthSteps
            month={month}
            first={offered[0] ?? month}
            last={offered.at(-1) ?? month}
            words={{ before: t('steps.before'), after: t('steps.after') }}
            href={months}
          />
          <p className="text-text-muted">
            {totals === null || workingDays === null || workingDays === 0
              ? t('summaryNone')
              : t('summary', {
                  days: totals.daysPresent,
                  count: workingDays,
                  onLeave: totals.onLeave,
                  absent: totals.absent,
                })}
          </p>
        </div>
        <div className="grid min-w-0 items-start gap-x-9 gap-y-5 lg:grid-cols-3">
          <div className="min-w-0 lg:col-span-2">
            <MonthCalendar
              wide
              month={month}
              label={t('calendar', { month: name })}
              marks={Object.fromEntries(days.map((d) => [d.date, markOf(d)]))}
              today={today}
              chosen={chosen === undefined ? undefined : { from: chosen, to: chosen }}
              last={today < (lastDay ?? today) ? today : lastDay}
              onChoose={setChosen}
            />
          </div>
          {day === undefined ? (
            <p className="text-text-muted">{t('day.chooseDay')}</p>
          ) : (
            <DayTimes day={day} today={today} employeeId={employeeId} />
          )}
        </div>
        <p className="text-text-muted text-body-dense">{t('photoNote')}</p>
      </div>
      <Section title={t('lookAt')}>
        {wrong.length === 0 ? (
          <p className="text-text-muted">{t('lookAtNone')}</p>
        ) : (
          <TodoList label={t('lookAt')}>
            {wrong.map((d) => {
              const why = dayToLookAt(d, today) === 'absent' ? 'absent' : 'noCheckOut';
              const time = istTime(d.firstInAt);
              return (
                <TodoItem
                  key={d.date}
                  icon={<AttendanceIcon />}
                  title={t(why, { day: dayWithName(d.date, 'long') })}
                  detail={
                    why === 'absent'
                      ? t('absentNote')
                      : t(d.status === 'half_day' ? 'noCheckOutNote' : 'noCheckOutPlain', { time })
                  }
                  action={<CorrectDay employeeId={employeeId} day={d} />}
                />
              );
            })}
          </TodoList>
        )}
      </Section>
    </>
  );
}

/** The day chosen, with its times and the way to correct it. */
function DayTimes({
  day,
  today,
  employeeId,
}: {
  day: AttendanceDayDto;
  today: string;
  employeeId: string;
}) {
  const t = useTranslations('myWork.attendance');
  const first = day.checkIns.find((c) => c.occurredAt === day.firstInAt);
  const inAt = istTime(day.firstInAt);
  // `late` and the rest of what the badge says already are left out of the notes.
  const notes = day.marks.filter((mark) => mark !== 'late' || day.status !== 'late');
  return (
    <Section title={<time dateTime={day.date}>{dayWithName(day.date, 'long')}</time>} level={3}>
      <div aria-live="polite" className="border-border flex flex-col gap-3 rounded-xl border p-4">
        <Facts
          items={[
            {
              id: 'counts',
              label: t('day.counts'),
              value: (
                <StatusBadge tone={DAY_STATUS_TONE[day.status]}>
                  {t(`status.${day.status}`)}
                </StatusBadge>
              ),
            },
            {
              id: 'in',
              label: t('day.cameIn'),
              value:
                day.firstInAt === null
                  ? t('day.notYet')
                  : first?.atSite === true
                    ? t('day.atSite', { time: inAt })
                    : first?.placeName == null
                      ? inAt
                      : t('day.at', { time: inAt, place: first.placeName }),
            },
            {
              id: 'out',
              label: t('day.left'),
              value: day.lastOutAt === null ? t('day.notYet') : istTime(day.lastOutAt),
            },
            ...(day.minutesWorked === null
              ? []
              : [
                  {
                    id: 'worked',
                    label: t('day.worked'),
                    value: t('day.hours', hoursAndMinutes(day.minutesWorked)),
                  },
                ]),
            ...(notes.length === 0
              ? []
              : [
                  {
                    id: 'notes',
                    label: t('day.notes'),
                    value: notes.map((mark) => t(`marks.${mark}`)).join(', '),
                  },
                ]),
          ]}
        />
        {day.waitingRegularisationId !== null ? (
          <p className="text-text-muted text-body-dense">{t('day.waits')}</p>
        ) : canAskToCorrect(day, today) ? (
          <div>
            <CorrectDay key={day.date} employeeId={employeeId} day={day} />
          </div>
        ) : null}
      </div>
    </Section>
  );
}

/** What the calendar says of a day: its colour, its words and what a screen reader hears. */
function useDayMark(
  today: string,
  daysOff: DaysOffDto['days'],
): (day: AttendanceDayDto) => CalendarMark {
  const t = useTranslations('myWork.attendance');
  const off = new Map(daysOff.map((d) => [d.date, d.kind]));
  return (day) => {
    const came = istTime(day.firstInAt);
    const time = came === '' ? [] : [came];
    const say = (status: string) =>
      [
        status,
        ...(came === '' ? [] : [t('spoken.in', { time: came })]),
        ...(day.lastOutAt === null ? [] : [t('spoken.out', { time: istTime(day.lastOutAt) })]),
        ...(day.waitingRegularisationId === null ? [] : [t('spoken.waits')]),
      ].join(', ');
    const spoken = say(t(`status.${day.status}`));
    switch (day.status) {
      case 'late':
        return { tone: 'warning', lines: [t('words.late'), ...time], spoken };
      case 'half_day':
        return { tone: 'warning', lines: [t('words.halfDay'), ...time], spoken };
      case 'waiting_review':
        return { tone: 'warning', lines: [t('words.waiting'), ...time], spoken };
      case 'absent':
        return { tone: 'danger', lines: [t('words.absent')], spoken };
      case 'on_leave':
        return { tone: 'info', lines: [t('words.leave'), ...time], spoken };
      case 'holiday':
        return { tone: 'off', lines: [t('words.holiday'), ...time], spoken };
      case 'weekly_off':
        return { tone: 'off', lines: [t('words.dayOff'), ...time], spoken };
      case 'present':
        return { tone: 'plain', lines: time, spoken };
      case 'not_due': {
        const kind = day.date > today ? off.get(day.date) : undefined;
        if (kind === undefined) return { tone: 'none', lines: time, spoken };
        const words = t(kind === 'holiday' ? 'words.holiday' : 'words.dayOff');
        return { tone: 'off', lines: [words], spoken: words };
      }
    }
  };
}
