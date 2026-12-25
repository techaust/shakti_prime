import type {
  SalarySheetCheckDto,
  SalarySheetCheckLineDto,
  SalarySheetDto,
  SalarySheetElsewhereDto,
} from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import { AttendanceIcon, LeaveIcon, PeopleIcon } from '@shakti/ui/icons';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { teamAttendanceHref } from '../../screens/attendance';
import { monthName } from '../../screens/calendar-days';
import { formatCount, formatDate, formatDateTime, formatRupees } from '../../screens/format';
import { isNothing, rupeesTogether } from '../../screens/incentives';
import { LEAVE_TO_DECIDE_HREF } from '../../screens/leave';
import { salarySheetFileHref, thingsToLookAt } from '../../screens/salary-sheets';
import { editPersonHref, linkSignInHref, newPersonHref } from '../../screens/staff';
import { MakeFileAgain } from './salary-sheet-questions';

// A month of the salary inputs for the CA (docs/runs/phase7/vs-people.md point 20): what to look at
// before the sheet is made, the month person by person, and its versions with their files.

/** Who may settle what stands in the way: the others read the name alone. */
export interface SheetSettles {
  staff: boolean;
  attendance: boolean;
  leave: boolean;
}

/** What to look at first, each by name with the button that settles it. */
export async function LookFirst({
  company,
  month,
  warnings,
  monthOver,
  settles,
}: {
  /** The company as the address names it. */
  company: string | undefined;
  /** `YYYY-MM`. */
  month: string;
  warnings: SalarySheetCheckDto['warnings'];
  /** While the month runs its sheet cannot be made, whatever waits. */
  monthOver: boolean;
  settles: SheetSettles;
}) {
  const t = await getTranslations('salarySheet.look');
  const count = thingsToLookAt(warnings);
  const { payeesNotOnStaff, waiting, undecided, leaveAsked, noShift, neverIn } = warnings;
  const named =
    payeesNotOnStaff.length +
    waiting.length +
    undecided.length +
    leaveAsked.length +
    noShift.length +
    neverIn.length;
  const decide = teamAttendanceHref({ view: 'decide', company });
  const button = (may: boolean, href: Route, label: string, words: string): ReactNode =>
    may ? (
      <Button asChild size="sm" variant="secondary">
        <Link href={href} aria-label={label}>
          {words}
        </Link>
      </Button>
    ) : undefined;
  /** What it does to the sheet, and who decides it when the reader may not. */
  const decided = (may: boolean, forOthers: boolean, words: string): string =>
    may && forOthers ? `${words} ${t('forOthers')}` : words;
  return (
    <Section title={t('title')} {...(count === 0 ? {} : { note: formatCount(count) })}>
      {count === 0 ? (
        <p className="text-text-muted">{t(monthOver ? 'none' : 'noneYet')}</p>
      ) : (
        <TodoList label={t('label')}>
          {payeesNotOnStaff.map(({ userId, name, employeeId }) => (
            <TodoItem
              key={userId}
              icon={<PeopleIcon />}
              title={t('payee', { name })}
              detail={t(employeeId === null ? 'payeeNote' : 'payeeLinkNote')}
              action={
                employeeId === null
                  ? button(
                      settles.staff,
                      newPersonHref(company, userId),
                      t('addLabel', { name }),
                      t('add'),
                    )
                  : button(
                      settles.staff,
                      linkSignInHref(employeeId, userId),
                      t('linkLabel', { name }),
                      t('link'),
                    )
              }
            />
          ))}
          {waiting.map(({ employeeId, name, forOthers }) => (
            <TodoItem
              key={`waiting ${employeeId}`}
              icon={<AttendanceIcon />}
              title={t('waiting', { name })}
              detail={decided(settles.attendance, forOthers, t('waitingNote'))}
              action={button(
                settles.attendance && !forOthers,
                decide,
                t('decideLabel', { name }),
                t('decide'),
              )}
            />
          ))}
          {undecided.map(({ employeeId, name, counted, forOthers }) => (
            <TodoItem
              key={`undecided ${employeeId}`}
              icon={<AttendanceIcon />}
              title={t('undecided', { name })}
              detail={decided(
                settles.attendance,
                forOthers,
                t(counted ? 'waitingNote' : 'undecidedNote'),
              )}
              action={button(
                settles.attendance && !forOthers,
                decide,
                t('undecidedLabel', { name }),
                t('decide'),
              )}
            />
          ))}
          {leaveAsked.map(({ employeeId, name, forOthers }) => (
            <TodoItem
              key={`leave ${employeeId}`}
              icon={<LeaveIcon />}
              title={t('leaveAsked', { name })}
              detail={decided(settles.leave, forOthers, t('leaveAskedNote'))}
              action={button(
                settles.leave && !forOthers,
                LEAVE_TO_DECIDE_HREF,
                t('leaveAskedLabel', { name }),
                t('answer'),
              )}
            />
          ))}
          {noShift.map(({ employeeId, name }) => (
            <TodoItem
              key={`shift ${employeeId}`}
              icon={<PeopleIcon />}
              title={t('noShift', { name })}
              detail={t('noShiftNote')}
              action={button(
                settles.staff,
                editPersonHref(employeeId, 'shift'),
                t('setShiftLabel', { name }),
                t('setShift'),
              )}
            />
          ))}
          {neverIn.map(({ employeeId, name }) => (
            <TodoItem
              key={`never in ${employeeId}`}
              icon={<AttendanceIcon />}
              title={t('neverIn', { name })}
              detail={t('neverInNote')}
              action={button(
                settles.attendance,
                teamAttendanceHref({ view: 'month', company, month }),
                t('neverInLabel', { name }),
                t('seeMonth'),
              )}
            />
          ))}
        </TodoList>
      )}
      {count > named ? (
        <p className="text-text-muted text-body-dense">{t('more', { count: count - named })}</p>
      ) : null}
    </Section>
  );
}

/** The most names the line about another company's staff says. */
const ELSEWHERE_NAMES = 3;

/** Who is on the staff of another company too, where a day worked there counts as absent. */
export async function AlsoElsewhere({ people, count }: SalarySheetElsewhereDto) {
  if (count === 0) return null;
  const t = await getTranslations('salarySheet');
  const names = people.slice(0, ELSEWHERE_NAMES).map((p) => p.name);
  return (
    <p className="text-text-muted text-body-dense">
      {t('elsewhere', { names: names.join(t('separator')), more: count - names.length, count })}
    </p>
  );
}

/** Said under the person: what the columns leave out. */
const UNDER = [
  'scheduledDays',
  'lateDays',
  'holidays',
  'weeklyOffDays',
  'dayOffWorkedDays',
] as const;
/** Working days the person was not in for, or not in full. */
const NOT_IN = [
  'halfDays',
  'absentDays',
  'paidLeaveDays',
  'unpaidLeaveDays',
  'undecidedDays',
] as const;

/** Each person's month as the sheet would take it now. */
export async function MonthByPerson({
  month,
  check: { lines, currentVersion },
  whole,
}: {
  month: string;
  check: Pick<SalarySheetCheckDto, 'lines' | 'currentVersion'>;
  /** Everybody stands in the list, so that it can be added up. */
  whole: boolean;
}) {
  const t = await getTranslations('salarySheet');
  const nothing = <span className="text-text-muted">{t('nothing')}</span>;
  const days = (line: SalarySheetCheckLineDto, of: readonly (keyof typeof line & SheetDays)[]) =>
    of
      .flatMap((name) => {
        const count = line[name];
        return count === null || count === 0 ? [] : [t(`days.${name}`, { count })];
      })
      .join(t('separator'));
  const beyond = (minutes: number | null) =>
    minutes === null || minutes === 0
      ? nothing
      : t('beyondTime', { hours: Math.floor(minutes / 60), minutes: minutes % 60 }).trim();
  const under = (line: SalarySheetCheckLineDto) =>
    [
      [
        line.office ?? '',
        line.joinedOn === null ? '' : t('joinedOn', { date: formatDate(line.joinedOn) }),
        line.leftOn === null ? '' : t('leftOn', { date: formatDate(line.leftOn) }),
        !line.employed ? t('notEmployed') : line.hasShift ? '' : t('noShiftSet'),
      ]
        .filter(Boolean)
        .join(t('aside')),
      days(line, UNDER),
    ].filter(Boolean);
  const sum = (of: 'daysPresent' | 'extraMinutes') =>
    lines.reduce((total, line) => total + (line[of] ?? 0), 0);
  return (
    <PlainTable
      caption={t('byPersonCaption', { month: monthName(month) })}
      columns={[
        {
          id: 'person',
          header: t('person'),
          primary: true,
          cell: (l) => (
            <>
              <span className="font-medium">{l.name}</span>{' '}
              {l.changed && currentVersion > 0 ? (
                <StatusBadge tone="warning">
                  {t('changedSince', { version: currentVersion })}
                </StatusBadge>
              ) : null}
              {under(l).map((words) => (
                <span key={words} className="text-text-muted text-body-dense block font-normal">
                  {words}
                </span>
              ))}
            </>
          ),
        },
        {
          id: 'incentives',
          header: t('incentives'),
          align: 'end',
          numeric: true,
          cell: (l) => (isNothing(l.incentiveAmount) ? nothing : formatRupees(l.incentiveAmount)),
        },
        {
          id: 'claims',
          header: t('claims'),
          align: 'end',
          numeric: true,
          cell: (l) =>
            l.claimCount === 0 ? (
              nothing
            ) : (
              <>
                {formatRupees(l.reimbursedAmount)}
                <span className="text-text-muted text-body-dense block font-normal">
                  {t('claimCount', { count: l.claimCount })}
                </span>
                {l.claimMonths.length === 0 ? null : (
                  <span className="text-text-muted text-body-dense block font-normal">
                    {t('claimWith', {
                      months: l.claimMonths.map(monthName).join(t('separator')),
                    })}
                  </span>
                )}
              </>
            ),
        },
        {
          id: 'present',
          header: t('present'),
          phonePlace: 'end',
          align: 'end',
          numeric: true,
          cell: (l) => (l.daysPresent === null ? nothing : formatCount(l.daysPresent)),
        },
        { id: 'notIn', header: t('notIn'), cell: (l) => days(l, NOT_IN) || nothing },
        {
          id: 'beyond',
          header: t('beyond'),
          align: 'end',
          numeric: true,
          cell: (l) => beyond(l.extraMinutes),
        },
      ]}
      rows={lines}
      rowKey={(l) => l.employeeId}
      {...(whole && lines.length > 1
        ? {
            foot: {
              label: t('total'),
              values: {
                incentives: formatRupees(rupeesTogether(lines.map((l) => l.incentiveAmount))),
                claims: formatRupees(rupeesTogether(lines.map((l) => l.reimbursedAmount))),
                present: formatCount(sum('daysPresent')),
                beyond: beyond(sum('extraMinutes')),
              },
            },
          }
        : {})}
    />
  );
}

type SheetDays = (typeof UNDER)[number] | (typeof NOT_IN)[number];

/** The month's versions, the newest first, each with its file or the way to make it again. */
export async function SheetVersions({
  entityId,
  month,
  versions,
}: {
  entityId: number;
  month: string;
  versions: readonly SalarySheetDto[];
}) {
  const t = await getTranslations('salarySheet');
  return (
    <Section title={t('versions')} note={t('versionsNote')}>
      {versions.length === 0 ? (
        <p className="text-text-muted">{t('noVersions')}</p>
      ) : (
        <PlainTable
          caption={t('versionsCaption', { month: monthName(month) })}
          columns={[
            {
              id: 'version',
              header: t('sheet'),
              primary: true,
              cell: (v) => (
                <span className="font-medium">{t('version', { version: v.version })}</span>
              ),
            },
            {
              id: 'madeOn',
              header: t('madeOn'),
              numeric: true,
              cell: (v) => formatDateTime(v.madeAt),
            },
            { id: 'madeBy', header: t('madeBy'), cell: (v) => v.madeByName ?? '' },
            {
              id: 'people',
              header: t('people'),
              align: 'end',
              numeric: true,
              cell: (v) => formatCount(v.peopleCount),
            },
            {
              id: 'why',
              header: t('why'),
              phoneLabel: null,
              phonePlace: 'own',
              cell: (v) => v.reason ?? <span className="text-text-muted">{t('firstVersion')}</span>,
            },
          ]}
          rows={versions}
          rowKey={(v) => v.id}
          actions={{
            label: t('actions'),
            cell: (v) =>
              v.fileStored ? (
                <Button asChild variant="secondary" size="sm">
                  <a
                    href={salarySheetFileHref(entityId, month, v.id)}
                    download
                    aria-label={t('downloadLabel', { version: v.version })}
                  >
                    {t('download')}
                  </a>
                </Button>
              ) : (
                <MakeFileAgain entityId={entityId} sheetId={v.id} version={v.version} />
              ),
          }}
        />
      )}
    </Section>
  );
}
