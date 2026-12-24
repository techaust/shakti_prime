import type { SalarySheetCheckDto, SalarySheetCheckLineDto, SalarySheetDto } from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import { AttendanceIcon, PersonIcon, ShiftIcon } from '@shakti/ui/icons';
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
import { salarySheetFileHref, thingsToLookAt } from '../../screens/salary-sheets';
import { editPersonHref, newPersonHref } from '../../screens/staff';
import { MakeFileAgain } from './salary-sheet-questions';

// A month of the salary inputs for the CA (docs/runs/phase7/vs-people.md point 20): what to look at
// before the sheet is made, the month person by person, and its versions with their files.

/** Who may settle what stands in the way: the others read the name alone. */
export interface SheetSettles {
  staff: boolean;
  attendance: boolean;
}

/** What to look at first, each by name with the button that settles it. */
export async function LookFirst({
  company,
  warnings,
  settles,
}: {
  /** The company as the address names it. */
  company: string | undefined;
  warnings: SalarySheetCheckDto['warnings'];
  settles: SheetSettles;
}) {
  const t = await getTranslations('salarySheet.look');
  const count = thingsToLookAt(warnings);
  const { payeesNotOnStaff, waiting, undecided, noShift } = warnings;
  const named = payeesNotOnStaff.length + waiting.length + undecided.length + noShift.length;
  const decide = teamAttendanceHref({ view: 'decide', company });
  const button = (may: boolean, href: Route, label: string, words: string): ReactNode =>
    may ? (
      <Button asChild size="sm" variant="secondary">
        <Link href={href} aria-label={label}>
          {words}
        </Link>
      </Button>
    ) : undefined;
  return (
    <Section title={t('title')} {...(count === 0 ? {} : { note: formatCount(count) })}>
      {count === 0 ? (
        <p className="text-text-muted">{t('none')}</p>
      ) : (
        <TodoList label={t('label')}>
          {payeesNotOnStaff.map(({ userId, name }) => (
            <TodoItem
              key={userId}
              icon={<PersonIcon />}
              title={t('payee', { name })}
              detail={t('payeeNote')}
              action={button(
                settles.staff,
                newPersonHref(company),
                t('addLabel', { name }),
                t('add'),
              )}
            />
          ))}
          {waiting.map(({ employeeId, name }) => (
            <TodoItem
              key={`waiting ${employeeId}`}
              icon={<AttendanceIcon />}
              title={t('waiting', { name })}
              detail={t('waitingNote')}
              action={button(
                settles.attendance,
                decide,
                t('decideLabel', { name }),
                t('decide'),
              )}
            />
          ))}
          {undecided.map(({ employeeId, name }) => (
            <TodoItem
              key={`undecided ${employeeId}`}
              icon={<AttendanceIcon />}
              title={t('undecided', { name })}
              detail={t('undecidedNote')}
              action={button(
                settles.attendance,
                decide,
                t('undecidedLabel', { name }),
                t('decide'),
              )}
            />
          ))}
          {noShift.map(({ employeeId, name }) => (
            <TodoItem
              key={`shift ${employeeId}`}
              icon={<ShiftIcon />}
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
        </TodoList>
      )}
      {count > named ? (
        <p className="text-text-muted text-body-dense">{t('more', { count: count - named })}</p>
      ) : null}
    </Section>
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
        .join(t('separator')),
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
          cell: (l) =>
            isNothing(l.incentiveAmount) ? nothing : formatRupees(l.incentiveAmount),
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
              </>
            ),
        },
        {
          id: 'present',
          header: t('present'),
          align: 'end',
          numeric: true,
          cell: (l) =>
            l.daysPresent === null ? nothing : formatCount(l.daysPresent),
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
              cell: (v) =>
                v.reason ?? <span className="text-text-muted">{t('firstVersion')}</span>,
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
