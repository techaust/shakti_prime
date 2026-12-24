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

const answers = vi.hoisted(() => ({ options: undefined as unknown }));
vi.mock('../../actions/quotes', () => ({
  quoteSendOptions: () => Promise.resolve({ ok: true, data: answers.options }),
  sendQuote: () => new Promise(() => undefined),
}));
vi.mock('../../actions/calling', () => ({ searchCallLeads: vi.fn(), planCall: vi.fn() }));
vi.mock('../../actions/dialling', () => ({ playRecording: vi.fn() }));
vi.mock('../../actions/documents', () => ({ openDocument: vi.fn() }));

const { WhoAsked, customerAndAsker } = await import('./calling-parts');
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
        lead={
          {
            customerName: 'Hariram Farmer',
            contactName: 'Hariram Farmer',
            askedBy: null,
            anotherAsked: null,
            phoneLast4: '7181',
            ...over,
          } as CallLeadDto
        }
      />,
    );

  it('says whom to ask for, or whose number it is while that is not known', async () => {
    const mukesh = { id: ID, name: 'Mukesh Farmer' };
    expect(await said({ contactName: mukesh.name, askedBy: mukesh })).toBe(
      'Ask for Mukesh Farmer.',
    );
    expect(await said({})).toBe("Not known who asked. This is Hariram Farmer's number.");
    expect(await said({ phoneLast4: null })).toBe('Not known who asked.');
    expect(await said({ contactName: null })).toBe('Not known who asked.');
  });

  it('says that another person asked on the number, with the name they gave while it is kept', async () => {
    const [another, whose] = [
      'Another person asked on this number, and gave the name Vikas.',
      "This is Hariram Farmer's number.",
    ];
    expect(await said({ anotherAsked: { name: 'Vikas' } })).toBe(`${another} ${whose}`);
    expect(await said({ anotherAsked: { name: null } })).toBe(
      `Another person asked on this number. ${whose}`,
    );
    const hariram = { id: ID, name: 'Hariram Farmer' };
    expect(await said({ askedBy: hariram, anotherAsked: { name: 'Vikas' } })).toBe(
      `Ask for Hariram Farmer. ${another}`,
    );
  });

  it('puts the person after the customer in a list, only under another name', () => {
    const customerName = 'Hariram Farmer';
    expect(customerAndAsker({ customerName, askedBy: 'Mukesh Farmer' })).toBe(
      'Hariram Farmer · Mukesh Farmer',
    );
    expect(customerAndAsker({ customerName, askedBy: customerName })).toBe(customerName);
    expect(customerAndAsker({ customerName, askedBy: null })).toBe(customerName);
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
          } as ActivityDto
        }
      />,
    );

  it('names who asked, says when nobody can, and keeps the name they gave as that', async () => {
    const name = 'Mukesh Farmer';
    expect(await row('enquiry_repeated', { askedByName: name }, null)).toContain(
      'Enquired again: Mukesh Farmer',
    );
    expect(await row('lead_created', { askedByName: name }, null)).toContain(
      'Lead added: Mukesh Farmer asked',
    );
    expect(await row('enquiry_repeated', { asker: 'other' }, null)).toContain(
      'Another person asked on this number',
    );
    expect(await row('lead_created', { asker: 'unknown' }, null)).toContain('Not known who asked');
    const given = await row('note', { nameGiven: true }, 'Vikas');
    expect(given).toContain('The name they gave');
    expect(given).toContain('Vikas');
    // An older entry says no more than it did.
    expect(await row('enquiry_repeated', {}, null)).toMatch(/^Enquired againSomeone/);
  });
});

describe('on an erasure case', () => {
  it('says whom an enquiry names and who else asked on it', async () => {
    const said = (enquiry: PrivacyItemDto['enquiry']) =>
      words(<ItemEnquiry item={{ enquiry } as PrivacyItemDto} />);
    expect(
      await said({
        theirs: true,
        names: 'Naresh Privacy',
        again: 'Mahesh Privacy',
        unnamed: false,
      }),
    ).toBe('Names this person. Mahesh Privacy asked again on it.');
    expect(await said({ theirs: false, names: 'Naresh Privacy', again: null, unnamed: true })).toBe(
      "Names Naresh Privacy. Somebody we can't name asked on it.",
    );
    expect(await said({ theirs: false, names: null, again: null, unnamed: false })).toBe('');
    expect(await said(null)).toBe('');
  });
});

describe('before a quote is sent on WhatsApp', () => {
  const dialog = (options: QuoteSendOptions) => {
    answers.options = options;
    return words(
      <SendDialog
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
      'It goes to Bhanwar Convert, phone ending 7189. Lokesh Convert asked.',
    );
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
