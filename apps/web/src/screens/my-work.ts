// My work (docs/runs/phase7/vs-people.md points 12 to 15): the addresses of a person's own pages,
// which of them a person has, and what of their days and claims is theirs to do. Pure, so the pages,
// the screens and their tests share them.

import type {
  AttendanceDayDto,
  ExpenseClaimDto,
  ExpenseClaimProgressDto,
  MyAttendanceMonthDto,
  MyExpensesDto,
  PermissionKey,
  Scope,
} from '@shakti/contracts';
import type { Route } from 'next';
import { claimHolding } from '../components/expenses/claim-lines';
import { canAskToCorrect, istDate } from './attendance';
import { daysLater, monthOfDay } from './calendar-days';
import { withQuery } from './grown-list';

export const MY_WORK_HREF: Route = '/my-work';
export const MY_LEAVE_HREF: Route = '/my-work/leave';
export const ASK_LEAVE_HREF: Route = '/my-work/leave/new';
export const MY_CLAIMS_HREF: Route = '/my-work/claims';
export const NEW_CLAIM_HREF: Route = '/my-work/claims/new';

export const MY_WORK_TABS = ['overview', 'attendance', 'leave', 'claims', 'incentives'] as const;
export type MyWorkTab = (typeof MY_WORK_TABS)[number];

export const MY_WORK_TAB_HREF: Readonly<Record<MyWorkTab, Route>> = {
  overview: MY_WORK_HREF,
  attendance: '/my-work/attendance',
  leave: MY_LEAVE_HREF,
  claims: MY_CLAIMS_HREF,
  incentives: '/my-work/incentives',
};

/** The person's own attendance in a month, and in one of the companies whose staff list has them. */
export const myAttendanceHref = (month?: string, company?: string): Route =>
  withQuery(MY_WORK_TAB_HREF.attendance, { month, company });

export const myIncentivesHref = (month?: string, company?: string): Route =>
  withQuery(MY_WORK_TAB_HREF.incentives, { month, company });

export const myClaimHref = (id: string): Route => `${MY_CLAIMS_HREF}/${id}` as Route;

/** A new claim that starts with the spends and receipts of one turned down. */
export const copyClaimHref = (id: string): Route => withQuery(NEW_CLAIM_HREF, { copy: id });

/** The tabs a person has: by their grants, and Incentives once the ledger holds a line of theirs. */
export function myWorkTabs(
  can: (key: PermissionKey, scope: Scope) => boolean,
  hasIncentives: boolean,
): MyWorkTab[] {
  const open: Readonly<Record<MyWorkTab, boolean>> = {
    overview: true,
    attendance: can('hr.attendance.record', 'own'),
    leave: can('hr.leave.request', 'own'),
    claims: can('finance.expense.submit', 'own'),
    incentives: hasIncentives,
  };
  return MY_WORK_TABS.filter((tab) => open[tab]);
}

/** A day that came out wrong and may be put right: no check-out, or nothing recorded at all. */
export function dayToLookAt(day: AttendanceDayDto, today: string): 'noCheckOut' | 'absent' | null {
  if (!canAskToCorrect(day, today)) return null;
  if (day.marks.includes('no_check_out')) return 'noCheckOut';
  return day.status === 'absent' ? 'absent' : null;
}

/** For the first days of a month the last days of the one before are still worth asking about. */
const LOOK_BACK_DAYS = 7;

/** The months whose days Overview asks about: this one, and early in it the one before. */
export function monthsToLookAt(today: string): string[] {
  const now = monthOfDay(today);
  const before = monthOfDay(daysLater(today, -LOOK_BACK_DAYS));
  return before === now ? [now] : [now, before];
}

/** The days with no check-out in the months read, newest first. */
export function daysWithoutCheckOut(
  months: readonly MyAttendanceMonthDto[],
): { day: AttendanceDayDto; employeeId: string }[] {
  return months
    .flatMap(({ days, employeeId, today }) =>
      employeeId === null
        ? []
        : days
            .filter((day) => dayToLookAt(day, today) === 'noCheckOut')
            .map((day) => ({ day, employeeId })),
    )
    .sort((a, b) => (a.day.date < b.day.date ? 1 : -1));
}

/** How long a claim turned down and not copied stays among the things to do. */
const TURNED_DOWN_DAYS = 30;

export type ClaimToDo =
  | { kind: 'draft'; claim: ExpenseClaimDto }
  | { kind: 'turnedDown'; claim: ExpenseClaimDto; progress: ExpenseClaimProgressDto };

/** The claims that wait for their own person: not sent, or turned down of late and not copied. */
export function claimsToDo(
  { claims, progress }: Pick<MyExpensesDto, 'claims' | 'progress'>,
  today: string,
): ClaimToDo[] {
  const since = daysLater(today, -TURNED_DOWN_DAYS);
  return claims.flatMap((claim): ClaimToDo[] => {
    if (claim.state === 'draft') return [{ kind: 'draft', claim }];
    if (claim.state !== 'rejected' || claimHolding(claim, claims) !== undefined) return [];
    const steps = progress.find((p) => p.claimId === claim.id);
    if (steps?.rejectedAt == null || istDate(steps.rejectedAt) < since) return [];
    return [{ kind: 'turnedDown', claim, progress: steps }];
  });
}
