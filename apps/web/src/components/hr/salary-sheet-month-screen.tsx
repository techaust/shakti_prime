'use client';

import type {
  SalarySheetCheckDto,
  SalarySheetCheckLineDto,
  SalarySheetDto,
  SalarySheetWarningsDto,
} from '@shakti/contracts';
import {
  Button,
  DataGrid,
  EmptyState,
  StatusBadge,
  toast,
  type DataGridColumn,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { makeSalarySheetFile } from '../../actions/salary-sheets';
import { formatCount, formatDate, formatDateTime, formatRupees } from '../../screens/format';
import {
  dayCount,
  hoursAndMinutes,
  salarySheetFileHref,
  salarySheetMonthHref,
  salarySheetsHref,
} from '../../screens/salary-sheets';
import { FailureMessage } from '../screens/failure';
import { useOpenedFor } from '../screens/opened-for';
import { useCommand } from '../screens/use-command';

const MakeSheetDialog = dynamic(() =>
  import('./salary-sheet-dialog').then((m) => m.MakeSheetDialog),
);

/** The day figures of a line, in the order the sheet has them. */
const DAY_COLUMNS = [
  'scheduledDays',
  'daysPresent',
  'lateDays',
  'halfDays',
  'absentDays',
  'paidLeaveDays',
  'unpaidLeaveDays',
  'holidays',
  'weeklyOffDays',
  'undecidedDays',
] as const;

/**
 * `/hr/salary-sheets/[month]` (HR4, docs/03-roadmap-appendix/phase5.md §9.1 point 12): a company's
 * month of salary inputs for the CA. Check the month (the warnings, then each person once with the
 * days from HR2's classifier, the time beyond the shift, the incentives and the claims reimbursed,
 * marked when they changed since the current version); make the sheet, or its next version with a
 * reason, once the month is over; and download each version's file, or make it again when storing
 * it failed. Every figure is the server's.
 */
export function SalarySheetMonthScreen({
  entityId,
  month,
  monthLabel,
  monthOver,
  versions,
  check,
  firstPage,
}: {
  entityId: number;
  month: string;
  monthLabel: string;
  /** False while the month is still running in India: its sheet waits for the month's end. */
  monthOver: boolean;
  /** The month's versions, newest first. */
  versions: readonly SalarySheetDto[];
  /** The month as it would be made now, when the person asked for the check. */
  check: SalarySheetCheckDto | undefined;
  /** False on a page of people after the first, which offers the way back. */
  firstPage: boolean;
}) {
  const t = useTranslations('hr.salarySheets');
  const router = useRouter();
  const openedFor = useOpenedFor();
  const remake = useCommand(makeSalarySheetFile);
  const [making, setMaking] = useState<{ returnFocusTo: ReturnFocusTo } | undefined>();
  const makeButton = useRef<HTMLButtonElement>(null);
  const current = versions[0]?.version ?? 0;

  const versionColumns: DataGridColumn<SalarySheetDto>[] = [
    {
      id: 'version',
      header: t('columns.version'),
      primary: true,
      cell: (v) => t('versionNumber', { version: v.version }),
    },
    { id: 'madeBy', header: t('columns.madeBy'), cell: (v) => v.madeByName ?? '' },
    { id: 'madeOn', header: t('columns.madeOn'), cell: (v) => formatDateTime(v.madeAt) },
    {
      id: 'people',
      header: t('columns.people'),
      numeric: true,
      cell: (v) => formatCount(v.peopleCount),
    },
    {
      id: 'reason',
      header: t('columns.reason'),
      cell: (v) => v.reason ?? <span className="text-text-muted">{t('firstVersion')}</span>,
    },
    {
      id: 'file',
      header: <span className="sr-only">{t('columns.file')}</span>,
      align: 'end',
      cell: (v) =>
        v.fileStored ? (
          <Button asChild variant="ghost" size="sm">
            {/* The address answers a download by itself. The link does not ask for one: a browser
                would then save the sign-in page as the file when the sign-in has ended. */}
            <a
              href={salarySheetFileHref(
                { entityId, month, sheetId: v.id },
                openedFor?.person ?? '',
              )}
              aria-label={t('downloadLabel', { version: v.version })}
            >
              {t('download')}
            </a>
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            pending={remake.pending}
            aria-label={t('makeFileLabel', { version: v.version })}
            onClick={() => {
              remake.run({ entityId, sheetId: v.id }, () => {
                toast.success(t('fileMade', { version: v.version }));
                router.refresh();
              });
            }}
          >
            {t('makeFile')}
          </Button>
        ),
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <div className="flex flex-wrap items-center gap-3">
        <Link className="text-accent-text hover:underline" href={salarySheetsHref(entityId)}>
          {t('backToMonths')}
        </Link>
      </div>

      <section className="flex flex-col gap-3" aria-labelledby="salary-sheet-make">
        <h2 id="salary-sheet-make" className="text-lg font-semibold">
          {t('makeHeading')}
        </h2>
        {monthOver ? (
          <>
            <p className="text-text-muted text-sm">
              {current === 0 ? t('makeIntro') : t('makeNextIntro', { version: current })}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="secondary">
                <Link href={salarySheetMonthHref(entityId, month, { check: true })}>
                  {t('check')}
                </Link>
              </Button>
              <Button
                ref={makeButton}
                onClick={() => {
                  setMaking({ returnFocusTo: () => [makeButton.current] });
                }}
              >
                {current === 0 ? t('make') : t('makeVersion', { version: current + 1 })}
              </Button>
            </div>
          </>
        ) : (
          <>
            <p role="status">{t('monthRunning')}</p>
            <div>
              <Button asChild variant="secondary">
                <Link href={salarySheetMonthHref(entityId, month, { check: true })}>
                  {t('check')}
                </Link>
              </Button>
            </div>
          </>
        )}
      </section>

      {check === undefined ? null : (
        <CheckSection
          entityId={entityId}
          month={month}
          monthLabel={monthLabel}
          check={check}
          firstPage={firstPage}
        />
      )}

      <section className="flex flex-col gap-3" aria-labelledby="salary-sheet-versions">
        <h2 id="salary-sheet-versions" className="text-lg font-semibold">
          {t('versionsHeading')}
        </h2>
        <FailureMessage failure={remake.failure} />
        <DataGrid
          caption={t('versionsCaption', { month: monthLabel })}
          columns={versionColumns}
          rows={versions}
          rowKey={(v) => v.id}
          empty={<EmptyState message={t('noVersions')} />}
        />
      </section>

      {making === undefined ? null : (
        <MakeSheetDialog
          entityId={entityId}
          month={month}
          monthLabel={monthLabel}
          seenVersion={current}
          returnFocusTo={making.returnFocusTo}
          onClose={() => {
            setMaking(undefined);
          }}
          onDone={(made) => {
            setMaking(undefined);
            if (made.fileStored) toast.success(t('made', { version: made.sheet.version }));
            else toast.error(t('madeNoFile', { version: made.sheet.version }));
            router.push(salarySheetMonthHref(entityId, month));
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function Warnings({ warnings }: { warnings: SalarySheetWarningsDto }) {
  const t = useTranslations('hr.salarySheets.warnings');
  const lines: { key: string; text: string; refuses?: boolean }[] = [];
  if (warnings.payeesNotOnStaff.length > 0) {
    lines.push({
      key: 'payees',
      refuses: true,
      text: t('payeesNotOnStaff', {
        count: warnings.payeesNotOnStaff.length,
        names: warnings.payeesNotOnStaff.map((p) => p.name).join(', '),
      }),
    });
  }
  if (warnings.undecidedPeople > 0) {
    lines.push({ key: 'undecided', text: t('undecided', { count: warnings.undecidedPeople }) });
  }
  if (warnings.noShiftPeople > 0) {
    lines.push({ key: 'noShift', text: t('noShift', { count: warnings.noShiftPeople }) });
  }
  if (warnings.waitingRegularisations > 0) {
    lines.push({
      key: 'waiting',
      text: t('waitingCorrections', { count: warnings.waitingRegularisations }),
    });
  }
  if (lines.length === 0) return <p>{t('none')}</p>;
  return (
    <ul className="flex flex-col gap-2" aria-label={t('label')}>
      {lines.map((l) => (
        <li key={l.key} className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={l.refuses === true ? 'danger' : 'warning'}>
            {l.refuses === true ? t('refuses') : t('lookAt')}
          </StatusBadge>
          <span>{l.text}</span>
        </li>
      ))}
    </ul>
  );
}

function CheckSection({
  entityId,
  month,
  monthLabel,
  check,
  firstPage,
}: {
  entityId: number;
  month: string;
  monthLabel: string;
  check: SalarySheetCheckDto;
  firstPage: boolean;
}) {
  const t = useTranslations('hr.salarySheets');
  const columns: DataGridColumn<SalarySheetCheckLineDto>[] = [
    {
      id: 'name',
      header: t('columns.name'),
      primary: true,
      cell: (l) => (
        <span className="flex flex-col gap-1">
          <span>{l.name}</span>
          {l.office === null ? null : <span className="text-text-muted text-sm">{l.office}</span>}
          {l.joinedOn === null ? null : (
            <span className="text-text-muted text-sm">
              {t('joinedOn', { date: formatDate(l.joinedOn) })}
            </span>
          )}
          {l.leftOn === null ? null : (
            <span className="text-text-muted text-sm">
              {t('leftOn', { date: formatDate(l.leftOn) })}
            </span>
          )}
          {l.employed ? null : <span className="text-text-muted text-sm">{t('notEmployed')}</span>}
          {l.employed && !l.hasShift ? (
            <span className="text-text-muted text-sm">{t('noShiftSet')}</span>
          ) : null}
          {l.changed ? (
            <span>
              <StatusBadge tone="warning">
                {t('changedSince', { version: check.currentVersion })}
              </StatusBadge>
            </span>
          ) : null}
        </span>
      ),
    },
    ...DAY_COLUMNS.map((c): DataGridColumn<SalarySheetCheckLineDto> => ({
      id: c,
      header: t(`columns.${c}`),
      numeric: true,
      cell: (l) => dayCount(l[c]),
    })),
    {
      id: 'extraTime',
      header: t('columns.extraTime'),
      numeric: true,
      cell: (l) => hoursAndMinutes(l.extraMinutes),
    },
    {
      id: 'dayOffWorkedDays',
      header: t('columns.dayOffWorkedDays'),
      numeric: true,
      cell: (l) => dayCount(l.dayOffWorkedDays),
    },
    {
      id: 'incentiveAmount',
      header: t('columns.incentiveAmount'),
      numeric: true,
      cell: (l) => formatRupees(l.incentiveAmount),
    },
    {
      id: 'claimCount',
      header: t('columns.claimCount'),
      numeric: true,
      cell: (l) => formatCount(l.claimCount),
    },
    {
      id: 'reimbursedAmount',
      header: t('columns.reimbursedAmount'),
      numeric: true,
      cell: (l) => formatRupees(l.reimbursedAmount),
    },
  ];
  return (
    <section className="flex flex-col gap-4" aria-labelledby="salary-sheet-check">
      <h2 id="salary-sheet-check" className="text-lg font-semibold">
        {t('checkHeading', { month: monthLabel })}
      </h2>
      <Warnings warnings={check.warnings} />
      <p role="status" className="text-text-muted text-sm">
        {check.currentVersion === 0
          ? t('peopleCount', { count: check.peopleCount })
          : t('peopleChanged', {
              count: check.peopleCount,
              changed: check.changedCount,
              version: check.currentVersion,
            })}
      </p>
      <DataGrid
        caption={t('peopleCaption', { month: monthLabel })}
        columns={columns}
        rows={check.lines}
        rowKey={(l) => l.employeeId}
        empty={<EmptyState message={t('noPeople')} />}
      />
      <div className="flex flex-wrap gap-3">
        {firstPage ? null : (
          <Link
            className="text-accent-text hover:underline"
            href={salarySheetMonthHref(entityId, month, { check: true })}
          >
            {t('firstPage')}
          </Link>
        )}
        {check.nextCursor === null ? null : (
          <Link
            className="text-accent-text hover:underline"
            href={salarySheetMonthHref(entityId, month, { check: true, cursor: check.nextCursor })}
          >
            {t('nextPage')}
          </Link>
        )}
      </div>
    </section>
  );
}
