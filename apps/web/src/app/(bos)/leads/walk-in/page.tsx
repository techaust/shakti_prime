import { EmptyState } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { leadFormOptions } from '../../../../actions/crm';
import { NewLeadForm } from '../../../../components/leads/new-lead-form';
import { FailureLater } from '../../../../components/screens/failure-later';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { leadFormCompanies } from '../companies';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('leads-walk-in'),
    (await getTranslations('leadNew'))('titleCounter'),
  );
}

/**
 * New lead at the counter (docs/03-roadmap-appendix/phase1.md §6.6, CRM-01): the one New lead form,
 * whose lead carries the walk-in source and which stays open for the next customer.
 */
export default async function WalkInPage() {
  const { principal, access } = await screenAccess(navRequires('leads-walk-in'));
  const t = await getTranslations('leadNew');
  const nav = await getTranslations('nav');
  const companies = leadFormCompanies(access.entities, principal.entityIds);
  const options = await leadFormOptions();
  return (
    <Page
      title={t('titleCounter')}
      description={t('introCounter')}
      back={{ href: '/leads', label: nav('leads') }}
      width="form"
      tabs={<></>}
    >
      {!options.ok ? (
        <FailureLater failure={firstFailure(options)} />
      ) : companies.length === 0 ? (
        <EmptyState message={t('noCompany')} />
      ) : (
        // Open gap: the consent wording and its version come from the client (workshop LAW-1).
        // Until they exist no consent is recorded at the counter, and service calls from the
        // 160-series numbers, which need a recorded consent, cannot be made to these leads.
        <NewLeadForm
          counter
          companies={companies}
          pipelines={options.data.pipelines}
          consent={undefined}
          cancelHref="/leads"
        />
      )}
    </Page>
  );
}
