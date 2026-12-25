import type { CustomerLanguage, LeadPageDto, OpportunityState } from '@shakti/contracts';

/**
 * What calling a customer needs of their lead, on every screen that calls (Calling, Converting and
 * the lead's own page): both reads of a lead give it.
 */
export interface CallableLead {
  entityId: number;
  opportunityId: string;
  accountId: string;
  customerName: string;
  language: CustomerLanguage;
  state: OpportunityState;
  phoneLast4: string | null;
  consentWithdrawn: boolean;
  /** The reader may log a call on it as it stands. */
  canLog: boolean;
}

/** The lead's page as the calling parts take it. */
export function callableOf(lead: LeadPageDto): CallableLead {
  return {
    entityId: lead.entityId,
    opportunityId: lead.opportunityId,
    accountId: lead.accountId,
    customerName: lead.customerName,
    language: lead.language,
    state: lead.state,
    phoneLast4: lead.phoneLast4,
    consentWithdrawn: lead.consentWithdrawn,
    canLog: lead.can.log,
  };
}
