import type { LeadPageDto } from '@shakti/contracts';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { AskedLead, LeadQuestionDialogProps } from '../components/leads/lead-questions';
import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import { LEAD_PAGE_TABS, leadPageHref, NURTURE_CALL_DAYS, REOPEN_DAYS } from './lead-page';

const LEAD = '0199e2e0-0000-7000-8000-00000000cccc';

describe('leadPageHref', () => {
  it('names the lead by its company and id', () => {
    expect(leadPageHref(3, LEAD)).toBe(`/leads/3/${LEAD}`);
  });

  it('names the tab that is open', () => {
    expect(LEAD_PAGE_TABS.map((tab) => leadPageHref(1, LEAD, tab))).toEqual([
      `/leads/1/${LEAD}?tab=size`,
      `/leads/1/${LEAD}?tab=calls`,
      `/leads/1/${LEAD}?tab=messages`,
    ]);
  });
});

describe('the lead’s questions', () => {
  it('name the days the workshop set', () => {
    expect(NURTURE_CALL_DAYS).toEqual(WORKSHOP_DEFAULTS.calling.nurtureCallDays);
    expect(REOPEN_DAYS).toBe(WORKSHOP_DEFAULTS.opportunity.reopenWindowDays);
  });

  it('are asked about a lead as its page reads it', () => {
    expectTypeOf<LeadPageDto>().toExtend<AskedLead>();
    expectTypeOf<LeadPageDto['stages']>().toExtend<LeadQuestionDialogProps['stages']>();
  });
});
