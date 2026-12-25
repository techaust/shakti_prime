import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { readReturnSource } from '../../../../../actions/returns';
import { SourceClosed, SourceFinder } from '../../../../../components/returns/source-finder';
import { SourceForm } from '../../../../../components/returns/source-form';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam } from '../../../../../screens/customers';
import { firstFailure } from '../../../../../screens/result';
import { LEFTOVERS_LOG_PATH } from '../../../../../screens/returns';
import { sourceCompanies } from '../../returns/companies';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-surplus'),
    (await getTranslations('returns'))('find.logTitle'),
  );
}

/**
 * Log leftovers (docs/03-roadmap-appendix/phase3.md §9.1): the last deliveries to choose from, then
 * what the job of the one chosen did not use (`?dispatch=`, in the company of `?company=`), for a
 * holder of `inventory.stock.adjust` there.
 */
export default async function LogLeftoversPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('inventory-surplus'));
  const query = await searchParams;
  const id = query.dispatch;
  const companies = sourceCompanies('leftovers', principal, access.entities);
  if (id === undefined) {
    return (
      <SourceFinder
        purpose="leftovers"
        query={query}
        companies={companies}
        inAll={principal.entityIds.every((each) => each in companies)}
        both={false}
      />
    );
  }
  const entityId = companyParam(query.company);
  if (
    entityId === undefined ||
    !(entityId in companies) ||
    typeof id !== 'string' ||
    !UUID.test(id)
  ) {
    notFound();
  }
  const result = await readReturnSource({ entityId, kind: 'customer', dispatchId: id });
  const t = await getTranslations('returns');
  const back = { href: LEFTOVERS_LOG_PATH, label: t('form.anotherDelivery') };
  if (!result.ok) {
    if (result.error === 'dispatch_missing') notFound();
    return (
      <Page width="form" title={t('find.logTitle')} back={back}>
        <ReadFailed
          title={t('form.failed')}
          failure={firstFailure(result) ?? { error: 'internal', attempt: 0 }}
        />
      </Page>
    );
  }
  const source = result.data;
  if (!source.open) {
    return (
      <SourceClosed
        title={t('form.heading.leftovers', { number: source.sourceNo })}
        message={t('form.closed.leftovers')}
        back={back}
      />
    );
  }
  return (
    <DrawnFor>
      <SourceForm source={source} purpose="leftovers" back={back} />
    </DrawnFor>
  );
}
