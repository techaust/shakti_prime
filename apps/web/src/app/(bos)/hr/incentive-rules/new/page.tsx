import { incentiveMonthAt } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { listIncentiveRules } from '../../../../../actions/incentives';
import { IncentiveRuleForm } from '../../../../../components/hr/incentive-rule-form';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { INCENTIVE_ROLE_KEYS } from '../../../../../screens/contract-values';
import { monthsToChoose, rulesHref } from '../../../../../screens/incentive-rules';
import { firstFailure } from '../../../../../screens/result';
import { newestVersions, ruleEffects } from '../../../../../screens/rule-effects';
import { settingCompany } from '../../../../../screens/setting-company';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('hr-incentive-rules'),
    (await getTranslations('incentives.rules'))('form.title'),
  );
}

/**
 * HR › Incentive rules › New rule (HR3, docs/03-roadmap-appendix/phase5.md §8.3): a new version of
 * a company's rule (`?company=`), with the values of one there is when the address names it
 * (`?from=`); a version that is not in the company's list is as none.
 */
export default async function NewIncentiveRulePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('hr-incentive-rules'));
  const query = await searchParams;
  const { entityId, name } = settingCompany(screen, query.company);
  const company = { id: entityId, name };
  const [t, roleName, list] = await Promise.all([
    getTranslations('incentives.rules'),
    getTranslations('roles'),
    listIncentiveRules({ entityId: company.id }),
  ]);
  const failure = firstFailure(list);
  if (!list.ok || failure !== undefined) {
    return (
      <Page
        title={t('form.title')}
        back={{ href: rulesHref(company.id), label: t('title') }}
        width="form"
        tabs={<></>}
      >
        {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      </Page>
    );
  }
  const { rules } = list.data;
  const months = monthsToChoose(incentiveMonthAt(new Date()));
  return (
    <DrawnFor>
      <IncentiveRuleForm
        company={company}
        from={rules.find((rule) => rule.id === query.from && !rule.archived)}
        roleNames={Object.fromEntries(INCENTIVE_ROLE_KEYS.map((key) => [key, roleName(key)]))}
        effects={ruleEffects(rules, months)}
        newest={newestVersions(rules)}
        months={months}
      />
    </DrawnFor>
  );
}
