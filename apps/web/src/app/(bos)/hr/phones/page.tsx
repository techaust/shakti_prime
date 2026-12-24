import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listPhonePeople } from '../../../../actions/field';
import { PhonesScreen } from '../../../../components/hr/phones-screen';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { PageMessages } from '../../../../i18n/client-messages';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('hr-phones'), (await getTranslations('hr.phones'))('title'));
}

/**
 * People › Phones (fu-phone-empty, docs/07-security.md §2, Mobile): the people who have signed in to
 * Shakti Field and their phones, for whoever may sign one out: the Executives, and a General Manager
 * or a Project Manager for the people of their own companies. It shows nothing else of a person's
 * account, which stays with Team members.
 */
export default async function PhonesPage() {
  const { principal, access } = await screenAccess(navRequires('hr-phones'));
  const t = await getTranslations('hr.phones');
  const first = await listPhonePeople({ limit: 50 });
  return (
    <Page title={t('title')} description={t('intro')}>
      {first.ok ? (
        <PageMessages page="/hr/phones">
          <PhonesScreen
            initialPage={first.data}
            companyNames={companyNames(access)}
            showCompanies={principal.entityIds.length > 1}
          />
        </PageMessages>
      ) : (
        <FailureMessage failure={firstFailure(first)} />
      )}
    </Page>
  );
}
