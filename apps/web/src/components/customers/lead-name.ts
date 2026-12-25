import type { CustomerLeadDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { formatDate } from '../../screens/format';

/** What a lead of a customer is told from the others by. */
export type NamedLead = Pick<CustomerLeadDto, 'id' | 'pipelineName' | 'village' | 'createdAt'>;

/**
 * The name of one of a customer's leads: its kind of work, with its village and the day it came where
 * the customer has another lead of that kind, as after a join ("Farmer Pumps, Phulera, 05-12-2026").
 * `whole` says all of it always, where one lead is chosen among several.
 */
export function useLeadName(leads: readonly NamedLead[]) {
  const t = useTranslations('customerPage');
  return (lead: NamedLead, { whole = false } = {}): string => {
    const alike = leads.some((l) => l.id !== lead.id && l.pipelineName === lead.pipelineName);
    if (!alike && !whole) return lead.pipelineName;
    const day = formatDate(lead.createdAt);
    return lead.village === null
      ? t('leadOf', { work: lead.pipelineName, day })
      : t('leadIn', { work: lead.pipelineName, village: lead.village, day });
  };
}
