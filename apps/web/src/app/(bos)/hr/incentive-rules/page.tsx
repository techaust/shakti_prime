import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listIncentiveRules } from '../../../../actions/incentives';
import { IncentiveRulesScreen } from '../../../../components/hr/incentive-rules-screen';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { INCENTIVE_ROLE_KEYS } from '../../../../screens/contract-values';
import { firstFailure } from '../../../../screens/result';
import { istMonth, MONTH_KEYS } from '../../../../screens/stock-valuation';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('hr-incentive-rules'),
    (await getTranslations('incentives.rules'))('title'),
  );
}

/**
 * HR › Incentive rules (HR3, docs/03-roadmap-appendix/phase5.md §8.3): a company's rules per role
 * and measure with their slabs, every version newest first; HR publishes a version from a month and
 * stops a rule (`hr.incentive.manage`). No rule is set until the company's incentive policy is
 * given. `?company=` chooses the company.
 */
export default async function IncentiveRulesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const guard = screenAccess(navRequires('hr-incentive-rules'));
  const { principal, access, activeEntityId } = await guard;
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const t = await getTranslations('incentives.rules');
  const roles = await getTranslations('roles');
  const months = await getTranslations('stockValuation');
  const names = companyNames(access);
  const rules = await listIncentiveRules({ entityId });
  return (
    <Page title={t('title')} description={t('intro')}>
      {rules.ok ? (
        <IncentiveRulesScreen
          key={entityId}
          entityId={entityId}
          companies={principal.entityIds.map((id) => ({ id, name: names[id] ?? String(id) }))}
          rules={rules.data.rules}
          roleNames={Object.fromEntries(INCENTIVE_ROLE_KEYS.map((key) => [key, roles(key)]))}
          monthNames={MONTH_KEYS.map((key) => months(`months.${key}`))}
          currentMonth={istMonth(new Date())}
        />
      ) : (
        <FailureMessage failure={firstFailure(rules)} />
      )}
    </Page>
  );
}
