import {
  CustomerHeaderDto,
  CustomerOpenDto,
  CustomerPeopleDto,
  type CustomerTaskDto,
} from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { CustomerScreen } from './customer-screen';
import { OpenView } from './open-view';
import { PeopleView } from './people-view';

// A customer's page as the server renders it, a view at a time: what a reader is offered by their
// rights, and what is left out rather than said to be none. Nothing here presses a button.
vi.mock('../../actions/crm', () => ({
  cancelTask: vi.fn(),
  completeTask: vi.fn(),
  loadAccount360: vi.fn(),
  untagLead: vi.fn(),
}));
vi.mock('../../actions/files', () => ({ openFile: vi.fn() }));
vi.mock('../../actions/duplicates', () => ({ unmergeCustomers: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const [ACCOUNT, LEAD, MANAGER, TASK, CONTACT] = [id(1), id(2), id(3), id(4), id(5)];
const AT = '2026-12-23T04:30:00.000Z';

const work = {
  kind: 'lead' as const,
  id: LEAD,
  pipelineName: 'Farmer pumps',
  stageName: 'Qualified',
  ownerName: 'Lead owner',
  waitsFor: null,
  at: AT,
};

function header(change: Partial<CustomerHeaderDto> = {}): CustomerHeaderDto {
  return CustomerHeaderDto.parse({
    accountId: ACCOUNT,
    entityId: 1,
    otherEntityIds: [],
    name: 'Ramesh Choudhary',
    type: 'farm',
    village: 'Phulera',
    owner: { id: MANAGER, name: 'Kavita Sharma' },
    open: work,
    openCount: 1,
    callBlock: null,
    callLeadId: LEAD,
    canEdit: true,
    canWorkLeads: true,
    canSetTier: false,
    canChangeDealer: false,
    canManageTags: false,
    canArchiveGroupTags: false,
    readsLeads: true,
    canQuote: true,
    canOrder: false,
    ...change,
  });
}

const RIGHTS = { papers: true, claim: false, newLead: true };

function page(
  view: ReactNode,
  change: Partial<CustomerHeaderDto> = {},
  rights: Partial<typeof RIGHTS> = {},
): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <CustomerScreen
        header={header(change)}
        view="open"
        companies={{ 1: 'Shakti Supreme' }}
        showCompany={false}
        rights={{ ...RIGHTS, ...rights }}
        proofLimit={undefined}
      >
        {view}
      </CustomerScreen>
    </NextIntlClientProvider>,
  )
    .replaceAll('&#x27;', "'")
    .replaceAll('&amp;', '&');
}

const REVIEW: CustomerTaskDto = {
  id: TASK,
  entityId: 1,
  opportunityId: LEAD,
  accountId: ACCOUNT,
  assigneeId: MANAGER,
  assigneeName: 'General manager',
  teamId: null,
  kind: 'review',
  title: null,
  routedReason: null,
  dueAt: AT,
  state: 'open',
  doneAt: null,
  updatedAt: AT,
};

function open(
  lead: Partial<CustomerOpenDto['leads'][number]> = {},
  tasks: CustomerTaskDto[] = [],
  change: Partial<CustomerHeaderDto> = {},
): ReactNode {
  const view = CustomerOpenDto.parse({
    work: [work],
    tasks,
    contact: { id: CONTACT, name: 'Ramesh Choudhary', phoneLast4: '4321' },
    site: null,
    leads: [
      {
        id: LEAD,
        pipelineName: 'Farmer pumps',
        stageName: 'Qualified',
        state: 'open',
        ownerId: MANAGER,
        ownerName: 'Lead owner',
        updatedAt: AT,
        tags: [],
        unreviewedSizings: [],
        ...lead,
      },
    ],
  });
  return (
    <OpenView header={header(change)} view={view} history={[]} now="2026-12-24T04:30:00.000Z" />
  );
}

describe('the header of a customer', () => {
  it('says who they are and who looks after them, and offers a call and a quote', () => {
    const html = page(null);
    expect(html).toContain('Farm in Phulera, looked after by Kavita Sharma');
    expect(html).toContain(`href="/leads/1/${LEAD}"`);
    expect(html).toContain('Make a quote');
    expect(html).toContain('More for Ramesh Choudhary');
  });

  it('offers no call for a number that may not be called, and says why', () => {
    const blocked = { callBlock: 'consent_withdrawn' } as const;
    const html = page(open({}, [], blocked), blocked);
    expect(html).toContain('Asked us not to call');
    expect(html).not.toContain('>Call<');
  });

  it('names the orders alone, and no papers, for whoever reads neither', () => {
    const html = page(null, { readsLeads: false }, { papers: false });
    expect(html).toContain('>Orders<');
    expect(html).not.toContain('Quotes and orders');
    expect(html).not.toContain('Papers');
    expect(page(null)).toContain('Papers');
  });

  it('leads with a new lead where nothing is open, and with a claim for whoever makes none', () => {
    const quiet = { callLeadId: null, open: null, canOrder: false, canWorkLeads: true };
    const seller = page(null, quiet, { claim: true });
    expect(seller).toContain('New lead for this customer</a>');
    expect(seller).not.toContain('Raise a warranty claim');
    const store = page(null, { ...quiet, canWorkLeads: false }, { claim: true, newLead: false });
    expect(store).toMatch(/<button[^>]*>(?:<span[^>]*>)?Raise a warranty claim</);
  });
});

describe('the review of a sizing, among what is open', () => {
  it('says on the task that it came to a manager for want of a team lead', () => {
    const sentence = en.customers.tasks.routed.no_team_lead;
    const routed = page(open({}, [{ ...REVIEW, routedReason: 'no_team_lead' }]));
    expect(routed).toContain(sentence);
    expect(routed).toContain('For General manager');
    expect(routed).toContain('Late');
    expect(routed).not.toContain('no_team_lead');
    // A review its own team lead got says nothing of it.
    expect(page(open({}, [REVIEW]))).not.toContain(sentence);
  });

  it('keeps saying on the lead that nobody is there to review it, for each kind of sizing', () => {
    const html = page(
      open({
        unreviewedSizings: [
          { kind: 'pump', why: 'no_team' },
          { kind: 'rooftop', why: 'only_recorder' },
        ],
      }),
    );
    expect(html).toContain('Pump sizing: outside its limits and not reviewed.');
    expect(html).toContain('This lead is in no team');
    expect(html).toContain('Rooftop solar sizing: outside its limits and not reviewed.');
    expect(html).toContain('Only the person who worked out this size');
    expect(page(open())).not.toContain('not reviewed');
  });
});

describe('the people of a customer', () => {
  const phone = { id: id(6), e164: '+919876543210', isPrimary: true, isWhatsapp: false };
  const people = (isDnd: boolean, change: Partial<CustomerHeaderDto> = {}) => {
    const view = CustomerPeopleDto.parse({
      contacts: [
        {
          id: CONTACT,
          name: 'Ramesh Choudhary',
          role: 'owner',
          email: null,
          preferredLanguage: 'hinglish',
          phones: [{ ...phone, isDnd }],
        },
      ],
      callOptOut: false,
      sites: [],
      consents: [],
      details: { gstin: null, billingStateCode: null, tierId: null, tierName: null },
      tagged: [],
      tags: [],
    });
    return page(
      <PeopleView
        header={header(change)}
        view={view}
        companies={{ 1: 'Shakti Supreme' }}
        joined={undefined}
      />,
      change,
    );
  };

  it('has each number to read and none that dials, and says which may not be called', () => {
    const html = people(false);
    expect(html).toContain('+91 98765 43210');
    expect(html).not.toContain('tel:');
    expect(html).not.toContain(en.customers.contacts.dnd);
    expect(people(true)).toContain(en.customers.contacts.dnd);
  });

  it('asks nothing about tags where the company has none', () => {
    expect(people(false)).not.toContain('Tags');
    expect(people(false, { canManageTags: true })).toContain('Add a tag');
  });

  it('says how it is read, for whoever may change nothing', () => {
    const html = people(false, { canEdit: false, canWorkLeads: false, readsLeads: false });
    expect(html).toContain(en.customerPage.people.readOnly);
    expect(html).not.toContain('Add a person');
  });
});
