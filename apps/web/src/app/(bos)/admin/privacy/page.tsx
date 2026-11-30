import { hasGrant, type PrivacyRequestView } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { getPrivacyContact, listPrivacyRequests } from '../../../../actions/privacy';
import { PrivacyRegisterScreen } from '../../../../components/privacy/privacy-register-screen';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('admin-privacy'), (await getTranslations('privacy'))('title'));
}

/**
 * Admin › Privacy (DP1, docs/runs/phase7/dp1-privacy-rights.md): one company's privacy cases,
 * open or all, and its grievance contact. The company is the one being viewed, or the one chosen
 * with `?company=`; `?view=all` shows every case.
 */
export default async function PrivacyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, activeEntityId } = await screenAccess(navRequires('admin-privacy'));
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const view: PrivacyRequestView = query.view === 'all' ? 'all' : 'open';
  const t = await getTranslations('privacy');
  const names = companyNames(access);
  const [page, contact] = await Promise.all([
    listPrivacyRequests({ entityId, view, limit: 50 }),
    getPrivacyContact({ entityId }),
  ]);
  return (
    <Page title={t('title')} description={t('intro')}>
      {page.ok && contact.ok ? (
        <PrivacyRegisterScreen
          key={`${String(entityId)}/${view}`}
          initial={page.data}
          entityId={entityId}
          view={view}
          contact={contact.data}
          canWrite={hasGrant(principal.permissions, 'privacy.write', 'entity')}
          companies={Object.fromEntries(
            principal.entityIds.map((id) => [id, names[id] ?? String(id)]),
          )}
        />
      ) : (
        <FailureMessage failure={firstFailure(page.ok ? contact : page)} />
      )}
    </Page>
  );
}
