import { Account360Dto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { AccountScreen } from './account-screen';

// The page's actions reach the server; nothing here presses a button.
vi.mock('../../actions/crm', () => ({
  cancelTask: vi.fn(),
  completeTask: vi.fn(),
  listTimeline: vi.fn(),
  loadAccount360: vi.fn(),
  untagLead: vi.fn(),
}));
vi.mock('../../actions/files', () => ({ openFile: vi.fn() }));

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const [ACCOUNT, LEAD, MANAGER, TASK] = [id(1), id(2), id(3), id(4)];
const AT = '2026-12-23T04:30:00.000Z';

const LEAD_ROW = {
  id: LEAD,
  pipelineName: 'Farmer pumps',
  stageName: 'Qualified',
  state: 'open' as const,
  ownerId: MANAGER,
  ownerName: 'Lead owner',
  updatedAt: AT,
  tags: [],
  unreviewedSizings: [],
};

const REVIEW = {
  id: TASK,
  entityId: 1,
  opportunityId: LEAD,
  accountId: ACCOUNT,
  assigneeId: MANAGER,
  assigneeName: 'General manager',
  teamId: null,
  kind: 'review' as const,
  title: null,
  routedReason: null,
  dueAt: AT,
  state: 'open' as const,
  doneAt: null,
  updatedAt: AT,
};

/** The customer's page with this lead and these tasks, as the server renders it. */
function page(
  lead: Partial<Account360Dto['leads'][number]>,
  tasks: Account360Dto['tasks'] = [],
): string {
  const view = Account360Dto.parse({
    account: {
      id: ACCOUNT,
      name: 'Review customer',
      type: 'farm',
      gstin: null,
      billingStateCode: null,
      tierId: null,
      tierName: null,
    },
    entityId: 1,
    otherEntityIds: [],
    ownerId: null,
    ownerName: null,
    canEdit: false,
    readsLeads: true,
    canWorkLeads: false,
    canManageTags: false,
    canArchiveGroupTags: false,
    canSetTier: false,
    canChangeDealer: false,
    canQuote: false,
    quotes: [],
    canOrder: false,
    orders: [],
    ordersWithoutPrices: null,
    contacts: [],
    callConsentWithdrawn: false,
    callOptOut: false,
    erasureWaits: false,
    sites: [],
    leads: [{ ...LEAD_ROW, ...lead }],
    tasks,
    consents: [],
    tags: [],
    timeline: { items: [], nextCursor: null },
  });
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <AccountScreen initial={view} companies={{ 1: 'Shakti Supreme' }} />
    </NextIntlClientProvider>,
  );
}

describe('the review of a sizing, on the customer’s page', () => {
  it('says on the task that it came to a manager for want of a team lead', () => {
    const sentence = en.customers.tasks.routed.no_team_lead;
    const routed = page({}, [{ ...REVIEW, routedReason: 'no_team_lead' }]);
    expect(routed).toContain(sentence);
    expect(routed).toContain('For General manager');
    expect(routed).not.toContain('no_team_lead');
    // A review its own team lead got says nothing of it.
    expect(page({}, [REVIEW])).not.toContain(sentence);
  });

  it('keeps saying on the lead that nobody is there to review it, for each kind of sizing', () => {
    const html = page({
      unreviewedSizings: [
        { kind: 'pump', why: 'no_team' },
        { kind: 'rooftop', why: 'only_recorder' },
      ],
    });
    expect(html).toContain('Pump sizing: outside its limits and not reviewed.');
    expect(html).toContain('This lead is in no team');
    expect(html).toContain('Rooftop solar sizing: outside its limits and not reviewed.');
    expect(html).toContain('Only the person who worked out this size');
    expect(page({})).not.toContain('not reviewed');
  });
});
