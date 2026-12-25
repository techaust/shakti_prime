import { hasGrant, type PrivacyRequestView } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { getPrivacyContact, listPrivacyRequests } from '../../../../actions/privacy';
import { FailedRead } from '../../../../components/integrations/failed-read';
import { GrievanceOfficer } from '../../../../components/privacy/grievance-officer';
import { LogCase, PrivacyCases } from '../../../../components/privacy/privacy-cases';
import { CompanyTabs, PrivacyViews } from '../../../../components/privacy/privacy-tabs';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { istToday } from '../../../../screens/ist';
import { privacyListHref } from '../../../../screens/privacy';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('admin-privacy'), (await getTranslations('privacy'))('title'));
}

/**
 * Settings › Privacy cases (DP1, docs/runs/phase7/dp1-privacy-rights.md): one company's privacy cases,
 * open or all, its grievance officer, and logging a case. The company is the one being viewed, or the one chosen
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
  const canWrite = hasGrant(principal.permissions, 'privacy.write', 'entity');
  const officer = contact.ok ? (
    <GrievanceOfficer
      key={entityId}
      entityId={entityId}
      company={names[entityId] ?? String(entityId)}
      contact={contact.data}
      canWrite={canWrite}
    />
  ) : (
    <FailedRead title={t('contact.failed')} failure={firstFailure(contact)} />
  );
  // No one named is what the notice's readers meet, so that is said before the cases.
  const missing = contact.ok && contact.data === null;
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      width="detail"
      tabs={
        <CompanyTabs
          companies={principal.entityIds.map((id) => ({ id, name: names[id] ?? String(id) }))}
          entityId={entityId}
          hrefOf={(id) => privacyListHref(id, view)}
        />
      }
      primary={canWrite ? <LogCase entityId={entityId} /> : undefined}
    >
      {missing ? officer : null}
      <PrivacyViews
        entityId={entityId}
        current={view}
        {...(page.ok ? { counts: page.data.counts } : {})}
      />
      {page.ok ? (
        <PrivacyCases
          key={`${String(entityId)}/${view}`}
          initial={page.data}
          entityId={entityId}
          view={view}
          today={istToday(new Date())}
        />
      ) : (
        <FailedRead failure={firstFailure(page)} />
      )}
      {missing ? null : officer}
    </Page>
  );
}
