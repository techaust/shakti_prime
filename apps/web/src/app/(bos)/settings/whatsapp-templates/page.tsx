import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { loadWhatsAppTemplateSettings } from '../../../../actions/whatsapp-templates';
import { CompanyTabs } from '../../../../components/companies/company-tabs';
import { ReadFailed } from '../../../../components/companies/read-failed';
import { Page } from '../../../../components/shell/page';
import { TemplatesScreen } from '../../../../components/whatsapp-templates/templates-screen';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { companyOnPage } from '../../../../screens/company-page';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-whatsapp-templates'),
    (await getTranslations('whatsappTemplates'))('title'),
  );
}

/**
 * Settings › Message templates (`messaging.templates.write`, docs/03-roadmap-appendix/phase2.md
 * §7.1): the messages one company's number sends by itself, and its registered templates.
 */
export default async function WhatsAppTemplatesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-whatsapp-templates'));
  const { company: asked, show } = await searchParams;
  const { company, companies } = companyOnPage(screen, asked);
  const settings = await loadWhatsAppTemplateSettings();
  if (!settings.ok) {
    const t = await getTranslations('whatsappTemplates');
    return (
      <Page
        title={t('title')}
        description={t('intro')}
        width="detail"
        tabs={
          <CompanyTabs
            companies={companies}
            current={company.id}
            hrefFor={(id) => `/settings/whatsapp-templates?company=${String(id)}`}
          />
        }
      >
        <ReadFailed failure={firstFailure(settings)} />
      </Page>
    );
  }
  return (
    <TemplatesScreen
      company={company}
      companies={companies}
      settings={settings.data}
      onlyHeld={show === 'held'}
    />
  );
}
