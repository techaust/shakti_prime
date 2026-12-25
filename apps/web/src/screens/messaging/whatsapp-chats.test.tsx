// @vitest-environment jsdom
import type { CustomerChatFactsDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';

// The chats of a customer's page in a page of their own (jsdom): read, not there, or there and not
// this person's to read, which is said with the times and nothing of the words.

type Answer<T> = { ok: true; data: T } | { ok: false; error: string };
interface Server {
  threads: { id: string }[];
  facts: unknown;
  /** How often the times were asked for. */
  asked: number;
}
const server = vi.hoisted((): Server => ({ threads: [], facts: null, asked: 0 }));

vi.mock('../../actions/messaging', () => ({
  listAccountThreads: () => Promise.resolve({ ok: true, data: server.threads }),
  customerChatFacts: () => {
    server.asked += 1;
    return Promise.resolve(server.facts);
  },
}));
vi.mock('./whatsapp-thread', () => ({ WhatsAppThread: () => <p>the chat itself</p> }));

const { WhatsAppChats } = await import('./whatsapp-chats');

const ID = '01990000-0000-7000-8000-00000000e001';
const NOT_READ =
  "This customer has a WhatsApp chat with us. Only people who work with the customer's leads can read it.";
const NONE = 'No WhatsApp chat with this customer yet.';

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  server.threads = [];
  server.asked = 0;
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
});

async function shown(facts: Answer<CustomerChatFactsDto | null>): Promise<string> {
  server.facts = facts;
  await act(async () => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <WhatsAppChats entityId={1} accountId={ID} />
      </NextIntlClientProvider>,
    );
    await Promise.resolve();
  });
  return host.textContent;
}

describe('a customer’s chats on their page', () => {
  it('shows the chat to whoever may read it, and asks for nothing else', async () => {
    server.threads = [{ id: ID }];
    const text = await shown({ ok: true, data: null });
    expect(text).toContain('the chat itself');
    expect(text).not.toContain(NOT_READ);
    expect(server.asked).toBe(0);
  });

  it('says there is no chat only when there is none', async () => {
    expect(await shown({ ok: true, data: null })).toContain(NONE);
  });

  it('tells whoever may not read it that there is one, and when each side last wrote', async () => {
    const text = await shown({
      ok: true,
      data: {
        customerWroteAt: '2030-03-05T04:30:00.000Z',
        weWrote: { at: '2030-03-06T06:00:00.000Z', status: 'delivered' },
      },
    });
    expect(text).toContain(NOT_READ);
    expect(text).not.toContain(NONE);
    expect(text).toContain('The customer last wrote on 05-03-2030 10:00.');
    expect(text).toContain('We last wrote on 06-03-2030 11:30. Message status: Delivered.');
    expect([...host.querySelectorAll('time')].map((t) => t.dateTime)).toEqual([
      '2030-03-05T04:30:00.000Z',
      '2030-03-06T06:00:00.000Z',
    ]);
  });

  it('says that the customer has not written, and nothing of a message never sent', async () => {
    const text = await shown({ ok: true, data: { customerWroteAt: null, weWrote: null } });
    expect(text).toContain('The customer has not written yet.');
    expect(text).not.toContain('We last wrote');
  });

  it('claims neither when the question fails', async () => {
    const text = await shown({ ok: false, error: 'unavailable' });
    expect(text).not.toContain(NONE);
    expect(text).not.toContain(NOT_READ);
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
  });
});
