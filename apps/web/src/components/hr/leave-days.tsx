import { getTranslations } from 'next-intl/server';
import { dayWithName } from '../../screens/calendar-days';

/** The days of leave, each with its weekday and never broken over two lines. */
export async function LeaveDays({ from, to }: { from: string; to: string }) {
  const t = await getTranslations('myWork.leave.asked');
  const day = (value: string) => (
    <time dateTime={value} className="whitespace-nowrap">
      {dayWithName(value)}
    </time>
  );
  return from === to ? day(from) : t.rich('spanDays', { a: () => day(from), b: () => day(to) });
}
