import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { loadLeadPage } from '../../../../../actions/leads-page';
import { LeadPageScreen } from '../../../../../components/leads/lead-page-screen';
import { PartFailure } from '../../../../../components/calling/signal';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { LEAD_PAGE_TABS } from '../../../../../screens/lead-page';
import { firstFailure } from '../../../../../screens/result';
import { isOneOf } from '../../../../../screens/customers';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface Params {
  entityId: string;
  opportunityId: string;
}

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('leads'), (await getTranslations('leadPage'))('pageTitle'));
}

/**
 * A lead's own page, for everyone who may see leads. A lead the person may not read, an archived
 * one and an address that names none all show the not-found screen, which never tells that a lead
 * is there. `?tab=` names the open part.
 */
export default async function LeadPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access } = await screenAccess(navRequires('leads'));
  const { entityId: rawEntityId, opportunityId } = await params;
  const { tab } = await searchParams;
  const entityId = Number(rawEntityId);
  if (
    !Number.isInteger(entityId) ||
    entityId < 1 ||
    entityId > 32_767 ||
    !UUID.test(opportunityId)
  ) {
    notFound();
  }
  const lead = await loadLeadPage({ entityId, opportunityId });
  if (!lead.ok && ['lead_missing', 'forbidden'].includes(lead.error)) notFound();
  if (lead.ok) {
    return (
      <DrawnFor>
        <LeadPageScreen
          // A fresh screen for each lead, so another one opens with its own state.
          key={lead.data.opportunityId}
          initial={lead.data}
          initialTab={typeof tab === 'string' && isOneOf(LEAD_PAGE_TABS, tab) ? tab : 'size'}
          company={companyNames(access)[lead.data.entityId] ?? ''}
        />
      </DrawnFor>
    );
  }
  const t = await getTranslations('leadPage');
  const nav = await getTranslations('nav');
  return (
    <Page title={t('pageTitle')} width="detail" back={{ href: '/leads', label: nav('leads') }}>
      <PartFailure failure={firstFailure(lead)} />
    </Page>
  );
}
