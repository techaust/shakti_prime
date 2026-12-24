import type { ReferralPartnerRowDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

/** The referral partners by name, each with its code and whether new leads may bring it. */
export function PartnersTable({
  partners,
  button,
}: {
  partners: readonly ReferralPartnerRowDto[];
  /** The one button of a partner's row, which sets the code. */
  button: (partner: ReferralPartnerRowDto) => ReactNode;
}) {
  const t = useTranslations('pipelineSettings');
  return (
    <PlainTable<ReferralPartnerRowDto>
      caption={t('partners')}
      rows={partners}
      rowKey={(p) => p.accountId}
      columns={[
        {
          id: 'name',
          header: t('partnerName'),
          primary: true,
          cell: (p) => <span className="font-medium">{p.name}</span>,
        },
        {
          id: 'code',
          header: t('partnerCode'),
          cell: (p) =>
            p.code === null ? (
              <span className="text-text-muted">{t('codeNone')}</span>
            ) : (
              <span className="font-mono">{p.code}</span>
            ),
        },
        {
          id: 'state',
          header: t('codeState'),
          cell: (p) =>
            p.code === null ? (
              <StatusBadge className="h-auto min-h-5 whitespace-normal" tone="neutral">
                {t('codeMissing')}
              </StatusBadge>
            ) : (
              <StatusBadge
                className="h-auto min-h-5 whitespace-normal"
                tone={p.isActive ? 'success' : 'neutral'}
              >
                {p.isActive ? t('codeAccepted') : t('codeStopped')}
              </StatusBadge>
            ),
        },
      ]}
      actions={{ label: t('codeActions'), cell: button }}
    />
  );
}
