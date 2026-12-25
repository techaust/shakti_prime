import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import {
  listCodedReferralPartners,
  listCommissionRules,
  listReferralPartners,
} from '../../../../actions/crm-settings';
import { CommissionScreen } from '../../../../components/pipelines/commission-screen';
import { PartnersScreen } from '../../../../components/pipelines/partners-screen';
import { ReadFailed } from '../../../../components/settings-work/read-failed';
import { SettingTabs } from '../../../../components/settings-work/setting-tabs';
import { SharedNote } from '../../../../components/settings-work/shared-note';
import { DrawnFor } from '../../../../components/shell/drawn-for';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { canChooseAllCompanies, screenAccess, screenTitle } from '../../../../screens/access';
import { firstFailure } from '../../../../screens/result';
import { oneParam, settingHref } from '../../../../screens/setting-address';
import { companiesInView } from '../../../../screens/setting-company';

export const dynamic = 'force-dynamic';

const PATH = '/settings/referrals';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-referrals'),
    (await getTranslations('pipelineSettings'))('referrals'),
  );
}

/**
 * Settings › Referral partners (CRM-09): the partners with their codes, and as a second view what a
 * partner earns, which every company shares. Each view reads only what it shows.
 */
export default async function ReferralsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-referrals'));
  const t = await getTranslations('pipelineSettings');
  const commission = oneParam((await searchParams).view) === 'commission';
  const tabs = (
    <SettingTabs
      label={t('referralTabs')}
      tabs={[
        { href: settingHref(PATH, {}), label: t('partnersTab'), current: !commission },
        {
          href: settingHref(PATH, { view: 'commission' }),
          label: t('commission'),
          current: commission,
        },
      ]}
    />
  );
  const failed = (failure: ReturnType<typeof firstFailure>) => (
    <Page title={t('referrals')} width="detail" tabs={tabs}>
      <ReadFailed failure={failure} />
    </Page>
  );

  if (commission) {
    const [rules, coded] = await Promise.all([listCommissionRules(), listCodedReferralPartners()]);
    if (!rules.ok || !coded.ok) return failed(firstFailure(rules, coded));
    return (
      <DrawnFor>
        <CommissionScreen
          rules={rules.data.rules}
          coded={coded.data}
          note={
            rules.data.coversAll ? undefined : (
              <SharedNote canChooseAll={canChooseAllCompanies(screen)} />
            )
          }
          tabs={tabs}
        />
      </DrawnFor>
    );
  }
  const partners = await listReferralPartners({ cursor: null });
  if (!partners.ok) return failed(firstFailure(partners));
  return (
    <DrawnFor>
      <PartnersScreen
        key={screen.principal.entityIds.join()}
        companies={companiesInView(screen)}
        initial={partners.data.partners}
        initialCursor={partners.data.nextCursor}
        mayAdd={screen.can('crm.account.write', 'own')}
        tabs={tabs}
      />
    </DrawnFor>
  );
}
