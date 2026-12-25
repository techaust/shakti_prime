import type { SalarySheetCheckDto, SalarySheetCheckLineDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import {
  checkSalarySheetMonth,
  listSalarySheetVersions,
  readSalarySheetElsewhere,
} from '../../../../../actions/salary-sheets';
import {
  AlsoElsewhere,
  LookFirst,
  MonthByPerson,
  SheetVersions,
} from '../../../../../components/hr/salary-sheet-month';
import { MakeFileAgain, MakeSheet } from '../../../../../components/hr/salary-sheet-questions';
import { GrowList } from '../../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { monthName } from '../../../../../screens/calendar-days';
import { readGrown, stepsParam } from '../../../../../screens/grown-list';
import { moneyCompany } from '../../../../../screens/money-company';
import { firstFailure } from '../../../../../screens/result';
import {
  salarySheetMonthHref,
  salarySheetMonthParam,
  salarySheetsHref,
  thingsToLookAt,
} from '../../../../../screens/salary-sheets';

export const dynamic = 'force-dynamic';

interface SalarySheetMonthProps {
  params: Promise<{ month: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: SalarySheetMonthProps): Promise<Metadata> {
  const month = salarySheetMonthParam((await params).month);
  return screenTitle(
    navRequires('hr-salary-sheets'),
    month === undefined ? (await getTranslations('salarySheet'))('title') : monthName(month),
  );
}

/**
 * A company's month of salary inputs for the CA (docs/runs/phase7/vs-people.md point 20, HR4): what
 * to look at first, by name, each with the button that settles it; the month person by person as it
 * would be made now, with who changed since the current version; and the versions with their files.
 * The sheet, or its next version, is made once the month is over in India.
 */
export default async function SalarySheetMonthPage({
  params,
  searchParams,
}: SalarySheetMonthProps) {
  const screen = await screenAccess(navRequires('hr-salary-sheets'));
  const month = salarySheetMonthParam((await params).month);
  if (month === undefined) notFound();
  const query = await searchParams;
  const { entityId, name, param } = moneyCompany(screen, query.company);
  const steps = stepsParam(query.show);
  const [t, versions, elsewhere, check] = await Promise.all([
    getTranslations('salarySheet'),
    listSalarySheetVersions({ entityId, month }),
    readSalarySheetElsewhere({ entityId, month }),
    readGrown<SalarySheetCheckLineDto, SalarySheetCheckDto & { items: SalarySheetCheckLineDto[] }>(
      steps,
      async ({ cursor }) => {
        const page = await checkSalarySheetMonth({ entityId, month, cursor: cursor ?? null });
        return page.ok ? { ok: true, data: { ...page.data, items: page.data.lines } } : page;
      },
    ),
  ]);
  const made = versions.ok ? versions.data.versions : [];
  const [current] = made;
  const versionsFailure = firstFailure(versions);
  const checkFailure = firstFailure(check);
  const now = check.ok ? check.data : undefined;
  const changed = current !== undefined && now !== undefined && now.changedCount > 0;
  const mainAction = current === undefined || changed;
  const make =
    versions.ok && now?.monthOver === true ? (
      <MakeSheet
        key={`${String(entityId)}/${month}`}
        entityId={entityId}
        month={month}
        seenVersion={current?.version ?? 0}
        figures={now.figures}
        takes={{
          people: now.peopleCount,
          ...now.totals,
          open: thingsToLookAt(now.warnings),
        }}
        main={mainAction}
      />
    ) : null;
  return (
    <Page
      title={monthName(month)}
      back={{ href: salarySheetsHref(param), label: t('title') }}
      badge={
        !versions.ok ? null : current === undefined ? (
          <StatusBadge tone="warning">{t('notMade')}</StatusBadge>
        ) : (
          <StatusBadge tone="success">{t('version', { version: current.version })}</StatusBadge>
        )
      }
      description={
        now === undefined
          ? t('lineAlone', { company: name })
          : t('line', { company: name, count: now.peopleCount })
      }
      primary={mainAction ? make : null}
      secondary={mainAction ? null : make}
    >
      {now?.monthOver === false ? (
        <WaitBand
          tone="others"
          title={t('runningTitle', { month: monthName(month) })}
          detail={t('runningNote')}
        />
      ) : null}
      {current?.fileStored === false ? (
        <WaitBand
          tone="failed"
          title={t('fileTitle', { version: current.version })}
          detail={t('fileNote')}
          action={
            <MakeFileAgain entityId={entityId} sheetId={current.id} version={current.version} />
          }
        />
      ) : null}
      {changed ? (
        <WaitBand
          tone="you"
          title={t('changedTitle', { count: now.changedCount, version: current.version })}
          detail={t('changedNote')}
        />
      ) : null}
      {checkFailure === undefined ? null : (
        <ReadFailed title={t('checkFailed')} failure={checkFailure} />
      )}
      {now === undefined ? null : (
        <>
          <LookFirst
            company={param}
            month={month}
            warnings={now.warnings}
            monthOver={now.monthOver}
            settles={{
              staff: screen.can('hr.employee.write', 'all'),
              attendance: screen.can('hr.attendance.manage', 'all'),
              leave: screen.can('hr.leave.approve', 'team'),
            }}
          />
          <Section title={t('byPerson')}>
            {elsewhere.ok ? <AlsoElsewhere {...elsewhere.data} /> : null}
            {now.items.length === 0 ? (
              <p className="text-text-muted">{t('nobody')}</p>
            ) : (
              <>
                <MonthByPerson
                  month={month}
                  check={{ lines: now.items, currentVersion: now.currentVersion }}
                  whole={now.nextCursor === null}
                />
                <GrowList
                  shown={now.items.length}
                  steps={steps}
                  more={now.nextCursor !== null}
                  href={salarySheetMonthHref(param, month, String(steps + 1))}
                />
              </>
            )}
          </Section>
        </>
      )}
      {versionsFailure === undefined ? null : (
        <ReadFailed title={t('failed')} failure={versionsFailure} />
      )}
      {versions.ok ? <SheetVersions entityId={entityId} month={month} versions={made} /> : null}
    </Page>
  );
}
