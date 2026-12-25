import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { readTaxSettings } from '../../../../actions/tax';
import { ReadFailed } from '../../../../components/companies/read-failed';
import { Page } from '../../../../components/shell/page';
import { TaxSettingsScreen } from '../../../../components/tax/tax-settings-screen';
import { navRequires } from '../../../../nav';
import { canChooseAllCompanies, screenAccess, screenTitle } from '../../../../screens/access';
import { istToday } from '../../../../screens/ist';
import { firstFailure } from '../../../../screens/result';
import { taxView } from '../../../../screens/tax';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('settings-tax'), (await getTranslations('taxSettings'))('title'));
}

/**
 * Settings › Prices and tax (SAL-02, ADR 0007): GST rates by HSN code or item and the composite
 * supply splits, for Accounts. They carry no company, so they change only while the person acts
 * for every company; the page says so, or who can, rather than letting the change be refused.
 */
export default async function TaxSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-tax'));
  const view = taxView((await searchParams).view);
  const settings = await readTaxSettings();
  if (!settings.ok) {
    const t = await getTranslations('taxSettings');
    return (
      <Page title={t('title')} description={t('intro')} width="detail">
        <ReadFailed failure={firstFailure(settings)} />
      </Page>
    );
  }
  return (
    <TaxSettingsScreen
      settings={settings.data}
      splitWork={WORKSHOP_DEFAULTS.tax.compositeSegments}
      view={view}
      today={istToday(new Date())}
      canChooseAll={canChooseAllCompanies(screen)}
    />
  );
}
