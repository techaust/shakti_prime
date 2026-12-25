import { hasGrant } from '@shakti/contracts';
import { UPLOAD_LIMITS } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { loadAccount360 } from '../../../../actions/crm';
import { listAccountDuplicates } from '../../../../actions/duplicates';
import { accountProjects } from '../../../../actions/projects';
import { listAccountLoans } from '../../../../actions/loans';
import { AccountScreen } from '../../../../components/customers/account-screen';
import { ErasureWaitsLine } from '../../../../components/privacy/erasure-waits-line';
import { AccountProjects } from '../../../../components/projects/account-projects';
import { FailureMessage } from '../../../../components/screens/failure';
import { DrawnFor } from '../../../../components/shell/drawn-for';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** The limits of proof of consent, for the uploader to check before it sends a byte. */
function proofLimit() {
  const found = UPLOAD_LIMITS.consent_evidence;
  if (found === undefined) throw new Error('no upload limits for consent_evidence');
  return { contentTypes: [...found.contentTypes], maxBytes: found.maxBytes };
}

/** J3: the limits of a customer document, for the uploader of the Documents section. */
function documentLimit() {
  const found = UPLOAD_LIMITS.customer_document;
  if (found === undefined) throw new Error('no upload limits for customer_document');
  return { contentTypes: [...found.contentTypes], maxBytes: found.maxBytes };
}

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('customers'), (await getTranslations('customers'))('title'));
}

/**
 * Account 360 (CRM-07): one customer as a company of the request deals with them. A customer the
 * caller may not read, or an address that names none, shows the not-found screen.
 */
export default async function AccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ accountId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access, can, principal } = await screenAccess(navRequires('customers'));
  const [{ accountId }, query] = await Promise.all([params, searchParams]);
  if (!UUID.test(accountId)) notFound();
  const entityId = companyParam(query.company);
  const view = await loadAccount360({
    accountId,
    ...(entityId === undefined ? {} : { entityId }),
  });
  if (!view.ok && view.error === 'account_missing') notFound();
  // The duplicate cards of the company shown (CRM-03); a page without them still shows the rest.
  const [duplicates, loans] = view.ok
    ? await Promise.all([
        listAccountDuplicates({ entityId: view.data.entityId, accountId }),
        // J2: its loans in the company shown; a page without them still shows the rest.
        listAccountLoans({ entityId: view.data.entityId, accountId }),
      ])
    : [undefined, undefined];
  // J1: the customer's projects in that company, for a caller who reads projects.
  const projects =
    view.ok && hasGrant(principal.permissions, 'projects.read', 'own')
      ? await accountProjects({ entityId: view.data.entityId, accountId })
      : undefined;
  const t = await getTranslations('customers');
  return view.ok ? (
    <DrawnFor>
      <AccountScreen
        initial={view.data}
        notice={view.data.erasureWaits ? <ErasureWaitsLine /> : undefined}
        companies={companyNames(access)}
        {...(view.data.canEdit ? { proofLimit: proofLimit() } : {})}
        {...(can('documents.read', 'own') ? { documentLimit: documentLimit() } : {})}
        duplicates={duplicates?.ok === true ? duplicates.data : undefined}
        canRaiseClaim={hasGrant(principal.permissions, 'inventory.warranty.write', 'entity')}
        projects={projects?.ok === true ? <AccountProjects projects={projects.data} /> : undefined}
        loans={loans?.ok === true ? loans.data : undefined}
      />
    </DrawnFor>
  ) : (
    <Page title={t('title')}>
      <FailureMessage failure={firstFailure(view)} />
    </Page>
  );
}
