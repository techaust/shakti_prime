import { redirect } from 'next/navigation';
import { oneParam } from '../../../../screens/money-company';
import { myAttendanceHref } from '../../../../screens/my-work';

/**
 * My attendance moved to My work, Attendance (docs/runs/phase7/vs-people.md point 13); a link or a
 * bookmark to one month still opens that month.
 */
export default async function OldMyAttendancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<never> {
  redirect(myAttendanceHref(oneParam((await searchParams).month)));
}
