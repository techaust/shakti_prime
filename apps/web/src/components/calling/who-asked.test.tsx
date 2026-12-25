// @vitest-environment jsdom
import type { ActivityDto, CallLeadDto, PrivacyItemDto, QuoteDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { QuoteSendOptions } from '../../screens/quotes';

// Who asked, in words (docs/runs/phase7/fu-lead-asker.md, the fix round): the customer's name stands
// over a number that may be another person's, so each screen that offers the number or sends to it
// says whose it is, and that it is not known when it is not.

const answers = vi.hoisted((): { options: unknown } => ({ options: undefined }));
const sendQuote = vi.hoisted(() => vi.fn());
vi.mock('../../actions/quotes', () => ({
  quoteSendOptions: () => Promise.resolve({ ok: true, data: answers.options }),
  sendQuote,
}));
vi.mock('../../actions/calling', () => ({ searchCallLeads: vi.fn(), planCall: vi.fn() }));
vi.mock('../../actions/dialling', () => ({ playRecording: vi.fn() }));
vi.mock('../../actions/documents', () => ({ openDocument: vi.fn() }));

const { LeadNamesInList, nameOver, WhoAsked } = await import('./who-asked');
const { DialNumber } = await import('./calling-parts');
const { TimelineRow } = await import('../customers/timeline-row');
const { ItemEnquiry } = await import('../privacy/item-parts');
const { SendDialog } = await import('../quotes/send-dialog');

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
});

async function words(node: ReactNode): Promise<string> {
  await act(async () => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        {node}
      </NextIntlClientProvider>,
    );
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
  });
  return document.body.textContent;
}

const ID = '01990000-0000-7000-8000-00000000e001';

describe('on Calling and Converting', () => {
  const said = (over: Partial<CallLeadDto>) =>
    words(
      <WhoAsked
        onSet={() => undefined}
        lead={
          {
            customerName: 'Hariram Farmer',
            contactName: 'Hariram Farmer',
            askedBy: null,
            anotherAsked: null,
            phoneLast4: '7181',
            canSayWhoAsked: false,
            ...over,
          } as CallLeadDto
        }
      />,
    );

  it('says under who asked which customer they are of, or whose number it is while that is not known', async () => {
    const mukesh = { id: ID, name: 'Mukesh Farmer' };
    expect(await said({ contactName: mukesh.name, askedBy: mukesh })).toBe(
      'Customer: Hariram Farmer.',
    );
    expect(await said({ askedBy: { id: ID, name: 'Hariram Farmer' } })).toBe('');
    expect(await said({})).toBe("We don't know who asked. This is Hariram Farmer's number.");
    expect(await said({ phoneLast4: null })).toBe("We don't know who asked.");
    expect(await said({ contactName: null })).toBe("We don't know who asked.");
  });

  it('says that another person asked on the number, with the name they gave while it is kept', async () => {
    const [another, whose] = [
      'Another person asked on this number, as Vikas.',
      "This is Hariram Farmer's number.",
    ];
    const unknown = "We don't know who asked.";
    expect(await said({ anotherAsked: { name: 'Vikas' } })).toBe(`${unknown} ${whose} ${another}`);
    expect(await said({ anotherAsked: { name: null } })).toBe(
      `${unknown} ${whose} Another person asked on this number.`,
    );
    const hariram = { id: ID, name: 'Hariram Farmer' };
    expect(await said({ askedBy: hariram, anotherAsked: { name: 'Vikas' } })).toBe(another);
  });

  it('offers "Who asked?" to whoever works the lead, and to nobody else', async () => {
    expect(await said({ canSayWhoAsked: true })).toContain('Who asked?');
    expect(await said({})).not.toContain('Who asked?');
  });

  it('never says that a person has no number where nobody is named and nobody stands in', async () => {
    const without = (contactName: string | null) =>
      words(
        <DialNumber
          lead={
            {
              customerName: 'Mahesh Privacy',
              contactName,
              phoneLast4: null,
              canSayWhoAsked: true,
            } as CallLeadDto
          }
          shown={undefined}
          failure={undefined}
          pending={false}
          leaving={false}
          onShow={() => undefined}
          onSet={() => undefined}
        />,
      );
    // The customer may be called after somebody who has one.
    expect(await without(null)).toBe(
      "We don't know who asked. Choose who, to see their number.Who asked?",
    );
    expect(await without('Mukesh Farmer')).toBe(
      'We have no phone number for Mukesh Farmer.Add a number',
    );
  });

  it('puts who asked first in a list, with the customer under them when that is another', async () => {
    const customerName = 'Hariram Farmer';
    const listed = (askedBy: string | null) =>
      words(<LeadNamesInList lead={{ customerName, askedBy }} />);
    expect(nameOver({ customerName, askedBy: 'Mukesh Farmer' })).toBe('Mukesh Farmer');
    expect(await listed('Mukesh Farmer')).toBe('Mukesh FarmerCustomer: Hariram Farmer.');
    expect(await listed(customerName)).toBe(customerName);
    expect(await listed(null)).toBe("Hariram FarmerWe don't know who asked.");
  });
});

describe('in the history', () => {
  const row = (type: ActivityDto['type'], payload: Record<string, unknown>, body: string | null) =>
    words(
      <TimelineRow
        item={
          {
            id: ID,
            type,
            opportunityId: ID,
            actorId: null,
            actorName: null,
            payload,
            body,
            createdAt: '2030-03-05T10:00:00.000Z',
          } as unknown as ActivityDto
        }
      />,
    );

  it('names who asked, says when nobody can, and keeps the name they gave as that', async () => {
    const name = 'Mukesh Farmer';
    expect(await row('enquiry_repeated', { askedByName: name }, null)).toContain(
      'Enquired again: Mukesh Farmer',
    );
    expect(await row('enquiry_repeated', { asker: 'other' }, null)).toContain(
      'Another person asked on this number',
    );
    expect(await row('lead_created', { asker: 'unknown' }, null)).toContain(
      "We don't know who asked",
    );
    expect(await row('enquiry_repeated', { asker: 'other', nameGiven: 'Vikas' }, null)).toContain(
      'Another person asked on this number, as Vikas',
    );
    const set = await row('person_set', { askedByName: name, reasonGiven: 'She said so' }, null);
    expect(set).toContain('Who asked was recorded: Mukesh Farmer');
    expect(set).toContain('She said so');
    // An older entry says no more than it did.
    expect(await row('enquiry_repeated', {}, null)).toMatch(/^Enquired againSomeone/);
  });
});

describe('on a privacy case', () => {
  const at = '2030-03-05T10:00:00.000Z';
  it('says whom an enquiry names and who else asked on it', async () => {
    const said = (enquiry: PrivacyItemDto['enquiry']) =>
      words(<ItemEnquiry item={{ enquiry } as PrivacyItemDto} />);
    expect(
      await said({
        theirs: true,
        names: 'Naresh Privacy',
        asked: [
          { how: 'asked', name: 'Mahesh Privacy', phoneLast4: '7192', at },
          { how: 'before', name: 'Suresh Privacy', phoneLast4: '7193', at },
        ],
      }),
    ).toBe(
      'Names this person. Mahesh Privacy, phone ending 7192, asked on 05-03-2030. It named Suresh Privacy before 05-03-2030.',
    );
    expect(
      await said({
        theirs: false,
        names: 'Naresh Privacy',
        asked: [
          { how: 'given', name: 'Vikas', phoneLast4: '7191', at },
          { how: 'unknown', name: null, phoneLast4: null, at },
          // Whose details are gone: nobody is named.
          { how: 'before', name: null, phoneLast4: null, at },
        ],
      }),
    ).toBe(
      "Names Naresh Privacy. Somebody who gave the name Vikas, phone ending 7191, asked on 05-03-2030. Somebody we can't name asked on 05-03-2030.",
    );
    expect(await said({ theirs: false, names: null, asked: [] })).toBe('');
    expect(await said(null)).toBe('');
  });
});

describe('before a quote is sent on WhatsApp', () => {
  const dialog = (options: QuoteSendOptions) => {
    answers.options = options;
    return words(
      <SendDialog
        key={JSON.stringify(options)}
        quote={{ id: ID, entityId: 1 } as QuoteDto}
        closeLabel="Close"
        onCancel={() => undefined}
        onDone={() => undefined}
      />,
    );
  };
  const to = { name: 'Bhanwar Convert', last4: '7189' };

  it('names whose chat it goes to, and who asked when that is somebody else', async () => {
    expect(await dialog({ whatsapp: 'ready', to, askedBy: 'Lokesh Convert' })).toContain(
      'It goes to Bhanwar Convert, phone ending 7189. Lokesh Convert asked. Bhanwar Convert is another person of this customer.',
    );
  });

  it('sends whom it named, and says whom it would go to by now when that is another', async () => {
    const lokesh = { name: 'Lokesh Convert', last4: '7190' };
    sendQuote.mockResolvedValue({
      ok: false,
      error: 'changed_since_read',
      asRead: { changed: ['to'], by: null, at: null, now: { to: lokesh } },
    });
    await dialog({ whatsapp: 'ready', to, askedBy: 'Lokesh Convert' });
    const press = (selector: string) =>
      act(async () => {
        document.querySelector<HTMLElement>(selector)?.click();
        for (let i = 0; i < 20; i += 1) await Promise.resolve();
      });
    await press('[value="whatsapp"]');
    await press('button[type="submit"]');
    const input = { entityId: 1, quoteId: ID, channel: 'whatsapp' };
    expect(sendQuote.mock.calls[0]?.[0]).toEqual({ ...input, seen: { to } });
    expect(document.body.textContent).toContain('It goes to Lokesh Convert, phone ending 7190.');
    expect(document.body.textContent).toContain('Bhanwar Convert, phone ending 7189');
    await press('button[type="submit"]');
    expect(sendQuote.mock.calls[1]?.[0]).toEqual({ ...input, seen: { to: lokesh } });
    // By hand it goes to no chat, so nothing of one is sent with it.
    await press('[value="recorded"]');
    await press('button[type="submit"]');
    expect(sendQuote.mock.calls[2]?.[0]).toEqual({ ...input, channel: 'recorded' });
  });

  it('does not say it twice when they are the same', async () => {
    const own = await dialog({ whatsapp: 'ready', to, askedBy: to.name });
    expect(own).toContain('It goes to Bhanwar Convert, phone ending 7189. The customer gets');
  });

  it('says whose agreement is missing', async () => {
    expect(await dialog({ whatsapp: 'whatsapp_quote_no_consent', to, askedBy: to.name })).toContain(
      'the chat is with Bhanwar Convert, phone ending 7189, who has not agreed',
    );
    expect(
      await dialog({
        whatsapp: 'whatsapp_opted_out',
        to: { ...to, name: null },
        askedBy: null,
      }),
    ).toContain('the chat is with the phone ending 7189, who asked not to get');
    expect(await dialog({ whatsapp: 'whatsapp_quote_no_chat', to: null, askedBy: null })).toContain(
      'the customer has no WhatsApp chat',
    );
  });
});
