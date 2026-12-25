'use client';

import { Button, DateInput, Field } from '@shakti/ui';
import { BackIcon, OpenIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { teamAttendanceHref } from '../../screens/attendance';
import { dayWithName, daysLater } from '../../screens/calendar-days';

/** The day a list is of: typed, or a step to the day before or after; never one to come. */
export function DayChoice({
  day,
  today,
  company,
}: {
  day: string;
  today: string;
  company: string | undefined;
}) {
  const t = useTranslations('teamAttendance.day');
  const router = useRouter();
  const to = (date: string): Route =>
    teamAttendanceHref({ view: 'day', company, date: date === today ? undefined : date });
  const before = daysLater(day, -1);
  const after = daysLater(day, 1);
  return (
    <div className="max-w-64">
      <Field
        id="attendance-day"
        label={t('label')}
        actions={
          <>
            <Button asChild variant="secondary" size="icon">
              <Link
                href={to(before)}
                scroll={false}
                aria-label={`${t('before')}, ${dayWithName(before)}`}
              >
                <BackIcon aria-hidden />
              </Link>
            </Button>
            {day < today ? (
              <Button asChild variant="secondary" size="icon">
                <Link
                  href={to(after)}
                  scroll={false}
                  aria-label={`${t('after')}, ${dayWithName(after)}`}
                >
                  <OpenIcon aria-hidden />
                </Link>
              </Button>
            ) : (
              <Button variant="secondary" size="icon" disabled aria-label={t('after')}>
                <OpenIcon aria-hidden />
              </Button>
            )}
          </>
        }
      >
        <DateInput
          key={day}
          defaultValue={day}
          onValueChange={(typed) => {
            if (typed !== undefined && typed !== day && typed <= today) {
              router.replace(to(typed), { scroll: false });
            }
          }}
        />
      </Field>
    </div>
  );
}
