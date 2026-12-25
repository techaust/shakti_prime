import { hasGrant } from '@shakti/contracts';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { targetsGrid } from '../../../actions/targets';
import { ReportOf } from '../../../components/reports/report-parts';
import { ViewLink } from '../../../components/reports/view-link';
import { DrawnFor } from '../../../components/shell/drawn-for';
import { Page } from '../../../components/shell/page';
import { ChangedLately } from '../../../components/targets/changed-lately';
import { NobodyHere } from '../../../components/targets/nobody-here';
import { targetBars } from '../../../components/targets/target-bars';
import { TargetChoices } from '../../../components/targets/target-choices';
import { targetDays } from '../../../components/targets/target-days';
import { TargetsGrid } from '../../../components/targets/targets-grid';
import { navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import { TARGET_PERIODS } from '../../../screens/contract-values';
import { companyParam } from '../../../screens/customers';
import type { Query } from '../../../screens/report-choices';
import { targetsAddress, targetsAsked, type TargetsChosen } from '../../../screens/target-address';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('targets'), (await getTranslations('targets'))('title'));
}

/**
 * Targets (docs/runs/phase7/vs-insight.md point 9, PRD TEL-06): the calls, qualified leads, orders
 * and kW each caller and team of one company is held to, as one grid. The address chooses the
 * company, how long a target runs, and this period or the next. A team lead sees and sets their own
 * team's; the General Manager and an Executive the company's.
 */
export default async function TargetsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const { principal, access, activeEntityId } = await screenAccess(navRequires('targets'));
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const t = await getTranslations('targets');
  const names = companyNames(access);
  // What the person holds in this company, which is what its grid is read with.
  const here = access.entities.find((e) => e.entityId === entityId)?.grants ?? [];
  const { period, which } = targetsAsked(query);
  const several = principal.entityIds.length > 1;
  const chosen: TargetsChosen = { company: several ? String(entityId) : '', period, which };
  const companies = several
    ? principal.entityIds.map((id) => ({ value: String(id), label: names[id] ?? String(id) }))
    : [];
  const tabs = (
    <PageTabs label={t('lengths.label')}>
      {TARGET_PERIODS.map((length) => (
        <PageTab key={length} current={length === period} asChild>
          <ViewLink
            href={targetsAddress({ ...chosen, period: length })}
            offline={t('choices.offline')}
          >
            {t(`lengths.${length}`)}
          </ViewLink>
        </PageTab>
      ))}
    </PageTabs>
  );
  const answer = await targetsGrid({ entityId, period, which, historyLimit: 10 });
  if (!answer.ok) {
    return (
      <Page title={t('title')} description={names[entityId] ?? ''} tabs={tabs}>
        <TargetChoices chosen={chosen} companies={companies} />
        <ReportOf answer={answer} title={t('failed')}>
          {() => null}
        </ReportOf>
      </Page>
    );
  }
  return (
    <DrawnFor>
      <TargetsGrid
        // Another company or period is another grid, with nothing typed in it.
        key={`${String(entityId)}/${period}/${answer.data.startsOn}`}
        data={answer.data}
        chosen={chosen}
        companies={companies}
        days={await targetDays(answer.data, names[entityId] ?? '')}
        tabs={tabs}
        bars={await targetBars(answer.data)}
        nobody={
          <NobodyHere
            why={
              hasGrant(here, 'admin.users.write', 'all')
                ? 'make_team'
                : hasGrant(here, 'sales.targets.write', 'entity')
                  ? 'ask_executive'
                  : 'not_in_team'
            }
          />
        }
        changedLately={<ChangedLately history={answer.data.history} />}
      />
    </DrawnFor>
  );
}
