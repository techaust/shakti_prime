import { hasGrant } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { getPrivacyIncident } from '../../../../../../actions/privacy';
import { PrivacyIncidentScreen } from '../../../../../../components/privacy/privacy-incident-screen';
import { FailedRead } from '../../../../../../components/integrations/failed-read';
import { DrawnFor } from '../../../../../../components/shell/drawn-for';
import { Page } from '../../../../../../components/shell/page';
import { navRequires } from '../../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../../screens/access';
import { companyParam } from '../../../../../../screens/customers';
import { privacyIncidentsHref } from '../../../../../../screens/privacy';
import { firstFailure } from '../../../../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('admin-privacy'),
    (await getTranslations('privacy.incidents'))('title'),
  );
}

/** One privacy incident's page (DP1). `?company=` names its company. */
export default async function PrivacyIncidentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, activeEntityId } = await screenAccess(navRequires('admin-privacy'));
  const { id } = await params;
  const asked = companyParam((await searchParams).company);
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined || !principal.entityIds.includes(entityId) || !UUID.test(id)) {
    notFound();
  }
  const incident = await getPrivacyIncident({ entityId, incidentId: id });
  if (!incident.ok && incident.error === 'privacy_incident_missing') notFound();
  if (!incident.ok) {
    const t = await getTranslations('privacy.incidents');
    return (
      <Page
        title={t('title')}
        back={{ href: privacyIncidentsHref(entityId), label: t('back') }}
        width="detail"
      >
        <FailedRead failure={firstFailure(incident)} />
      </Page>
    );
  }
  return (
    <DrawnFor>
      <PrivacyIncidentScreen
        incident={incident.data}
        company={companyNames(access)[entityId] ?? ''}
        canWrite={hasGrant(principal.permissions, 'privacy.write', 'entity')}
      />
    </DrawnFor>
  );
}
