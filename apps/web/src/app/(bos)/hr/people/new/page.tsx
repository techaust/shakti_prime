import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PersonForm } from '../../../../../components/hr/employee-form';
import { readPersonChoices } from '../../../../../components/hr/person-choices';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { moneyCompany, oneParam } from '../../../../../screens/money-company';
import { firstFailure } from '../../../../../screens/result';
import { STAFF_HREF } from '../../../../../screens/staff';
import { requestCompanies } from '../../companies';

export const dynamic = 'force-dynamic';

const WRITES = { key: 'hr.employee.write', scope: 'all' } as const;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    [...navRequires('hr-people'), WRITES],
    (await getTranslations('hr.staffForm'))('addTitle'),
  );
}

/**
 * Somebody new on the staff of `?company=`, as a page of its own (docs/runs/phase7/vs-people.md
 * point 18), with the sign-in the reader came to link chosen (`?sign-in=`).
 */
export default async function NewPersonPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess([...navRequires('hr-people'), WRITES]);
  const query = await searchParams;
  const { entityId } = moneyCompany(screen, query.company);
  const [t, choices] = await Promise.all([
    getTranslations('hr.staffForm'),
    readPersonChoices(entityId),
  ]);
  if (!choices.ok) {
    const failure = firstFailure(choices);
    return (
      <Page title={t('addTitle')} back={{ href: STAFF_HREF, label: t('staff') }} width="form">
        {failure === undefined ? null : <ReadFailed title={t('choicesFailed')} failure={failure} />}
      </Page>
    );
  }
  return (
    <DrawnFor>
      <PersonForm
        companies={requestCompanies(screen.principal, screen.access)}
        first={entityId}
        choices={choices.data}
        signIn={oneParam(query['sign-in'])}
      />
    </DrawnFor>
  );
}
