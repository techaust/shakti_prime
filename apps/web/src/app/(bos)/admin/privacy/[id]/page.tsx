import { hasGrant } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import {
  getPrivacyRequest,
  listPrivacyItems,
  listPrivacyLeftOut,
} from '../../../../../actions/privacy';
import { CaseFacts } from '../../../../../components/privacy/case-facts';
import {
  ErasureAfter,
  ErasureBefore,
  ErasureWaits,
} from '../../../../../components/privacy/erasure-told';
import { CopyLeftOut } from '../../../../../components/privacy/left-out';
import { PrivacyCaseScreen } from '../../../../../components/privacy/privacy-case-screen';
import { FailureMessage } from '../../../../../components/screens/failure';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam } from '../../../../../screens/customers';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('admin-privacy'), (await getTranslations('privacy'))('title'));
}

/**
 * A privacy case's page (DP1). `?company=` names the case's company; a case the caller may not
 * read shows the not-found screen.
 */
export default async function PrivacyCasePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, activeEntityId } = await screenAccess(navRequires('admin-privacy'));
  const { id } = await params;
  const query = await searchParams;
  const asked = companyParam(query.company);
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined || !principal.entityIds.includes(entityId) || !UUID.test(id)) {
    notFound();
  }
  const request = await getPrivacyRequest({ entityId, requestId: id });
  if (!request.ok && request.error === 'privacy_request_missing') notFound();
  if (!request.ok) {
    const t = await getTranslations('privacy');
    return (
      <Page title={t('title')} width="detail">
        <FailureMessage failure={firstFailure(request)} />
      </Page>
    );
  }
  const { data } = request;
  const canWrite = hasGrant(principal.permissions, 'privacy.write', 'entity');
  // Before the erasure, and again while something waits for an order: then of what came since.
  const chooses =
    canWrite &&
    data.kind === 'erasure' &&
    data.state === 'in_progress' &&
    (data.erasedAt === null || (data.erasure?.waiting.length ?? 0) > 0);
  const read = chooses
    ? await listPrivacyItems({ entityId, requestId: id, theirs: query.theirs === 'all' })
    : undefined;
  // Undefined when it could not be read: the page then says so and erases nothing.
  const before = read?.ok === true ? read.data : undefined;
  const copied =
    canWrite && data.kind === 'access' && data.subject.kind !== 'employee'
      ? await listPrivacyLeftOut({ entityId, requestId: id })
      : undefined;
  const companies = companyNames(access);
  return (
    <PrivacyCaseScreen
      request={data}
      facts={<CaseFacts request={data} />}
      before={before}
      waits={<ErasureWaits request={data} before={before} companies={companies} />}
      told={
        copied !== undefined ? (
          copied.ok ? (
            <CopyLeftOut request={data} items={copied.data.items} companies={companies} />
          ) : (
            <FailureMessage failure={firstFailure(copied)} />
          )
        ) : data.erasure !== null ? (
          <ErasureAfter request={data} />
        ) : before !== undefined ? (
          <ErasureBefore request={data} before={before} companies={companies} />
        ) : null
      }
      companies={companies}
      canWrite={canWrite}
    />
  );
}
