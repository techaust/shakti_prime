import type { IncentiveRuleDto } from '@shakti/contracts';
import { incentiveMonthAt, incentiveRulesToRead } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listIncentiveRules } from '../../../../actions/incentives';
import {
  IncentiveRulesScreen,
  RuleTabs,
  type RulesOfRole,
} from '../../../../components/hr/incentive-rules-screen';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { DrawnFor } from '../../../../components/shell/drawn-for';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { INCENTIVE_ROLE_KEYS, TARGET_METRICS } from '../../../../screens/contract-values';
import { monthsToChoose } from '../../../../screens/incentive-rules';
import { firstFailure } from '../../../../screens/result';
import { ruleEffects } from '../../../../screens/rule-effects';
import { settingCompany } from '../../../../screens/setting-company';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('hr-incentive-rules'),
    (await getTranslations('incentives.rules'))('title'),
  );
}

/**
 * HR › Incentive rules (HR3, docs/03-roadmap-appendix/phase5.md §8.3): a company's rules by role
 * and by what is counted (`?company=`), the one each month goes by worked out here as the month's
 * close does it. HR publishes and stops them (`hr.incentive.manage`). No rule is set until the
 * company's incentive policy is given.
 */
export default async function IncentiveRulesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('hr-incentive-rules'));
  const { entityId, name, companies } = settingCompany(screen, (await searchParams).company);
  const company = { id: entityId, name };
  const [t, roleName, rules] = await Promise.all([
    getTranslations('incentives.rules'),
    getTranslations('roles'),
    listIncentiveRules({ entityId: company.id }),
  ]);
  const failure = firstFailure(rules);
  if (!rules.ok || failure !== undefined) {
    return (
      <Page
        title={t('title')}
        description={t('intro')}
        width="detail"
        tabs={<RuleTabs companies={companies} current={company.id} />}
      >
        {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      </Page>
    );
  }
  const month = incentiveMonthAt(new Date());
  const months = monthsToChoose(month);
  return (
    <DrawnFor>
      <IncentiveRulesScreen
        key={company.id}
        company={company}
        companies={companies}
        roles={rolesOf(rules.data.rules, month, roleName)}
        effects={ruleEffects(rules.data.rules, months)}
        months={months}
        opensTargets={navRequires('targets').some(({ key, scope }) => screen.can(key, scope))}
      />
    </DrawnFor>
  );
}

/** The rules under their roles, both in the order the product lists them. */
function rolesOf(
  rules: readonly IncentiveRuleDto[],
  month: string,
  nameOf: (role: (typeof INCENTIVE_ROLE_KEYS)[number]) => string,
): RulesOfRole[] {
  const standings = incentiveRulesToRead(rules, month);
  return INCENTIVE_ROLE_KEYS.flatMap((roleKey) => {
    const measures = TARGET_METRICS.flatMap((metric) =>
      standings.filter((s) => s.roleKey === roleKey && s.metric === metric),
    );
    return measures.length === 0 ? [] : [{ roleKey, name: nameOf(roleKey), measures }];
  });
}
