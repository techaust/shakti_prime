import type { EmployeeDto } from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getEmployee, readPersonFigures } from '../../../../../actions/hr';
import {
  LeaveAsked,
  LeaveChanges,
  PersonDetails,
  PersonFigures,
  PersonMissing,
} from '../../../../../components/hr/person';
import { PersonMore } from '../../../../../components/hr/person-more';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import {
  companyNames,
  screenAccess,
  screenTitle,
  type ScreenAccess,
} from '../../../../../screens/access';
import { istDate, teamAttendanceHref } from '../../../../../screens/attendance';
import { formatDate } from '../../../../../screens/format';
import { incentivesHref } from '../../../../../screens/incentives';
import { recordId } from '../../../../../screens/money-company';
import { MY_LEAVE_HREF, myAttendanceHref, myIncentivesHref } from '../../../../../screens/my-work';
import { firstFailure } from '../../../../../screens/result';
import { editPersonHref, STAFF_HREF } from '../../../../../screens/staff';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('my-leave'), (await getTranslations('staff.one'))('title'));
}

/**
 * One person of the staff (docs/runs/phase7/vs-people.md point 18): what is missing, the month at
 * work, the leave left and the incentives earned, the leave asked for and their details. Everyone
 * may open their own, as My leave links it; a team lead the people they manage; anyone else gets
 * the not-found screen, since row security hides the record. What a reader may not have is in no
 * answer, and so in no part of the page.
 */
export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const screen = await screenAccess(navRequires('my-leave'));
  const id = recordId((await params).id);
  const [t, words, read, figures] = await Promise.all([
    getTranslations('staff.one'),
    getTranslations('staff'),
    getEmployee({ id }),
    readPersonFigures({ employeeId: id }),
  ]);
  const back = screen.can('hr.leave.approve', 'team')
    ? { href: STAFF_HREF, label: words('title') }
    : { href: MY_LEAVE_HREF, label: t('back') };
  if (!read.ok) {
    if (read.error === 'employee_missing') notFound();
    return (
      <Page title={t('title')} back={back} width="detail">
        <ReadFailed
          title={t('failed')}
          failure={{ error: read.error, reference: read.reference, attempt: 0 }}
        />
      </Page>
    );
  }
  const { employee, balances, leaveTypes, movements, movementCount } = read.data;
  const edits = screen.can('hr.employee.write', 'all') && employee.active;
  const company = companyNames(screen.access)[employee.entityId] ?? '';
  const shown = figures.ok ? figures.data : {};
  const figuresFailure = firstFailure(figures);

  return (
    <Page
      width="detail"
      back={back}
      title={employee.name}
      badge={
        employee.active ? null : (
          <StatusBadge tone="neutral">
            {t('leftOn', { date: formatDate(employee.leftOn ?? employee.joinedOn) })}
          </StatusBadge>
        )
      }
      description={t(employee.joinedOn > istDate(new Date().toISOString()) ? 'lineJoins' : 'line', {
        company,
        date: formatDate(employee.joinedOn),
      })}
      secondary={
        edits ? (
          <Button asChild variant="secondary">
            <Link href={editPersonHref(id)}>{t('change')}</Link>
          </Button>
        ) : null
      }
      more={
        edits ? (
          <PersonMore
            employeeId={id}
            name={employee.name}
            balances={balances}
            leaveTypes={leaveTypes}
            signInHref={
              employee.userId !== null && screen.can('admin.users.write', 'all')
                ? `/admin/users?person=${employee.userId}`
                : undefined
            }
          />
        ) : null
      }
    >
      {shown.missing === undefined ? null : (
        <PersonMissing sheet={read.data} missing={shown.missing} />
      )}
      {figuresFailure === undefined ? null : (
        <ReadFailed title={t('figuresFailed')} failure={figuresFailure} />
      )}
      <PersonFigures
        balances={balances}
        attendance={shown.attendance}
        incentives={shown.incentives}
        hrefs={figureHrefs(screen, employee, shown)}
      />
      <div className="grid min-w-0 items-start gap-x-9 gap-y-7 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-7 lg:col-span-2">
          <LeaveAsked sheet={read.data} />
          <LeaveChanges movements={movements} movementCount={movementCount} />
        </div>
        <PersonDetails sheet={read.data} company={company} />
      </div>
    </Page>
  );
}

/** Where each figure comes from: the person's own pages for themselves, else the reader's lists. */
function figureHrefs(
  { principal, can }: ScreenAccess,
  { userId, entityId }: EmployeeDto,
  figures: { incentives?: { month: string } | null | undefined },
): { attendance: Route; incentives: Route | undefined } {
  const company = String(entityId);
  const month = figures.incentives?.month;
  if (userId === principal.id) {
    return {
      attendance: myAttendanceHref(undefined, company),
      incentives: month === undefined ? undefined : myIncentivesHref(month, company),
    };
  }
  const readsAll = can('hr.incentive.read', 'all') || can('hr.incentive.manage', 'all');
  return {
    attendance: teamAttendanceHref({ view: 'month', company }),
    incentives:
      month === undefined || userId === null || !readsAll
        ? undefined
        : incentivesHref({ company, month, payee: { kind: 'person', id: userId } }),
  };
}
