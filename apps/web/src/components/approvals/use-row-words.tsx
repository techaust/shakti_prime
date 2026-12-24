import type { ApprovalsRowDto, DocumentRequirementKey } from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { formatDate } from '../../screens/format';
import { useStepName } from '../projects/use-step-name';

/** The kinds whose badge asks for the reader's eye first. */
const TONE: Record<ApprovalsRowDto['kind'], StatusTone> = {
  approval_returned: 'danger',
  approval_to_send: 'success',
  with_authority: 'neutral',
  paper_to_check: 'info',
  check_to_sign: 'warning',
  customer_asked: 'neutral',
};

/** A date in a sentence never breaks at its hyphens. */
const day = (chunks: ReactNode) => <span className="whitespace-nowrap">{chunks}</span>;

/** What a row of the queue is, in words: its name, its badge and the line under them. */
export function useRowWords(): (row: ApprovalsRowDto) => {
  what: string;
  badge: string;
  tone: StatusTone;
  about: ReactNode;
  /** The line under them holds a day, which moves from one journey to the next. */
  dated: boolean;
} {
  const t = useTranslations('approvals');
  const gates = useTranslations('subsidy.gates');
  const documents = useTranslations('documents');
  const stepName = useStepName();
  const papers = (keys: readonly DocumentRequirementKey[]) =>
    keys.map((key) => documents(`requirement.${key}`)).join(', ');

  function words(row: ApprovalsRowDto): { what: string; badge: string; about: ReactNode } {
    const date = formatDate(row.since);
    switch (row.kind) {
      case 'approval_returned':
        return {
          what: gates(row.gate),
          badge: t('badge.approval_returned'),
          about: row.reason ?? t('about.returned'),
        };
      case 'approval_to_send':
        return {
          what: gates(row.gate),
          badge: t('badge.approval_to_send'),
          about: t('about.toSend'),
        };
      case 'with_authority':
        return {
          what: gates(row.gate),
          badge: t(row.gate === 'portal_registration' ? 'badge.portal' : 'badge.authority'),
          about: row.own
            ? t('about.ownApproval')
            : row.handedInOn !== null
              ? t.rich('about.handedIn', { day, date: formatDate(row.handedInOn) })
              : row.by === null
                ? t.rich('about.sent', { day, date })
                : t.rich('about.sentBy', { day, name: row.by, date }),
        };
      case 'paper_to_check':
        return {
          what:
            row.suggestedKind === null ? t('what.paper') : documents(`kind.${row.suggestedKind}`),
          badge: t('badge.paper_to_check'),
          about: t(
            row.action === null
              ? 'about.protected'
              : row.senderIsCustomer
                ? 'about.whatsapp'
                : 'about.otherNumber',
          ),
        };
      case 'check_to_sign':
        return {
          what: t('what.check', { step: stepName({ key: row.stepKey, title: row.stepTitle }) }),
          badge: t('badge.check_to_sign'),
          about: row.own
            ? t('about.ownCheck')
            : row.by === null
              ? t.rich('about.filledInOn', { day, date })
              : t('about.filledIn', { name: row.by }),
        };
      case 'customer_asked':
        return {
          what: papers(row.papers),
          badge: t('badge.customer_asked'),
          about: t.rich('about.asked', { day, date }),
        };
    }
  }
  const dated = (row: ApprovalsRowDto) =>
    row.kind === 'customer_asked' ||
    (row.kind === 'with_authority' && !row.own) ||
    (row.kind === 'check_to_sign' && !row.own && row.by === null);
  return (row) => ({ ...words(row), tone: TONE[row.kind], dated: dated(row) });
}
