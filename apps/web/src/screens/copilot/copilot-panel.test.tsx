import type { CopilotPanelDto, InboxItemDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { CopilotState } from './copilot-panel';

vi.mock('../../actions/agents', () => ({
  approveSuggestion: vi.fn(),
  dismissSuggestion: vi.fn(),
  rejectSuggestion: vi.fn(),
}));
vi.mock('../../actions/copilot', () => ({
  loadCopilotPanel: vi.fn(),
  requestCopilotBrief: vi.fn(),
}));
vi.mock('../../actions/calling', () => ({ searchCallLeads: vi.fn() }));

const { CopilotPanel } = await import('./copilot-panel');

const LEAD = { entityId: 1, opportunityId: '01990000-0000-7000-8000-00000000c001' };

function suggestion(n: number, autonomy: InboxItemDto['autonomy']): InboxItemDto {
  return {
    id: `01990000-0000-7000-8000-00000000d00${String(n)}`,
    entityId: 1,
    kind: 'agent_suggestion',
    agent: 'agent:copilot',
    actionType: 'crm.task.create',
    autonomy,
    subjectType: 'opportunity',
    subjectId: LEAD.opportunityId,
    subjectName: null,
    accountId: null,
    assigneeId: null,
    refusalReason: null,
    visitEnded: false,
    project: null,
    summary: [],
    fields: [],
    segment: null,
    note: null,
    consentChannel: null,
    answers: null,
    createdAt: '2030-03-05T10:00:00.000Z',
  };
}

const panel: CopilotPanelDto = {
  ...LEAD,
  brief: null,
  summary: null,
  preselectDispositionId: null,
  nextBriefAt: null,
  suggestions: [suggestion(1, 'needs_approval'), suggestion(2, 'suggest')],
  suggestedFacts: {},
};

const copilot: CopilotState = {
  lead: LEAD,
  panel,
  preselectId: null,
  load: { load: vi.fn(), pending: false, failure: undefined },
  reload: vi.fn(),
  briefComing: false,
  askBrief: undefined,
  askFailure: undefined,
};

/** The panel's buttons as the page first shows them. */
const buttons = (leaving: boolean): string[] =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <CopilotPanel copilot={copilot} leaving={leaving} />
    </NextIntlClientProvider>,
  ).match(/<button[^>]*>/g) ?? [];

describe('the Co-pilot panel of the open lead', () => {
  // Approve, Reject and Dismiss: a summary is asked for under More.
  it('offers every button while the lead stays open', () => {
    expect(buttons(false)).toHaveLength(3);
    expect(buttons(false).filter((b) => b.includes(' disabled=""'))).toEqual([]);
  });

  it('turns every button off while another lead is on its way', () => {
    expect(buttons(true).filter((b) => b.includes(' disabled=""'))).toHaveLength(3);
  });
});
