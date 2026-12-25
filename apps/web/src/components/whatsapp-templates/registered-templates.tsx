import type { RegisteredTemplateDto } from '@shakti/contracts';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import { formatDate } from '../../screens/format';
import { WrappingBadge } from '../screens/wrapping-badge';

export const REVIEW_TONE = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  paused: 'warning',
  disabled: 'neutral',
} as const;

/** The templates a company has registered, with WhatsApp's review of each and what each is for. */
export function RegisteredTemplates({
  company,
  templates,
}: {
  company: string;
  templates: readonly RegisteredTemplateDto[];
}) {
  const t = useTranslations('whatsappTemplates');
  const values = useTranslations('activity.values');
  return (
    <PlainTable
      caption={t('templatesCaption', { company })}
      rows={templates}
      rowKey={(tpl) => tpl.id}
      columns={[
        {
          id: 'label',
          header: t('columns.label'),
          primary: true,
          cell: (tpl) => (
            <>
              <span className="block font-medium">{tpl.label}</span>
              <span className="text-text-muted text-body-dense block font-normal break-all">
                {tpl.name}
              </span>
            </>
          ),
        },
        {
          id: 'kind',
          header: t('columns.kind'),
          cell: (tpl) => values(`whatsappTemplateCategory.${tpl.category}`),
        },
        {
          id: 'use',
          header: t('columns.use'),
          cell: (tpl) =>
            tpl.purpose === null
              ? t('sentByPeople')
              : values(`whatsappTemplatePurpose.${tpl.purpose}`),
        },
        {
          id: 'status',
          header: t('columns.status'),
          phonePlace: 'end',
          phoneLabel: null,
          cell: (tpl) => (
            <>
              <WrappingBadge tone={REVIEW_TONE[tpl.status]}>
                {values(`whatsappTemplateStatus.${tpl.status}`)}
              </WrappingBadge>
              {tpl.statusAt === null ? null : (
                <span className="text-text-muted text-body-dense block">
                  {t('since', { date: formatDate(tpl.statusAt) })}
                </span>
              )}
            </>
          ),
        },
      ]}
    />
  );
}
