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
    erasureWaits: false,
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
  more: Partial<CustomerOpenDto['leads'][number]>[] = [],
): ReactNode {
  const view = CustomerOpenDto.parse({
    work: [work, ...more.map((other) => ({ ...work, id: other.id }))],
    tasks,
    contact: { id: CONTACT, name: 'Ramesh Choudhary', phoneLast4: '4321' },
    site: null,
    leads: [lead, ...more].map((one) => ({
      id: LEAD,
      pipelineName: 'Farmer pumps',
      stageName: 'Qualified',
      state: 'open',
      ownerId: MANAGER,
      ownerName: 'Lead owner',
      village: 'Phulera',
      createdAt: AT,
      updatedAt: AT,
      tags: [],
      unreviewedSizings: [],
      ...one,
    })),
  });
  return (
    <OpenView header={header(change)} view={view} history={[]} now="2026-12-24T04:30:00.000Z" />
  );
}

describe('Open now for whoever does not read every project', () => {
  const nothing = CustomerOpenDto.parse({
    work: [],
    tasks: [],
    contact: null,
    site: null,
    leads: [],
  });
  const seen = (props: Partial<Parameters<typeof OpenView>[0]>) =>
    page(<OpenView header={header()} view={nothing} history={[]} now={AT} {...props} />);

  it('never says that the customer has no project', () => {
    expect(seen({})).toContain('No lead, order or project of theirs waits now.');
    const some = seen({ readsAllProjects: false });
    expect(some).toContain('Nothing is open that you can see');
    expect(some).toContain('No lead or order of theirs waits now.');
    expect(some).not.toMatch(/project/i);
  });

  it('counts the project of an order they sold, and leads to where it stands', () => {
    const detail = '3 of 5: Installation. It waits for: The visit, which is booked';
    const html = seen({
      readsAllProjects: false,
      sold: [{ orderId: LEAD, title: 'Project of order SO/12', detail }],
    });
    expect(html).toContain('1 thing is open');
    expect(html).toContain('Project of order SO/12');
    expect(html).toContain(detail);
    expect(html).toContain('view=orders');
    expect(html).not.toContain('No lead or order of theirs');
  });
});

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

describe('what is open', () => {
  it('names two leads of one kind of work by their village and the day they came', () => {
    const alone = page(open());
    expect(alone).toContain('>Farmer pumps</a>');
    const two = page(
      open({}, [], {}, [{ id: id(20), village: null, createdAt: '2026-11-02T04:30:00.000Z' }]),
    ).replace(/<[^>]+>/g, '|');
    expect(two).toContain('Farmer pumps, Phulera, ');
    expect(two).toContain('23-12-2026');
    expect(two).toContain('02-11-2026');
  });

  it('names whom Call rings', () => {
    expect(page(open())).toContain('Call Ramesh Choudhary</span></a>');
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

const ONE_LEAD = {
  id: LEAD,
  pipelineName: 'Farmer pumps',
  village: 'Phulera',
  createdAt: AT,
  tags: [],
};

describe('the people of a customer', () => {
  const phone = { id: id(6), e164: '+919876543210', isPrimary: true, isWhatsapp: false };
  const people = (
    isDnd: boolean,
    change: Partial<CustomerHeaderDto> = {},
    parts: Partial<CustomerPeopleDto> = {},
  ) => {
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
      leads: [ONE_LEAD],
      tags: [],
      ...parts,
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

  it('offers Call for the owner alone, by the name it rings', () => {
    const son = {
      id: id(7),
      name: 'Sunil Choudhary',
      role: 'family' as const,
      email: null,
      preferredLanguage: 'hinglish' as const,
      phones: [{ ...phone, id: id(8), isDnd: false }],
    };
    const owner = { ...son, id: CONTACT, name: 'Ramesh Choudhary', role: 'owner' as const };
    const html = people(false, {}, { contacts: [owner, son] });
    expect(html.match(/Call Ramesh Choudhary<\/span><\/a>/g)).toHaveLength(1);
    expect(html).not.toContain('Call Sunil');
  });

  it('says of a consent when it was given and which wording was agreed to', () => {
    const consent = {
      id: id(9),
      contactId: CONTACT,
      channel: 'call' as const,
      purpose: 'service' as const,
      source: 'verbal' as const,
      textVersion: 'v2',
      givenAt: '2026-12-05T11:18:00.000Z',
      withdrawnAt: null,
      hasEvidence: false,
      evidenceFileId: null,
    };
    const html = people(false, {}, { consents: [consent] }).replace(/<[^>]+>/g, '');
    expect(html).toContain('Ramesh Choudhary, Said on a call, 05-12-2026');
    expect(html).toContain('16:48');
    expect(html).toContain('wording v2');
  });

  it('asks nothing about tags where the company has none, nor where they have no lead', () => {
    expect(people(false)).not.toContain('Tags');
    expect(people(false, { canManageTags: true })).toContain('Add a tag');
    expect(people(false, { canManageTags: true }, { leads: [] })).not.toContain('Add a tag');
  });

  it('says of which lead each tag is, where there are several, the closed ones too', () => {
    const tag = { id: id(30), name: 'Subsidy' };
    const one = people(false, {}, { leads: [{ ...ONE_LEAD, tags: [tag] }] });
    expect(one).toContain('aria-label="Take off the tag Subsidy"');
    const two = people(
      false,
      {},
      {
        leads: [
          { ...ONE_LEAD, tags: [tag] },
          { ...ONE_LEAD, id: id(31), createdAt: '2025-01-10T04:30:00.000Z', tags: [tag] },
        ],
      },
    );
    expect(two).toContain('Take off the tag Subsidy from Farmer pumps, Phulera, 23-12-2026');
    expect(two).toContain('Take off the tag Subsidy from Farmer pumps, Phulera, 10-01-2025');
  });

  it('says how it is read, for whoever may change nothing', () => {
    const html = people(false, { canEdit: false, canWorkLeads: false, readsLeads: false });
    expect(html).toContain(en.customerPage.people.readOnly);
    expect(html).not.toContain('Add a person');
  });
});
