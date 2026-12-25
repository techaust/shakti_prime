import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { loadDuplicatePair } from '../../../../../actions/duplicates';
import { PairScreen } from '../../../../../components/duplicates/pair-screen';
import { FailureMessage } from '../../../../../components/screens/failure';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam } from '../../../../../screens/customers';
import { PAIRS_HREF } from '../../../../../screens/pairs';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('duplicates'), (await getTranslations('pairs'))('titleCustomer'));
}

/**
 * One pair that may be one record, for whoever may join them. A pair the person does not see gives
 * way to the list, and an address that names none shows the not-found screen.
 */
export default async function PairPage({
  params,
}: {
  params: Promise<{ entityId: string; candidateId: string }>;
}) {
  const { access, principal } = await screenAccess(navRequires('duplicates'));
  const { entityId: rawEntityId, candidateId } = await params;
  const entityId = companyParam(rawEntityId);
  if (entityId === undefined || !UUID.test(candidateId)) notFound();
  const pair = await loadDuplicatePair({ entityId, candidateId });
  // Not one of the company chosen now, or not theirs to see: the pairs that are stand in the list.
  if (!pair.ok && ['duplicate_missing', 'forbidden'].includes(pair.error)) redirect(PAIRS_HREF);
  if (pair.ok) {
    return (
      <DrawnFor>
        <PairScreen
          // Each pair is a fresh screen, so the choice of one never stands on the next.
          key={pair.data.pair.id}
          initial={pair.data}
          companies={companyNames(access)}
          maySwitch={access.entities.length > principal.entityIds.length}
        />
      </DrawnFor>
    );
  }
  const t = await getTranslations('pairs');
  return (
    <Page title={t('titleCustomer')} back={{ href: PAIRS_HREF, label: t('back') }}>
      <FailureMessage failure={firstFailure(pair)} />
    </Page>
  );
}
