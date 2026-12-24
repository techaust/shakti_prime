import type { WhatsAppTemplateSettingsDto } from '@shakti/contracts';
import { Button, EmptyState, StatusBadge, type StatusTone } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { PageCompany } from '../../screens/company-page';
import {
  companyMessages,
  isHeld,
  type CompanyMessage,
  type MessageState,
} from '../../screens/messaging/message-state';
import { CompanyTabs } from '../companies/company-tabs';
import { Page } from '../shell/page';
import { RegisterButton } from './register-button';
import { RegisteredTemplates } from './registered-templates';

const STATE_TONE: Record<MessageState, StatusTone> = {
  on: 'success',
  off: 'neutral',
  none: 'danger',
  waiting: 'warning',
  refused: 'danger',
  stopped: 'danger',
};

/** Whether a message reaches customers, in its badge's words. */
export function MessageStateBadge({ state }: Pick<CompanyMessage, 'state'>) {
  const t = useTranslations('whatsappTemplates');
  return <StatusBadge tone={STATE_TONE[state]}>{t(`state.${state}`)}</StatusBadge>;
}

/**
 * Settings › Message templates (docs/03-roadmap-appendix/phase2.md §7.1): one company at a time, the
 * messages its WhatsApp number sends by itself, those that do not reach customers told first, and
 * under them the templates it has registered. A message whose template is not approved is held, not
 * sent (WA-01). A row opens the message.
 */
export function TemplatesScreen({
  company,
  companies,
  settings,
  onlyHeld,
}: {
  company: PageCompany;
  companies: readonly PageCompany[];
  settings: WhatsAppTemplateSettingsDto;
  /** Only the messages that do not reach customers. */
  onlyHeld: boolean;
}) {
  const t = useTranslations('whatsappTemplates');
  const values = useTranslations('activity.values');
  const heldOf = (entityId: number) => companyMessages(settings, entityId).filter(isHeld).length;
  const here = `/settings/whatsapp-templates?company=${String(company.id)}` as const;
  const messages = companyMessages(settings, company.id);
  const held = heldOf(company.id);
  const shown = onlyHeld ? messages.filter(isHeld) : messages;
  const templates = settings.templates.filter((tpl) => tpl.entityId === company.id);
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      width="detail"
      primary={<RegisterButton key={company.id} company={company} registered={templates} />}
      tabs={
        <CompanyTabs
          companies={companies}
          current={company.id}
          hrefFor={(id) => `/settings/whatsapp-templates?company=${String(id)}`}
          urgent={(id) => {
            const count = heldOf(id);
            return { count, words: t('tabUrgent', { count }) };
          }}
        />
      }
    >
      {onlyHeld ? (
        <p className="text-text-muted flex flex-wrap items-baseline gap-x-3">
          {held === 0 ? t('noneHeld', { company: company.name }) : t('onlyHeld')}
          <Button variant="link" asChild>
            <Link href={here}>{t('showAll')}</Link>
          </Button>
        </p>
      ) : held === 0 ? null : (
        <WaitBand
          tone="you"
          title={t('band.title', { count: held })}
          detail={t('band.detail')}
          action={
            <Button variant="secondary" size="sm" asChild>
              <Link href={`${here}&show=held`}>{t('band.see', { count: held })}</Link>
            </Button>
          }
        />
      )}
      {shown.length === 0 ? null : (
        <PlainTable
          caption={t('messagesCaption', { company: company.name })}
          rows={shown}
          rowKey={(row) => row.message}
          columns={[
            {
              id: 'message',
              header: t('messageColumns.message'),
              primary: true,
              cell: ({ message }) => (
                <>
                  <Link
                    href={`/settings/whatsapp-templates/${message}?company=${String(company.id)}`}
                    className="font-semibold underline-offset-4 hover:underline"
                  >
                    {values(`whatsappMilestone.${message}`)}
                  </Link>
                  <span className="text-text-muted text-body-dense block font-normal">
                    {t(`when.${message}`)}
                  </span>
                </>
              ),
            },
            {
              id: 'template',
              header: t('messageColumns.template'),
              cell: ({ template }) =>
                template?.label ?? <span className="text-text-muted">{t('noneChosen')}</span>,
            },
            {
              id: 'state',
              header: t('messageColumns.state'),
              cell: ({ state }) => <MessageStateBadge state={state} />,
            },
          ]}
        />
      )}
      {onlyHeld ? null : (
        <Section title={t('templatesHeading')}>
          {templates.length === 0 ? (
            <EmptyState message={t('noTemplates')} />
          ) : (
            <RegisteredTemplates company={company.name} templates={templates} />
          )}
        </Section>
      )}
    </Page>
  );
}
