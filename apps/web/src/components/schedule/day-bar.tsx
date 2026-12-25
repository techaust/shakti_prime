'use client';

import { Button, DateInput, Select } from '@shakti/ui';
import { BackIcon, OpenIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatDate } from '../../screens/format';
import {
  addDays,
  scheduleHref,
  weekdayOf,
  type ScheduleAddress,
  type ScheduleWho,
} from '../../screens/schedule';

/**
 * The day or the week shown, written large, with the way to the ones beside it, to today and to any
 * day, and whose visits it shows. Each is an address of its own.
 */
export function DayBar({
  address,
  days,
  today,
  holiday,
  engineers,
}: {
  address: ScheduleAddress;
  /** The days shown: one, or those of the week. */
  days: readonly string[];
  today: string;
  /** The public holiday the day shown is; the week names its own on each day. */
  holiday?: string | undefined;
  engineers: readonly { id: string; name: string }[];
}) {
  const t = useTranslations('schedule.bar');
  const words = useTranslations('schedule.board');
  const router = useRouter();
  const week = address.tab === 'week';
  const step = week ? 7 : 1;
  const [first = address.day] = days;
  const last = days.at(-1) ?? first;
  const to = (day: string) => scheduleHref({ ...address, day });
  const go = (next: Partial<ScheduleAddress>) => {
    router.push(scheduleHref({ ...address, ...next }), { scroll: false });
  };
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
      <div className="flex min-w-0 grow items-center gap-2 max-md:w-full">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 max-md:grow">
          <h2 className="text-h2" aria-live="polite">
            {week
              ? t('weekTitle', { from: formatDate(first), to: formatDate(last) })
              : t('dayTitle', { weekday: weekdayOf(address.day), date: formatDate(address.day) })}
          </h2>
          {holiday === undefined ? null : (
            <p className="[overflow-wrap:anywhere]">{words('holiday', { name: holiday })}</p>
          )}
          <Link
            href={to(today)}
            scroll={false}
            className="text-accent-text inline-flex min-h-6 items-center font-medium hover:underline"
          >
            {t(week ? 'thisWeek' : 'today')}
          </Link>
        </div>
        <Button asChild size="icon" variant="secondary">
          <Link
            href={to(addDays(address.day, -step))}
            scroll={false}
            aria-label={t(week ? 'previousWeek' : 'previousDay')}
          >
            <BackIcon aria-hidden />
          </Link>
        </Button>
        <Button asChild size="icon" variant="secondary">
          <Link
            href={to(addDays(address.day, step))}
            scroll={false}
            aria-label={t(week ? 'nextWeek' : 'nextDay')}
          >
            <OpenIcon aria-hidden />
          </Link>
        </Button>
      </div>
      <div className="flex min-w-0 gap-2 max-md:w-full max-md:[&>*]:min-w-0 max-md:[&>*]:flex-1">
        <span className="flex w-34">
          <DateInput
            // A day chosen elsewhere starts it empty again.
            key={address.day}
            aria-label={t('goToName')}
            placeholder={t('goTo')}
            onValueChange={(day) => {
              if (day !== undefined) go({ day });
            }}
          />
        </span>
        <span className="flex w-44">
          <Select
            aria-label={t('who')}
            value={address.who ?? ''}
            onChange={(event) => {
              const who = event.currentTarget.value;
              go({ who: who === '' ? undefined : (who as ScheduleWho) });
            }}
          >
            <option value="">{t('everyone')}</option>
            {engineers.map((one) => (
              <option key={one.id} value={`e:${one.id}`}>
                {one.name}
              </option>
            ))}
            <option value="crews">{t('crews')}</option>
          </Select>
        </span>
      </div>
    </div>
  );
}
