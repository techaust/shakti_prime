import { hasGrant } from '@shakti/contracts';
import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import {
  getPrivacyRequest,
  listPrivacyItems,
  listPrivacyLeftOut,
} from '../../../../../actions/privacy';
import { CaseFacts } from '../../../../../components/privacy/case-facts';
import { CopyChats } from '../../../../../components/privacy/copy-chats';
import {
  ErasureAfter,
  ErasureBefore,
  ErasureWaits,
} from '../../../../../components/privacy/erasure-told';
import { PrivacyCaseScreen } from '../../../../../components/privacy/privacy-case-screen';
import { FailedRead } from '../../../../../components/integrations/failed-read';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam } from '../../../../../screens/customers';
import { istToday } from '../../../../../screens/ist';
import { privacyListHref } from '../../../../../screens/privacy';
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
      <Page
        title={t('title')}
        back={{ href: privacyListHref(entityId), label: t('back') }}
        width="detail"
      >
        <FailedRead failure={firstFailure(request)} />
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
  const leftOut =
    canWrite &&
    data.kind === 'access' &&
    data.subject.kind !== 'employee' &&
    (data.state === 'in_progress' || data.state === 'answered')
      ? await listPrivacyLeftOut({ entityId, requestId: id })
      : undefined;
  const companies = companyNames(access);
  return (
    <DrawnFor>
      <PrivacyCaseScreen
        request={data}
        facts={<CaseFacts request={data} />}
        before={before}
        waits={<ErasureWaits request={data} before={before} companies={companies} />}
        told={
          leftOut !== undefined ? (
            leftOut.ok ? (
              <CopyChats request={data} chats={leftOut.data.chats} companies={companies} />
            ) : (
              <FailedRead failure={firstFailure(leftOut)} />
            )
          ) : data.erasure !== null ? (
            <ErasureAfter request={data} askDays={WORKSHOP_DEFAULTS.retention.askDays} />
          ) : before !== undefined ? (
            <ErasureBefore request={data} before={before} companies={companies} />
          ) : null
        }
        companies={companies}
        askDays={WORKSHOP_DEFAULTS.retention.askDays}
        canWrite={canWrite}
        today={istToday(new Date())}
      />
    </DrawnFor>
  );
}
