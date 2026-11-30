import { AgeingKindSchema, hasGrant } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { readAgeing } from '../../../../actions/collections';
import { AgeingScreen } from '../../../../components/finance/ageing-screen';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('finance-ageing'),
    (await getTranslations('collections.ageing'))('title'),
  );
}

/**
 * Finance › Payments due by age (`finance.read`, docs/03-roadmap-appendix/phase5.md §7.2): one
 * company's outstanding today, per customer and dealer, bucketed by days past the due date.
 * `?company=` and `?kind=` (`all`, `customer`, `dealer`) choose what is shown; the download needs
 * `reports.export` too.
 */
export default async function AgeingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, activeEntityId } = await screenAccess(navRequires('finance-ageing'));
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const kind = AgeingKindSchema.safeParse(query.kind);
  const t = await getTranslations('collections.ageing');
  const names = companyNames(access);
  const ageing = await readAgeing({ entityId, kind: kind.success ? kind.data : 'all' });
  return (
    <Page title={t('title')} description={t('intro')}>
      {ageing.ok ? (
        <AgeingScreen
          key={`${String(entityId)}/${ageing.data.kind}`}
          ageing={ageing.data}
          companies={Object.fromEntries(
            principal.entityIds.map((id) => [id, names[id] ?? String(id)]),
          )}
          canExport={hasGrant(principal.permissions, 'reports.export', 'team')}
        />
      ) : (
        <FailureMessage failure={firstFailure(ageing)} />
      )}
    </Page>
  );
}
