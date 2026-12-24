import type {
  EmployeeSheetDto,
  LeaveRequestRowDto,
  LeaveRequestState,
  PersonFiguresDto,
  StaffMissing,
} from '@shakti/contracts';
import { StatusBadge, type StatusTone } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { Figure, Figures } from '@shakti/ui/figure';
import { Fold } from '@shakti/ui/fold';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { WaitBand } from '@shakti/ui/wait-band';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { Route } from 'next';
import type { ReactNode } from 'react';
import { istDate } from '../../screens/attendance';
import { monthName } from '../../screens/calendar-days';
import { formatDate, formatPhone, formatRupees } from '../../screens/format';
import { EndLeave } from './end-leave';
import { GiveLeave } from './give-leave';
import { LEAVE_ASKED_PLACE } from './leave-asked-place';
import { LeaveDays } from './leave-days';
import { SettleMissing } from './staff';

// The parts of one person's page (docs/runs/phase7/vs-people.md point 18).

/** What the person's record lacks, each with what it does and the button that settles it. */
export async function PersonMissing({
  sheet: { employee, balances },
  missing,
}: {
  sheet: EmployeeSheetDto;
  missing: readonly StaffMissing[];
}) {
  const t = await getTranslations('staff.one');
  const { id, name } = employee;
  const title = (lack: StaffMissing) => t(`missingTitle.${lack}`, { name });
  const action = (lack: StaffMissing) =>
    lack === 'leave' ? (
      <GiveLeave employeeId={id} name={name} balances={balances} />
    ) : (
      <SettleMissing id={id} name={name} lack={lack} />
    );
  const [first, ...others] = missing;
  if (first === undefined) return null;
  if (others.length === 0) {
    return (
      <WaitBand
        tone="you"
        title={title(first)}
        detail={t(`missingNote.${first}`)}
        action={action(first)}
      />
    );
  }
  return (
    <Section title={t('missingMany')}>
      <TodoList label={t('missingMany')}>
        {missing.map((lack) => (
          <TodoItem
            key={lack}
            title={title(lack)}
            detail={t(`missingNote.${lack}`)}
            action={action(lack)}
          />
        ))}
      </TodoList>
    </Section>
  );
}

/** A line under a figure, and the way to where it comes from. */
function Told({ words, link }: { words: string; link: ReactNode }) {
  return (
    <>
      <span className="text-text-muted block">{words}</span>
      {link}
    </>
  );
}

/**
 * The month at work, the leave left and the newest month's incentives, each only for who may read
 * it: the read leaves out what the reader may not have, and so does the page.
 */
export async function PersonFigures({
  balances,
  attendance,
  incentives,
  hrefs,
}: {
  balances: EmployeeSheetDto['balances'];
  attendance: PersonFiguresDto['attendance'];
  incentives: PersonFiguresDto['incentives'];
  hrefs: { attendance: Route; incentives: Route | undefined };
}) {
  const t = await getTranslations('staff.one');
  const list = (parts: (string | false)[]) => parts.filter(Boolean).join(t('separator'));
  const totals = attendance?.totals;
  const workingDays = attendance?.workingDays ?? 0;
  // Days of an unpaid kind are not theirs to take with pay, so they stand under the figure alone.
  const left = balances.reduce((sum, b) => sum + (b.isPaid ? b.days : 0), 0);
  const kinds = [...balances.filter((b) => b.isPaid), ...balances.filter((b) => !b.isPaid)];
  return (
    <Figures>
      {attendance === undefined || totals === undefined ? null : (
        <Figure
          label={t('atWork', { month: monthName(attendance.month) })}
          value={
            workingDays === 0
              ? t('noDays')
              : t('atWorkOf', { days: totals.daysPresent, count: workingDays })
          }
          action={
            <Told
              words={
                list([
                  totals.late > 0 && t('late', { count: totals.late }),
                  totals.halfDays > 0 && t('halfDays', { count: totals.halfDays }),
                  attendance.leaveDays > 0 && t('onLeave', { count: attendance.leaveDays }),
                  totals.absent > 0 && t('absent', { count: totals.absent }),
                  totals.waitingReview > 0 && t('waiting', { count: totals.waitingReview }),
                ]) || (workingDays === 0 ? '' : t('allPresent'))
              }
              link={<Link href={hrefs.attendance}>{t('seeDays')}</Link>}
            />
          }
        />
      )}
      <Figure
        label={t('leaveLeft')}
        value={t('dayCount', { count: left })}
        comparison={{
          text:
            balances.length === 0
              ? t('noKinds')
              : list(
                  kinds.map((b) =>
                    t(b.isPaid ? 'kind' : 'kindUnpaid', { type: b.leaveTypeName, days: b.days }),
                  ),
                ),
          sense: 'same',
        }}
      />
      {incentives == null || hrefs.incentives === undefined ? null : (
        <Figure
          label={t('earned', { month: monthName(incentives.month) })}
          value={formatRupees(incentives.totals.earned)}
          action={
            <Told
              words={t(incentives.confirmed ? 'confirmed' : 'notConfirmed')}
              link={<Link href={hrefs.incentives}>{t('seeStatement')}</Link>}
            />
          }
        />
      )}
    </Figures>
  );
}

const STATE_TONE = {
  requested: 'warning',
  approved: 'success',
  rejected: 'danger',
  cancelled: 'neutral',
} as const satisfies Record<LeaveRequestState, StatusTone>;

/** The leave the person asked for, newest first, with what became of it. */
export async function LeaveAsked({ sheet }: { sheet: EmployeeSheetDto }) {
  const t = await getTranslations('staff.one');
  const { employee, requests, requestCount } = sheet;
  const readers = { person: employee.userId !== null, manager: employee.managerId !== null };
  return (
    <Section title={t('leave')}>
      {/* The keyboard's place when a leave's own button goes with it (WCAG 2.4.3). */}
      <div
        id={LEAVE_ASKED_PLACE}
        role="group"
        aria-label={t('leave')}
        tabIndex={-1}
        className="outline-none"
      >
        {requests.length === 0 ? (
          <p className="text-text-muted">{t('noLeave')}</p>
        ) : (
          <PlainTable
            caption={t('leaveCaption', { name: employee.name })}
            columns={[
              {
                id: 'dates',
                header: t('dates'),
                primary: true,
                cell: (r) => (
                  <span className="font-medium">
                    <LeaveDays from={r.fromDate} to={r.toDate} />
                  </span>
                ),
              },
              {
                id: 'kind',
                header: t('kindOf'),
                phoneLabel: null,
                cell: (r) => <span className="whitespace-nowrap">{r.leaveTypeName}</span>,
              },
              {
                id: 'days',
                header: t('days'),
                phoneLabel: null,
                align: 'end',
                numeric: true,
                cell: (r) => t('dayCount', { count: r.days }),
              },
              {
                id: 'answer',
                header: t('answer'),
                phoneLabel: null,
                phonePlace: 'own',
                cell: (r) => <Answer request={r} />,
              },
            ]}
            rows={requests}
            rowKey={(r) => r.id}
            {...(requests.some((r) => r.canTakeBack || r.canCancel)
              ? {
                  actions: {
                    label: t('leaveActions'),
                    cell: (r: LeaveRequestRowDto) =>
                      r.canTakeBack || r.canCancel ? (
                        <EndLeave request={r} readers={readers} />
                      ) : null,
                  },
                }
              : {})}
          />
        )}
        <NewestOf shown={requests.length} count={requestCount} />
      </div>
    </Section>
  );
}

/** Said under a list that holds the newest rows alone: how many there are in all. */
async function NewestOf({ shown, count }: { shown: number; count: number }) {
  if (count <= shown) return null;
  const t = await getTranslations('staff.one');
  return <p className="text-text-muted text-body-dense">{t('newestOf', { shown, count })}</p>;
}

/**
 * How a leave stands: one never approved was taken back, approved leave that HR ended whole was
 * cancelled. Under it, why it ended early and to when it was; else what the approver said, else
 * what was asked.
 */
async function Answer({ request: r }: { request: LeaveRequestRowDto }) {
  const t = await getTranslations('staff.one');
  const states = await getTranslations('hr.leaveState');
  const cancelled = r.state === 'cancelled' && r.withdrawnAt !== null;
  const at = r.withdrawnAt ?? r.decidedAt;
  const text = r.withdrawReason ?? r.decisionNote ?? r.note;
  const said = [
    r.state === 'approved' && r.approvedToDate !== null
      ? t('endedEarly', { date: formatDate(r.approvedToDate) })
      : null,
    at === null ? null : `${formatDate(istDate(at))}.`,
    text === null ? null : t('quote', { text }),
  ].filter((part) => part !== null);
  return (
    <>
      <StatusBadge tone={STATE_TONE[r.state]}>
        {states(cancelled ? 'withdrawn' : r.state)}
      </StatusBadge>
      {said.length === 0 ? null : (
        <span className="text-text-muted text-body-dense block break-words">{said.join(' ')}</span>
      )}
    </>
  );
}

type Weekday = '1' | '2' | '3' | '4' | '5' | '6' | '7';

/** The person's record, as much of it as the read gives its reader. */
export async function PersonDetails({
  sheet: { employee, managerName, phoneShown, shift },
  company,
}: {
  sheet: EmployeeSheetDto;
  company: string;
}) {
  const [t, hr] = await Promise.all([getTranslations('staff.one'), getTranslations('hr')]);
  const notSet = <span className="text-text-muted">{t('notSet')}</span>;
  return (
    <Section title={t('details')}>
      <Facts
        items={[
          { id: 'company', label: t('companyName'), value: company },
          {
            id: 'manager',
            label: t('worksUnder'),
            value: managerName ?? <span className="text-text-muted">{t('nobody')}</span>,
          },
          {
            id: 'shift',
            label: t('shift'),
            value:
              shift === null
                ? notSet
                : t('shiftTimes', { name: shift.name, start: shift.startTime, end: shift.endTime }),
          },
          ...(shift === null
            ? []
            : [
                {
                  id: 'daysOff',
                  label: t('daysOff'),
                  value:
                    shift.weeklyOffDays.length === 0
                      ? hr('noDaysOff')
                      : shift.weeklyOffDays
                          .map((day) => hr(`weekday.${String(day) as Weekday}`))
                          .join(hr('listSeparator')),
                },
              ]),
          { id: 'office', label: t('office'), value: employee.office ?? notSet },
          // The phone is HR's alone: it shows only when the read carries it.
          ...(phoneShown
            ? [
                {
                  id: 'phone',
                  label: t('phone'),
                  value: employee.phone === null ? notSet : formatPhone(employee.phone),
                  numeric: true,
                },
              ]
            : []),
          {
            id: 'signsIn',
            label: t('signsIn'),
            value: t(employee.userId === null ? 'no' : 'yes'),
          },
        ]}
      />
    </Section>
  );
}

/** Every change to the leave left, for whoever asks how it came to be. */
export async function LeaveChanges({
  movements,
  movementCount,
}: Pick<EmployeeSheetDto, 'movements' | 'movementCount'>) {
  if (movements.length === 0) return null;
  const [t, hr] = await Promise.all([getTranslations('staff.one'), getTranslations('hr')]);
  return (
    <Fold title={t('changes')} count={movementCount}>
      <PlainTable
        caption={t('changesCaption')}
        columns={[
          {
            id: 'when',
            header: t('when'),
            primary: true,
            numeric: true,
            cell: (m) => formatDate(istDate(m.createdAt)),
          },
          { id: 'kind', header: t('kindOf'), phoneLabel: null, cell: (m) => m.leaveTypeName },
          {
            id: 'change',
            header: t('change'),
            phoneLabel: null,
            cell: (m) => hr(`movement.${m.kind}`),
          },
          {
            id: 'days',
            header: t('days'),
            phoneLabel: null,
            align: 'end',
            numeric: true,
            cell: (m) => hr('signedDays', { count: m.days }),
          },
          {
            id: 'why',
            header: t('why'),
            phoneLabel: null,
            phonePlace: 'own',
            cell: (m) => m.reason ?? '',
          },
        ]}
        rows={movements}
        rowKey={(m) => m.id}
      />
      <NewestOf shown={movements.length} count={movementCount} />
    </Fold>
  );
}
