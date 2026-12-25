import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { loadWhatsAppTemplateSettings } from '../../../../../actions/whatsapp-templates';
import { ReadFailed } from '../../../../../components/companies/read-failed';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { MessageForm } from '../../../../../components/whatsapp-templates/message-form';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { companyOnPage } from '../../../../../screens/company-page';
import { companyMessage, customerMessage } from '../../../../../screens/messaging/message-state';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-whatsapp-templates'),
    (await getTranslations('whatsappTemplates'))('title'),
  );
}

/** Settings › Message templates, one message of one company (`messaging.milestone.set`). */
export default async function MessagePage({
  params,
  searchParams,
}: {
  params: Promise<{ message: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-whatsapp-templates'));
  const message = customerMessage((await params).message);
  if (message === undefined) notFound();
  const { company } = companyOnPage(screen, (await searchParams).company);
  const settings = await loadWhatsAppTemplateSettings();
  if (!settings.ok) {
    const t = await getTranslations('whatsappTemplates');
    const list = `/settings/whatsapp-templates?company=${String(company.id)}` as const;
    return (
      <Page title={t('title')} back={{ href: list, label: t('title') }} width="form">
        <ReadFailed failure={firstFailure(settings)} />
      </Page>
    );
  }
  const { templates, fits } = settings.data;
  const fitting = new Set(fits.filter((f) => f.milestone === message).map((f) => f.templateId));
  return (
    <DrawnFor>
      <MessageForm
        company={company}
        current={companyMessage(settings.data, company.id, message)}
        templates={templates.filter((t) => t.entityId === company.id && fitting.has(t.id))}
      />
    </DrawnFor>
  );
}
