import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { getEmployee } from '../../../../../../actions/hr';
import { PersonForm } from '../../../../../../components/hr/employee-form';
import { readPersonChoices } from '../../../../../../components/hr/person-choices';
import { ReadFailed } from '../../../../../../components/screens/read-failed';
import { DrawnFor } from '../../../../../../components/shell/drawn-for';
import { Page } from '../../../../../../components/shell/page';
import { navRequires } from '../../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../../screens/access';
import { oneParam, recordId } from '../../../../../../screens/money-company';
import { firstFailure } from '../../../../../../screens/result';
import { personFormPlace, STAFF_HREF } from '../../../../../../screens/staff';

export const dynamic = 'force-dynamic';

const WRITES = { key: 'hr.employee.write', scope: 'all' } as const;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    [...navRequires('hr-people'), WRITES],
    (await getTranslations('staff.one'))('change'),
  );
}

/**
 * One person's details as a form (docs/runs/phase7/vs-people.md point 18), opened on the box the
 * reader came to fill in (`?for=shift`, `?for=manager`, or `?for=sign-in` with the one to link in
 * `?sign-in=`). The record of somebody who has left stays as it is.
 */
export default async function EditPersonPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await screenAccess([...navRequires('hr-people'), WRITES]);
  const id = recordId((await params).id);
  const [t, read, query] = await Promise.all([
    getTranslations('hr.staffForm'),
    getEmployee({ id }),
    searchParams,
  ]);
  if (read.ok ? !read.data.employee.active : read.error === 'employee_missing') notFound();
  const choices = read.ok ? await readPersonChoices(read.data.employee.entityId) : undefined;
  if (!read.ok || choices?.ok !== true) {
    const failure = firstFailure(read, ...(choices === undefined ? [] : [choices]));
    return (
      <Page
        title={read.ok ? t('editTitle', { name: read.data.employee.name }) : t('staff')}
        back={{ href: STAFF_HREF, label: t('staff') }}
        width="form"
      >
        {failure === undefined ? null : <ReadFailed title={t('choicesFailed')} failure={failure} />}
      </Page>
    );
  }
  const { employee, shift, managerName } = read.data;
  return (
    <DrawnFor>
      <PersonForm
        employee={employee}
        saved={{ shiftName: shift?.name ?? null, managerName }}
        companies={[]}
        first={employee.entityId}
        choices={choices.data}
        place={personFormPlace(query.for)}
        signIn={oneParam(query['sign-in'])}
      />
    </DrawnFor>
  );
}
