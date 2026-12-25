import type { PrivacyItemChoice, PrivacyItemKind } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { OPPORTUNITY_STATES, SITE_TYPES, TASK_KINDS } from '../../screens/contract-values';
import { DOCUMENT_KINDS } from '../../screens/document-values';
import { oneOf } from './use-privacy-text';

/** The words of a record an erasure asks about, on the case's page alone. */
export function useItemText() {
  const t = useTranslations('privacy');
  const tasks = useTranslations('customers.tasks.kind');
  const papers = useTranslations('documents.kind');
  const sites = useTranslations('leads.siteType');
  const leads = useTranslations('leads.state');
  const choices = useTranslations('activity.values.privacyItemChoice');
  return {
    choice: (c: PrivacyItemChoice) => choices(c),
    /** What kind of paper, task, site or call a record to choose about is, when it says so. */
    itemDetail: (kind: PrivacyItemKind, detail: string | null): string | undefined => {
      if (detail === null) return undefined;
      if (kind === 'task' && oneOf(TASK_KINDS, detail)) return tasks(detail);
      if (kind === 'document' && oneOf(DOCUMENT_KINDS, detail)) return papers(detail);
      if (kind === 'site' && oneOf(SITE_TYPES, detail)) return sites(detail);
      if (kind === 'note') return detail === 'name_given' ? t('choices.nameGiven') : undefined;
      if ((kind === 'lead' || kind === 'answers') && oneOf(OPPORTUNITY_STATES, detail))
        return leads(detail);
      if (kind === 'customer') return detail === 'gstin' ? t('choices.hasGstin') : undefined;
      if (kind === 'call') return detail === 'inbound' ? t('choices.callIn') : t('choices.callOut');
      return undefined;
    },
  };
}
