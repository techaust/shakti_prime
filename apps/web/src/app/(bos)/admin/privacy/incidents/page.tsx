import { hasGrant } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { getIncidentPhone, listPrivacyIncidents } from '../../../../../actions/privacy';
import { FailedRead } from '../../../../../components/integrations/failed-read';
import { LostPhoneBand } from '../../../../../components/privacy/lost-phone-band';
import {
  PrivacyIncidentsScreen,
  RecordIncident,
} from '../../../../../components/privacy/privacy-incidents-screen';
import { CompanyTabs, PrivacyViews } from '../../../../../components/privacy/privacy-tabs';
import { FailureMessage } from '../../../../../components/screens/failure';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam } from '../../../../../screens/customers';
import {
  privacyIncidentHref,
  privacyIncidentsHref,
  privacyListHref,
} from '../../../../../screens/privacy';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('admin-privacy'),
    (await getTranslations('privacy.incidents'))('title'),
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Admin › Privacy › Incidents (DP1): one company's privacy incidents, the latest found first.
 * `?phone=` (fu-phone-empty: from a phone being emptied, or the notice of one) opens the entry for
 * that phone with what is known of it, or goes to the entry when the company has made it already.
 */
export default async function PrivacyIncidentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, activeEntityId } = await screenAccess(navRequires('admin-privacy'));
  const { company, phone } = await searchParams;
  const asked = companyParam(company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const canWrite = hasGrant(principal.permissions, 'privacy.write', 'entity');
  const lost =
    canWrite && typeof phone === 'string' && UUID.test(phone)
      ? await getIncidentPhone({ phoneId: phone })
      : undefined;
  // The companies the phone's person works in, those with no entry yet first in line.
  const places = lost?.ok === true ? lost.data.companies : [];
  const waiting = places.filter((c) => c.incidentId === null);
  const place =
    asked === undefined ? (waiting[0] ?? places[0]) : places.find((c) => c.entityId === asked);
  if (place !== undefined && place.incidentId !== null) {
    redirect(privacyIncidentHref(place.entityId, place.incidentId));
  }
  const entityId = asked ?? place?.entityId ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const t = await getTranslations('privacy.incidents');
  const names = companyNames(access);
  const nameOf = (id: number) => names[id] ?? String(id);
  const lostPhone =
    lost?.ok === true && place !== undefined
      ? {
          phone: lost.data,
          companies: waiting.map((c) => ({ id: c.entityId, name: nameOf(c.entityId) })),
        }
      : undefined;
  const page = await listPrivacyIncidents({ entityId, limit: 50 });
  return (
    <Page
      back={{ href: privacyListHref(entityId), label: (await getTranslations('privacy'))('title') }}
      title={t('title')}
      description={t('intro')}
      width="detail"
      tabs={
        <CompanyTabs
          companies={principal.entityIds.map((id) => ({ id, name: nameOf(id) }))}
          entityId={entityId}
          hrefOf={privacyIncidentsHref}
        />
      }
      primary={
        canWrite ? (
          <RecordIncident
            key={`${String(entityId)} ${lostPhone?.phone.id ?? ''}`}
            entityId={entityId}
            lost={lostPhone}
          />
        ) : undefined
      }
    >
      {lost?.ok === false ? <FailureMessage failure={firstFailure(lost)} /> : null}
      {lostPhone === undefined ? null : (
        <LostPhoneBand phone={lostPhone.phone} companies={lostPhone.companies.map((c) => c.name)} />
      )}
      <PrivacyViews entityId={entityId} current="incidents" />
      {page.ok ? (
        <PrivacyIncidentsScreen key={entityId} initial={page.data} entityId={entityId} />
      ) : (
        <FailedRead failure={firstFailure(page)} />
      )}
    </Page>
  );
}
